"use client";

import { useEffect, useCallback, useRef, useReducer, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, BookOpen, MoreVertical, Edit, Pause, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Editor } from "@tiptap/react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { StudyCardDisplay } from "./study-card-display";
import { ConfidenceBar } from "./confidence-bar";
import { SessionCompletionScreen } from "./session-completion-screen";
import { OfflineSlotBanner } from "@/components/study/offline-slot-banner";
import { submitReview, undoReviewAction, endStudySession, addMoreNewCards } from "@/actions/study-sessions";
import { updateStudyCard, suspendStudyCard, deleteStudyCard } from "@/actions/imports";
import { registerCardAudioUrlAction } from "@/actions/audio";
import {
  deletePersonalSlotCardAction,
  patchPersonalSlotCardAction,
  submitPersonalSlotReviewAction,
} from "@/actions/storage-slots";
import {
  deleteLocalCompanionCard,
  fetchLocalCompanionDeckCards,
  isCardDueNow,
  patchLocalCompanionCard,
  uploadLocalCompanionMedia,
} from "@/lib/storage/providers/local-companion";
import {
  pickAudioFileFromDevice,
  uploadMediaFileToActiveSlot,
} from "@/lib/storage/upload-media-client";
import {
  CardRichFieldsEditor,
  EMPTY_RICH_FIELDS,
  buildRichFieldsPatch,
  cardToRichFieldsValue,
  type CardRichFieldsValue,
} from "@/components/study/card-rich-fields-editor";
import { confidenceToRating, scheduleCard } from "@/lib/scheduling/sm2";
import { RichTextEditor } from "@/components/flashcards/rich-text-editor";
import { toast } from "sonner";
import { formatError } from "@/lib/errors";
import type {
  StudyCard,
  ConfidenceRating,
  CardAudio,
  DeckStudySettings,
  CustomStorageSlotId,
} from "@/types";
import type { LocalCompanionClientConfig, OfflineSlotNotice } from "@/lib/storage/types";

const DEFAULT_FALLBACK_SETTINGS: DeckStudySettings = {
  id: "fallback",
  study_deck_id: "",
  new_cards_per_day: 20,
  max_reviews_per_day: 200,
  learning_steps: ["1m", "10m"],
  graduating_interval: 1,
  easy_interval: 4,
  relearning_steps: ["10m"],
  leech_threshold: 8,
  leech_action: "suspend",
  maximum_interval: 36500,
  ease_minimum: 1.3,
  new_card_order: "due",
  show_confidence_bar: true,
  show_card_preview: true,
  created_at: "",
  updated_at: "",
};

interface StudySessionClientProps {
  initialCards: StudyCard[];
  sessionId: string;
  deckId: string;
  deckName: string;
  deckSettings?: DeckStudySettings | null;
  showConfidenceBar: boolean;
  autoplayAudioFront?: boolean;
  autoplayAudioBack?: boolean;
  isCourse?: boolean;
  /** When isCourse=true, the URL to navigate to after finishing (the category page) */
  courseBackUrl?: string;
  companionConfigs?: LocalCompanionClientConfig[];
  serverOfflineNotices?: OfflineSlotNotice[];
}

interface SessionStats {
  studied: number;
  again: number;
  hard: number;
  good: number;
  easy: number;
  newSeen: number;
}

interface UndoEntry {
  cardSnapshot: StudyCard;
  previousIndex: number;
  previousStats: SessionStats;
  rating: ConfidenceRating;
  isNewCard: boolean;
  durationMs: number;
  reviewLogId?: string | null;
  statDate?: string;
}

interface SessionState {
  cards: StudyCard[];
  currentIndex: number;
  isFlipped: boolean;
  isSubmitting: boolean;
  isComplete: boolean;
  stats: SessionStats;
  undoStack: UndoEntry[];
}

type SessionAction =
  | { type: "SET_FLIPPED"; isFlipped: boolean }
  | { type: "SET_SUBMITTING"; isSubmitting: boolean }
  | {
      type: "EDIT_CARD";
      cardId: string;
      front: string;
      back: string;
      tags?: string[];
      sentence?: string | null;
      reading?: string | null;
      definition?: string | null;
      audio_url?: string | null;
      image_url?: string | null;
      video_clip_url?: string | null;
      audios?: CardAudio[];
    }
  | { type: "REMOVE_CARD"; cardId: string }
  | { type: "APPEND_CARDS"; cards: StudyCard[] }
  | { type: "MERGE_EXTERNAL_CARDS"; cards: StudyCard[] }
  | {
      type: "RATE_CARD_SUCCESS";
      rating: ConfidenceRating;
      isNewCard: boolean;
      undoEntry: UndoEntry;
    }
  | { type: "UNDO_LAST_REVIEW" }
  | { type: "COMPLETE_SESSION" };

