"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { CreateStudyDeckButton } from "@/components/study/create-study-deck-button";

interface AddStudyDeckCardProps {
  isGuest?: boolean;
}

export function AddStudyDeckCard({ isGuest = false }: AddStudyDeckCardProps) {
  const router = useRouter();

  const cardButton = (
    <button
      type="button"
      onClick={isGuest ? () => router.push("/login") : undefined}
      aria-label="Create a new study deck"
      className="group relative flex items-center justify-center min-h-[124px] sm:min-h-[132px] w-full border border-dashed border-zinc-400/70 dark:border-zinc-700/70 bg-transparent hover:border-zinc-900 dark:hover:border-zinc-300 hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03] transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus className="h-7 w-7 text-zinc-500 dark:text-zinc-500 transition-all duration-300 group-hover:scale-110 group-hover:text-zinc-950 dark:group-hover:text-white" />
    </button>
  );

  if (isGuest) {
    return cardButton;
  }

  return <CreateStudyDeckButton trigger={cardButton} />;
}
