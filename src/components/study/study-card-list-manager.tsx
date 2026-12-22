"use client";

import React, { useState, useEffect, useTransition, useCallback, useRef } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Search, ChevronLeft, ChevronRight, Trash2, ShieldAlert, Loader2, Ban, Play, Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { StudyCardListItem } from "./study-card-list-item";
import { OfflineSlotBanner } from "@/components/study/offline-slot-banner";
import { bulkDeleteStudyCards, bulkSuspendStudyCards, bulkUnsuspendStudyCards, bulkUpdateStudyCards } from "@/actions/imports";
import { registerCardAudioUrlAction } from "@/actions/audio";
import {
  deletePersonalSlotCardAction,
  patchPersonalSlotCardAction,
} from "@/actions/storage-slots";
import {
  deleteLocalCompanionCard,
  fetchLocalCompanionDeckCards,
  patchLocalCompanionCard,
  uploadLocalCompanionMedia,
} from "@/lib/storage/providers/local-companion";
import {
  pickAudioFileFromDevice,
  uploadMediaFileToActiveSlot,
} from "@/lib/storage/upload-media-client";
import { COMPANION_CARDS_CHANGED_EVENT } from "@/lib/storage/import-cards-client";
import {
  CardRichFieldsEditor,
  EMPTY_RICH_FIELDS,
  buildRichFieldsPatch,
  cardToRichFieldsValue,
  type CardRichFieldsValue,
} from "@/components/study/card-rich-fields-editor";
import { RichTextEditor } from "@/components/flashcards/rich-text-editor";
import type { StudyCard, CardAudio, CustomStorageSlotId } from "@/types";
import type { LocalCompanionClientConfig, OfflineSlotNotice } from "@/lib/storage/types";
import type { Editor } from "@tiptap/react";

interface StudyCardListManagerProps {
  initialCards: StudyCard[];
  totalCount: number;
  useKeyset: boolean;
  nextCursor: string | null;
  prevCursor: string | null;
  deckId: string;
  companionConfigs?: LocalCompanionClientConfig[];
  serverOfflineNotices?: OfflineSlotNotice[];
}

