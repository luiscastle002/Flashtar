"use client";

import { useState, useEffect, useRef } from "react";
import { CreditCard, User, Key, Mail, Loader2, RefreshCw, Settings } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, FramedCard } from "@/components/ui/framed";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import type { Profile, StorageSlotId } from "@/types";
import type { LocalCompanionClientConfig, StorageSlotPublicInfo } from "@/lib/storage/types";
import { createClient } from "@/lib/supabase/client";
import { changePassword, changeEmail } from "@/actions/auth";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { compressToIcon, getProfileAvatarDisplayUrl } from "@/lib/utils/image";
import { updateProfileAvatar, resetToGoogleAvatar, getGoogleAvatar } from "@/actions/profile";
import { formatError } from "@/lib/errors";
import { StorageSlotsSection } from "@/components/settings/storage-slots-section";

const AUDIO_ACTION_LABELS: Record<string, string> = {
  monthly_grant: "Monthly Credit Grant",
  tts_generation: "Text-to-Speech Generation",
  rollback_failed_upload: "Failed Upload Rollback",
  manual_deduction: "Manual Deduction",
  unknown: "Action",
};


interface SettingsClientProps {
  profile: Profile | null;
  activeStorageSlot: StorageSlotId;
  storageSlots: StorageSlotPublicInfo[];
  companionConfigs: LocalCompanionClientConfig[];
  audioUsage: {
    monthly_limit: number;
    used_this_month: number;
    period_start: string;
    period_end: string;
  } | null;
  audioHistory: Array<{
    id: string;
    characters_consumed: number;
    action_type: string;
    created_at: string;
    source_details?: unknown;
  }>;
  isGuest?: boolean;
}

