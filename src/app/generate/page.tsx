import { redirect } from "next/navigation";
import { GenerateForm } from "@/components/generate/generate-form";
import { getProfile, getGoogleDriveConnection, getCurrentUser } from "@/lib/queries/user";
import { getSavedPrompts } from "@/actions/prompts";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";

export default async function GeneratePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [profile, prompts, googleConnection] = await Promise.all([
    getProfile(),
    getSavedPrompts(),
    getGoogleDriveConnection(user.id),
  ]);

  return (
    <DashboardShell currentPath="/generate" profile={profile}>
      <GenerateForm
        profile={profile}
        initialPrompts={prompts}
        googleConnected={!!googleConnection && googleConnection.connection_status === "connected"}
      />
    </DashboardShell>
  );
}