function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "SET_FLIPPED":
      return { ...state, isFlipped: action.isFlipped };
    case "SET_SUBMITTING":
      return { ...state, isSubmitting: action.isSubmitting };
    case "EDIT_CARD":
      return {
        ...state,
        cards: state.cards.map((c) =>
          c.id === action.cardId
            ? {
                ...c,
                front: action.front,
                back: action.back,
                tags: action.tags ?? c.tags,
                sentence: action.sentence !== undefined ? action.sentence : c.sentence,
                reading: action.reading !== undefined ? action.reading : c.reading,
                definition: action.definition !== undefined ? action.definition : c.definition,
                audio_url: action.audio_url !== undefined ? action.audio_url : c.audio_url,
                image_url: action.image_url !== undefined ? action.image_url : c.image_url,
                video_clip_url:
                  action.video_clip_url !== undefined ? action.video_clip_url : c.video_clip_url,
                audios: action.audios ?? c.audios,
              }
            : c
        ),
      };
    case "REMOVE_CARD": {
      const updatedCards = state.cards.filter((c) => c.id !== action.cardId);
      const isQueueEmpty = updatedCards.length === 0;

      let nextIndex = state.currentIndex;
      // If we removed the last card, shift index back
      if (state.currentIndex >= updatedCards.length) {
        nextIndex = Math.max(0, updatedCards.length - 1);
      }

      const isComplete = isQueueEmpty || (updatedCards.length > 0 && nextIndex >= updatedCards.length);

      return {
        ...state,
        cards: updatedCards,
        currentIndex: nextIndex,
        isFlipped: false,
        isComplete,
      };
    }
    case "APPEND_CARDS": {
      const nextIndex = state.cards.length; // jump to first of new batch
      return {
        ...state,
        cards: [...state.cards, ...action.cards],
        currentIndex: nextIndex,
        isFlipped: false,
        isComplete: false,
      };
    }
    case "MERGE_EXTERNAL_CARDS": {
      const existingIds = new Set(state.cards.map((c) => c.id));
      const newCards = action.cards.filter((c) => !existingIds.has(c.id));
      if (newCards.length === 0) return state;
      const merged = [...state.cards, ...newCards];
      return {
        ...state,
        cards: merged,
        isComplete: false,
      };
    }
    case "RATE_CARD_SUCCESS": {
      const nextIndex = state.currentIndex + 1;
      const isComplete = nextIndex >= state.cards.length;

      const rating = action.rating;
      const isNew = action.isNewCard;

      const newStats = {
        ...state.stats,
        studied: state.stats.studied + 1,
        again: state.stats.again + (rating === "again" ? 1 : 0),
        hard: state.stats.hard + (rating === "hard" ? 1 : 0),
        good: state.stats.good + (rating === "good" ? 1 : 0),
        easy: state.stats.easy + (rating === "easy" ? 1 : 0),
        newSeen: state.stats.newSeen + (isNew ? 1 : 0),
      };

      return {
        ...state,
        currentIndex: isComplete ? state.currentIndex : nextIndex,
        isFlipped: false,
        isComplete,
        stats: newStats,
        undoStack: [...state.undoStack, action.undoEntry],
      };
    }
    case "UNDO_LAST_REVIEW": {
      if (state.undoStack.length === 0) return state;
      const lastEntry = state.undoStack[state.undoStack.length - 1];
      const nextStack = state.undoStack.slice(0, -1);

      const restoredCards = [...state.cards];
      const targetIdx = Math.min(lastEntry.previousIndex, restoredCards.length - 1);
      if (targetIdx >= 0 && restoredCards[targetIdx]?.id === lastEntry.cardSnapshot.id) {
        restoredCards[targetIdx] = lastEntry.cardSnapshot;
      } else {
        const foundIdx = restoredCards.findIndex((c) => c.id === lastEntry.cardSnapshot.id);
        if (foundIdx >= 0) {
          restoredCards[foundIdx] = lastEntry.cardSnapshot;
        }
      }

      const resolvedIdx = Math.max(
        0,
        restoredCards.findIndex((c) => c.id === lastEntry.cardSnapshot.id)
      );

      return {
        ...state,
        cards: restoredCards,
        currentIndex: resolvedIdx,
        isFlipped: false,
        isComplete: false,
        stats: lastEntry.previousStats,
        undoStack: nextStack,
      };
    }
    case "COMPLETE_SESSION":
      return { ...state, isComplete: true };
    default:
      return state;
  }
}

