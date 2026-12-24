"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search, Copy, Trash2, Layers } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, FramedCard, FramedActionButton } from "@/components/ui/framed";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createDeck, deleteDeck, duplicateDeck } from "@/actions/decks";
import { formatDate } from "@/lib/utils";
import { toast } from "sonner";
import type { Deck } from "@/types";
import { formatError } from "@/lib/errors";

interface DecksPageClientProps {
  decks: Deck[];
  isGuest?: boolean;
}

export function DecksPageClient({ decks: initialDecks, isGuest = false }: DecksPageClientProps) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [decks, setDecks] = useState(initialDecks);

  useEffect(() => {
    setMounted(true);
  }, []);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    return decks.filter((deck) => {
      const matchesSearch =
        deck.name.toLowerCase().includes(search.toLowerCase()) ||
        deck.description?.toLowerCase().includes(search.toLowerCase());
      const matchesFilter = filter === "all" || deck.card_type === filter;
      return matchesSearch && matchesFilter;
    });
  }, [decks, search, filter]);

  async function handleCreate(formData: FormData) {
    if (isGuest) {
      router.push("/login");
      return;
    }
    setCreating(true);
    const result = await createDeck({
      name: formData.get("name") as string,
      description: (formData.get("description") as string) || undefined,
    });
    setCreating(false);
 
    if (result.error) {
      toast.error(formatError(result.error));
      return;
    }

    if (result.data) {
      setDecks((prev) => [result.data!, ...prev]);
      setDialogOpen(false);
      toast.success("Deck created!");
    }
  }

  async function handleDuplicate(deckId: string) {
    if (isGuest) {
      router.push("/login");
      return;
    }
    const result = await duplicateDeck(deckId);
    if (result.error) {
      toast.error(formatError(result.error));
      return;
    }
    if (result.data) {
      setDecks((prev) => [result.data!, ...prev]);
      toast.success("Deck duplicated!");
    }
  }

  async function handleDelete(deckId: string) {
    if (isGuest) {
      router.push("/login");
      return;
    }
    if (!confirm("Are you sure you want to delete this deck?")) return;
    const result = await deleteDeck(deckId);
    if (result.error) {
      toast.error(formatError(result.error));
      return;
    }
    setDecks((prev) => prev.filter((d) => d.id !== deckId));
    toast.success("Deck deleted");
  }

  return (
    <div className="w-full space-y-6 px-1 sm:px-2">
        <PageHeader
          icon={<Layers className="h-7 w-7 sm:h-8 sm:w-8 text-primary" />}
          title="My Decks"
          subtitle={`${decks.length} ${decks.length === 1 ? "deck" : "decks"}`}
          action={
            isGuest ? (
              <FramedActionButton
                line1="New"
                line2="Deck"
                aria-label="New Deck"
                onClick={() => router.push("/login")}
              />
            ) : !mounted ? (
              <FramedActionButton
                line1="New"
                line2="Deck"
                aria-label="New Deck"
              />
            ) : (
              <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogTrigger asChild>
                  <FramedActionButton
                    line1="New"
                    line2="Deck"
                    aria-label="New Deck"
                  />
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle className="font-display uppercase tracking-wider">Create New Deck</DialogTitle>
                  </DialogHeader>
                  <form action={handleCreate} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="name">Deck Name</Label>
                      <Input id="name" name="name" required placeholder="My Flashcards" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="description">Description (optional)</Label>
                      <Textarea id="description" name="description" placeholder="What is this deck about?" />
                    </div>
                    <Button type="submit" className="w-full" disabled={creating}>
                      {creating ? "Creating..." : "Create Deck"}
                    </Button>
                  </form>
                </DialogContent>
              </Dialog>
            )
          }
        />

        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search decks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          {mounted ? (
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="Filter by type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="basic">Basic</SelectItem>
                <SelectItem value="cloze">Cloze</SelectItem>
                <SelectItem value="mixed">Mixed</SelectItem>
              </SelectContent>
            </Select>
          ) : (
            <div className="flex h-10 w-full sm:w-48 items-center rounded-md border border-input bg-background px-3 text-sm text-foreground">
              {filter === "basic" ? "Basic" : filter === "cloze" ? "Cloze" : filter === "mixed" ? "Mixed" : "All Types"}
            </div>
          )}
        </div>

        {filtered.length === 0 ? (
          <FramedCard corners="all" className="py-16 text-center">
            <Layers className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">
              {search || filter !== "all" ? "No decks match your search." : "No decks yet."}
            </p>
          </FramedCard>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filtered.map((deck) => (
              <FramedCard key={deck.id} interactive className="min-h-[124px] flex flex-col justify-center">
                <Link href={`/decks/${deck.id}`} className="block h-full">
                  <CardHeader>
                    <CardTitle className="line-clamp-1 pr-14 font-display">{deck.name}</CardTitle>
                    <CardDescription className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-display uppercase tracking-wider text-[10px] font-semibold">
                        {`${deck.flashcard_count ?? 0} ${(deck.flashcard_count ?? 0) === 1 ? "card" : "cards"}`}
                      </span>
                      <span className="text-muted-foreground/60">·</span>
                      <span>{formatDate(deck.updated_at)}</span>
                    </CardDescription>
                    {deck.description && (
                      <p className="text-sm text-muted-foreground line-clamp-2">{deck.description}</p>
                    )}
                  </CardHeader>
                </Link>
                <div className="absolute top-3 right-3 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => handleDuplicate(deck.id)}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    onClick={() => handleDelete(deck.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </FramedCard>
            ))}
            <button
              type="button"
              onClick={() => (isGuest ? router.push("/login") : setDialogOpen(true))}
              aria-label="Create a new deck"
              className="group relative flex items-center justify-center min-h-[124px] w-full border border-dashed border-zinc-400/70 dark:border-zinc-700/70 bg-transparent hover:border-zinc-900 dark:hover:border-zinc-300 hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03] transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-7 w-7 text-zinc-500 transition-all duration-300 group-hover:scale-110 group-hover:text-zinc-950 dark:group-hover:text-white" />
            </button>
          </div>
        )}
      </div>
  );
}
