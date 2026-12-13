import { SettingsClient } from "@/components/settings/settings-client";
import { 
  getCurrentUser, 
  getProfile, 
  getGoogleDriveConnection,
  getOrCreateAudioUsage,
  getAudioUsageHistory,
  hasQuotaExceededJobs
} from "@/lib/queries/user";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";

export default async function SettingsPage() {
  const user = await getCurrentUser();

  let profile = null;
  let googleConnection = null;
  let audioUsage = null;
  let audioHistory: Awaited<ReturnType<typeof getAudioUsageHistory>> = [];
  let hasQuotaExceeded = false;

  if (user) {
    const [p, g, u, h, q] = await Promise.all([
      getProfile(),
      getGoogleDriveConnection(user.id),
      getOrCreateAudioUsage(user.id),
      getAudioUsageHistory(user.id),
      hasQuotaExceededJobs(user.id),
    ]);
    profile = p;
    googleConnection = g;
    audioUsage = u;
    audioHistory = h;
    hasQuotaExceeded = q;
  }

  return (
    <DashboardShell currentPath="/settings" profile={profile}>
      <SettingsClient 
        profile={profile} 
        googleConnection={googleConnection ?? null}
        audioUsage={audioUsage ?? null}
        audioHistory={audioHistory ?? []}
        hasQuotaExceeded={hasQuotaExceeded}
        isGuest={!user}
      />
    </DashboardShell>
  );
}

