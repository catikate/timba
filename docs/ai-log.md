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
| 2026-12-03 | 1.1 Tokens, self-hosted fonts, static lobby. Accept: `e2e/lobby.spec.ts`, `tests/unit/tokens.test.ts`, screenshots against `design/lobby.html`. | `frontend.md`, `design/lobby.html` | Footer spacing and input height differed from the mockup with all tests green. A font test passed without any font declared. | Screenshot comparison; reading the red run. | Lobby without React and without chat; ad copy kept. |
| 2026-12-03 | 1.2 `/reglas`. Accept: `e2e/reglas.spec.ts`. | `frontend.md`, `design/reglas.html`, `games/*.md` | Header slightly tighter than the mockup. | Screenshot comparison. | |
| 2026-12-03 | 1.3 Security headers and smoke check. Accept: smoke unit tests; the same check passes against `wrangler dev`. | `architecture.md` Safety | Non-null assertions in a test again. | `npm run lint`. | |
| 2026-12-03 | 1.4 `/reglas` states the 30 minute expiry. Accept: `e2e/reglas.spec.ts`. | `architecture.md` Room lifecycle, `design/reglas.html` | Nothing new; the mockup wording was imprecise and had been copied as is. | Agent compared the copy with the spec and asked. | Say 30 minutes. |
| 2026-12-03 | 1.5 Prepare the first deploy; record the CSP decision (ADR 0009). Accept: gates and `wrangler deploy --dry-run` pass with the new compatibility date. | `architecture.md`, ADR 0008 | Earlier called the inline code "React's code"; it is Astro's island startup code. | Inspecting the built page before explaining it to the owner. | Deploy; CSP by hash. |
| 2026-12-03 | 1.5a Repair the deploy preparation pull request. Accept: the branch contains the new date and the new copy. | PR #4 | A failed branch delete skipped the rest of the command: the pull request lacked the date and #3, with green CI. | Reading the command output, then checking the branch contents. | |
| 2026-12-03 | 1.6 First deploy. Accept: smoke test green on the live URL; both pages load with no errors or third-party requests. | `README.md` Operations, `engineering.md` section 6 | The first live browser check timed out. | Timing with and without DNS: the local lookup of the new name was slow, the site was not. | Merge #4 and deploy. |
| 2026-12-04 | 2.1 Create and look up a room. Accept: `tests/contract/rooms.test.ts`, `tests/room/create.test.ts`, unit tests for codes and Origin. | `protocol.md` HTTP, `openapi.yaml`, `architecture.md` Room lifecycle, Storage, Safety | The red run failed only on missing modules, so it did not show each assertion failing. | A planted table in the constructor confirmed that the no-write test fails. | Same origin plus list; dummy game stands in for all four; joiner allowed inside emoji (ADRs 0010-0012). |
| 2026-12-04 | 2.2 Room creation limit. Accept: `tests/contract/limit.test.ts`, `tests/room/limiter.test.ts`. | `architecture.md` Safety and privacy, `openapi.yaml` | One new test passed before any limit existed. A test passed one argument too many. `kill` left local `wrangler dev` servers running, one since task 2.1, so one manual check hit the wrong server. | Reading the red run, then a planted violation; typecheck; an impossible 429 on a supposedly fresh server. | Accepted: refuse creation without `IP_SALT`; "quota reached" is a separate task. |
| 2026-12-04 | 2.3 Expire a room nobody joins. Accept: `tests/room/expiry.test.ts`. | `architecture.md` Room lifecycle, Storage, Timers | One new test passed against an empty alarm handler. | Reading the red run, then a planted violation. | |
| 2026-12-04 | 2.4 Alias and pronoun rules. Accept: `tests/unit/names.test.ts`, `tests/room/names.test.ts`. | `architecture.md` Safety and privacy, ADR 0012 | The first version ran Unicode normalisation and regexes on input of any size. Invisible characters were written raw into source and tests, though escapes were intended. | Reviewing the diff before committing; a scan for invisible characters. | Duplicates become "Ro 2", ignoring case; an emoji counts as one character (ADR 0013). |
| 2026-12-04 | 2.5 Join over WebSocket, presence, idle and empty-room timers. Accept: `tests/contract/socket.test.ts`, `tests/room/join.test.ts`, `tests/room/presence.test.ts`. | `protocol.md`, `architecture.md` Room lifecycle, Storage, Timers, Hibernation, Safety | Test room codes used letters outside the alphabet, and one test passed because of it. The room did not answer the closing handshake, so every client-side disconnect took 10 s and reported an error, with all tests green. | Failing tests; timing real connections against `wrangler dev`. | Hold dropped players 60 s; close silent connections after 10 s; truco starts at 15 points (ADR 0014). |
| 2026-12-04 | 2.6 Reconnect with the saved token, close 4003, host handover. Accept: `tests/room/reconnect.test.ts`, `tests/room/host.test.ts`. | `protocol.md`, `architecture.md` Room lifecycle, Storage, Timers, Safety, ADR 0014 | Five new tests passed before any implementation. Moving test helpers left an unused import. Chose not to rotate the token without asking first, though `AGENTS.md` requires it for tokens. | Reading the red run, then a planted violation for each of the five; typecheck and lint. | Successor is the earliest joiner online; with nobody online the next arrival; a full room refuses a returning player (ADR 0015). |
| 2026-12-04 | 2.7 Room chat, history, system lines, limits. Accept: `tests/unit/chat.test.ts`, `tests/unit/rate.test.ts`, `tests/room/chat.test.ts`. | `protocol.md`, `architecture.md` Storage, Safety, `games/garabato.md` | Invisible characters were again written raw into source and tests, breaking a regex. A test helper left a message unread, so one assertion read stale data. The first 4008 test passed whether or not the room started the hold itself. | A parse error and a scan for non-ASCII characters; a failing test; reviewing what the test could observe, then a planted violation. | Clean chat text silently; close on the 20th refusal in a minute; system lines for arrivals and removals (ADR 0016). |

## Per phase retrospective
Write after each phase: what worked, what to change in `AGENTS.md`, which tests would have caught the problems earlier.

### Phase 0
- Worked: running each test red first exposed the broken e2e server setup; planting violations showed the gates bite.
- Change: when proposing a dependency, read its current official docs, not only npm versions.
- `AGENTS.md`: `npm test` now includes contract and room tests; without that no gate ran them.
- Not covered: lint has only the TypeScript and Astro rule sets (no `@eslint/js`, which was not approved).
  Added on 2026-12-03 after approval.

### Phase 1
- Worked: automated checks for contrast, target size, third-party requests and CSP errors on every page.
- Missed by tests: visual differences from the mockups. Compare screenshots for every UI task.
- Check that each new test fails first: one passed vacuously.
- Deployed 2026-12-03; smoke test green. No real play session yet, since there are no rooms.
- Stacked pull requests caused one merge into the wrong branch; point pull requests at `main`.
- Do not chain destructive and later steps with `&&` and trust green CI: check what the branch contains.
- Not done: deploy job on merge to `main` (needs a Cloudflare API token as a repository secret).
