import type { StudyCard } from "@/types";

export interface VisualMediaItem {
  kind: "image" | "video";
  src: string;
  alt?: string;
}

export interface ExtractedSideMedia {
  cleanedHtml: string;
  visualMedia: VisualMediaItem[];
}

function getAttrFromTag(attrStr: string, name: string): string {
  const doubleQuote = attrStr.match(new RegExp(`(?:data-)?${name}="([^"]*)"`, "i"));
  if (doubleQuote) return doubleQuote[1];
  const singleQuote = attrStr.match(new RegExp(`(?:data-)?${name}='([^']*)'`, "i"));
  if (singleQuote) return singleQuote[1];
  return "";
}

/**
 * Extracts all visual media (images and videos) for a given card side (`front` or `back`)
 * from BOTH inline HTML (`<div data-type="media-attachment">`, `<img>`, `<video>`) and
 * structured rich-media columns (`image_url`, `video_clip_url` on the back side).
 *
 * Returns:
 * - `cleanedHtml`: the side's HTML with extracted visual media tags stripped so nothing
 *   renders twice in the left text pane (all audio tags/chips remain untouched in the left pane).
 * - `visualMedia`: ordered, deduplicated list of visual media items for the right pane.
 */
export function extractSideVisualMedia(
  card: StudyCard,
  side: "front" | "back"
): ExtractedSideMedia {
  const rawHtml = (side === "front" ? card.front : card.back) ?? "";
  const items: VisualMediaItem[] = [];
  const seen = new Set<string>();

  const pushItem = (kind: "image" | "video", src: string | null | undefined, alt?: string) => {
    const cleanSrc = (src ?? "").trim();
    if (!cleanSrc || seen.has(cleanSrc)) return;
    seen.add(cleanSrc);
    items.push({ kind, src: cleanSrc, alt });
  };

  // 1. Extract visual <div data-type="media-attachment"> blocks (leave audio/link/embed intact)
  let cleanedHtml = rawHtml.replace(
    /<div\s+([^>]*data-type="media-attachment"[^>]*)>([\s\S]*?)<\/div>/gi,
    (fullMatch, attrsStr: string) => {
      const mediaType = (getAttrFromTag(attrsStr, "media-type") || "image").toLowerCase();
      const src = getAttrFromTag(attrsStr, "src");
      const alt = getAttrFromTag(attrsStr, "alt");

      if ((mediaType === "image" || mediaType === "video") && src) {
        pushItem(mediaType, src, alt || undefined);
        return "";
      }
      return fullMatch;
    }
  );

  // 2. Extract raw <video ...>...</video> blocks
  cleanedHtml = cleanedHtml.replace(
    /<video\b([^>]*)>([\s\S]*?)<\/video>/gi,
    (_fullMatch, attrsStr: string, inner: string) => {
      let src = getAttrFromTag(attrsStr, "src");
      if (!src) {
        const sourceMatch = inner.match(/<source\b([^>]*)>/i);
        if (sourceMatch) {
          src = getAttrFromTag(sourceMatch[1], "src");
        }
      }
      if (src) {
        pushItem("video", src);
      }
      return "";
    }
  );

  // 3. Extract raw <img ...> tags
  cleanedHtml = cleanedHtml.replace(/<img\b([^>]*)\/?>/gi, (_fullMatch, attrsStr: string) => {
    const src = getAttrFromTag(attrsStr, "src");
    const alt = getAttrFromTag(attrsStr, "alt");
    if (src) {
      pushItem("image", src, alt || undefined);
    }
    return "";
  });

  // 4. Structured rich-media fields (rendered on the Back side)
  if (side === "back") {
    if (card.image_url) {
      pushItem("image", card.image_url, "Card scene");
    }
    if (card.video_clip_url) {
      pushItem("video", card.video_clip_url);
    }
  }

  return {
    cleanedHtml: cleanedHtml.trim(),
    visualMedia: items,
  };
}
