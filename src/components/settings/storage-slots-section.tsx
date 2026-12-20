"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Cloud,
  Database,
  HardDrive,
  Loader2,
  Pencil,
  Plus,
  Server,
  Trash2,
} from "lucide-react";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FramedCard } from "@/components/ui/framed";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type {
  CustomStorageSlotId,
  StorageProviderType,
  StorageSlotId,
  StorageSlotStatus,
} from "@/types";
import type {
  LocalCompanionClientConfig,
  LocalCompanionPublicConfig,
  PersonalSupabasePublicConfig,
  R2S3PublicConfig,
  StorageSlotPublicInfo,
} from "@/lib/storage/types";
import {
  deleteStorageSlotAction,
  setActiveStorageSlotAction,
  updateStorageSlotStatusAction,
} from "@/actions/storage-slots";
import { testLocalCompanionHealth } from "@/lib/storage/providers/local-companion";
import { StorageSlotModal } from "@/components/settings/storage-slot-modal";

interface StorageSlotsSectionProps {
  initialActiveSlot: StorageSlotId;
  initialSlots: StorageSlotPublicInfo[];
  companionConfigs: LocalCompanionClientConfig[];
  isGuest?: boolean;
}

const PROVIDER_META: Record<
  StorageProviderType,
  { label: string; icon: typeof HardDrive }
> = {
  "local-companion": { label: "Local Companion Server", icon: HardDrive },
  "personal-supabase": { label: "Personal Supabase", icon: Database },
  "r2-s3": { label: "Cloudflare R2 / S3", icon: Cloud },
};

const ACTIVE_GLOW_CLASSES =
  "border-white/75 bg-zinc-900/80 shadow-[0_0_24px_-4px_rgba(255,255,255,0.34),inset_0_0_18px_-10px_rgba(255,255,255,0.18)]";

