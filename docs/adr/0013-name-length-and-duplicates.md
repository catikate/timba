# 0013: Name length and duplicate aliases

Date: 2026-12-04. Status: accepted (owner decision).

## Context
The specs limit aliases to 20 characters and say duplicates get a suffix, without defining either.

## Decision
- Length counts user-perceived characters (grapheme clusters), so an emoji is one.
- A repeated alias gets " 2", " 3"... and is shortened if needed to stay within 20.
- Aliases are duplicates if they match ignoring case, compatibility forms (full-width letters), repeated
  spaces and emoji selectors.
- Agent default, to confirm: one character may hold at most 10 code points, the longest standard emoji, so
  that stacked accents cannot make a huge name.

## Consequences
Look-alike letters from different alphabets (Latin "o" and Cyrillic "о") still count as different names.
Characters that are visible code points but draw as blank (such as the Braille blank) are not rejected.

## How to reverse
Change `shared/names.ts` and its tests.
