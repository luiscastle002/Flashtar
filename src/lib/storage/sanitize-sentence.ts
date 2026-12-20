/**
 * Strict inline HTML sanitizer for Mizune / rich-media `sentence` strings.
 *
 * Allows ONLY safe inline formatting & furigana tags:
 *   span, b, strong, i, em, u, mark, ruby, rt, rp, br
 * Strips all other tags (script, iframe, img, style, svg, etc.) and strips
 * every attribute except safe `class` tokens and a restricted subset of
 * inline `style` declarations (color, background-color, font-weight, text-decoration).
 */

const ALLOWED_TAGS = new Set([
  "span",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "mark",
  "ruby",
  "rt",
  "rp",
  "br",
]);

const SAFE_STYLE_PROPS = new Set([
  "color",
  "background-color",
  "font-weight",
  "font-style",
  "text-decoration",
]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeStyleValue(rawStyle: string): string {
  const safeParts: string[] = [];
  for (const decl of rawStyle.split(";")) {
    const colonIdx = decl.indexOf(":");
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!SAFE_STYLE_PROPS.has(prop)) continue;
    // Block url(), expression(), javascript:, import, etc.
    if (/(url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:)/i.test(val)) {
      continue;
    }
    if (/^[a-zA-Z0-9#(),.%\s_-]+$/.test(val)) {
      safeParts.push(`${prop}: ${val}`);
    }
  }
  return safeParts.join("; ");
}

function sanitizeClassValue(rawClass: string): string {
  return rawClass
    .split(/\s+/)
    .filter((token) => /^[a-zA-Z0-9_-]+$/.test(token))
    .join(" ");
}

function sanitizeAttributes(attrString: string): string {
  const attrs: string[] = [];
  const attrRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;

  while ((match = attrRegex.exec(attrString)) !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";

    if (name === "class") {
      const clean = sanitizeClassValue(value);
      if (clean) attrs.push(`class="${clean}"`);
    } else if (name === "style") {
      const clean = sanitizeStyleValue(value);
      if (clean) attrs.push(`style="${clean}"`);
    }
  }

  return attrs.length > 0 ? ` ${attrs.join(" ")}` : "";
}

/**
 * Sanitizes a sentence HTML string for safe rendering via dangerouslySetInnerHTML.
 * Works identically on server and browser (no DOM dependency).
 */
export function sanitizeSentenceHtml(input: string | null | undefined): string {
  if (!input) return "";

  // First remove dangerous paired blocks completely (<script>...</script>, <style>...</style>, etc.)
  const withoutDangerousBlocks = input.replace(
    /<(script|style|iframe|object|embed|svg|math|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,
    ""
  );

  // Tokenize into tags and text segments
  const tagRegex = /<\/?([a-zA-Z0-9]+)([^>]*)>/g;
  let result = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(withoutDangerousBlocks)) !== null) {
    // Append escaped text before this tag
    if (match.index > lastIndex) {
      result += escapeHtml(withoutDangerousBlocks.slice(lastIndex, match.index));
    }

    const fullTag = match[0];
    const tagName = match[1].toLowerCase();
    const rawAttrs = match[2] || "";
    const isClosing = fullTag.startsWith("</");

    if (ALLOWED_TAGS.has(tagName)) {
      if (tagName === "br") {
        result += "<br />";
      } else if (isClosing) {
        result += `</${tagName}>`;
      } else {
        const cleanAttrs = sanitizeAttributes(rawAttrs);
        result += `<${tagName}${cleanAttrs}>`;
      }
    }
    // Disallowed tags are dropped (their inner text remains escaped)
    lastIndex = tagRegex.lastIndex;
  }

  // Append any remaining text
  if (lastIndex < withoutDangerousBlocks.length) {
    result += escapeHtml(withoutDangerousBlocks.slice(lastIndex));
  }

  return result;
}
