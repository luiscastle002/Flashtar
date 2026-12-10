/**
 * One-off read-only backup script for a single Supabase user account.
 *
 * Usage:
 *   node scripts/backup-user.ts [email]
 *
 * Defaults to "luiscastle002@gmail.com".
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local
 * and writes a complete JSON snapshot to backups/<prefix>-<YYYY-MM-DD>.json.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const TARGET_EMAIL = process.argv[2] ?? "luiscastle002@gmail.com";
const PAGE_SIZE = 1000;
const IN_CHUNK_SIZE = 100;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

type Row = Record<string, unknown>;

interface FetchResult {
  rows: Row[];
  warning?: string;
}

function loadEnvLocal(envPath: string): Record<string, string> {
  if (!fs.existsSync(envPath)) {
    throw new Error(`.env.local not found at ${envPath}`);
  }
  const content = fs.readFileSync(envPath, "utf8");
  const env: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Paginates through all rows matching `column = value` (1,000 rows per page).
 */
async function fetchAllEq(
  supabase: SupabaseClient,
  table: string,
  column: string,
  value: string,
  orderColumn?: string
): Promise<FetchResult> {
  const allRows: Row[] = [];
  let offset = 0;
  let expectedCount: number | null = null;

  while (true) {
    let query = supabase
      .from(table)
      .select("*", offset === 0 ? { count: "exact" } : undefined)
      .eq(column, value);

    if (orderColumn) {
      query = query.order(orderColumn, { ascending: true });
    }

    const { data, error, count } = await query.range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      return { rows: allRows, warning: `${table}: ${error.message}` };
    }

    if (offset === 0 && typeof count === "number") {
      expectedCount = count;
    }

    const batch = (data ?? []) as Row[];
    allRows.push(...batch);

    if (batch.length < PAGE_SIZE) {
      break;
    }
    offset += PAGE_SIZE;
  }

  if (expectedCount !== null && allRows.length !== expectedCount) {
    return {
      rows: allRows,
      warning: `${table}: fetched ${allRows.length} rows but exact count reported ${expectedCount}`,
    };
  }

  return { rows: allRows };
}

/**
 * Chunks an array of foreign-key IDs and paginates through all matching rows.
 */
async function fetchAllIn(
  supabase: SupabaseClient,
  table: string,
  column: string,
  ids: string[],
  orderColumn = "id"
): Promise<FetchResult> {
  if (ids.length === 0) {
    return { rows: [] };
  }

  const allRows: Row[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < ids.length; i += IN_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + IN_CHUNK_SIZE);
    let offset = 0;

    while (true) {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .in(column, chunk)
        .order(orderColumn, { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) {
        warnings.push(`${table} (chunk ${i / IN_CHUNK_SIZE}): ${error.message}`);
        break;
      }

      const batch = (data ?? []) as Row[];
      allRows.push(...batch);

      if (batch.length < PAGE_SIZE) {
        break;
      }
      offset += PAGE_SIZE;
    }
  }

  return {
    rows: allRows,
    warning: warnings.length > 0 ? warnings.join("; ") : undefined,
  };
}

function deduplicateById(rows: Row[]): Row[] {
  const seen = new Map<string, Row>();
  for (const row of rows) {
    const id = String(row.id ?? JSON.stringify(row));
    if (!seen.has(id)) {
      seen.set(id, row);
    }
  }
  return Array.from(seen.values());
}

