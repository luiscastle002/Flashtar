"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Database,
  HardDrive,
  Loader2,
  PlugZap,
  XCircle,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type { CustomStorageSlotId, StorageProviderType } from "@/types";
import {
  DEFAULT_LOCAL_COMPANION_URL,
  DEFAULT_SUPABASE_BUCKET,
  type LocalCompanionPublicConfig,
  type PersonalSupabasePublicConfig,
  type R2S3PublicConfig,
  type StorageSlotPublicInfo,
} from "@/lib/storage/types";
import { testLocalCompanionHealth } from "@/lib/storage/providers/local-companion";
import {
  saveStorageSlotAction,
  testStorageSlotConnectionAction,
} from "@/actions/storage-slots";

interface StorageSlotModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slotId: CustomStorageSlotId;
  existingSlot: StorageSlotPublicInfo | null;
  existingCompanionToken?: string;
  onSaved: (saved: StorageSlotPublicInfo) => void;
}

const PROVIDER_OPTIONS: Array<{
  id: StorageProviderType;
  title: string;
  subtitle: string;
  icon: typeof HardDrive;
}> = [
  {
    id: "local-companion",
    title: "Local Companion",
    subtitle: "Desktop server + Mizune media",
    icon: HardDrive,
  },
  {
    id: "personal-supabase",
    title: "Personal Supabase",
    subtitle: "Your own Postgres + Storage",
    icon: Database,
  },
  {
    id: "r2-s3",
    title: "Cloudflare R2 / S3",
    subtitle: "Object storage for media",
    icon: Cloud,
  },
];

