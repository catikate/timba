# Sudoku (co-op, 1-4)

- Difficulty by givens: easy 40, medium 32, hard 28.
- Generator (inside the Room): random full grid by backtracking; remove cells in random order while the solver,
  which stops at 2 solutions, finds exactly one; stop at the target or when nothing else can be removed.
- State: `{solution, cells: {v, given, hint, by?}[81], startedAt, hintsLeft: 3, difficulty}`.
- Actions: `place {cell, v}`, `erase {cell}`, `hint {cell?}`, `newPuzzle {difficulty}` (host).
- Given and hinted cells are locked. Anyone may overwrite or erase other cells; last write wins.
- The client highlights duplicates in row, column and box. Correctness is not revealed.
- Solved when all 81 match the solution. Full but wrong: send event `almost`.
- `hint` fills the chosen (or a random) empty or wrong cell. Shared limit of 3.
- Pencil notes are private: client only, kept in sessionStorage, no network traffic.
- View never includes `solution`. Elapsed time is computed by the client from `startedAt`.
- Tests: unique solution for 100 seeds per difficulty, locked cells, hint limit, win, no solution in views.
