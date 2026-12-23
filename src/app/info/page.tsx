import Link from "next/link";
import { ArrowRight, Zap, Edit3, Download, Brain, Shield, Clock } from "lucide-react";
import { FlashtarLogo } from "@/components/shared/flashtar-logo";
import { Button } from "@/components/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FramedCard } from "@/components/ui/framed";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { SpaceBackground } from "@/components/shared/space-background";
import { createClient } from "@/lib/supabase/server";
import { FooterSocials } from "@/components/landing/footer-socials";

export const metadata = {
  title: "About Flashtar",
  description: "Learn more about Flashtar — spaced-repetition flashcards, rich card editing, and Anki .apkg import/export.",
};

const features = [
  {
    icon: Brain,
    title: "Spaced Repetition",
    description: "Review cards at the optimal moment with SM-2 scheduling to maximize long-term retention.",
  },
  {
    icon: Edit3,
    title: "Rich Editor",
    description: "Edit cards inline with rich text, cloze syntax, images, and drag-and-drop reordering.",
  },
  {
    icon: Download,
    title: "Anki .apkg Import & Export",
    description: "Import existing Anki decks or download your decks as .apkg or CSV files anytime.",
  },
  {
    icon: Zap,
    title: "Multiple Card Types",
    description: "Basic front/back, cloze deletions, or mixed decks — all supported.",
  },
  {
    icon: Shield,
    title: "Secure & Private",
    description: "Your decks are protected with row-level security. Only you can access your data.",
  },
  {
    icon: Clock,
    title: "Study Smarter",
    description: "Track streaks, retention, and future workload with built-in study statistics.",
  },
] as const;

const steps = [
  { step: "1", title: "Create or import a deck", description: "Start from scratch or import an existing Anki .apkg or CSV deck" },
  { step: "2", title: "Edit & refine", description: "Customize cards with rich text, cloze deletions, images, and audio" },
  { step: "3", title: "Study daily", description: "Review cards with our spaced-repetition engine and confidence rating" },
  { step: "4", title: "Track & export", description: "Monitor your retention stats or export your decks to .apkg anytime" },
] as const;

const testimonials = [
  {
    quote: "Flashtar makes organizing and reviewing my flashcards effortless. Everything I need in one clean workspace.",
    author: "Sarah M.",
    role: "Medical Student",
  },
  {
    quote: "Finally, a web flashcard tool that handles cloze deletions and .apkg decks smoothly. Perfect for language learning.",
    author: "James K.",
    role: "Language Learner",
  },
  {
    quote: "The import and export to Anki works flawlessly. This is exactly what I needed for my certification prep.",
    author: "Alex T.",
    role: "Software Engineer",
  },
] as const;

const faqs = [
  {
    question: "How does spaced repetition work in Flashtar?",
    answer: "Flashtar schedules each card based on how confidently you recall it, showing harder cards more frequently and spacing out mastered cards over days, weeks, and months.",
  },
  {
    question: "Can I edit my flashcards?",
    answer: "Yes! Every card is fully editable. You can modify text, add formatting, images, audio, reorder cards, and use basic or cloze card types.",
  },
  {
    question: "What import and export formats are supported?",
    answer: "You can import and export both Anki .apkg packages and CSV files directly in your browser.",
  },
  {
    question: "Is Flashtar free to use?",
    answer: "Yes! Flashtar is completely free with unlimited study decks, full statistics, and .apkg import/export.",
  },
] as const;

