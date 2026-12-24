import { SettingsClient } from "@/components/settings/settings-client";
import { getCurrentUser, getProfile } from "@/lib/queries/user";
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
  let activeStorageSlot: StorageSlotId = "default-supabase";
  let storageSlots: StorageSlotPublicInfo[] = [];
  let companionConfigs: LocalCompanionClientConfig[] = [];

  if (user) {
    const [p, storageRes, companionRes] = await Promise.all([
      getProfile(),
      getStorageSlotsAction(),
      getClientCompanionConfigsAction(),
    ]);
    profile = p;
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
        isGuest={!user}
      />
    </DashboardShell>
  );
}
