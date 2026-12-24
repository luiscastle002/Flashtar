"use client";

import { useEffect, useState, useTransition } from "react";
import { Plus, Check, Loader2, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { getStudyDecks, createStudyDeck } from "@/actions/study-decks";
import { importFromGeneratedDeck } from "@/actions/imports";
import {
  getActiveStorageTargetAction,
  getDeckFlashcardsForImportAction,
} from "@/actions/storage-slots";
import { importCardsToActiveSlot } from "@/lib/storage/import-cards-client";
import { toast } from "sonner";
import type { StudyDeck } from "@/types";
import { formatError } from "@/lib/errors";

interface AddToStudyDeckButtonProps {
  generatedDeckId: string;
  flashcardCount: number;
}

export function AddToStudyDeckButton({ generatedDeckId, flashcardCount }: AddToStudyDeckButtonProps) {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);
  const [loading, setLoading] = useState(false);
  const [studyDecks, setStudyDecks] = useState<StudyDeck[]>([]);
  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>([]);
  const [newDeckName, setNewDeckName] = useState("");
  const [creatingNew, setCreatingNew] = useState(false);

  const [importPending, startImportTransition] = useTransition();

  async function handleOpenChange(val: boolean) {
    setOpen(val);
    if (val) {
      await loadStudyDecks();
    } else {
      setSelectedDeckIds([]);
      setNewDeckName("");
    }
  }

  async function loadStudyDecks() {
    setLoading(true);
    try {
      const decks = await getStudyDecks();
      setStudyDecks(decks);
    } catch (err) {
      console.error("Error loading study decks:", err);
      toast.error("Failed to load study decks");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateNewDeck(e: React.FormEvent) {
    e.preventDefault();
    if (!newDeckName.trim()) return;

    setCreatingNew(true);
    try {
      const result = await createStudyDeck({
        name: newDeckName.trim(),
        emoji: "📚",
        color: "#6366f1",
      });

      if ("error" in result && result.error) {
        toast.error(formatError(result.error));
        return;
      }

      toast.success("Study deck created!");
      setNewDeckName("");
      // Reload list and automatically select the new deck
      const decks = await getStudyDecks();
      setStudyDecks(decks);
      if (result.data) {
        setSelectedDeckIds((prev) => [...prev, result.data.id]);
      }
    } catch (err) {
      console.error("Error creating study deck:", err);
      toast.error("Failed to create study deck.");
    } finally {
      setCreatingNew(false);
    }
  }

  function handleToggleSelect(deckId: string) {
    setSelectedDeckIds((prev) =>
      prev.includes(deckId)
        ? prev.filter((id) => id !== deckId)
        : [...prev, deckId]
    );
  }

  function handleImport() {
    if (selectedDeckIds.length === 0) return;

    startImportTransition(async () => {
      try {
        const target = await getActiveStorageTargetAction();
        if (
          target.activeProvider === "local-companion" ||
          target.activeProvider === "personal-supabase"
        ) {
          const sourceRes = await getDeckFlashcardsForImportAction(generatedDeckId);
          if (sourceRes.error || !sourceRes.cards?.length) {
            toast.error(sourceRes.error || "No cards found in source deck.");
            return;
          }
          const extRes = await importCardsToActiveSlot({
            targetDeckIds: selectedDeckIds,
            cards: sourceRes.cards,
          });
          if (extRes.error) {
            toast.error(extRes.error);
            return;
          }
          toast.success(
            `Imported ${extRes.imported} ${extRes.imported === 1 ? "card" : "cards"} across ${selectedDeckIds.length} ${selectedDeckIds.length === 1 ? "deck" : "decks"} to your active storage slot!`
          );
          setOpen(false);
          return;
        }

        const result = await importFromGeneratedDeck(generatedDeckId, selectedDeckIds);
        if ("error" in result && result.error) {
          toast.error(formatError(result.error));
          return;
        }

        // Aggregate results
        let totalImported = 0;
        let totalSkipped = 0;
        result.results?.forEach((r) => {
          totalImported += r.imported ?? 0;
          totalSkipped += r.skipped ?? 0;
        });

        if (totalImported === 0 && totalSkipped > 0) {
          toast.info("All cards are already present in the selected deck(s).");
        } else {
          toast.success(
            `Imported ${totalImported} ${totalImported === 1 ? "card" : "cards"} across ${selectedDeckIds.length} ${selectedDeckIds.length === 1 ? "deck" : "decks"}!`
          );
        }
        setOpen(false);
      } catch (err) {
        console.error("Import error:", err);
        toast.error("Failed to import flashcards");
      }
    });
  }

  const triggerNode = (
    <Button variant="outline" size="sm" disabled={flashcardCount === 0}>
      <BookOpen className="mr-2 h-4 w-4" />
      Add to Study Deck
    </Button>
  );

  if (!mounted) {
    return triggerNode;
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {triggerNode}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add to Study Deck</DialogTitle>
          <DialogDescription>
            {`Import these ${flashcardCount} ${flashcardCount === 1 ? "flashcard" : "flashcards"} into one or more of your study decks.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 my-2">
          {/* Create new deck inline */}
          <form onSubmit={handleCreateNewDeck} className="flex gap-2 items-center">
            <Input
              value={newDeckName}
              onChange={(e) => setNewDeckName(e.target.value)}
              placeholder="Create new study deck..."
              className="text-sm h-9"
              maxLength={100}
              disabled={creatingNew}
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              className="shrink-0 h-9"
              disabled={!newDeckName.trim() || creatingNew}
            >
              {creatingNew ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4 mr-1" />
              )}
              Create
            </Button>
          </form>

          {/* Checklist of study decks */}
          {loading ? (
            <div className="py-12 flex items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : studyDecks.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              No study decks found. Enter a name above to create your first deck!
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Select target study decks:
              </p>
              <ScrollArea className="h-48 border rounded-lg p-2 bg-accent/10">
                <div className="space-y-1.5 pr-2">
                  {studyDecks.map((deck) => {
                    const isSelected = selectedDeckIds.includes(deck.id);
                    return (
                      <button
                        key={deck.id}
                        type="button"
                        onClick={() => handleToggleSelect(deck.id)}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-md text-left transition-all border text-sm ${
                          isSelected
                            ? "border-primary bg-primary/5 font-medium"
                            : "border-transparent hover:bg-accent/50"
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <span>{deck.emoji ?? "📚"}</span>
                          <span className="truncate">{deck.name}</span>
                        </div>
                        {isSelected && (
                          <Check className="h-4 w-4 text-primary shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={selectedDeckIds.length === 0 || importPending}
            onClick={handleImport}
          >
            {importPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                Importing...
              </>
            ) : (
              `Add to ${selectedDeckIds.length === 1 ? "Deck" : "Decks"}`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