export function StorageSlotModal({
  open,
  onOpenChange,
  slotId,
  existingSlot,
  existingCompanionToken,
  onSaved,
}: StorageSlotModalProps) {
  const isEditing = Boolean(existingSlot);

  const [provider, setProvider] = useState<StorageProviderType>("local-companion");
  const [label, setLabel] = useState("");

  // Local Companion fields
  const [baseUrl, setBaseUrl] = useState(DEFAULT_LOCAL_COMPANION_URL);
  const [apiToken, setApiToken] = useState("");

  // Personal Supabase fields
  const [projectUrl, setProjectUrl] = useState("");
  const [anonKey, setAnonKey] = useState("");
  const [supabaseBucket, setSupabaseBucket] = useState(DEFAULT_SUPABASE_BUCKET);

  // Cloudflare R2 / S3 fields
  const [endpointUrl, setEndpointUrl] = useState("");
  const [r2Bucket, setR2Bucket] = useState("");
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [publicUrl, setPublicUrl] = useState("");

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setTestResult(null);

    if (existingSlot) {
      setProvider(existingSlot.provider);
      setLabel(existingSlot.label);

      if (existingSlot.provider === "local-companion") {
        const pub = existingSlot.publicConfig as LocalCompanionPublicConfig;
        setBaseUrl(pub.baseUrl || DEFAULT_LOCAL_COMPANION_URL);
        setApiToken("");
      } else if (existingSlot.provider === "personal-supabase") {
        const pub = existingSlot.publicConfig as PersonalSupabasePublicConfig;
        setProjectUrl(pub.projectUrl || "");
        setSupabaseBucket(pub.bucketName || DEFAULT_SUPABASE_BUCKET);
        setAnonKey("");
      } else {
        const pub = existingSlot.publicConfig as R2S3PublicConfig;
        setEndpointUrl(pub.endpointUrl || "");
        setR2Bucket(pub.bucketName || "");
        setPublicUrl(pub.publicUrl || "");
        setAccessKeyId("");
        setSecretAccessKey("");
      }
    } else {
      setProvider("local-companion");
      setLabel("");
      setBaseUrl(DEFAULT_LOCAL_COMPANION_URL);
      setApiToken("");
      setProjectUrl("");
      setAnonKey("");
      setSupabaseBucket(DEFAULT_SUPABASE_BUCKET);
      setEndpointUrl("");
      setR2Bucket("");
      setAccessKeyId("");
      setSecretAccessKey("");
      setPublicUrl("");
    }
  }, [open, existingSlot]);

  function buildPayload() {
    if (provider === "local-companion") {
      return {
        publicConfig: { baseUrl: baseUrl.trim() || DEFAULT_LOCAL_COMPANION_URL },
        credentials: apiToken.trim() ? { apiToken: apiToken.trim() } : undefined,
      };
    }
    if (provider === "personal-supabase") {
      return {
        publicConfig: {
          projectUrl: projectUrl.trim(),
          bucketName: supabaseBucket.trim() || DEFAULT_SUPABASE_BUCKET,
        },
        credentials: anonKey.trim() ? { anonKey: anonKey.trim() } : undefined,
      };
    }
    return {
      publicConfig: {
        endpointUrl: endpointUrl.trim(),
        bucketName: r2Bucket.trim(),
        publicUrl: publicUrl.trim(),
      },
      credentials:
        accessKeyId.trim() || secretAccessKey.trim()
          ? {
              accessKeyId: accessKeyId.trim(),
              secretAccessKey: secretAccessKey.trim(),
            }
          : undefined,
    };
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);

    try {
      if (provider === "local-companion") {
        const effectiveToken = apiToken.trim() || existingCompanionToken || "";
        const res = await testLocalCompanionHealth(
          baseUrl.trim() || DEFAULT_LOCAL_COMPANION_URL,
          effectiveToken,
          3000
        );
        if (res.ok) {
          setTestResult({
            ok: true,
            message: res.version
              ? `Connected to Local Companion Server (v${res.version})`
              : "Connected to Local Companion Server",
          });
        } else {
          setTestResult({
            ok: false,
            message: res.error || "Could not reach Local Companion Server.",
          });
        }
      } else {
        const { publicConfig, credentials } = buildPayload();
        const res = await testStorageSlotConnectionAction({
          slotId: isEditing ? slotId : undefined,
          provider,
          publicConfig,
          credentials,
        });
        setTestResult({
          ok: res.ok,
          message: res.ok
            ? "Connection verified successfully."
            : res.error || "Connection test failed.",
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Connection test failed.",
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const resolvedLabel =
      label.trim() ||
      (provider === "local-companion"
        ? "Local Companion"
        : provider === "personal-supabase"
          ? "Personal Supabase"
          : "Cloudflare R2");

    setSaving(true);
    try {
      const { publicConfig, credentials } = buildPayload();
      const res = await saveStorageSlotAction({
        slotId,
        provider,
        label: resolvedLabel,
        publicConfig,
        credentials,
        lastStatus: testResult ? (testResult.ok ? "connected" : "offline") : undefined,
      });

      if (res.error || !res.data) {
        toast.error(res.error || "Failed to save storage slot.");
        return;
      }

      toast.success(`Saved ${res.data.label} to ${slotId === "slot-1" ? "Slot 1" : "Slot 2"}.`);
      onSaved(res.data);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save storage slot.");
    } finally {
      setSaving(false);
    }
  }

  const slotLabel = slotId === "slot-1" ? "Database Slot 1" : "Database Slot 2";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg bg-zinc-950 border border-dashed border-zinc-700/80 text-zinc-100">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">
            {isEditing ? `Configure ${slotLabel}` : `Connect ${slotLabel}`}
          </DialogTitle>
          <DialogDescription className="text-zinc-400 text-xs">
            Credentials are encrypted with AES-256-GCM before being saved. Choose a backend for
            storing flashcards and media.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4">
          {/* Provider Selector */}
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-400">Storage Provider</Label>
            <div className="grid grid-cols-3 gap-2">
              {PROVIDER_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const selected = provider === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setProvider(opt.id);
                      setTestResult(null);
                    }}
                    className={cn(
                      "flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-all cursor-pointer",
                      selected
                        ? "border-white/70 bg-white/10 text-white shadow-[0_0_14px_-4px_rgba(255,255,255,0.35)]"
                        : "border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-medium leading-tight">{opt.title}</span>
                    <span className="text-[10px] text-zinc-500 leading-tight">{opt.subtitle}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Connection Label */}
          <div className="space-y-1.5">
            <Label htmlFor="slot-label" className="text-xs">
              Connection Label
            </Label>
            <Input
              id="slot-label"
              placeholder={
                provider === "local-companion"
                  ? "e.g. Home PC Companion"
                  : provider === "personal-supabase"
                    ? "e.g. My Japanese Supabase"
                    : "e.g. My R2 Media Bucket"
              }
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>

          {/* Provider-specific fields */}
          {provider === "local-companion" && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="companion-url" className="text-xs">
                  Base URL
                </Label>
                <Input
                  id="companion-url"
                  placeholder={DEFAULT_LOCAL_COMPANION_URL}
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="companion-token" className="text-xs">
                  API Token
                  {isEditing && existingSlot?.provider === "local-companion" && (
                    <span className="ml-1.5 text-[11px] text-zinc-500">
                      (leave blank to keep saved token)
                    </span>
                  )}
                </Label>
                <Input
                  id="companion-token"
                  type="password"
                  placeholder="Bearer token from Local Companion Server"
                  value={apiToken}
                  onChange={(e) => setApiToken(e.target.value)}
                  required={!(isEditing && existingSlot?.provider === "local-companion")}
                />
              </div>
            </>
          )}

          {provider === "personal-supabase" && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="sb-url" className="text-xs">
                  Project URL
                </Label>
                <Input
                  id="sb-url"
                  placeholder="https://your-project.supabase.co"
                  value={projectUrl}
                  onChange={(e) => setProjectUrl(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sb-key" className="text-xs">
                  Anon / Publishable Key
                  {isEditing && existingSlot?.provider === "personal-supabase" && (
                    <span className="ml-1.5 text-[11px] text-zinc-500">
                      (leave blank to keep saved key)
                    </span>
                  )}
                </Label>
                <Input
                  id="sb-key"
                  type="password"
                  placeholder="eyJhbGciOiJIUzI1NiIs..."
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                  required={!(isEditing && existingSlot?.provider === "personal-supabase")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sb-bucket" className="text-xs">
                  Storage Bucket Name
                </Label>
                <Input
                  id="sb-bucket"
                  placeholder={DEFAULT_SUPABASE_BUCKET}
                  value={supabaseBucket}
                  onChange={(e) => setSupabaseBucket(e.target.value)}
                  required
                />
              </div>
            </>
          )}

          {provider === "r2-s3" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="r2-endpoint" className="text-xs">
                    Endpoint URL
                  </Label>
                  <Input
                    id="r2-endpoint"
                    placeholder="https://<account>.r2.cloudflarestorage.com"
                    value={endpointUrl}
                    onChange={(e) => setEndpointUrl(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="r2-bucket" className="text-xs">
                    Bucket Name
                  </Label>
                  <Input
                    id="r2-bucket"
                    placeholder="flashtar-media"
                    value={r2Bucket}
                    onChange={(e) => setR2Bucket(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="r2-akid" className="text-xs">
                    Access Key ID
                  </Label>
                  <Input
                    id="r2-akid"
                    type="password"
                    placeholder={
                      isEditing && existingSlot?.provider === "r2-s3"
                        ? "Leave blank to keep saved"
                        : "Access Key ID"
                    }
                    value={accessKeyId}
                    onChange={(e) => setAccessKeyId(e.target.value)}
                    required={!(isEditing && existingSlot?.provider === "r2-s3")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="r2-secret" className="text-xs">
                    Secret Access Key
                  </Label>
                  <Input
                    id="r2-secret"
                    type="password"
                    placeholder={
                      isEditing && existingSlot?.provider === "r2-s3"
                        ? "Leave blank to keep saved"
                        : "Secret Access Key"
                    }
                    value={secretAccessKey}
                    onChange={(e) => setSecretAccessKey(e.target.value)}
                    required={!(isEditing && existingSlot?.provider === "r2-s3")}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r2-public" className="text-xs">
                  Public / Base URL
                </Label>
                <Input
                  id="r2-public"
                  placeholder="https://media.yourdomain.com"
                  value={publicUrl}
                  onChange={(e) => setPublicUrl(e.target.value)}
                  required
                />
              </div>
            </>
          )}

          {/* Inline Test Connection Status */}
          {testResult && (
            <div
              className={cn(
                "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs",
                testResult.ok
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-red-500/40 bg-red-500/10 text-red-300"
              )}
            >
              {testResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleTestConnection}
              disabled={testing || saving}
              className="gap-1.5 border-zinc-700 hover:bg-zinc-800"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PlugZap className="h-3.5 w-3.5" />
              )}
              Test Connection
            </Button>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Save
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
