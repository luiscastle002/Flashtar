import { NextResponse } from "next/server";

/**
 * Legacy Google Drive media-upload worker has been deprecated in favor of
 * direct uploads to the user's active custom storage slot (Local Companion, Personal Supabase, R2/S3).
 */
export async function GET() {
  return NextResponse.json(
    {
      message:
        "Google Drive media upload worker is deprecated. Media now uploads directly to your active custom storage slot.",
    },
    { status: 410 }
  );
}