export function StudyCardListManager({
  initialCards,
  totalCount,
  useKeyset,
  nextCursor,
  prevCursor,
  deckId,
  companionConfigs = [],
  serverOfflineNotices = [],
}: StudyCardListManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsRef = React.useRef(searchParams);
  searchParamsRef.current = searchParams;

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const [companionCards, setCompanionCards] = useState<StudyCard[]>([]);
  const [offlineNotices, setOfflineNotices] = useState<OfflineSlotNotice[]>(serverOfflineNotices);

  // Fetch Local Companion cards for this deck in the browser (and re-fetch when new cards are imported)
  useEffect(() => {
    if (companionConfigs.length === 0) return;

    let cancelled = false;
    async function loadCompanion() {
      const fetched: StudyCard[] = [];
      const clientOffline: OfflineSlotNotice[] = [];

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
          fetched.push(...res.cards);
        }
      }

      if (cancelled) return;
      setOfflineNotices([...serverOfflineNotices, ...clientOffline]);
      setCompanionCards(fetched);
    }

    loadCompanion();

    const handleChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ deckId?: string }>).detail;
      if (!detail?.deckId || detail.deckId === deckId) {
        loadCompanion();
      }
    };
    window.addEventListener(COMPANION_CARDS_CHANGED_EVENT, handleChanged);

    return () => {
      cancelled = true;
      window.removeEventListener(COMPANION_CARDS_CHANGED_EVENT, handleChanged);
    };
  }, [companionConfigs, deckId, serverOfflineNotices]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();

  // Search input local state
  const [searchVal, setSearchVal] = useState(searchParams.get("search") ?? "");

  // Modal states
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmSuspendOpen, setConfirmSuspendOpen] = useState(false);
  const [confirmUnsuspendOpen, setConfirmUnsuspendOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  // Edit fields state
  const [editFront, setEditFront] = useState("");
  const [editBack, setEditBack] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editRichFields, setEditRichFields] = useState<CardRichFieldsValue>({
    ...EMPTY_RICH_FIELDS,
  });
  const [bulkAddTags, setBulkAddTags] = useState("");
  const [bulkRemoveTags, setBulkRemoveTags] = useState("");
  const [bulkFlagAction, setBulkFlagAction] = useState<"no_change" | "flag" | "unflag">("no_change");

  const [deletedAudioIds, setDeletedAudioIds] = useState<string[]>([]);
  const [editingCard, setEditingCard] = useState<StudyCard | null>(null);

  const frontEditorRef = useRef<Editor | null>(null);
  const backEditorRef = useRef<Editor | null>(null);
  const lastFocusedCardId = useRef<string | null>(null);

  const handleDeleteAudio = useCallback((audioId: string) => {
    setDeletedAudioIds((prev) => [...prev, audioId]);
  }, []);

  const handleUpdateAudio = useCallback((id: string, audioRef: CardAudio) => {
    setEditingCard((prev) => {
      if (!prev) return null;
      const currentAudios = prev.audios || [];
      const exists = currentAudios.some(
        (a) =>
          a.side === audioRef.side &&
          a.audio_files?.file_id === audioRef.audio_files?.file_id
      );
      if (exists) return prev;
      return { ...prev, audios: [...currentAudios, audioRef] };
    });
  }, []);

  const handleAudioPick = async (side: "front" | "back", editorInstance: Editor) => {
    if (!editingCard) return;
    try {
      const file = await pickAudioFileFromDevice();
      if (!file) return;

      const editingCompanionCfg =
        editingCard.sourceSlotId && editingCard.sourceSlotId !== "default-supabase"
          ? companionConfigs.find((c) => c.slotId === editingCard.sourceSlotId) ?? null
          : null;

      let uploadedUrl: string | undefined;
      if (editingCompanionCfg) {
        const localRes = await uploadLocalCompanionMedia(editingCompanionCfg, file, file.name);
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

      if (!editingCard.source_flashcard_id) {
        setEditRichFields((prev) => ({ ...prev, audio_url: uploadedUrl! }));
        toast.success("Audio uploaded and attached to card audio field.");
        return;
      }

      const audioHash = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await registerCardAudioUrlAction({
        flashcardId: editingCard.source_flashcard_id,
        side,
        audioUrl: uploadedUrl,
        audioHash,
        filename: file.name,
        fileSize: file.size,
      });

      if ("error" in res && res.error) {
        toast.error(res.error);
      } else if (res.audioRef) {
        handleUpdateAudio(editingCard.id, res.audioRef);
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

  const currentPage = Number(searchParams.get("page") ?? "1");
  const currentSort = searchParams.get("sort") ?? "created_desc";
  const currentSuspended = searchParams.get("suspended") ?? "all";

  // Clear selection state on query/sort/page/filter parameters shifts
  useEffect(() => {
    setSelectedIds(new Set());
  }, [searchParams]);

  // Debounced search sync to URL
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams(searchParamsRef.current.toString());
      if (searchVal.trim()) {
        params.set("search", searchVal);
      } else {
        params.delete("search");
      }
      params.delete("page");
      params.delete("cursor");
      params.delete("direction");
      startTransition(() => {
        router.push(`${pathname}?${params.toString()}`);
      });
    }, 400);

    return () => clearTimeout(timer);
  }, [searchVal, pathname, router]);

  // Focus restoration on closing the edit modal
  const [prevEditOpen, setPrevEditOpen] = useState(editOpen);
  useEffect(() => {
    if (prevEditOpen && !editOpen) {
      if (lastFocusedCardId.current) {
        const el = document.getElementById(`card-row-${lastFocusedCardId.current}`);
        if (el) {
          el.focus();
        }
      }
    }
    setPrevEditOpen(editOpen);
  }, [editOpen, prevEditOpen]);

  const stripHtmlForSort = (html: string) =>
    html.replace(/<[^>]*>/g, "").trim().toLowerCase();

  const filteredCompanionCards = companionCards.filter((c) => {
    if (currentSuspended === "suspended_only" && c.state !== "suspended") {
      return false;
    }
    if (searchVal.trim()) {
      const q = searchVal.toLowerCase();
      return (
        c.front.toLowerCase().includes(q) ||
        c.back.toLowerCase().includes(q) ||
        (c.sentence ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const mergedCards = React.useMemo(() => {
    const combined =
      currentPage === 1 ? [...initialCards, ...filteredCompanionCards] : [...initialCards];

    if (currentPage !== 1 || filteredCompanionCards.length === 0) {
      return combined;
    }

    return combined.sort((a, b) => {
      if (currentSort === "created_asc") {
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      if (currentSort === "name_asc") {
        return stripHtmlForSort(a.front).localeCompare(stripHtmlForSort(b.front));
      }
      if (currentSort === "name_desc") {
        return stripHtmlForSort(b.front).localeCompare(stripHtmlForSort(a.front));
      }
      // Default: created_desc (Date Created Newest)
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [initialCards, filteredCompanionCards, currentPage, currentSort]);

  const allPageIds = mergedCards.map((c) => c.id);
  const isAllSelected = allPageIds.length > 0 && allPageIds.every((id) => selectedIds.has(id));

  const handleToggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (isAllSelected) {
        allPageIds.forEach((id) => next.delete(id));
      } else {
        allPageIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleToggleSelectCard = useCallback((cardId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }
      return next;
    });
  }, []);

  const handleDoubleClickCard = useCallback((card: StudyCard) => {
    setEditingCard(card);
    setDeletedAudioIds([]);
    setEditFront(card.front);
    setEditBack(card.back);
    setEditTags(card.tags?.join(", ") ?? "");
    setEditRichFields(cardToRichFieldsValue(card));
    lastFocusedCardId.current = card.id;
    setEditOpen(true);
  }, []);

  const handleSortChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("sort", value);
    params.delete("page");
    params.delete("cursor");
    params.delete("direction");
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const handleSuspendedToggle = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "suspended_only") {
      params.set("suspended", "suspended_only");
    } else {
      params.delete("suspended");
    }
    params.delete("page");
    params.delete("cursor");
    params.delete("direction");
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  // Pagination triggers
  const handlePageNext = () => {
    const params = new URLSearchParams(searchParams.toString());
    if (useKeyset) {
      if (nextCursor) {
        params.set("cursor", nextCursor);
        params.set("direction", "next");
        params.set("page", String(currentPage + 1));
      }
    } else {
      params.set("page", String(currentPage + 1));
    }
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const handlePagePrev = () => {
    const params = new URLSearchParams(searchParams.toString());
    if (useKeyset) {
      if (prevCursor) {
        params.set("cursor", prevCursor);
        params.set("direction", "prev");
        params.set("page", String(currentPage - 1));
      }
    } else {
      params.set("page", String(Math.max(1, currentPage - 1)));
    }
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  // Bulk Operations Handlers
  const executeBulkDelete = async () => {
    setIsMutating(true);
    try {
      const ids = Array.from(selectedIds);
      const mainIds: string[] = [];
      const externalCards: StudyCard[] = [];

      for (const id of ids) {
        const card = mergedCards.find((c) => c.id === id);
        if (card?.sourceSlotId && card.sourceSlotId !== "default-supabase") {
          externalCards.push(card);
        } else {
          mainIds.push(id);
        }
      }

      if (mainIds.length > 0) {
        const res = await bulkDeleteStudyCards(mainIds, deckId);
        if (res.error) {
          toast.error(res.error);
          return;
        }
      }

      for (const extCard of externalCards) {
        const companionCfg = companionConfigs.find((c) => c.slotId === extCard.sourceSlotId);
        if (companionCfg) {
          const res = await deleteLocalCompanionCard(companionCfg, extCard.id);
          if (res.error) {
            toast.error(res.error);
            return;
          }
          setCompanionCards((prev) => prev.filter((c) => c.id !== extCard.id));
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent(COMPANION_CARDS_CHANGED_EVENT, { detail: { deckId } })
            );
          }
        } else {
          const res = await deletePersonalSlotCardAction({
            slotId: extCard.sourceSlotId as CustomStorageSlotId,
            cardId: extCard.id,
          });
          if (res.error) {
            toast.error(res.error);
            return;
          }
        }
      }

      toast.success(`Successfully deleted ${ids.length} ${ids.length === 1 ? "card" : "cards"}.`);
      setSelectedIds(new Set());
      router.refresh();
    } catch {
      toast.error("Save failed");
    } finally {
      setIsMutating(false);
      setConfirmDeleteOpen(false);
    }
  };

  const executeBulkSuspend = async () => {
    setIsMutating(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await bulkSuspendStudyCards(ids, deckId);
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(`Successfully suspended ${ids.length} ${ids.length === 1 ? "card" : "cards"}.`);
        setSelectedIds(new Set());
        router.refresh();
      }
    } catch {
      toast.error("Save failed");
    } finally {
      setIsMutating(false);
      setConfirmSuspendOpen(false);
    }
  };

  const executeBulkUnsuspend = async () => {
    setIsMutating(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await bulkUnsuspendStudyCards(ids, deckId);
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(`Successfully unsuspended ${ids.length} ${ids.length === 1 ? "card" : "cards"}.`);
        setSelectedIds(new Set());
        router.refresh();
      }
    } catch {
      toast.error("Save failed");
    } finally {
      setIsMutating(false);
      setConfirmUnsuspendOpen(false);
    }
  };

  const handleOpenEdit = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 1) {
      const card = mergedCards.find((c) => c.id === ids[0]);
      if (card) {
        setEditingCard(card);
        setDeletedAudioIds([]);
        setEditFront(card.front);
        setEditBack(card.back);
        setEditTags(card.tags?.join(", ") ?? "");
        setEditRichFields(cardToRichFieldsValue(card));
        lastFocusedCardId.current = card.id;
      }
    } else if (ids.length > 1) {
      setBulkAddTags("");
      setBulkRemoveTags("");
      setBulkFlagAction("no_change");
      lastFocusedCardId.current = ids[0];
    }
    setEditOpen(true);
  };

  const executeBulkUpdate = async () => {
    setIsMutating(true);
    try {
      const ids = editingCard ? [editingCard.id] : Array.from(selectedIds);
      const targetCard = editingCard ?? (ids.length === 1 ? mergedCards.find((c) => c.id === ids[0]) : undefined);

      // Route single external card edit to its sourceSlotId
      if (targetCard && targetCard.sourceSlotId && targetCard.sourceSlotId !== "default-supabase") {
        const companionCfg = companionConfigs.find((c) => c.slotId === targetCard.sourceSlotId);
        const parsedTags = editTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        const richPatch = buildRichFieldsPatch(editRichFields, {
          initialBack: targetCard.back,
          initialDefinition: targetCard.definition,
          nextBack: editBack,
          companionBaseUrl: companionCfg?.baseUrl ?? null,
        });

        if (companionCfg) {
          const res = await patchLocalCompanionCard(companionCfg, targetCard.id, {
            front: editFront,
            back: editBack,
            tags: parsedTags,
            ...richPatch,
          });
          if (res.error) {
            toast.error(res.error);
          } else if (res.card) {
            setCompanionCards((prev) =>
              prev.map((c) => (c.id === targetCard.id ? res.card! : c))
            );
            toast.success("Card updated.");
          }
          return;
        }

        const res = await patchPersonalSlotCardAction({
          slotId: targetCard.sourceSlotId as CustomStorageSlotId,
          cardId: targetCard.id,
          patch: { front: editFront, back: editBack, tags: parsedTags, ...richPatch },
        });
        if (res.error) {
          toast.error(res.error);
        } else {
          toast.success("Card updated.");
          router.refresh();
        }
        return;
      }

      let updates: {
        front?: string;
        back?: string;
        addTags?: string[];
        removeTags?: string[];
        isFlagged?: boolean;
        sentence?: string | null;
        reading?: string | null;
        definition?: string | null;
        audio_url?: string | null;
        image_url?: string | null;
        video_clip_url?: string | null;
      } = {};
      if (ids.length === 1) {
        const richPatch = buildRichFieldsPatch(editRichFields, {
          initialBack: targetCard?.back ?? "",
          initialDefinition: targetCard?.definition,
          nextBack: editBack,
        });
        updates = {
          front: editFront,
          back: editBack,
          addTags: editTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          ...richPatch,
        };
      } else {
        updates = {
          addTags: bulkAddTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          removeTags: bulkRemoveTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        };
        if (bulkFlagAction === "flag") {
          updates.isFlagged = true;
        } else if (bulkFlagAction === "unflag") {
          updates.isFlagged = false;
        }
      }

      const res = await bulkUpdateStudyCards(ids, deckId, updates, deletedAudioIds);
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(`Successfully updated ${ids.length} ${ids.length === 1 ? "card" : "cards"}.`);
        if (!editingCard) {
          setSelectedIds(new Set());
        }
        setDeletedAudioIds([]);
        router.refresh();
      }
    } catch {
      toast.error("Save failed");
    } finally {
      setIsMutating(false);
      setEditOpen(false);
    }
  };

  const handleListKeyDown = (e: React.KeyboardEvent) => {
    // If a modal or editor is open, do not handle list keys
    if (editOpen || confirmDeleteOpen || confirmSuspendOpen || confirmUnsuspendOpen) {
      return;
    }

    // Ignore if typing in text inputs or editable elements
    const activeEl = document.activeElement;
    if (
      activeEl &&
      (activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.getAttribute("contenteditable") === "true")
    ) {
      return;
    }

    if (e.key === "Escape" && selectedIds.size > 0) {
      e.preventDefault();
      setSelectedIds(new Set());
    }

    if ((e.key === "Delete" || e.key === "Backspace") && selectedIds.size > 0) {
      e.preventDefault();
      setConfirmDeleteOpen(true);
    }
  };

  const totalPages = Math.ceil(totalCount / 100);

  // Disable Prev controls
  const prevDisabled = useKeyset 
    ? (!prevCursor || currentPage <= 1)
    : (currentPage <= 1);

  // Disable Next controls
  const nextDisabled = useKeyset
    ? (!nextCursor || initialCards.length < 100)
    : (currentPage >= totalPages);

  return (
    <div className={cn("space-y-4", selectedIds.size > 0 && "pb-24")}>
      {/* Controls: Search, Filter, Sort */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search cards..."
            className="pl-9 h-10 bg-background"
            value={searchVal}
            onChange={(e) => setSearchVal(e.target.value)}
          />
        </div>

        {/* Filter and Sort */}
        <div className="flex items-center gap-2">
          {mounted ? (
            <>
              {/* Suspended Filter */}
              <Select value={currentSuspended} onValueChange={handleSuspendedToggle}>
                <SelectTrigger className="w-[160px] h-10 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Show All Cards</SelectItem>
                  <SelectItem value="suspended_only">Suspended Only</SelectItem>
                </SelectContent>
              </Select>

              {/* Sort selector */}
              <Select value={currentSort} onValueChange={handleSortChange}>
                <SelectTrigger className="w-[180px] h-10 bg-background">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="created_desc">Date Created (Newest)</SelectItem>
                  <SelectItem value="created_asc">Date Created (Oldest)</SelectItem>
                  <SelectItem value="name_asc">Name (A-Z)</SelectItem>
                  <SelectItem value="name_desc">Name (Z-A)</SelectItem>
                </SelectContent>
              </Select>
            </>
          ) : (
            <>
              <div className="flex h-10 w-[160px] items-center rounded-md border border-input bg-background px-3 text-sm text-foreground">
                {currentSuspended === "suspended_only" ? "Suspended Only" : "Show All Cards"}
              </div>
              <div className="flex h-10 w-[180px] items-center rounded-md border border-input bg-background px-3 text-sm text-foreground truncate">
                {currentSort === "created_asc"
                  ? "Date Created (Oldest)"
                  : currentSort === "name_asc"
                    ? "Name (A-Z)"
                    : currentSort === "name_desc"
                      ? "Name (Z-A)"
                      : "Date Created (Newest)"}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bulk actions status panel */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-2xl flex items-center justify-between px-4 py-3 bg-zinc-100/95 dark:bg-zinc-900/95 backdrop-blur-md border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-lg shadow-black/20 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="flex items-center gap-3">
            <ShieldAlert className="h-4 w-4 text-zinc-700 dark:text-zinc-200 shrink-0" />
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {`${selectedIds.size} ${selectedIds.size === 1 ? "card selected" : "cards selected"}`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800"
              onClick={handleOpenEdit}
              disabled={isMutating}
            >
              <Pencil className="h-3.5 w-3.5 mr-1" />
              Edit
            </Button>
            {currentSuspended === "suspended_only" ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                onClick={() => setConfirmUnsuspendOpen(true)}
                disabled={isMutating}
              >
                <Play className="h-3.5 w-3.5 mr-1" />
                Unsuspend
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="h-8 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                onClick={() => setConfirmSuspendOpen(true)}
                disabled={isMutating}
              >
                <Ban className="h-3.5 w-3.5 mr-1" />
                Suspend
              </Button>
            )}
            <Button
              variant="destructive"
              size="sm"
              className="h-8"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={isMutating}
            >
              <Trash2 className="h-3.5 w-3.5 mr-1" />
              Delete
            </Button>
          </div>
        </div>
      )}

      {/* Offline Slot Banner */}
      {offlineNotices.length > 0 && <OfflineSlotBanner notices={offlineNotices} />}

      {/* Cards list */}
      <div 
        className="rounded-lg border bg-card overflow-hidden"
        onKeyDown={handleListKeyDown}
      >
        {/* Table Header with Select All */}
        <div className="flex items-center gap-4 px-4 py-3 bg-muted/40 border-b border-border">
          <div className="flex items-center h-5 shrink-0">
            <Checkbox
              checked={isAllSelected}
              onCheckedChange={handleToggleSelectAll}
              disabled={mergedCards.length === 0}
              aria-label="Select all visible cards"
            />
          </div>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Card Content
          </span>
        </div>

        {mergedCards.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground text-sm">
            {isPending ? (
              <div className="flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Loading...</span>
              </div>
            ) : (
              "No data available."
            )}
          </div>
        ) : (
          <div className={`divide-y transition-opacity ${isPending ? "opacity-50 pointer-events-none" : "opacity-100"}`}>
            {mergedCards.map((card) => (
              <StudyCardListItem
                key={card.id}
                card={card}
                showCheckbox={true}
                checked={selectedIds.has(card.id)}
                onCheckedChange={handleToggleSelectCard}
                onDoubleClick={handleDoubleClickCard}
                id={`card-row-${card.id}`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Pagination controls */}
      {totalCount > 100 && (
        <div className="flex items-center justify-between gap-4 py-2">
          <span className="text-sm text-muted-foreground">
            {`Page ${currentPage} of ${useKeyset ? Math.ceil(totalCount / 100) : totalPages}`}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePagePrev}
              disabled={prevDisabled || isPending}
            >
              <ChevronLeft className="h-4 w-4 mr-1" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handlePageNext}
              disabled={nextDisabled || isPending}
            >
              Next
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* Confirm Bulk Delete Modal */}
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete selected cards?</DialogTitle>
            <DialogDescription>
              {`Are you sure you want to permanently delete ${selectedIds.size} selected ${selectedIds.size === 1 ? "card" : "cards"}? This action is irreversible.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDeleteOpen(false)} disabled={isMutating}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={executeBulkDelete} disabled={isMutating}>
              {isMutating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Bulk Suspend Modal */}
      <Dialog open={confirmSuspendOpen} onOpenChange={setConfirmSuspendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend selected cards?</DialogTitle>
            <DialogDescription>
              {`Are you sure you want to suspend ${selectedIds.size} selected ${selectedIds.size === 1 ? "card" : "cards"}? They will be excluded from all study sessions.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmSuspendOpen(false)} disabled={isMutating}>
              Cancel
            </Button>
            <Button onClick={executeBulkSuspend} disabled={isMutating}>
              {isMutating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Suspend
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Bulk Unsuspend Modal */}
      <Dialog open={confirmUnsuspendOpen} onOpenChange={setConfirmUnsuspendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unsuspend selected cards?</DialogTitle>
            <DialogDescription>
              {`Are you sure you want to unsuspend ${selectedIds.size} selected ${selectedIds.size === 1 ? "card" : "cards"}? They will return to their previous study states.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmUnsuspendOpen(false)} disabled={isMutating}>
              Cancel
            </Button>
            <Button onClick={executeBulkUnsuspend} disabled={isMutating}>
              {isMutating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Unsuspend
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Card(s) Dialog */}
      <Dialog open={editOpen} onOpenChange={(open) => {
        setEditOpen(open);
        if (!open) {
          setEditingCard(null);
        }
      }}>
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          className="max-h-[85vh] overflow-hidden md:max-w-2xl w-full flex flex-col"
        >
          <DialogHeader className="shrink-0">
            <DialogTitle>
              {editingCard ? "Edit Card" : "Bulk Edit Cards"}
            </DialogTitle>
            <DialogDescription>
              {editingCard ? "Modify the content, tags, and immersion media of this card." : `Apply tag and flag modifications to ${selectedIds.size} selected cards.`}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto pr-1 scrollbar-thin">
          {editingCard ? (
            // Single Edit fields
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="front">Front text</Label>
                <RichTextEditor
                  content={editFront}
                  onChange={setEditFront}
                  placeholder="Front content..."
                  audios={editingCard?.audios}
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
                  audios={editingCard?.audios}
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
                <Label htmlFor="tags">Tags (comma-separated)</Label>
                <Input
                  id="tags"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  placeholder="tag1, tag2..."
                />
              </div>
              <CardRichFieldsEditor
                cardKey={editingCard.id}
                value={editRichFields}
                onChange={setEditRichFields}
                companionConfig={
                  editingCard.sourceSlotId && editingCard.sourceSlotId !== "default-supabase"
                    ? companionConfigs.find((c) => c.slotId === editingCard.sourceSlotId) ?? null
                    : null
                }
                disabled={isMutating}
              />
            </div>
          ) : (
            // Bulk Edit fields
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="bulkAddTags">Add Tags (comma-separated)</Label>
                <Input
                  id="bulkAddTags"
                  value={bulkAddTags}
                  onChange={(e) => setBulkAddTags(e.target.value)}
                  placeholder="tag1, tag2..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bulkRemoveTags">Remove Tags (comma-separated)</Label>
                <Input
                  id="bulkRemoveTags"
                  value={bulkRemoveTags}
                  onChange={(e) => setBulkRemoveTags(e.target.value)}
                  placeholder="tag3, tag4..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bulkFlag">Flag Status</Label>
                <Select value={bulkFlagAction} onValueChange={(val: string) => setBulkFlagAction(val as "no_change" | "flag" | "unflag")}>
                  <SelectTrigger id="bulkFlag" className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no_change">Keep unchanged</SelectItem>
                    <SelectItem value="flag">Flag all selected</SelectItem>
                    <SelectItem value="unflag">Unflag all selected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          </div>

          <DialogFooter className="shrink-0 border-t border-border/60 pt-3">
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={isMutating}>
              Cancel
            </Button>
            <Button onClick={executeBulkUpdate} disabled={isMutating || (!!editingCard && !editFront.trim())}>
              {isMutating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
