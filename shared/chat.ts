// Chat text rules (docs/architecture.md "Safety and privacy", adr/0016-chat.md). Pure functions.
import {
  characters,
  EMOJI_JOINER,
  EMOJI_SELECTOR,
  FORBIDDEN,
  MAX_CODE_POINTS_PER_CHARACTER,
} from "./names.ts";

const MAX_CHARACTERS = 300;
const LINE_BREAKS = /\r\n|[\t\n\v\f\r\u0085\u2028\u2029]/g;
// England, Scotland and Wales: the standard emoji spelled with invisible tag characters.
const TAG_FLAGS =
  /(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}/gu;
const INVISIBLE = new RegExp(FORBIDDEN, "gu");

// Invisible characters are removed, except the ones an emoji needs.
function strip(text: string): string {
  const kept = new Set<number>();
  for (const pattern of [EMOJI_JOINER, EMOJI_SELECTOR, TAG_FLAGS]) {
    for (const match of text.matchAll(pattern)) {
      for (let i = 0; i < match[0].length; i++) kept.add(match.index + i);
    }
  }
  return text.replace(INVISIBLE, (found, at: number) => (kept.has(at) ? found : ""));
}

// Returns the message as it will be stored and shown, or null if nothing is left or it is too long.
export function cleanChat(raw: string): string | null {
  const text = strip(raw.replace(LINE_BREAKS, " ")).normalize("NFC").trim();
  const parts = characters(text);
  if (parts.length === 0 || parts.length > MAX_CHARACTERS) return null;
  return parts.map((part) => Array.from(part).slice(0, MAX_CODE_POINTS_PER_CHARACTER).join("")).join("");
}