export function StudySessionClient({
  initialCards,
  sessionId,
  deckId,
  deckName,
  deckSettings,
  showConfidenceBar,
  autoplayAudioFront = false,
  autoplayAudioBack = false,
  isCourse = false,
  courseBackUrl,
  companionConfigs = [],
  serverOfflineNotices = [],
}: StudySessionClientProps) {
  const router = useRouter();
  const [loadingCompanion, setLoadingCompanion] = useState(
    companionConfigs.length > 0 && initialCards.length === 0
  );
  const [offlineNotices, setOfflineNotices] = useState<OfflineSlotNotice[]>(serverOfflineNotices);

  const [state, dispatch] = useReducer(sessionReducer, {
    cards: initialCards,
    currentIndex: 0,
    isFlipped: false,
    isSubmitting: false,
    isComplete: initialCards.length === 0 && companionConfigs.length === 0,
    stats: { studied: 0, again: 0, hard: 0, good: 0, easy: 0, newSeen: 0 },
    undoStack: [],
  });

  // Merge Local Companion due cards from the browser on mount
  useEffect(() => {
    if (companionConfigs.length === 0) return;

    let cancelled = false;
    async function loadCompanionDueCards() {
      const fetchedDue: StudyCard[] = [];
      const clientOffline: OfflineSlotNotice[] = [];
      const nowMs = Date.now();

      for (const cfg of companionConfigs) {
        const res = await fetchLocalCompanionDeckCards(cfg, deckId);
        if (res.offline) {
          clientOffline.push({
            slotId: cfg.slotId,
            label: cfg.label || "Local DB",
            provider: "local-companion",
            reason: res.error,
          });
        } else {
          fetchedDue.push(...res.cards.filter((c) => isCardDueNow(c, nowMs)));
        }
      }

      if (cancelled) return;
      setOfflineNotices([...serverOfflineNotices, ...clientOffline]);
      if (fetchedDue.length > 0) {
        dispatch({ type: "MERGE_EXTERNAL_CARDS", cards: fetchedDue });
      }
      setLoadingCompanion(false);
    }

    loadCompanionDueCards();
    return () => {
      cancelled = true;
    };
  }, [companionConfigs, deckId, serverOfflineNotices]);

  const currentCard = state.cards[state.currentIndex];

  // Dialog and dropdown states
  const [editOpen, setEditOpen] = useState(false);
  const [editFront, setEditFront] = useState("");
  const [editBack, setEditBack] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editRichFields, setEditRichFields] = useState<CardRichFieldsValue>({
    ...EMPTY_RICH_FIELDS,
  });
  const [confirmSuspendOpen, setConfirmSuspendOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isActionPending, setIsActionPending] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const [headerSlotEl, setHeaderSlotEl] = useState<HTMLElement | null>(null);

  const isAnyModalOpen = editOpen || confirmSuspendOpen || confirmDeleteOpen;

  // Locate top header portal slot only after mount for 100% SSR/hydration safety
  useEffect(() => {
    setHeaderSlotEl(document.getElementById("flashtar-header-slot"));
  }, []);

  const [deletedAudioIds, setDeletedAudioIds] = useState<string[]>([]);
  const frontEditorRef = useRef<Editor | null>(null);
  const backEditorRef = useRef<Editor | null>(null);

  const handleDeleteAudio = useCallback((audioId: string) => {
    setDeletedAudioIds((prev) => [...prev, audioId]);
  }, []);

  const handleUpdateAudio = useCallback((audioRef: CardAudio) => {
    if (currentCard) {
      const currentAudios = currentCard.audios || [];
      const exists = currentAudios.some(
        (a) =>
          a.side === audioRef.side &&
          a.audio_files?.file_id === audioRef.audio_files?.file_id
      );
      if (!exists) {
        currentCard.audios = [...currentAudios, audioRef];
      }
    }
  }, [currentCard]);

  const handleAudioPick = async (side: "front" | "back", editorInstance: Editor) => {
    if (!currentCard) return;
    try {
      const file = await pickAudioFileFromDevice();
      if (!file) return;

      const companionCfg = getCompanionForCard(currentCard);
      let uploadedUrl: string | undefined;

      if (companionCfg) {
        const localRes = await uploadLocalCompanionMedia(companionCfg, file, file.name);
        if (localRes.error || !localRes.url) {
          toast.error(localRes.error ?? "Failed to upload audio.");
          return;
        }
        uploadedUrl = localRes.url;
      } else {
        const uploadRes = await uploadMediaFileToActiveSlot(file);
        if (uploadRes.error || !uploadRes.url) {
          toast.error(uploadRes.error ?? "Failed to upload audio.");
          return;
        }
        uploadedUrl = uploadRes.url;
      }

      if (!currentCard.source_flashcard_id) {
        setEditRichFields((prev) => ({ ...prev, audio_url: uploadedUrl! }));
        toast.success("Audio uploaded and attached to card audio field.");
        return;
      }

      const audioHash = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await registerCardAudioUrlAction({
        flashcardId: currentCard.source_flashcard_id,
        side,
        audioUrl: uploadedUrl,
        audioHash,
        filename: file.name,
        fileSize: file.size,
      });

      if ("error" in res && res.error) {
        toast.error(res.error);
      } else if (res.audioRef) {
        handleUpdateAudio(res.audioRef);
        editorInstance
          .chain()
          .focus()
          .insertContentAt(editorInstance.state.doc.content.size, {
            type: "audio",
            attrs: {
              audioId: res.audioRef.id,
            },
          })
          .run();
        toast.success("Audio file uploaded!");
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      toast.error(errMsg || "Failed to upload audio");
    }
  };

  const cardStartRef = useRef<number>(Date.now());
  const sessionStartRef = useRef<number>(Date.now());

  const progress = state.cards.length > 0
    ? Math.round((state.currentIndex / state.cards.length) * 100)
    : 100;

  // Initialize edit form values when currentCard changes or edit opens
  useEffect(() => {
    if (currentCard) {
      setEditFront(currentCard.front);
      setEditBack(currentCard.back);
      setEditTags(currentCard.tags?.join(", ") ?? "");
      setEditRichFields(cardToRichFieldsValue(currentCard));
    }
  }, [currentCard, editOpen]);

  const getCompanionForCard = useCallback(
    (card: StudyCard): LocalCompanionClientConfig | null => {
      if (!card.sourceSlotId || card.sourceSlotId === "default-supabase") return null;
      return companionConfigs.find((c) => c.slotId === card.sourceSlotId) ?? null;
    },
    [companionConfigs]
  );

  const handleUndo = useCallback(async () => {
    if (state.isSubmitting || isUndoing) return;

    // 1. On the Back of a card: simply flip back to the Front (no DB changes)
    if (!state.isComplete && state.isFlipped) {
      dispatch({ type: "SET_FLIPPED", isFlipped: false });
      return;
    }

    // 2. On the Front or Session Completion Screen: pop only from THIS session's undo stack
    if (state.undoStack.length === 0) return;

    const lastEntry = state.undoStack[state.undoStack.length - 1];
    const snap = lastEntry.cardSnapshot;

    const previousSrs = {
      state: snap.state,
      due_at: snap.due_at,
      last_reviewed_at: snap.last_reviewed_at,
      ease_factor: snap.ease_factor,
      interval_days: snap.interval_days,
      repetitions: snap.repetitions,
      lapse_count: snap.lapse_count,
      learning_step_index: snap.learning_step_index,
    };

    setIsUndoing(true);
    try {
      const companionCfg = getCompanionForCard(snap);
      const isExternalPersonalSlot =
        snap.sourceSlotId &&
        snap.sourceSlotId !== "default-supabase" &&
        !companionCfg;

      if (companionCfg) {
        const res = await patchLocalCompanionCard(companionCfg, snap.id, previousSrs);
        if (res.error) {
          toast.error(`Undo failed: ${res.error}`);
          return;
        }
      } else if (isExternalPersonalSlot) {
        const res = await patchPersonalSlotCardAction({
          slotId: snap.sourceSlotId as CustomStorageSlotId,
          cardId: snap.id,
          patch: previousSrs,
        });
        if (res.error) {
          toast.error(`Undo failed: ${res.error}`);
          return;
        }
      } else {
        const res = await undoReviewAction({
          sessionId,
          deckId,
          cardId: snap.id,
          reviewLogId: lastEntry.reviewLogId,
          rating: lastEntry.rating,
          isNewCard: lastEntry.isNewCard,
          durationMs: lastEntry.durationMs,
          statDate: lastEntry.statDate,
          previousSrs,
          previousStats: lastEntry.previousStats,
        });
        if ("error" in res && res.error) {
          toast.error(formatError(res.error));
          return;
        }
      }

      dispatch({ type: "UNDO_LAST_REVIEW" });
      cardStartRef.current = Date.now();
      toast.info("Undid last review");
    } catch {
      toast.error("Failed to undo last review");
    } finally {
      setIsUndoing(false);
    }
  }, [
    state.isSubmitting,
    state.isComplete,
    state.isFlipped,
    state.undoStack,
    isUndoing,
    getCompanionForCard,
    sessionId,
    deckId,
  ]);

  // Keyboard shortcuts (ignored whenever a modal or text input is active)
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (isAnyModalOpen) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable
        ) {
          return;
        }
      }

      // Ctrl+Z / Cmd+Z undo (works on Back, Front, and Session Completion Screen)
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "z"
      ) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (state.isComplete) return;

      if (!state.isFlipped) {
        if (e.code === "Space" || e.code === "Enter") {
          e.preventDefault();
          dispatch({ type: "SET_FLIPPED", isFlipped: true });
        }
        return;
      }

      if (e.key === "1") handleRate(0);
      if (e.key === "2") handleRate(30);
      if (e.key === "3") handleRate(60);
      if (e.key === "4") handleRate(90);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.isFlipped, state.isComplete, state.currentIndex, state.cards.length, isAnyModalOpen, handleUndo]);

  const handleFlip = useCallback(() => {
    dispatch({ type: "SET_FLIPPED", isFlipped: true });
  }, []);

  const handleRate = useCallback(async (confidencePct: number) => {
    if (!currentCard || state.isSubmitting) return;
    dispatch({ type: "SET_SUBMITTING", isSubmitting: true });

    const durationMs = Date.now() - cardStartRef.current;
    const cardSnapshot: StudyCard = { ...currentCard };
    const previousIndex = state.currentIndex;
    const previousStats: SessionStats = { ...state.stats };
    const isNewCard = currentCard.state === "new";

    try {
      const companionCfg = getCompanionForCard(currentCard);
      const isExternalPersonalSlot =
        currentCard.sourceSlotId &&
        currentCard.sourceSlotId !== "default-supabase" &&
        !companionCfg;

      if (companionCfg) {
        // Compute SM-2 locally and write back to Local Companion Server via PATCH /cards/{card_id}
        const rating = confidenceToRating(confidencePct);
        const effectiveSettings = deckSettings ?? DEFAULT_FALLBACK_SETTINGS;
        const scheduled = scheduleCard(currentCard, rating, effectiveSettings);

        const patchRes = await patchLocalCompanionCard(companionCfg, currentCard.id, {
          state: scheduled.state,
          due_at: scheduled.due_at.toISOString(),
          last_reviewed_at: new Date().toISOString(),
          ease_factor: scheduled.ease_factor,
          interval_days: scheduled.interval_days,
          repetitions: scheduled.repetitions,
          lapse_count: scheduled.lapse_count,
          learning_step_index: scheduled.learning_step_index,
        });

        if (patchRes.error) {
          toast.error(patchRes.error);
          dispatch({ type: "SET_SUBMITTING", isSubmitting: false });
          return;
        }

        dispatch({
          type: "RATE_CARD_SUCCESS",
          rating,
          isNewCard,
          undoEntry: {
            cardSnapshot,
            previousIndex,
            previousStats,
            rating,
            isNewCard,
            durationMs,
          },
        });
        cardStartRef.current = Date.now();
        return;
      }

      if (isExternalPersonalSlot) {
        const res = await submitPersonalSlotReviewAction({
          slotId: currentCard.sourceSlotId as CustomStorageSlotId,
          card: currentCard,
          deckId,
          confidencePct,
        });

        if (res.error) {
          toast.error(res.error);
          dispatch({ type: "SET_SUBMITTING", isSubmitting: false });
          return;
        }

        const rating: ConfidenceRating = res.data?.rating ?? "good";
        dispatch({
          type: "RATE_CARD_SUCCESS",
          rating,
          isNewCard,
          undoEntry: {
            cardSnapshot,
            previousIndex,
            previousStats,
            rating,
            isNewCard,
            durationMs,
          },
        });
        cardStartRef.current = Date.now();
        return;
      }

      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const result = await submitReview({
        sessionId,
        cardId: currentCard.id,
        confidencePct,
        durationMs,
        timezone,
      });

      if ("error" in result && result.error) {
        toast.error(formatError(result.error));
        dispatch({ type: "SET_SUBMITTING", isSubmitting: false });
        return;
      }

      const rating: ConfidenceRating = result.data?.rating ?? "good";
      dispatch({
        type: "RATE_CARD_SUCCESS",
        rating,
        isNewCard,
        undoEntry: {
          cardSnapshot,
          previousIndex,
          previousStats,
          rating,
          isNewCard,
          durationMs,
          reviewLogId: result.data?.reviewLogId ?? null,
          statDate: result.data?.statDate,
        },
      });
      cardStartRef.current = Date.now();
    } catch {
      toast.error("Save failed");
    } finally {
      dispatch({ type: "SET_SUBMITTING", isSubmitting: false });
    }
  }, [currentCard, state.isSubmitting, state.currentIndex, state.stats, sessionId, getCompanionForCard, deckSettings, deckId]);

  const handleToggleFlag = useCallback(
    async (card: StudyCard, newValue: boolean) => {
      const companionCfg = getCompanionForCard(card);
      if (companionCfg) {
        await patchLocalCompanionCard(companionCfg, card.id, { is_flagged: newValue });
        return;
      }
      if (card.sourceSlotId && card.sourceSlotId !== "default-supabase") {
        await patchPersonalSlotCardAction({
          slotId: card.sourceSlotId as CustomStorageSlotId,
          cardId: card.id,
          patch: { is_flagged: newValue },
        });
        return;
      }
      await updateStudyCard(card.id, { is_flagged: newValue });
    },
    [getCompanionForCard]
  );

  // Session options triggers
  const handleEditCard = async () => {
    if (!currentCard || isActionPending) return;
    setIsActionPending(true);
    try {
      const companionCfg = getCompanionForCard(currentCard);
      const parsedTags = editTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const richPatch = buildRichFieldsPatch(editRichFields, {
        initialBack: currentCard.back,
        initialDefinition: currentCard.definition,
        nextBack: editBack,
        companionBaseUrl: companionCfg?.baseUrl ?? null,
      });

      if (companionCfg) {
        const res = await patchLocalCompanionCard(companionCfg, currentCard.id, {
          front: editFront,
          back: editBack,
          tags: parsedTags,
          ...richPatch,
        });
        if (res.error) {
          toast.error(res.error);
        } else {
          dispatch({
            type: "EDIT_CARD",
            cardId: currentCard.id,
            front: res.card?.front ?? editFront,
            back: res.card?.back ?? editBack,
            tags: res.card?.tags ?? parsedTags,
            sentence: res.card?.sentence ?? richPatch.sentence,
            reading: res.card?.reading ?? richPatch.reading,
            definition: res.card?.definition ?? richPatch.definition,
            audio_url: res.card?.audio_url ?? richPatch.audio_url,
            image_url: res.card?.image_url ?? richPatch.image_url,
            video_clip_url: res.card?.video_clip_url ?? richPatch.video_clip_url,
          });
          toast.success("Card updated successfully.");
          setEditOpen(false);
        }
        return;
      }

      if (currentCard.sourceSlotId && currentCard.sourceSlotId !== "default-supabase") {
        const res = await patchPersonalSlotCardAction({
          slotId: currentCard.sourceSlotId as CustomStorageSlotId,
          cardId: currentCard.id,
          patch: { front: editFront, back: editBack, tags: parsedTags, ...richPatch },
        });
        if (res.error) {
          toast.error(res.error);
        } else {
          dispatch({
            type: "EDIT_CARD",
            cardId: currentCard.id,
            front: editFront,
            back: editBack,
            tags: parsedTags,
            ...richPatch,
          });
          toast.success("Card updated successfully.");
          setEditOpen(false);
        }
        return;
      }

      const res = await updateStudyCard(currentCard.id, {
        front: editFront,
        back: editBack,
        tags: parsedTags,
        ...richPatch,
      }, deletedAudioIds);
      if ("error" in res && res.error) {
        toast.error(res.error);
      } else {
        dispatch({
          type: "EDIT_CARD",
          cardId: currentCard.id,
          front: editFront,
          back: editBack,
          tags: parsedTags,
          ...richPatch,
          audios: res.data?.audios,
        });
        toast.success("Card updated successfully.");
        setDeletedAudioIds([]);
        setEditOpen(false);
      }
    } catch {
      toast.error("Save failed");
    } finally {
      setIsActionPending(false);
    }
  };

  const handleSuspendCard = async () => {
    if (!currentCard || isActionPending) return;
    setIsActionPending(true);
    try {
      const companionCfg = getCompanionForCard(currentCard);
      if (companionCfg) {
        const res = await patchLocalCompanionCard(companionCfg, currentCard.id, {
          state: "suspended",
        });
        if (res.error) {
          toast.error(res.error);
        } else {
          dispatch({ type: "REMOVE_CARD", cardId: currentCard.id });
          toast.success("Card suspended and removed from session.");
          setConfirmSuspendOpen(false);
          cardStartRef.current = Date.now();
        }
        return;
      }

      if (currentCard.sourceSlotId && currentCard.sourceSlotId !== "default-supabase") {
        const res = await patchPersonalSlotCardAction({
          slotId: currentCard.sourceSlotId as CustomStorageSlotId,
          cardId: currentCard.id,
          patch: { state: "suspended" },
        });
        if (res.error) {
          toast.error(res.error);
        } else {
          dispatch({ type: "REMOVE_CARD", cardId: currentCard.id });
          toast.success("Card suspended and removed from session.");
          setConfirmSuspendOpen(false);
          cardStartRef.current = Date.now();
        }
        return;
      }

      const res = await suspendStudyCard(currentCard.id);
      if ("error" in res && res.error) {
        toast.error(res.error);
      } else {
        dispatch({ type: "REMOVE_CARD", cardId: currentCard.id });
        toast.success("Card suspended and removed from session.");
        setConfirmSuspendOpen(false);
        cardStartRef.current = Date.now();
      }
    } catch {
      toast.error("Save failed");
    } finally {
      setIsActionPending(false);
    }
  };

  const handleDeleteCard = async () => {
    if (!currentCard || isActionPending) return;
    setIsActionPending(true);
    try {
      const companionCfg = getCompanionForCard(currentCard);
      if (companionCfg) {
        const res = await deleteLocalCompanionCard(companionCfg, currentCard.id);
        if (res.error) {
          toast.error(res.error);
        } else {
          dispatch({ type: "REMOVE_CARD", cardId: currentCard.id });
          toast.success("Card deleted and removed from session.");
          setConfirmDeleteOpen(false);
          cardStartRef.current = Date.now();
        }
        return;
      }

      if (currentCard.sourceSlotId && currentCard.sourceSlotId !== "default-supabase") {
        const res = await deletePersonalSlotCardAction({
          slotId: currentCard.sourceSlotId as CustomStorageSlotId,
          cardId: currentCard.id,
        });
        if (res.error) {
          toast.error(res.error);
        } else {
          dispatch({ type: "REMOVE_CARD", cardId: currentCard.id });
          toast.success("Card deleted and removed from session.");
          setConfirmDeleteOpen(false);
          cardStartRef.current = Date.now();
        }
        return;
      }

      const res = await deleteStudyCard(currentCard.id, deckId);
      if ("error" in res && res.error) {
        toast.error(res.error);
      } else {
        dispatch({ type: "REMOVE_CARD", cardId: currentCard.id });
        toast.success("Card deleted and removed from session.");
        setConfirmDeleteOpen(false);
        cardStartRef.current = Date.now();
      }
    } catch {
      toast.error("Save failed");
    } finally {
      setIsActionPending(false);
    }
  };

  async function handleFinish() {
    const durationMs = Date.now() - sessionStartRef.current;
    await endStudySession(sessionId, {
      cardsStudied: state.stats.studied,
      cardsAgain: state.stats.again,
      cardsHard: state.stats.hard,
      cardsGood: state.stats.good,
      cardsEasy: state.stats.easy,
      newCardsSeen: state.stats.newSeen,
      durationMs,
    });
    // For course sessions, return to the category page instead of the self-study deck editor
    router.push(isCourse && courseBackUrl ? courseBackUrl : `/study/${deckId}`);
    router.refresh();
  }

  async function handleStudyMore() {
    const result = await addMoreNewCards(deckId);
    if ("error" in result && result.error) {
      toast.error(formatError(result.error));
      return;
    }
    if (!result.cards.length) {
      toast.info("No more new cards available");
      return;
    }
    dispatch({ type: "APPEND_CARDS", cards: result.cards });
    cardStartRef.current = Date.now();
  }

  if (loadingCompanion) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Checking connected databases...
        </div>
      </div>
    );
  }

  if (state.cards.length === 0 && state.stats.studied === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        {offlineNotices.length > 0 && <OfflineSlotBanner notices={offlineNotices} />}
        <Card className="max-w-sm w-full">
          <CardContent className="py-12 text-center space-y-4">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/10">
              <BookOpen className="h-7 w-7 text-primary" />
            </div>
            <div>
              <p className="font-semibold text-lg">All caught up!</p>
              <p className="text-sm text-muted-foreground mt-1">
                No cards are due in {deckName} right now.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href={`/study/${deckId}`}>Back to Deck</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (state.isComplete) {
    return (
      <SessionCompletionScreen
        stats={state.stats}
        durationMs={Date.now() - sessionStartRef.current}
        onFinish={handleFinish}
        onStudyMore={handleStudyMore}
        deckId={deckId}
      />
    );
  }

  if (!currentCard) return null;

  const sessionTopBar = (
    <div className="pointer-events-auto flex items-center justify-center gap-3 w-full max-w-xl">
      <Button
        variant="ghost"
        size="sm"
        className="h-8 px-2 text-muted-foreground hover:text-foreground shrink-0"
        onClick={handleFinish}
      >
        <ArrowLeft className="h-4 w-4 mr-1.5" />
        <span className="truncate max-w-[120px] sm:max-w-[180px]">{deckName}</span>
      </Button>
      <div className="flex-1 min-w-[80px] max-w-sm">
        <Progress value={progress} className="h-2" />
      </div>
      <span className="text-xs sm:text-sm text-muted-foreground tabular-nums shrink-0">
        {state.currentIndex + 1}/{state.cards.length}
      </span>
      {state.isFlipped && !isCourse && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground shrink-0">
              <MoreVertical className="h-4.5 w-4.5" />
              <span className="sr-only">Card options</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setEditOpen(true)}>
              <Edit className="h-4 w-4 mr-2" />
              Edit Card
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setConfirmSuspendOpen(true)} className="text-orange-600 dark:text-orange-400">
              <Pause className="h-4 w-4 mr-2" />
              Suspend Card
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setConfirmDeleteOpen(true)} className="text-red-600 dark:text-red-400">
              <Trash2 className="h-4 w-4 mr-2" />
              Delete Card
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );

  const ratingControlsNode = (
    <RatingControlsWithIdleHint>
      {showConfidenceBar ? (
        <ConfidenceBar
          onRate={handleRate}
          disabled={state.isSubmitting}
          compact
        />
      ) : (
        <ClassicButtons
          onRate={handleRate}
          disabled={state.isSubmitting}
          compact
        />
      )}
    </RatingControlsWithIdleHint>
  );

  return (
    <div className="flex flex-col w-full h-[calc(100vh-6.5rem)] min-h-[480px] space-y-3">
      {/* Portal session progress bar into the top header bar after mount */}
      {headerSlotEl ? createPortal(sessionTopBar, headerSlotEl) : (
        <div className="flex items-center justify-center">{sessionTopBar}</div>
      )}

      {offlineNotices.length > 0 && (
        <div className="flex justify-center shrink-0">
          <OfflineSlotBanner notices={offlineNotices} />
        </div>
      )}

      {/* Full-viewport expanded card display */}
      <div className="flex-1 min-h-0 flex flex-col">
        <StudyCardDisplay
          key={currentCard.id}
          card={currentCard}
          onToggleFlag={handleToggleFlag}
          isFlipped={state.isFlipped}
          onFlip={handleFlip}
          autoplayAudioFront={autoplayAudioFront}
          autoplayAudioBack={autoplayAudioBack}
          isCourse={isCourse}
          backFooterCenter={ratingControlsNode}
          disableMediaShortcuts={isAnyModalOpen}
        />
      </div>

      {/* Edit Flashcard Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          className="max-h-[85vh] overflow-hidden md:max-w-2xl w-full flex flex-col"
        >
          <DialogHeader className="shrink-0">
            <DialogTitle>Edit Flashcard</DialogTitle>
            <DialogDescription>
              Modify the content, tags, and immersion media of this card.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto pr-1 scrollbar-thin">
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="front">Front text</Label>
                <RichTextEditor
                  content={editFront}
                  onChange={setEditFront}
                  placeholder="Front content..."
                  audios={currentCard?.audios}
                  onAudioClick={(editor) => handleAudioPick("front", editor)}
                  onMoveSide={(audioId, deleteNode) => {
                    deleteNode();
                    if (backEditorRef.current) {
                      backEditorRef.current.chain().focus().insertContentAt(backEditorRef.current.state.doc.content.size, {
                        type: "audio",
                        attrs: { audioId }
                      }).run();
                    }
                  }}
                  onDelete={handleDeleteAudio}
                  editorRef={frontEditorRef}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="back">Back text</Label>
                <RichTextEditor
                  content={editBack}
                  onChange={setEditBack}
                  placeholder="Back content..."
                  audios={currentCard?.audios}
                  onAudioClick={(editor) => handleAudioPick("back", editor)}
                  onMoveSide={(audioId, deleteNode) => {
                    deleteNode();
                    if (frontEditorRef.current) {
                      frontEditorRef.current.chain().focus().insertContentAt(frontEditorRef.current.state.doc.content.size, {
                        type: "audio",
                        attrs: { audioId }
                      }).run();
                    }
                  }}
                  onDelete={handleDeleteAudio}
                  editorRef={backEditorRef}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="session-edit-tags">Tags (comma-separated)</Label>
                <Input
                  id="session-edit-tags"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  placeholder="tag1, tag2..."
                />
              </div>
              <CardRichFieldsEditor
                cardKey={currentCard.id}
                value={editRichFields}
                onChange={setEditRichFields}
                companionConfig={getCompanionForCard(currentCard)}
                disabled={isActionPending}
              />
            </div>
          </div>
          <DialogFooter className="shrink-0 border-t border-border/60 pt-3">
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={isActionPending}>
              Cancel
            </Button>
            <Button onClick={handleEditCard} disabled={isActionPending || !editFront.trim()}>
              {isActionPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suspend Card Confirm Dialog */}
      <Dialog open={confirmSuspendOpen} onOpenChange={setConfirmSuspendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend Card</DialogTitle>
            <DialogDescription>
              Are you sure you want to suspend 1 selected card? They will be excluded from all study sessions.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmSuspendOpen(false)} disabled={isActionPending}>
              Cancel
            </Button>
            <Button onClick={handleSuspendCard} disabled={isActionPending}>
              {isActionPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Suspend Card
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Card Confirm Dialog */}
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Card</DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete 1 selected card? This action is irreversible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDeleteOpen(false)} disabled={isActionPending}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteCard} disabled={isActionPending}>
              {isActionPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Floating keyboard hint shown only after 700ms idle hover over rating controls
function RatingControlsWithIdleHint({ children }: { children: React.ReactNode }) {
  const [showHint, setShowHint] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleHint = useCallback(() => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      setShowHint(true);
    }, 700);
  }, [clearTimer]);

  const hideHint = useCallback(() => {
    clearTimer();
    setShowHint(false);
  }, [clearTimer]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  return (
    <div
      className="relative w-full"
      onMouseEnter={scheduleHint}
      onMouseMove={() => {
        if (!showHint) scheduleHint();
      }}
      onMouseLeave={hideHint}
      onPointerDown={hideHint}
    >
      {showHint && (
        <div
          role="tooltip"
          className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 z-40 whitespace-nowrap rounded-lg border border-zinc-700/90 bg-zinc-950/95 px-3 py-1.5 text-[11px] text-zinc-200 shadow-lg backdrop-blur-sm animate-in fade-in duration-150"
        >
          Keyboard: <kbd className="font-mono bg-zinc-800 px-1 py-0.5 rounded text-zinc-100">Space</kbd> to flip ·{" "}
          <kbd className="font-mono bg-zinc-800 px-1 py-0.5 rounded text-zinc-100">1</kbd>{" "}
          <kbd className="font-mono bg-zinc-800 px-1 py-0.5 rounded text-zinc-100">2</kbd>{" "}
          <kbd className="font-mono bg-zinc-800 px-1 py-0.5 rounded text-zinc-100">3</kbd>{" "}
          <kbd className="font-mono bg-zinc-800 px-1 py-0.5 rounded text-zinc-100">4</kbd> to rate
        </div>
      )}
      {children}
    </div>
  );
}

