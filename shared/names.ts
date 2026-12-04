// Alias and pronoun rules (docs/architecture.md "Safety and privacy", adr/0012 and 0013). Pure functions.
const MAX_CHARACTERS = 20;
// The longest standard emoji is 10 code points. The cap stops one "character" from carrying endless accents.
export const MAX_CODE_POINTS_PER_CHARACTER = 10;
// Comfortably above the longest valid name; longer input is refused before any Unicode work.
const MAX_RAW_LENGTH = 1000;

// The only invisible code points a name may keep: a joiner between two emoji, and the selector
// that picks how an emoji or keycap is drawn.
export const EMOJI_JOINER = /(?<=\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]*)\u200D(?=\p{Extended_Pictographic})/gu;
export const EMOJI_SELECTOR = /(?<=\p{Extended_Pictographic})[\uFE0E\uFE0F]|(?<=[0-9#*])\uFE0F(?=\u20E3)/gu;
// Control, bidi, zero-width and other invisible characters, line breaks and unpaired surrogates.
export const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}\p{Default_Ignorable_Code_Point}]/u;

const segmenter = new Intl.Segmenter("es", { granularity: "grapheme" });
// What a person would call characters: an emoji counts once.
export const characters = (text: string): string[] => Array.from(segmenter.segment(text), (part) => part.segment);

// Returns the name as it will be stored and shown, or null if it is not allowed.
function clean(raw: string, min: number): string | null {
  if (raw.length > MAX_RAW_LENGTH) return null;
  const name = raw.normalize("NFC").trim();
  if (FORBIDDEN.test(name.replace(EMOJI_JOINER, "").replace(EMOJI_SELECTOR, ""))) return null;
  const parts = characters(name);
  if (parts.length < min || parts.length > MAX_CHARACTERS) return null;
  if (parts.some((part) => Array.from(part).length > MAX_CODE_POINTS_PER_CHARACTER)) return null;
  return name;
}

export const cleanAlias = (raw: string): string | null => clean(raw, 1);
export const cleanPronouns = (raw: string): string | null => clean(raw, 0);

// Names that read the same compare equal.
const comparisonKey = (name: string): string =>
  name
    .normalize("NFKC")
    .replace(/[\uFE0E\uFE0F]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();

// "Ro", then "Ro 2", "Ro 3"... shortening the alias if the number would not fit.
export function uniqueAlias(alias: string, taken: readonly string[]): string {
  const used = new Set(taken.map(comparisonKey));
  let candidate = alias;
  for (let n = 2; used.has(comparisonKey(candidate)); n++) {
    const suffix = ` ${n}`;
    candidate = characters(alias).slice(0, MAX_CHARACTERS - suffix.length).join("").trimEnd() + suffix;
  }
  return candidate;
}