export default async function InfoPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="relative min-h-screen overflow-hidden">
      <SpaceBackground />
      {/* Header */}
      <header className="relative z-10 sticky top-0 z-50 border-b bg-background/80 backdrop-blur-sm">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2 font-display text-xl font-semibold select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
            <FlashtarLogo className="h-7 w-7" />
            Flashtar
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm">
            <Link href="#features" className="text-muted-foreground hover:text-foreground transition-colors font-display font-medium">Features</Link>
            <Link href="#how-it-works" className="text-muted-foreground hover:text-foreground transition-colors font-display font-medium">How it Works</Link>
            <Link href="#faq" className="text-muted-foreground hover:text-foreground transition-colors font-display font-medium">FAQ</Link>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            {user ? (
              <Button asChild>
                <Link href="/">Open App</Link>
              </Button>
            ) : (
              <>
                <Button variant="ghost" asChild>
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild>
                  <Link href="/signup">Get Started</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero */}
        <section className="container mx-auto px-4 py-24 md:py-32 text-center">
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
              <FlashtarLogo className="h-4 w-4" />
              Modern Spaced Repetition
            </div>
            <h1 className="text-4xl md:text-6xl font-semibold font-display tracking-tight leading-tight">
              Master anything with{" "}
              <span className="gradient-text">smart flashcards</span>
            </h1>
            <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto">
              Create, import, edit, and study Anki-compatible flashcard decks in a fast, distraction-free web workspace.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
              <Button size="lg" asChild>
                <Link href={user ? "/" : "/signup"}>
                  {user ? "Go to Study Decks" : "Get Started"} <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/">Preview App</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="border-t bg-muted/30 py-24">
          <div className="container mx-auto px-4">
            <div className="text-center mb-16">
              <h2 className="text-3xl md:text-4xl font-semibold font-display tracking-tight mb-4">Everything you need to learn faster</h2>
              <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
                From rich card editing to Anki .apkg import &amp; export — a complete workflow for spaced repetition learners.
              </p>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {features.map((feature) => (
                <FramedCard key={feature.title} interactive>
                  <CardHeader>
                    <feature.icon className="h-9 w-9 text-primary mb-2" />
                    <CardTitle className="font-display">{feature.title}</CardTitle>
                    <CardDescription>{feature.description}</CardDescription>
                  </CardHeader>
                </FramedCard>
              ))}
            </div>
          </div>
        </section>

        {/* How it Works */}
        <section id="how-it-works" className="py-24">
          <div className="container mx-auto px-4">
            <div className="text-center mb-16">
              <h2 className="text-3xl md:text-4xl font-semibold font-display tracking-tight mb-4">How it works</h2>
              <p className="text-muted-foreground text-lg">Four simple steps from deck creation to long-term mastery</p>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
              {steps.map((item) => (
                <div key={item.step} className="text-center space-y-3">
                  <div className="relative mx-auto flex h-14 w-14 items-center justify-center border border-dashed border-zinc-400/75 dark:border-zinc-700/80 bg-card/60 dark:bg-zinc-950/50 font-display font-bold text-lg text-foreground">
                    <span aria-hidden="true" className="pointer-events-none absolute -top-px -left-px w-2.5 h-2.5 border-t-2 border-l-2 border-zinc-500 dark:border-zinc-400" />
                    <span aria-hidden="true" className="pointer-events-none absolute -top-px -right-px w-2.5 h-2.5 border-t-2 border-r-2 border-zinc-500 dark:border-zinc-400" />
                    <span aria-hidden="true" className="pointer-events-none absolute -bottom-px -left-px w-2.5 h-2.5 border-b-2 border-l-2 border-zinc-500 dark:border-zinc-400" />
                    <span aria-hidden="true" className="pointer-events-none absolute -bottom-px -right-px w-2.5 h-2.5 border-b-2 border-r-2 border-zinc-500 dark:border-zinc-400" />
                    {item.step}
                  </div>
                  <h3 className="font-semibold font-display text-lg">{item.title}</h3>
                  <p className="text-muted-foreground text-sm">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Testimonials */}
        <section className="border-t bg-muted/30 py-24">
          <div className="container mx-auto px-4">
            <h2 className="text-3xl md:text-4xl font-semibold font-display tracking-tight text-center mb-16">Loved by learners</h2>
            <div className="grid md:grid-cols-3 gap-6">
              {testimonials.map((t) => (
                <FramedCard key={t.author}>
                  <CardContent className="pt-6">
                    <p className="text-muted-foreground mb-4">&ldquo;{t.quote}&rdquo;</p>
                    <div>
                      <p className="font-semibold font-display">{t.author}</p>
                      <p className="text-sm text-muted-foreground">{t.role}</p>
                    </div>
                  </CardContent>
                </FramedCard>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t bg-muted/30 py-24">
          <div className="container mx-auto px-4 max-w-3xl">
            <h2 className="text-3xl md:text-4xl font-semibold font-display tracking-tight text-center mb-16">Frequently asked questions</h2>
            <FramedCard corners="all" className="px-6 py-2">
              <Accordion type="single" collapsible className="w-full">
                {faqs.map((faq, i) => (
                  <AccordionItem key={i} value={`item-${i}`}>
                    <AccordionTrigger>{faq.question}</AccordionTrigger>
                    <AccordionContent>{faq.answer}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </FramedCard>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t py-12">
        <div className="container mx-auto px-4">
          <div className="flex flex-col md:flex-row justify-between items-center gap-6">
            <div className="flex items-center gap-2 font-display text-xl font-semibold">
              <FlashtarLogo className="h-6 w-6" />
              Flashtar
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-4 text-sm text-muted-foreground">
              <div className="flex gap-4">
                <Link href="/login" className="hover:text-foreground transition-colors">Sign in</Link>
                <Link href="/signup" className="hover:text-foreground transition-colors">Get Started</Link>
              </div>
              <span className="hidden sm:inline text-border">|</span>
              <div className="flex gap-4">
                <Link href="/terms" className="hover:text-foreground transition-colors">Terms</Link>
                <Link href="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
                <Link href="/refund" className="hover:text-foreground transition-colors">Refunds</Link>
              </div>
              <span className="hidden sm:inline text-border">|</span>
              <FooterSocials />
            </div>
            <p className="text-sm text-muted-foreground">
              © {new Date().getFullYear()} Flashtar. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
