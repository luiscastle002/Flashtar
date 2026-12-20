import { NextResponse } from "next/server";

/**
 * Google Drive BYOS audio proxy has been deprecated in favor of
 * Flashtar's Multi-Database & Media Storage slots (Local Companion, Personal Supabase, R2/S3).
 */
export async function GET() {
  return NextResponse.json(
    {
      error:
        "Google Drive storage has been replaced by Database & Media Storage slots in Settings.",
    },
    { status: 410 }
  );
}