async function main() {
  const env = loadEnvLocal(path.join(ROOT_DIR, ".env.local"));
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log(`Looking up user_id for ${TARGET_EMAIL}...`);

  const { data: profileMatches, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .ilike("email", TARGET_EMAIL);

  if (profileError) {
    throw new Error(`Failed querying profiles: ${profileError.message}`);
  }
  if (!profileMatches || profileMatches.length === 0) {
    throw new Error(`No profile found for email: ${TARGET_EMAIL}`);
  }
  if (profileMatches.length > 1) {
    throw new Error(`Multiple profiles matched ${TARGET_EMAIL}; aborting to avoid ambiguity.`);
  }

  const profileRow = profileMatches[0] as Row;
  const userId = String(profileRow.id);
  console.log(`Found user_id: ${userId}`);

  const tables: Record<string, Row[]> = {};
  const rowCounts: Record<string, number> = {};
  const warnings: string[] = [];

  const record = (tableName: string, result: FetchResult) => {
    tables[tableName] = result.rows;
    rowCounts[tableName] = result.rows.length;
    if (result.warning) {
      warnings.push(result.warning);
    }
  };

  // 1. Profile (direct id match)
  record("profiles", { rows: [profileRow] });

  // 2. Direct user_id tables
  const directUserTables: Array<{ name: string; orderColumn?: string }> = [
    { name: "subscriptions", orderColumn: "id" },
    { name: "decks", orderColumn: "id" },
    { name: "ai_generations", orderColumn: "id" },
    { name: "study_decks", orderColumn: "id" },
    { name: "study_cards", orderColumn: "id" },
    { name: "study_sessions", orderColumn: "id" },
    { name: "review_logs", orderColumn: "id" },
    { name: "user_study_stats", orderColumn: "id" },
    { name: "imports", orderColumn: "id" },
    { name: "media_assets", orderColumn: "id" },
    { name: "saved_prompts", orderColumn: "id" },
    { name: "youtube_import_analytics", orderColumn: "id" },
    { name: "user_google_drive_connections", orderColumn: "user_id" },
    { name: "audio_files", orderColumn: "id" },
    { name: "audio_usage", orderColumn: "user_id" },
    { name: "audio_usage_history", orderColumn: "id" },
    { name: "media_upload_queue", orderColumn: "id" },
    { name: "audio_credit_reservations", orderColumn: "id" },
    { name: "paddle_checkout_sessions", orderColumn: "id" },
    { name: "user_feedback", orderColumn: "id" },
  ];

  for (const t of directUserTables) {
    const res = await fetchAllEq(supabase, t.name, "user_id", userId, t.orderColumn);
    record(t.name, res);
  }

  // 3. Indirectly linked user-scoped tables
  const deckIds = (tables.decks ?? []).map((d) => String(d.id));
  const flashcardsRes = await fetchAllIn(supabase, "flashcards", "deck_id", deckIds, "id");
  record("flashcards", flashcardsRes);

  const studyDeckIds = (tables.study_decks ?? []).map((d) => String(d.id));
  const deckSettingsRes = await fetchAllIn(
    supabase,
    "deck_study_settings",
    "study_deck_id",
    studyDeckIds,
    "id"
  );
  record("deck_study_settings", deckSettingsRes);

  const flashcardIds = (tables.flashcards ?? []).map((c) => String(c.id));
  const audioFileIds = (tables.audio_files ?? []).map((a) => String(a.id));
  const cardAudiosByCard = await fetchAllIn(supabase, "card_audios", "flashcard_id", flashcardIds, "id");
  const cardAudiosByFile = await fetchAllIn(supabase, "card_audios", "audio_file_id", audioFileIds, "id");
  const cardAudiosCombined = deduplicateById([
    ...cardAudiosByCard.rows,
    ...cardAudiosByFile.rows,
  ]);
  const cardAudioWarnings = [cardAudiosByCard.warning, cardAudiosByFile.warning]
    .filter(Boolean)
    .join("; ");
  record("card_audios", {
    rows: cardAudiosCombined,
    warning: cardAudioWarnings || undefined,
  });

  const totalRows = Object.values(rowCounts).reduce((sum, n) => sum + n, 0);
  const now = new Date();
  const dateStamp = formatLocalDate(now);
  const emailPrefix = TARGET_EMAIL.split("@")[0].replace(/[^a-zA-Z0-9._-]/g, "_");
  const backupsDir = path.join(ROOT_DIR, "backups");
  fs.mkdirSync(backupsDir, { recursive: true });
  const outputPath = path.join(backupsDir, `${emailPrefix}-${dateStamp}.json`);

  const payload = {
    metadata: {
      email: TARGET_EMAIL,
      user_id: userId,
      exported_at: now.toISOString(),
      total_tables: Object.keys(tables).length,
      total_rows: totalRows,
      row_counts: rowCounts,
      warnings,
    },
    tables,
  };

  fs.writeFileSync(outputPath, JSON.stringify(payload, null, 2), "utf8");

  const stats = fs.statSync(outputPath);
  const sizeKb = (stats.size / 1024).toFixed(1);

  console.log(`\nBackup written to: ${outputPath} (${sizeKb} KB)`);
  console.log("\nRow counts per table:");
  console.log("--------------------------------------------");
  for (const [tableName, count] of Object.entries(rowCounts)) {
    console.log(`${tableName.padEnd(32)} ${String(count).padStart(8)}`);
  }
  console.log("--------------------------------------------");
  console.log(`${"TOTAL".padEnd(32)} ${String(totalRows).padStart(8)}`);

  if (warnings.length > 0) {
    console.warn("\nWarnings:");
    for (const w of warnings) {
      console.warn(`  - ${w}`);
    }
  }
}

main().catch((err) => {
  console.error("Backup failed:", err);
  process.exit(1);
});
