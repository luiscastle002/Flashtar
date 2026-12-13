import { StudyDecksView } from "@/components/study/study-decks-view";

export const metadata = {
  title: "Study Decks — Flashtar",
  description:
    "Create a study deck or import flashcards to start studying with spaced repetition.",
};

export default async function HomePage() {
  return <StudyDecksView currentPath="/" />;
}
