# ShaadiOS · Planner verification

[Source at a56418f](https://github.com/JakkulaVeerababu/ShaadiOS/tree/a56418f1c3915dc43f73a590174b914c69ee39da) · [Pages deployment](https://github.com/JakkulaVeerababu/ShaadiOS/actions/runs/50576839878) · [Try the scale trial](https://jakkulaveerababu.github.io/ShaadiOS/#scale)

**275 test executions passed on 20 December 2026.** We used fictional weddings. The browser suites overlap because we ran 15 of the same journeys against the standalone build.

| Suite | Passed | What the tests checked |
|---|---:|---|
| [Python · pytest](../../tests/) | 128 | Solver, independent validation, [manual changes](../../tests/test_manual.py), approvals and stale writes |
| [TypeScript · Vitest](../../web/src/) | 100 | Browser logic, [search bounds](../../web/src/repairBounds.test.ts), [party selection](../../web/src/seatChangeModel.test.ts) and other planner rules |
| [Playwright · local API](../../web/playwright.config.ts) | 32 | Import, [swaps](../../web/e2e/manual.spec.ts), [hall view](../../web/e2e/studio.spec.ts), approval and usher progress |
| [Playwright · standalone build](../../web/playwright.static.config.ts) | 15 | Repeated journeys in Chromium, including arrivals, [printable seat passes](../../web/e2e/seat-pass.spec.ts) and simulation |

The [two-tab smoke test](../../web/e2e/browser-demo.cjs) also passed on the public site. It verified the six-move repair, rejected an outdated approval, then verified a four-move alternative **after the rules changed**. The second organiser locked the friends at T02 and the family consented to splitting the cousins into pairs. This check is separate from the 275 executions.

## Browser scale trial

The [reference wedding](../../examples/wedding-400.json) has 386 promised places among 392 seated guests. Only six seated guests can move. To explore larger search spaces, the [generated weddings](../../web/src/rehearsal.ts) have **zero locks**. They share the same disruption pattern, two separation rules and eight arrivals, including a guest who needs both warmth and a wheelchair place.

| Guests | Tables | Table choices after pruning | First assignments | Moved | Stayed | Worker time |
|---:|---:|---:|---:|---:|---:|---:|
| 400 | 40 | 460 | 8 | 6 | 386 | 2.38 s |
| 500 | 50 | 677 | 8 | 6 | 486 | 1.41 s |
| 1,000 | 100 | 2,358 | 8 | 6 | 986 | 1.78 s |

The [scale test](../../web/e2e/rehearsal.spec.ts#L90-L109) recorded one sample per size in the local preview of the Pages build. In each case CP-SAT proved six moves were necessary and [all seven checks](../../web/src/browserChecks.ts) passed. The [browser solver](../../web/src/browserSolver.ts) reports elapsed time inside the worker. These observations exclude page load and cannot predict the speed of another wedding or device.

## Python benchmark

[Raw trials and settings](scale-2026-12-18.json) · [Benchmark generator](../../scripts/scale_benchmark.py) · [Validator](../../backend/shaadios/validator.py)

On 18 December we varied how many groups had promised places. These generated charts use different family sizes, seating requirements and locks from the browser trial. The movable count includes eight arrivals. We counted changes only for previously seated guests.

| Guests | Movable | Median solve time | Result across three runs |
|---:|---:|---:|---|
| 500 | 36 | 0.021 s | Proven minimum |
| 500 | 268 | 0.637 s | Proven minimum |
| 500 | 484 | 2.024 s | Proven minimum |
| 1,000 | 51 | 0.057 s | Proven minimum |
| 1,000 | 537 | 5.087 s | Valid, minimum unproven |
| 1,000 | 984 | 5.113 s | Valid, minimum unproven |

**All 18 plans passed independent validation.** Each moved six existing guests. Twelve runs proved optimality. The other six returned feasible plans that could still admit fewer moves.

Each row had one warm-up followed by three timed calls to `solve()` on Windows 11 with Python 3.12.10, OR-Tools 9.15.6755 and four workers. Wall time includes work around the five-second search budget, so it can exceed five seconds. Validation runs after the timer stops.

## Reproduce the checks

Use PowerShell in a clean checkout with Python 3.12 and Node.js 22.12 or newer. Start at the repository root. Playwright starts an in-memory API on port 3100 and a web server on 5174. The scale benchmark prints JSON to the terminal.

```powershell
python -m pip install -r backend/requirements-dev.txt
python -m pytest -q
python scripts/scale_benchmark.py --sizes 500,1000 --trials 3 --time-limit 5
Set-Location web
npm.cmd ci
npm.cmd test -- --maxWorkers=2
npx.cmd playwright install chromium
npx.cmd playwright test --reporter=list
$env:VITE_BROWSER_DEMO = "1"
npm.cmd run build -- --base=/ShaadiOS/
npm.cmd run preview -- --base=/ShaadiOS/ --port 5191 --strictPort
```

Leave the preview running. Open a second PowerShell window at the repository root.

```powershell
Set-Location web
npx.cmd playwright test -c playwright.static.config.ts --reporter=list
node e2e/browser-demo.cjs http://localhost:5191/ShaadiOS/
```

The browser tests used simulated camera input and print styles. Physical camera and printer checks, independent language review and a wedding planner session remain open. The [earlier local AWS checks](repair-2026-12-19.md#local-lambda-and-dynamodb-checks) ran separately. This release did not require a live AWS account.
