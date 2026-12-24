/**
 * Parses Anki / Mizune Japanese bracket furigana notation into semantic HTML <ruby> tags.
 *
 * Examples:
 *  - "様子[ようす]"               -> "<ruby>様子<rt>ようす</rt></ruby>"
 *  - "呼[よ]び 出[だ]し 音[おん]" -> "<ruby>呼<rt>よ</rt></ruby>び<ruby>出<rt>だ</rt></ruby>し<ruby>音<rt>おん</rt></ruby>"
 *  - "お願[ねが]い"               -> "お<ruby>願<rt>ねが</rt></ruby>い"
 *  - "たべる"                     -> "たべる" (unchanged)
 *  - "[sound:clip.mp3]" / "[1]"   -> unchanged (only kana readings are converted)
 */

// Kanji + common Japanese iteration/kanji-adjacent marks (々, 〆, 〇, ヶ, ヵ)
const KANJI_CLUSTER = "[\\u4E00-\\u9FFF\\u3400-\\u4DBF\\uF900-\\uFAFF\\u3005-\\u3007\\u30F5\\u30F6]+";

// Furigana reading inside brackets: hiragana, katakana, prolonged sound mark, middle dot
const KANA_READING = "[\\u3040-\\u309F\\u30A0-\\u30FF\\u30FC\\u30FB]+";

// 1. Space-delimited kanji furigana chunk (standard Anki format: "呼[よ]び 出[だ]し 音[おん]")
//    Consumes the delimiter space when preceded by a Japanese character or </ruby>.
const SPACE_DELIMITED_FURIGANA_REGEX = new RegExp(
  `([\\u3000-\\u9FFF\\uF900-\\uFAFF\\uFF00-\\uFFEF]|</ruby>)[ \\t]+(${KANJI_CLUSTER})\\[(${KANA_READING})\\]`,
  "g"
);

// 2. General kanji cluster followed by [kana] (e.g. "様子[ようす]", "お願[ねが]い", "渓谷[けいこく]")
const INLINE_FURIGANA_REGEX = new RegExp(
  `(${KANJI_CLUSTER})\\[(${KANA_READING})\\]`,
  "g"
);

function transformTextSegment(segment: string): string {
  if (!segment.includes("[")) return segment;

  // First pass: convert kanji[kana] chunks
  let out = segment.replace(
    INLINE_FURIGANA_REGEX,
    "<ruby>$1<rt>$2</rt></ruby>"
  );

  // Clean Anki delimiter spaces between Japanese text / </ruby> and the next <ruby>
  out = out.replace(
    /([\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|<\/ruby>)[ \t]+(?=<ruby>)/g,
    "$1"
  );

  // Catch any remaining space-delimited patterns if nested
  out = out.replace(
    SPACE_DELIMITED_FURIGANA_REGEX,
    "$1<ruby>$2<rt>$3</rt></ruby>"
  );

  return out;
}

/**
 * Converts bracket furigana in text nodes into `<ruby><rt>` markup while leaving
 * existing HTML tags (and non-kana brackets like `[sound:...]`, `[0]`) intact.
 */
export function parseFuriganaToHtml(input: string | null | undefined): string {
  if (!input) return "";
  if (!input.includes("[")) return input;

  // Split around HTML tags so we never touch attribute values
  const parts = input.split(/(<[^>]+>)/g);
  return parts
    .map((part) => (part.startsWith("<") && part.endsWith(">") ? part : transformTextSegment(part)))
    .join("");
}

/**
 * Returns true if the rendered HTML contains `<ruby>` furigana tags.
 */
export function hasRubyFurigana(html: string | null | undefined): boolean {
  if (!html) return false;
  return /<ruby\b/i.test(html);
}
