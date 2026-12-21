"use client";

import { useEffect, useState, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload, FileText, AlertCircle, Loader2 } from "lucide-react";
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
import { importFromApkg } from "@/actions/imports";
import { importCardsToActiveSlot } from "@/lib/storage/import-cards-client";
import { toast } from "sonner";
import { formatError } from "@/lib/errors";
import type { ParsedApkgCard } from "@/lib/import/apkg-reader";
import { createClient } from "@/lib/supabase/client";

interface ImportApkgButtonProps {
  deckId: string;
}

type ParseStage = "idle" | "extracting" | "parsing" | "processing" | "ready" | "error";

export function ImportApkgButton({ deckId }: ImportApkgButtonProps) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [parsedCards, setParsedCards] = useState<ParsedApkgCard[]>([]);
  const [mediaFiles, setMediaFiles] = useState<Record<string, Uint8Array>>({});
  const [deckName, setDeckName] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [parseError, setParseError] = useState("");
  const [parseStage, setParseStage] = useState<ParseStage>("idle");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [pending, startTransition] = useTransition();

  function resetState() {
    setFileName("");
    setParsedCards([]);
    setMediaFiles({});
    setDeckName("");
    setParseError("");
    setParseStage("idle");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleOpenChange(val: boolean) {
    setOpen(val);
    if (!val) resetState();
  }

  async function processFile(file: File) {
    if (!file.name.toLowerCase().endsWith(".apkg")) {
      setParseError("Only .apkg files are supported.");
      return;
    }
    setFileName(file.name);
    setParseError("");
    setParseStage("extracting");

    try {
      // Dynamic import to avoid loading WASM in the initial bundle
      const { parseApkgFile } = await import(
        "@/lib/import/apkg-reader"
      );

      const result = await parseApkgFile(file, (stage) => {
        setParseStage(stage);
      });

      setParsedCards(result.cards);
      setDeckName(result.deckName);
      if (result.mediaFiles) {
        setMediaFiles(result.mediaFiles);
      } else {
        setMediaFiles({});
      }
      setParseStage("ready");
    } catch (err) {
      console.error("APKG parse error:", err);
      // Import the error class for instanceof check
      const { ApkgError } = await import("@/lib/import/apkg-reader");
      if (err instanceof ApkgError) {
        switch (err.code) {
          case "INVALID_FORMAT":
            setParseError("This file is not a valid Anki package.");
            break;
          case "TOO_LARGE":
            setParseError("APKG file exceeds maximum size.");
            break;
          case "NO_DATABASE":
            setParseError("No Anki database found in file.");
            break;
          case "INVALID_APKG_DATABASE":
            setParseError("The database inside the APKG file is invalid or corrupt.");
            break;
          case "NO_NOTES":
            setParseError("No notes found in this APKG file.");
            break;
          default:
            setParseError("Failed to parse Anki database.");
        }
      } else {
        setParseError("Failed to parse Anki database.");
      }
      setParseStage("error");
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    processFile(file);
  }

  function handleDrag(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  }

  function handleImport() {
    if (parsedCards.length === 0) return;

    const cardsToImport = parsedCards.map((c) => ({
      front: c.front,
      back: c.back,
      card_type: (c.isCloze ? "cloze" : "basic") as "cloze" | "basic",
    }));

    startTransition(async () => {
      // Route directly to Local Companion (POST /media + POST /decks/{id}/cards) or Personal Supabase when active
      const extRes = await importCardsToActiveSlot({
        targetDeckIds: [deckId],
        cards: cardsToImport,
        mediaFiles,
      });

      if (extRes.handled) {
        if (extRes.error) {
          toast.error(extRes.error);
          return;
        }
        toast.success(
          `Imported ${extRes.imported} ${extRes.imported === 1 ? "card" : "cards"} from APKG to your active storage slot!`
        );
        setOpen(false);
        router.refresh();
        return;
      }

      const supabase = createClient();
      const mediaMappings: Array<{ original_filename: string; temp_storage_path: string }> = [];

      const mediaEntries = Object.entries(mediaFiles);
      if (mediaEntries.length > 0) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          toast.error("Not authenticated");
          return;
        }

        const batchId = crypto.randomUUID();
        for (const [origName, bytes] of mediaEntries) {
          const path = `${user.id}/${batchId}/${origName}`;
          const fileBlob = new Blob([bytes as unknown as BlobPart], { type: "audio/mpeg" });
          const { error: uploadError } = await supabase.storage
            .from("temp-media-imports")
            .upload(path, fileBlob, {
              contentType: "audio/mpeg",
              upsert: true,
            });

          if (!uploadError) {
            mediaMappings.push({
              original_filename: origName,
              temp_storage_path: path,
            });
          } else {
            console.error(`Failed to upload media ${origName}:`, uploadError.message);
          }
        }
      }

      const result = await importFromApkg(deckId, cardsToImport, fileName, mediaMappings);
      if ("error" in result && result.error) {
        toast.error(formatError(result.error));
        return;
      }

      const importedCount = result.imported ?? 0;
      toast.success(`Imported ${importedCount} ${importedCount === 1 ? "card" : "cards"} from APKG!`);
      setOpen(false);
      router.refresh();
    });
  }

  const previewCards = parsedCards.slice(0, 5);
  const isLoading =
    parseStage === "extracting" ||
    parseStage === "parsing" ||
    parseStage === "processing";

  const triggerButton = (
    <Button variant="outline" size="sm" className="relative">
      <Upload className="h-4 w-4 mr-1.5" />
      Import APKG
    </Button>
  );

  if (!mounted) {
    return triggerButton;
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {triggerButton}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import from APKG</DialogTitle>
          <DialogDescription>
            Upload an Anki .apkg file. Only front/back text will be imported. Media, scheduling, and styling are ignored.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 my-2">
          {/* Dropzone or File Preview */}
          {!fileName ? (
            <div
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              tabIndex={0}
              role="button"
              aria-describedby="apkg-upload-limits"
              className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 outline-none ${
                dragActive
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/50 hover:bg-accent/40"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".apkg"
                className="hidden"
                onChange={handleFileChange}
              />
              <div className="p-3 bg-primary/10 rounded-full text-primary">
                <Upload className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium">Click to upload or drag & drop</p>
              <p
                id="apkg-upload-limits"
                className="text-xs text-muted-foreground"
              >
                Supported format: APKG (max 50MB)
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Selected File Details */}
              <div className="flex items-center justify-between border p-3 rounded-lg bg-accent/20">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-5 w-5 text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {fileName}
                    </p>
                    {parseStage === "ready" && (
                      <p className="text-xs text-muted-foreground">
                        {`${parsedCards.length} ${parsedCards.length === 1 ? "card found" : "cards found"}`}
                        {deckName && (
                          <span className="ml-1 text-muted-foreground/70">
                            — {deckName}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={resetState}
                  disabled={pending || isLoading}
                >
                  Change File
                </Button>
              </div>

              {/* Loading State */}
              {isLoading && (
                <div className="flex items-center gap-3 justify-center py-6">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <p className="text-sm text-muted-foreground">
                    {parseStage === "extracting" && "Extracting cards..."}
                    {parseStage === "parsing" && "Parsing Anki database..."}
                    {parseStage === "processing" && "Extracting cards..."}
                  </p>
                </div>
              )}

              {/* Error State */}
              {parseError && (
                <div className="flex items-start gap-2 text-destructive border border-destructive/20 bg-destructive/5 p-3 rounded-lg text-sm">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <p>{parseError}</p>
                </div>
              )}

              {/* Preview Table */}
              {parseStage === "ready" &&
                !parseError &&
                parsedCards.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Preview (First 5 cards):
                    </p>
                    <div className="border rounded-md overflow-hidden bg-accent/5">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="bg-accent/20 border-b">
                            <th className="p-2 font-semibold">
                              Front
                            </th>
                            <th className="p-2 font-semibold">
                              Back
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {previewCards.map((card, idx) => (
                            <tr key={idx}>
                              <td className="p-2 truncate max-w-[200px] font-medium">
                                {card.front}
                              </td>
                              <td className="p-2 truncate max-w-[200px]">
                                {card.back || "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
            </div>
          )}
        </div>

        {/* Footer — show for all users with parsed cards */}
        {parsedCards.length > 0 && (
          <DialogFooter>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={
                parsedCards.length === 0 ||
                parseError !== "" ||
                pending ||
                isLoading
              }
              onClick={handleImport}
            >
              {pending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  Creating...
                </>
              ) : (
                "Confirm Import"
              )}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
