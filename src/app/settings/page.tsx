import { SettingsClient } from "@/components/settings/settings-client";
import {
  getCurrentUser,
  getProfile,
  getOrCreateAudioUsage,
  getAudioUsageHistory,
} from "@/lib/queries/user";
import {
  getClientCompanionConfigsAction,
  getStorageSlotsAction,
} from "@/actions/storage-slots";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import type { StorageSlotId } from "@/types";
import type { LocalCompanionClientConfig, StorageSlotPublicInfo } from "@/lib/storage/types";

export default async function SettingsPage() {
  const user = await getCurrentUser();

  let profile = null;
  let audioUsage = null;
  let audioHistory: Awaited<ReturnType<typeof getAudioUsageHistory>> = [];
  let activeStorageSlot: StorageSlotId = "default-supabase";
  let storageSlots: StorageSlotPublicInfo[] = [];
  let companionConfigs: LocalCompanionClientConfig[] = [];

  if (user) {
    const [p, u, h, storageRes, companionRes] = await Promise.all([
      getProfile(),
      getOrCreateAudioUsage(user.id),
      getAudioUsageHistory(user.id),
      getStorageSlotsAction(),
      getClientCompanionConfigsAction(),
    ]);
    profile = p;
    audioUsage = u;
    audioHistory = h;
    if (storageRes.data) {
      activeStorageSlot = storageRes.data.activeSlot;
      storageSlots = storageRes.data.slots;
    }
    companionConfigs = companionRes.configs ?? [];
  }

  return (
    <DashboardShell currentPath="/settings" profile={profile}>
      <SettingsClient
        profile={profile}
        activeStorageSlot={activeStorageSlot}
        storageSlots={storageSlots}
        companionConfigs={companionConfigs}
        audioUsage={audioUsage ?? null}
        audioHistory={audioHistory ?? []}
        isGuest={!user}
      />
    </DashboardShell>
  );
}