export function SettingsClient({ 
  profile, 
  activeStorageSlot,
  storageSlots,
  companionConfigs,
  audioUsage,
  audioHistory,
  isGuest = false
}: SettingsClientProps) {
  const formatDate = (dateStr: string) => {
    try {
      return new Intl.DateTimeFormat("en", {
        year: "numeric",
        month: "numeric",
        day: "numeric",
      }).format(new Date(dateStr));
    } catch {
      return dateStr;
    }
  };

  const formatDateTime = (dateStr: string) => {
    try {
      return new Intl.DateTimeFormat("en", {
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      }).format(new Date(dateStr));
    } catch {
      return dateStr;
    }
  };

  const [isEmailUser, setIsEmailUser] = useState(false);
  const [checkingUser, setCheckingUser] = useState(true);
  const [newEmail, setNewEmail] = useState("");
  const [emailLoading, setEmailLoading] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);

  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [googleAvatarUrl, setGoogleAvatarUrl] = useState<string | null>(null);
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(profile);

  useEffect(() => {
    setCurrentProfile(profile);
  }, [profile]);

  useEffect(() => {
    if (isGuest) return;
    getGoogleAvatar().then((url) => setGoogleAvatarUrl(url));
  }, [isGuest]);

  const initials = currentProfile?.full_name
    ? currentProfile.full_name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()
    : currentProfile?.email?.slice(0, 2).toUpperCase() ?? "U";

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    if (isGuest) {
      router.push("/login");
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size exceeds 5MB limit.");
      return;
    }

    const allowedTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      toast.error("Unsupported file format. Please upload PNG, JPG, or WEBP.");
      return;
    }

    setAvatarUploading(true);

    try {
      const compressedBlob = await compressToIcon(file, 256);

      const clientSupabase = createClient();
      const { data: { user } } = await clientSupabase.auth.getUser();
      if (!user) {
        toast.error("User session not found.");
        setAvatarUploading(false);
        return;
      }

      const fileName = `${user.id}.webp`;
      
      const { error: uploadError } = await clientSupabase.storage
        .from("profile-icons")
        .upload(fileName, compressedBlob, {
          contentType: "image/webp",
          upsert: true,
        });

      if (uploadError) {
        toast.error(`Failed to resolve avatar URL: ${uploadError.message}`);
        setAvatarUploading(false);
        return;
      }

      const dbPath = `profile-icons/${fileName}`;
      const res = await updateProfileAvatar(dbPath);

      if (res.error) {
        toast.error(formatError(res.error));
      } else {
        toast.success("Profile picture updated successfully!");
        if (res.data) {
          setCurrentProfile(res.data as Profile);
        }
        router.refresh();
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to resolve avatar URL");
    } finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRemoveAvatar() {
    if (isGuest) {
      router.push("/login");
      return;
    }
    setAvatarUploading(true);
    try {
      const res = await resetToGoogleAvatar();
      if (res.error) {
        toast.error(formatError(res.error));
      } else {
        toast.success("Profile picture removed.");
        if (res.data) {
          setCurrentProfile(res.data as Profile);
        }
        router.refresh();
      }
    } catch {
      toast.error("Failed to resolve avatar URL");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleUseGoogleAvatar() {
    if (isGuest) {
      router.push("/login");
      return;
    }
    if (!googleAvatarUrl) {
      toast.error("No Google profile photo available.");
      return;
    }
    setAvatarUploading(true);
    try {
      const res = await resetToGoogleAvatar();
      if (res.error) {
        toast.error(formatError(res.error));
      } else {
        toast.success("Switched to Google profile photo.");
        if (res.data) {
          setCurrentProfile(res.data as Profile);
        }
        router.refresh();
      }
    } catch {
      toast.error("Failed to resolve avatar URL");
    } finally {
      setAvatarUploading(false);
    }
  }

  useEffect(() => {
    if (isGuest) {
      setCheckingUser(false);
      return;
    }

    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        const emailIdentity = user.identities?.some((id) => id.provider === "email");
        setIsEmailUser(!!emailIdentity);
      }
      setCheckingUser(false);
    });
  }, [isGuest]);

  async function handleEmailChange(e: React.FormEvent) {
    e.preventDefault();
    if (isGuest) {
      router.push("/login");
      return;
    }
    if (!newEmail) return;
    setEmailLoading(true);
    try {
      const formData = new FormData();
      formData.append("email", newEmail);
      const res = await changeEmail(formData);
      if (res.error) {
        toast.error(formatError(res.error));
      } else {
        toast.success("Email change requested.");
        setNewEmail("");
      }
    } catch {
      toast.error("Failed to request email change.");
    } finally {
      setEmailLoading(false);
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    if (isGuest) {
      router.push("/login");
      return;
    }
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }
    setPasswordLoading(true);
    try {
      const formData = new FormData();
      if (currentPassword) {
        formData.append("currentPassword", currentPassword);
      }
      formData.append("newPassword", newPassword);
      formData.append("confirmPassword", confirmPassword);

      const res = await changePassword(formData);
      if (res.error) {
        toast.error(formatError(res.error));
      } else {
        toast.success("Password updated successfully!");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch {
      toast.error("Failed to update password.");
    } finally {
      setPasswordLoading(false);
    }
  }

  return (
    <div className="w-full space-y-6 px-1 sm:px-2">
        <PageHeader
          icon={<Settings className="h-7 w-7 sm:h-8 sm:w-8 text-primary" />}
          title="Settings"
          subtitle="Manage your account and preferences"
        />

        <div className="max-w-3xl space-y-6">
        <FramedCard>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display">
              <User className="h-5 w-5" />
              Profile
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Profile Picture Section */}
            <div className="flex flex-col sm:flex-row items-center gap-6 pb-6 border-b border-border">
              <div className="relative shrink-0">
                <Avatar className="h-24 w-24 border-2 border-border shadow-sm">
                  <AvatarImage 
                    src={getProfileAvatarDisplayUrl(currentProfile) ?? undefined} 
                    alt={currentProfile?.full_name ?? ""} 
                  />
                  <AvatarFallback className="text-xl font-bold bg-muted text-muted-foreground">{initials}</AvatarFallback>
                </Avatar>
                {avatarUploading && (
                  <div className="absolute inset-0 bg-background/60 backdrop-blur-sm rounded-full flex items-center justify-center">
                    <Loader2 className="h-6 w-6 text-primary animate-spin" />
                  </div>
                )}
              </div>
              
              <div className="space-y-2 text-center sm:text-left">
                <h3 className="text-sm font-semibold">Profile Picture</h3>
                <p className="text-xs text-muted-foreground">
                  PNG, JPG, or WEBP. Max 5MB (automatically compressed to 256x256 WebP).
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept=".png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={handleFileSelect}
                    disabled={avatarUploading}
                  />
                  
                  {currentProfile?.avatar_type === "custom" ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => (isGuest ? router.push("/login") : fileInputRef.current?.click())}
                        disabled={avatarUploading}
                      >
                        Replace Photo
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={handleRemoveAvatar}
                        disabled={avatarUploading}
                      >
                        Remove Photo
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => (isGuest ? router.push("/login") : fileInputRef.current?.click())}
                      disabled={avatarUploading}
                    >
                      Upload Photo
                    </Button>
                  )}
                  
                  {googleAvatarUrl && currentProfile?.avatar_type !== "google" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleUseGoogleAvatar}
                      disabled={avatarUploading}
                    >
                      Use Google Photo
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Email</Label>
              <Input value={profile?.email ?? ""} disabled />
            </div>
            <div className="space-y-2">
              <Label>Full Name</Label>
              <Input value={profile?.full_name ?? ""} disabled />
            </div>
          </CardContent>
        </FramedCard>
        
        {/* Database & Media Storage Section */}
        <StorageSlotsSection
          initialActiveSlot={activeStorageSlot}
          initialSlots={storageSlots}
          companionConfigs={companionConfigs}
          isGuest={isGuest}
        />

        {/* Audio Usage & Credits Card */}
        <FramedCard className="overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl font-display">
              <CreditCard className="h-5 w-5 text-primary" />
              Audio Character Credits
            </CardTitle>
            <CardDescription className="text-sm">
              Generating text-to-speech audio consumes character credits. Your credits reset monthly based on your subscription.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {audioUsage ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between items-end text-sm">
                    <span className="font-medium text-muted-foreground">
                      {`${audioUsage.used_this_month.toLocaleString("en")} / ${audioUsage.monthly_limit.toLocaleString("en")} characters used this month`}
                    </span>
                    <span className="text-xs font-semibold text-foreground">
                      {Math.max(0, 100 - Math.round((audioUsage.used_this_month / audioUsage.monthly_limit) * 100))}% remaining
                    </span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-muted overflow-hidden border border-border/50">
                    <div 
                      className={`h-full rounded-full transition-all duration-500 ${
                        audioUsage.used_this_month >= audioUsage.monthly_limit 
                          ? "bg-destructive" 
                          : audioUsage.used_this_month / audioUsage.monthly_limit > 0.8 
                            ? "bg-yellow-500" 
                            : "bg-gradient-to-r from-zinc-400 to-zinc-200 dark:from-zinc-400 dark:to-white"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, (audioUsage.used_this_month / audioUsage.monthly_limit) * 100))}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {`Next reset on ${formatDate(audioUsage.period_end)}`}
                  </p>
                </div>

                {/* Credit Usage History Logs */}
                <div className="space-y-3 pt-2">
                  <h4 className="text-sm font-semibold flex items-center gap-1.5">
                    <RefreshCw className="h-4 w-4 text-muted-foreground" />
                    Audio Generation Log
                  </h4>
                  {audioHistory.length > 0 ? (
                    <div className="border border-border rounded-xl divide-y divide-border overflow-hidden bg-muted/10 max-h-[220px] overflow-y-auto custom-scrollbar">
                      {audioHistory.map((item) => (
                        <div key={item.id} className="flex justify-between items-center p-3 text-xs hover:bg-muted/30 transition-all duration-200">
                          <div className="space-y-1 text-left">
                            <p className="font-medium">
                              {AUDIO_ACTION_LABELS[item.action_type] ?? item.action_type}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {formatDateTime(item.created_at)}
                            </p>
                          </div>
                          <div className="text-right">
                            <span className={`font-mono font-semibold ${
                              item.characters_consumed > 0 
                                ? "text-amber-500 dark:text-amber-400" 
                                : item.characters_consumed < 0 
                                  ? "text-green-500 dark:text-green-400"
                                  : "text-muted-foreground"
                            }`}>
                              {item.characters_consumed > 0 ? `-${item.characters_consumed}` : item.characters_consumed < 0 ? `+${Math.abs(item.characters_consumed)}` : "0"} {Math.abs(item.characters_consumed) === 1 ? "character" : "characters"}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic text-center py-4 bg-muted/20 border border-dashed border-border rounded-xl">
                      No recent generation logs.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground animate-pulse">Loading usage credits...</p>
            )}
          </CardContent>
        </FramedCard>

        <FramedCard>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display">
              <Mail className="h-5 w-5" />
              Change Email
            </CardTitle>
            <CardDescription>
              Update your account email address. Confirmation links will be sent to both your current and new email addresses.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleEmailChange} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="new-email">New Email Address</Label>
                <Input
                  id="new-email"
                  type="email"
                  placeholder="new@example.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" disabled={emailLoading}>
                {emailLoading ? "Updating..." : "Update Email"}
              </Button>
            </form>
          </CardContent>
        </FramedCard>

        <FramedCard>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display">
              <Key className="h-5 w-5" />
              Change Password
            </CardTitle>
            <CardDescription>
              Update your security credentials.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {checkingUser ? (
              <p className="text-sm text-muted-foreground animate-pulse">Checking credentials status...</p>
            ) : isEmailUser ? (
              <form onSubmit={handlePasswordChange} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="current-password">Current Password</Label>
                  <Input
                    id="current-password"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-password">New Password</Label>
                  <Input
                    id="new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Confirm Password</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" disabled={passwordLoading}>
                  {passwordLoading ? "Updating..." : "Update Password"}
                </Button>
              </form>
            ) : (
              <p className="text-sm text-muted-foreground">
                You are currently signed in using Google/OAuth. Password management is handled by your identity provider.
              </p>
            )}
          </CardContent>
        </FramedCard>
        </div>
      </div>
  );
}
