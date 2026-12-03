# AI work log

One row per delegated task. Fill it while working; real entries only. This is evidence of how agents were used,
so be honest about what went wrong.

| Date | Task and acceptance test | Context given | What the agent got wrong or missed | How it was caught | Human decision |
|---|---|---|---|---|---|
| 2026-12-02 | 0.1 Toolchain and gate commands. Accept: `npm run` lists every command in `AGENTS.md`; gates fail on planted violations. | `AGENTS.md`, `plan.md`, `architecture.md`, `engineering.md` | Proposed the deprecated `vitest-pool-workers` and a needless Vitest 4.1 pin, from npm metadata alone. | Official docs check before installing, confirmed on npm. | Approved TypeScript 6 and the extra dev dependencies; the agent replaced the renamed package and dropped the pin, and said so. |
| 2026-12-02 | 0.2 Unknown `/api/*` paths answer JSON 404. Accept: contract test; room project runs in workerd. | `openapi.yaml` Error schema | Nothing found. | | |
| 2026-12-02 | 0.3 Bundle budget and smoke scripts. Accept: unit tests; oversized build fails. | `frontend.md` Budgets | A non-null assertion in a test. | `npm run lint`. | |
| 2026-12-02 | 0.4 Blank home page and Playwright. Accept: `e2e/home.spec.ts`. | `frontend.md` Routes | Server readiness check on a URL that answered 404, so the red run timed out instead of failing the test. | Running the test before the page existed. | |
| 2026-12-02 | 0.5 CI, `CLAUDE.md`, ADRs 0001-0003. Accept: CI green on GitHub. | `engineering.md` sections 1 and 5 | | | Public repository. |
| 2026-12-03 | 1.0 Record owner decisions (ADRs 0004-0007), protect `main`, add `@eslint/js`. Accept: a core rule violation fails lint; CI green on the pull request. | Owner message, `engineering.md`, `frontend.md` | The ad copy decision arrived as an unfilled list of options. | Agent noticed the placeholder and asked instead of picking. | PRs only; lobby without React; no lobby chat; keep "Travos campeones". |

## Per phase retrospective
Write after each phase: what worked, what to change in `AGENTS.md`, which tests would have caught the problems earlier.

### Phase 0
- Worked: running each test red first exposed the broken e2e server setup; planting violations showed the gates bite.
- Change: when proposing a dependency, read its current official docs, not only npm versions.
- `AGENTS.md`: `npm test` now includes contract and room tests; without that no gate ran them.
- Not covered: lint has only the TypeScript and Astro rule sets (no `@eslint/js`, which was not approved).
  Added on 2026-12-03 after approval.
