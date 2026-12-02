# Chess

- 2 players plus spectators. No clocks in v1. Colors random; swapped on rematch.
- State: PGN (history is needed for repetition), colors, `drawOffer?: seat`, result. Rules via chess.js
  (check the installed version's method names).
- Actions: `move {from, to, promotion?}`, `resign`, `offerDraw`, `answerDraw {accept}`.
- One draw offer per own move; it lapses when the opponent moves.
- End reasons: checkmate, stalemate, insufficient material, threefold repetition, fifty moves (all draws apply
  automatically), agreement, resignation, abandonment.
- View: `{fen, history: san[], turn, color, legal: {from: to[]}, check, lastMove, drawOffer}`.
  The server sends legal moves, so the client does not ship chess.js.
- Tests: illegal move, wrong turn, castling, en passant, promotion, each end reason, state reload after hibernation.