export function StorageSlotsSection({
  initialActiveSlot,
  initialSlots,
  companionConfigs,
  isGuest = false,
}: StorageSlotsSectionProps) {
  const router = useRouter();
  const [activeSlot, setActiveSlot] = useState<StorageSlotId>(initialActiveSlot);
  const [slots, setSlots] = useState<StorageSlotPublicInfo[]>(initialSlots);
  const [liveStatuses, setLiveStatuses] = useState<Record<string, StorageSlotStatus>>(() => {
    const map: Record<string, StorageSlotStatus> = {};
    for (const s of initialSlots) {
      map[s.slotId] = s.lastStatus;
    }
    return map;
  });

  const [activatingSlot, setActivatingSlot] = useState<StorageSlotId | null>(null);
  const [deletingSlot, setDeletingSlot] = useState<CustomStorageSlotId | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalSlotId, setModalSlotId] = useState<CustomStorageSlotId>("slot-1");

  // Ping Local Companion Server slots directly from the browser on mount
  useEffect(() => {
    if (isGuest || companionConfigs.length === 0) return;

    let cancelled = false;
    companionConfigs.forEach(async (cfg) => {
      const res = await testLocalCompanionHealth(cfg.baseUrl, cfg.apiToken);
      if (cancelled) return;
      const nextStatus: StorageSlotStatus = res.ok ? "connected" : "offline";
      setLiveStatuses((prev) => ({ ...prev, [cfg.slotId]: nextStatus }));
      updateStorageSlotStatusAction(cfg.slotId, nextStatus).catch(() => {});
    });

    return () => {
      cancelled = true;
    };
  }, [companionConfigs, isGuest]);

  const slot1 = slots.find((s) => s.slotId === "slot-1") ?? null;
  const slot2 = slots.find((s) => s.slotId === "slot-2") ?? null;

  function openModal(slotId: CustomStorageSlotId) {
    if (isGuest) {
      router.push("/login");
      return;
    }
    setModalSlotId(slotId);
    setModalOpen(true);
  }

  async function handleActivate(slotId: StorageSlotId) {
    if (isGuest) {
      router.push("/login");
      return;
    }
    if (activeSlot === slotId) return;

    setActivatingSlot(slotId);
    try {
      const res = await setActiveStorageSlotAction(slotId);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setActiveSlot(slotId);
      toast.success(
        slotId === "default-supabase"
          ? "Switched active storage to Default Supabase (Text-only)."
          : `Switched active storage to ${slotId === "slot-1" ? "Slot 1" : "Slot 2"}.`
      );
      router.refresh();
    } finally {
      setActivatingSlot(null);
    }
  }

  async function handleDisconnect(slotId: CustomStorageSlotId) {
    if (isGuest) {
      router.push("/login");
      return;
    }
    if (!window.confirm("Disconnect and remove this storage slot?")) return;

    setDeletingSlot(slotId);
    try {
      const res = await deleteStorageSlotAction(slotId);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setSlots((prev) => prev.filter((s) => s.slotId !== slotId));
      if (activeSlot === slotId) {
        setActiveSlot("default-supabase");
      }
      toast.success("Storage slot disconnected.");
      router.refresh();
    } finally {
      setDeletingSlot(null);
    }
  }

  function handleSlotSaved(saved: StorageSlotPublicInfo) {
    setSlots((prev) => {
      const others = prev.filter((s) => s.slotId !== saved.slotId);
      return [...others, saved].sort((a, b) => a.slotId.localeCompare(b.slotId));
    });
    setLiveStatuses((prev) => ({ ...prev, [saved.slotId]: saved.lastStatus }));
    router.refresh();
  }

  function renderSlotEndpointSummary(slot: StorageSlotPublicInfo): string {
    if (slot.provider === "local-companion") {
      return (slot.publicConfig as LocalCompanionPublicConfig).baseUrl || "";
    }
    if (slot.provider === "personal-supabase") {
      const pub = slot.publicConfig as PersonalSupabasePublicConfig;
      return `${pub.projectUrl} · bucket: ${pub.bucketName}`;
    }
    const pub = slot.publicConfig as R2S3PublicConfig;
    return `${pub.bucketName} · ${pub.publicUrl || pub.endpointUrl}`;
  }

  function renderCustomSlot(slotId: CustomStorageSlotId, slot: StorageSlotPublicInfo | null) {
    const slotNumber = slotId === "slot-1" ? 1 : 2;

    if (!slot) {
      // Compact, low-height horizontal rectangle matching full width of the top card
      return (
        <button
          key={slotId}
          type="button"
          onClick={() => openModal(slotId)}
          className="group flex h-11 w-full items-center justify-between rounded-xl border border-dashed border-zinc-700/80 bg-zinc-950/40 px-4 text-left text-xs text-zinc-400 transition-all hover:border-zinc-400/80 hover:bg-zinc-900/60 hover:text-zinc-100 cursor-pointer"
        >
          <span className="flex items-center gap-2 font-medium">
            <Plus className="h-3.5 w-3.5 text-zinc-500 transition-colors group-hover:text-white" />
            {`Connect Database Slot ${slotNumber}`}
          </span>
          <span className="text-[11px] text-zinc-500 group-hover:text-zinc-300">
            Local Companion · Personal Supabase · R2 / S3
          </span>
        </button>
      );
    }

    const isActive = activeSlot === slotId;
    const meta = PROVIDER_META[slot.provider];
    const ProviderIcon = meta.icon;
    const status = liveStatuses[slotId] ?? slot.lastStatus;

    return (
      <div
        key={slotId}
        className={cn(
          "rounded-xl border border-dashed p-4 transition-all",
          isActive
            ? ACTIVE_GLOW_CLASSES
            : "border-zinc-700/80 bg-zinc-950/50 hover:border-zinc-500/80"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ProviderIcon className="h-4 w-4 shrink-0 text-zinc-200" />
              <span className="font-semibold text-sm text-zinc-100 truncate">
                {slot.label}
              </span>
              <span className="rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                {meta.label}
              </span>
              {isActive && (
                <span className="rounded-md border border-white/60 bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                  Active
                </span>
              )}
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium",
                  status === "connected"
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : status === "offline"
                      ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                      : "bg-zinc-800 text-zinc-400 border border-zinc-700"
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    status === "connected"
                      ? "bg-emerald-400"
                      : status === "offline"
                        ? "bg-amber-400"
                        : "bg-zinc-500"
                  )}
                />
                {status === "connected"
                  ? "Connected"
                  : status === "offline"
                    ? "Offline"
                    : "Unverified"}
              </span>
            </div>
            <p className="font-mono text-[11px] text-zinc-400 truncate">
              {renderSlotEndpointSummary(slot)}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {!isActive && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleActivate(slotId)}
                disabled={activatingSlot !== null || deletingSlot !== null}
                className="h-8 text-xs border-zinc-600 hover:border-white hover:bg-white/10 hover:text-white"
              >
                {activatingSlot === slotId ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  "Use It"
                )}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => openModal(slotId)}
              disabled={deletingSlot !== null}
              className="h-8 px-2.5 text-xs border-zinc-700 hover:bg-zinc-800"
            >
              <Pencil className="h-3.5 w-3.5 mr-1" />
              Edit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleDisconnect(slotId)}
              disabled={deletingSlot !== null}
              className="h-8 px-2.5 text-xs border-zinc-700 text-destructive hover:bg-destructive/10 hover:text-destructive hover:border-destructive/40"
              title="Disconnect / Remove"
            >
              {deletingSlot === slotId ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isDefaultActive = activeSlot === "default-supabase";
  const editingSlotObj = modalSlotId === "slot-1" ? slot1 : slot2;
  const editingCompanionToken = companionConfigs.find((c) => c.slotId === modalSlotId)?.apiToken;

  return (
    <>
      <FramedCard className="overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-zinc-600 via-zinc-200 to-zinc-600" />
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl font-display">
            <Server className="h-5 w-5 text-primary" />
            Database &amp; Media Storage
          </CardTitle>
          <CardDescription className="text-sm">
            Keep lightweight text decks on Flashtar&apos;s built-in Supabase, or connect up to 2
            personal backends for rich flashcards, AI TTS audio, images, and Mizune sentence-mining
            cards.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          {/* Slot 0: Default Supabase (Built-in, non-removable) */}
          <div
            className={cn(
              "rounded-xl border border-dashed p-4 transition-all",
              isDefaultActive
                ? ACTIVE_GLOW_CLASSES
                : "border-zinc-700/80 bg-zinc-950/50 hover:border-zinc-500/80"
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Database className="h-4 w-4 text-zinc-200" />
                  <span className="font-semibold text-sm text-zinc-100">
                    Default Supabase (Built-in)
                  </span>
                  <span className="rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                    Text-only (No media storage)
                  </span>
                  {isDefaultActive && (
                    <span className="rounded-md border border-white/60 bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400">
                  Required for account authentication, deck list sync, and lightweight text
                  flashcards. Activate a custom slot below to store audio, images, or video clips.
                </p>
              </div>

              {!isDefaultActive && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleActivate("default-supabase")}
                  disabled={activatingSlot !== null}
                  className="h-8 text-xs border-zinc-600 hover:border-white hover:bg-white/10 hover:text-white"
                >
                  {activatingSlot === "default-supabase" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    "Use It"
                  )}
                </Button>
              )}
            </div>
          </div>

          {/* Slot 1 & Slot 2 */}
          {renderCustomSlot("slot-1", slot1)}
          {renderCustomSlot("slot-2", slot2)}
        </CardContent>
      </FramedCard>

      <StorageSlotModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        slotId={modalSlotId}
        existingSlot={editingSlotObj}
        existingCompanionToken={editingCompanionToken}
        onSaved={handleSlotSaved}
      />
    </>
  );
}
