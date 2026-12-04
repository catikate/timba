# 0012: Emoji in aliases and pronouns

Date: 2026-12-04. Status: accepted (owner decision).

## Context
Names must not contain zero-width characters, but emoji such as the rainbow and trans flags are built with the
zero-width joiner (U+200D).

## Decision
Keep the joiner only when it joins two emoji. Reject it anywhere else, along with other zero-width characters.

## Consequences
Name validation needs an emoji-aware rule with tests for both cases. The invisible selector that picks how an
emoji is drawn (U+FE0F) is kept after an emoji, since the same flags need it. Flags built from invisible tag
characters (England, Scotland, Wales) are rejected.

## How to reverse
Reject U+200D everywhere.
