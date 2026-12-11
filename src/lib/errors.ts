/**
 * Resolves dotted error keys (e.g. "errors.auth.invalid_credentials") into
 * human-readable English strings. Falls back to the raw message if not found.
 */

const ERROR_MESSAGES: Record<string, string> = {
  // Auth
  "errors.auth.not_authenticated": "Not authenticated",
  "errors.auth.invalid_credentials": "Invalid email or password.",
  "errors.auth.invalid_email_password": "Invalid email or password (min 8 characters).",
  "errors.auth.email_not_different": "New email must be different from your current email.",
  "errors.auth.passwords_mismatch": "Passwords do not match.",
  "errors.auth.invalid_email": "Please enter a valid email address.",
  "errors.auth.password_too_short": "Password must be at least 8 characters.",
  "errors.auth.current_password_required": "Current password is required.",
  "errors.auth.incorrect_password": "Incorrect current password.",

  // Decks
  "errors.decks.not_found": "Deck not found",
  "errors.decks.invalid_data": "Invalid deck data",
  "errors.decks.duplicate_failed": "Failed to duplicate deck",

  // Study Decks
  "errors.study_decks.not_found": "Deck not found",
  "errors.study_decks.invalid_data": "Invalid deck data",
  "errors.study_decks.invalid_settings": "Invalid settings",
  "errors.study_decks.limit_reached": "Card limit reached",
  "errors.study_decks.create_failed": "Failed to create study deck.",
  "errors.study_decks.card_not_found": "Card not found",
  "errors.study_decks.session_not_found": "Session not found",

  // Flashcards
  "errors.flashcards.invalid_data": "Invalid flashcard data",

  // Imports
  "errors.imports.no_target_decks": "No target decks selected",
  "errors.imports.source_deck_not_found": "Source deck not found",
  "errors.imports.target_decks_not_found": "Target decks not found",
  "errors.imports.source_deck_empty": "Source deck has no flashcards",
  "errors.imports.no_rows": "No rows to import",
  "errors.imports.no_valid_rows": "No valid rows found (front and back are required)",
  "errors.imports.apkg_invalid_format": "Invalid APKG file format.",
  "errors.imports.apkg_no_database": "No Anki database found in file.",
  "errors.imports.apkg_parse_failed": "Failed to parse Anki database.",
  "errors.imports.apkg_too_large": "APKG file exceeds maximum size.",
  "errors.imports.apkg_invalid_database": "The database inside the APKG file is invalid or corrupt.",

  // Profile
  "errors.profile.not_found": "Profile not found",
  "errors.profile.avatar_path_required": "Custom avatar path is required",
  "errors.profile.avatar_resolve_failed": "Failed to resolve avatar URL",
  "errors.profile.switch_failed": "Failed to switch photo",
};

export function formatError(errorKeyOrMsg: string | undefined | null): string {
  if (!errorKeyOrMsg) return "";
  return ERROR_MESSAGES[errorKeyOrMsg] ?? errorKeyOrMsg;
}
