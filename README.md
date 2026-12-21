# Flashtar

Flashtar is a free, open-source spaced-repetition flashcard web app built with Next.js 15 and Supabase — designed for fast daily reviews, rich-media language immersion (including one-click **Mizune** sentence mining), and **Multi-Database & Media Storage (Merged-Deck Model B)**.

---

## Table of Contents

1. [Core Features](#core-features)
2. [Multi-Database & Media Storage (Merged-Deck Model B)](#multi-database--media-storage-merged-deck-model-b)
3. [Rich Media & Mizune Immersion Support](#rich-media--mizune-immersion-support)
4. [Local Companion Server REST Contract](#local-companion-server-rest-contract)
5. [Technology Stack](#technology-stack)
6. [Database Schema & Migrations](#database-schema--migrations)
7. [Environment Variables](#environment-variables)
8. [Local Development](#local-development)
9. [Deployment](#deployment)

---

## Core Features

- **Study-First Experience**: Opens directly to Study Decks (`/`) with Guest Preview Mode for unregistered visitors and a dedicated `/info` overview page.
- **Spaced Repetition (SM-2)**: Configurable learning steps, graduating intervals, easy bonus, relearning steps, leech detection, and both a 0–100 Confidence Bar and classic `Again / Hard / Good / Easy` shortcuts (`Space`, `1`–`4`).
- **Deck & Card Editor**: Rich-text Tiptap editor with custom RGB/Hex color pickers, custom deck accent colors & icons, drag-and-drop card reordering, and bulk actions (edit, suspend, flag, delete).
- **Anki & CSV Interoperability**: Import `.apkg` packages (including embedded audio/images) and `.csv` files directly into your active storage slot, or export decks to `.apkg` / `.csv`.
- **Global & Per-Deck Statistics**: Study heatmap calendar, retention rate, daily review breakdown, streaks, and future due projections.

---

## Multi-Database & Media Storage (Merged-Deck Model B)

Flashtar keeps lightweight text decks on a shared **Default Supabase** backend while letting each user connect up to **2 personal external storage backends** (`slot-1` and `slot-2`) in **Settings → Database & Media Storage**:

1. **Default Supabase (Built-in, non-removable)** — Handles authentication, the master deck list, and lightweight **text-only** flashcards (no media storage, protecting shared free-tier quota).
2. **Custom Storage Slots 1 & 2** — Credentials are encrypted at rest with **AES-256-GCM** (`STORAGE_ENCRYPTION_KEY`) in `public.user_storage_slots` (strict RLS: `auth.uid() = user_id`). Supported providers:
   - **Local Companion Server** (e.g., `http://127.0.0.1:8766`) — Browser-direct HTTP JSON + Bearer token integration for local SQLite + local media files (zero cloud storage limits, ideal for Mizune sentence mining).
   - **Personal Supabase** — Stores cards in your own Supabase Postgres `study_cards` table and uploads media to your own Supabase Storage bucket (default `flashtar-media`).
   - **Cloudflare R2 / S3-Compatible** — Server-side AWS Signature V4 media uploads to your own R2/S3 bucket while keeping card text/metadata in Main Supabase.

### Merged-Deck Study & Offline Resilience
- **Unified Study Queue**: Opening `/`, `/study`, `/study/[deckId]`, or `/study/[deckId]/session` merges cards and due counts from Main Supabase + all connected custom slots linked to that `deck_id`.
- **Origin-Aware Writes**: Each loaded card is tagged with `sourceSlotId` (`"default-supabase" | "slot-1" | "slot-2"`). SRS reviews (`Again / Hard / Good / Easy`), edits, flags, suspends, and deletes automatically write back to the card's origin database.
- **Active Target Routing**: Newly imported or created cards (from Decks, CSV, or `.apkg`) and AI TTS / uploaded media automatically write to the user's currently **active** storage slot.
- **Graceful Offline Fallback**: External and local requests use a short `1.8s` timeout. If a Local Companion Server or Personal Supabase is offline, Flashtar skips only that backend's cards, displays a non-blocking banner (*"Local DB offline — showing available cards"*), and lets you study all available cards without interruption.

---

## Rich Media & Mizune Immersion Support

Flashcards support optional rich-media fields (100% backward-compatible with text-only cards):

- `sentence` — Full example sentence with strict inline HTML sanitization (`<span>`, `<b>`, `<strong>`, `<i>`, `<em>`, `<u>`, `<mark>`, `<ruby>`, `<rt>`, `<rp>`, `<br>`).
- `reading` — Kana / furigana reading displayed on the card back.
- `definition` — Structured meaning block on the card back.
- `audio_url` — Playable audio button + optional auto-play on card flip (used for both Mizune sentence audio and AI TTS audio).
- `image_url` — Scene screenshot rendered cleanly on the card back.
- `video_clip_url` — Compact HTML5 video clip player on the card back.

*(For Local Companion URLs, Flashtar automatically appends `?token=<apiToken>` to same-origin media URLs so standard `<audio>`, `<img>`, and `<video>` elements play directly without custom headers.)*

---

## Local Companion Server REST Contract

All requests include `Authorization: Bearer <token>`:

| Method & Path | Response | Purpose |
| :--- | :--- | :--- |
| `GET /health` | `200 { "ok": true, "version": "1.0.0" }` | Live connectivity check |
| `GET /decks/{deck_id}/cards` | `200 { "cards": [ ... ] }` | Fetch cards & SRS state for merged deck loading |
| `POST /decks/{deck_id}/cards` | `201 { "card": { ... } }` | Create / import cards when slot is active |
| `PATCH /cards/{card_id}` | `200 { "card": { ... } }` | Persist SRS review updates, edits, flags, suspend |
| `DELETE /cards/{card_id}` | `200 { "deleted": true }` | Delete card from local DB |
| `POST /media` | `201 { "filename": "...", "url": "..." }` | Upload `multipart/form-data` (`file`) audio/image/video |
| `GET /media/{filename}` | Binary media stream | Serve media with proper `Content-Type` & CORS (`?token=` supported) |

---

## Technology Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui (Radix UI), Tiptap, `react-colorful`.
- **Backend & Database**: Supabase (Auth, PostgreSQL, Row-Level Security), pure-Node AES-256-GCM encryption & AWS SigV4 signing.
- **Import / Export**: `sql.js` (WASM) & `ankipack` for `.apkg` import/export, native CSV import/export.
- **Audio TTS**: OpenAI TTS API (routed to the user's active custom storage slot).

---

## Database Schema & Migrations

Migrations live in `supabase/migrations/`. Key tables:

- `profiles` — User identity, avatar metadata, `is_admin`, and `active_storage_slot` (`'default-supabase' | 'slot-1' | 'slot-2'`).
- `user_storage_slots` — Per-user custom storage slot configs (`slot_id`, `provider`, `label`, `public_config`, AES-256-GCM `encrypted_credentials`, `last_status`, `last_checked_at`) with strict RLS (`auth.uid() = user_id`).
- `decks` & `flashcards` — Master decks and cards (including optional rich-media columns).
- `study_decks`, `deck_study_settings`, `study_cards` — Spaced-repetition decks, SM-2 settings, and study cards (including optional `sentence`, `reading`, `definition`, `audio_url`, `image_url`, `video_clip_url`).
- `review_logs`, `study_sessions`, `user_study_stats` — Historical review telemetry and daily aggregates.

### Latest Migration
Apply `supabase/migrations/20261221000000_multi_storage_and_rich_cards.sql` to enable Multi-Database & Media Storage slots and Mizune rich-media columns.

---

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

```env
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Storage Slot Credential Encryption (AES-256-GCM)
# Backward-compatible with DRIVE_TOKEN_ENCRYPTION_KEY if already set
STORAGE_ENCRYPTION_KEY=your-32-byte-random-secret

# OpenAI (optional — used for AI TTS audio generation)
OPENAI_API_KEY=sk-your-openai-key

# App Domain URL
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Admin Access Controls (comma-separated emails)
ADMIN_EMAILS=admin@example.com
```

---

## Local Development

1. **Install dependencies** (Node.js 20+):
   ```bash
   npm install
   ```
2. **Configure `.env.local`** using `.env.example`.
3. **Run the development server**:
   ```bash
   npm run dev
   ```
4. **Verify before pushing**:
   ```bash
   npm run typecheck
   npm run build
   ```

---

## Deployment

Flashtar deploys directly to **Vercel**. Set the environment variables from `.env.example` (including `STORAGE_ENCRYPTION_KEY`) in your Vercel project settings and apply the migrations in `supabase/migrations/` to your Supabase project.
