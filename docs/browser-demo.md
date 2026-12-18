# Run the ShaadiOS demo

[Try the planner](https://jakkulaveerababu.github.io/ShaadiOS/#plan) · [Watch the local AWS demo](https://jakkulaveerababu.github.io/ShaadiOS/ShaadiOS-demo.mp4) · [Volunteer for a review](https://jakkulaveerababu.github.io/ShaadiOS/#review)

## A two-tab rehearsal

1. Open the planner and click **Start a fresh demo** to make an independent copy. Copy the new address into another tab in the same browser profile. The original stays available.
2. In the first tab, confirm all eight members of the Sharma family, then choose **Find a plan**. Check the six moves, the lower bound and the seven rule checks. Hold off on approval.
3. In the second tab, search for **Friends**, choose Nikhil and lock his group at T02. The first proposal is now stale. Reload the new revision in the first tab and calculate again.
4. Find the conflict at T01. After accounting for promised seats, two parties need 12 places and only 8 are free. In the fictional exercise the cousins agree to sit in pairs. Confirm consent, save and calculate again.
5. Four people move, 388 keep their tables and the eight new arrivals get places. Approve the change and open **Usher** for the three steps. Try Hindi or Telugu, tick a step and reload.
6. For a different problem, start another fresh demo. Change T01 from warm to sheltered. Check the warning, review the tested release of the promise to Dadi and her companion and recalculate only with their agreement.

## What runs where

| Component | Public demo | Local AWS demonstration |
|---|---|---|
| Hosting | GitHub Pages serves the static front end and video | Vite, SAM CLI and Docker |
| Solver | OR-Tools CP-SAT via cp-sat-wasm in a dedicated Web Worker | Python OR-Tools in a Lambda container |
| Storage | Same-origin local storage in one browser profile | DynamoDB Local on a Docker network |
| Approval | Web Locks API, revision and full independent rule check | Conditional revision write and independent Python validator |
| Usher and vendor output | Language switch, checklist, print, explicit manual drafts | Same workflow through the API |

Use fictional records. Anyone with access to the same browser profile and origin can read locally stored data. Clearing site data removes those records. Links to imported events work in other tabs on that profile. A different device cannot load those events. No provider secret or hosted API is needed. The optional protected [AWS configuration](cloud-deploy.md) uses a separate origin and role checks. [Provider messages](messaging.md) are off in both demonstrations.

The public app uses one worker and a five-second solver budget. The primary movement cost is weighted by the confirmed guest count plus one, so satisfying every optional warmth preference can never justify one extra move. The search status distinguishes a proven minimum, a feasible result, a proof of infeasibility and an unfinished search. Only verified assignments can be approved. Use a current browser with HTTPS, WebAssembly, local storage and Web Locks enabled. The first solve includes downloading the solver.

## Reproduce the public build in PowerShell

From the project root with Node and npm installed, in a shell without Cognito variables set, run the following.

```powershell
Set-Location web
npm ci
$env:VITE_BROWSER_DEMO = "1"
npm run build -- --base=/ShaadiOS/
npm run preview -- --base=/ShaadiOS/ --port 5191 --strictPort
```

In another terminal at the repository root, run the two-tab test in a fresh Chromium context.

```powershell
Set-Location web
npx playwright install chromium
node e2e/browser-demo.cjs http://localhost:5191/ShaadiOS/
node e2e/browser-demo.cjs https://jakkulaveerababu.github.io/ShaadiOS/
```

Only the contents of `web/dist` and an empty `.nojekyll` file belong in the root of the `gh-pages` branch. The code and source video live on `main`. Keep the two builds separate. Clear `VITE_BROWSER_DEMO` before running the regular Vite client against SAM.