// Classic 4-button fallback (when show_confidence_bar = false)
function ClassicButtons({
  onRate,
  disabled,
  compact = false,
}: {
  onRate: (pct: number) => void;
  disabled: boolean;
  compact?: boolean;
}) {
  const buttons = [
    { key: "again", label: "Again", pct: 10, className: "border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950" },
    { key: "hard",  label: "Hard",  pct: 35, className: "border-orange-200 text-orange-600 hover:bg-orange-50 dark:border-orange-900 dark:text-orange-400 dark:hover:bg-orange-950" },
    { key: "good",  label: "Good",  pct: 65, className: "border-green-200 text-green-600 hover:bg-green-50 dark:border-green-900 dark:text-green-400 dark:hover:bg-green-950" },
    { key: "easy",  label: "Easy",  pct: 90, className: "border-blue-200 text-blue-600 hover:bg-blue-50 dark:border-blue-900 dark:text-blue-400 dark:hover:bg-blue-950" },
  ] as const;

  return (
    <div className="grid grid-cols-4 gap-2">
      {buttons.map(({ key, label, pct, className }) => (
        <Button
          key={key}
          variant="outline"
          disabled={disabled}
          onClick={() => onRate(pct)}
          className={`${compact ? "h-9 text-xs sm:text-sm" : "h-12 text-sm"} font-medium ${className}`}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}
