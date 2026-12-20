# Release verification, 18 December 2026

> Historical results for the 18 December release. See the [20 December AWS checks](aws-deployment.md) and [updated demo](../demo-script.md) for the current deployment.

[Application source](https://github.com/JakkulaVeerababu/ShaadiOS/commit/0986bf6dbcf408dad4cca74e314f08a25fb23481) · [GitHub Pages deployment](https://github.com/JakkulaVeerababu/ShaadiOS/actions/runs/50297409822) · [Rehearsal instructions](../browser-demo.md)

## Checks performed

| Check | Result |
|---|---|
| Backend | 101 Python tests passed, including event roles, dispatch restrictions, model validation and stale writes. |
| Client | 42 Vitest tests passed. Both Vite builds compiled. |
| Browser journeys with the local handler | 17 Chromium tests passed, including keyboard navigation, vendor drafts, multilingual handoff and narrow screens. |
| GitHub Pages | Fresh Chromium profile, two tabs on the deployed HTTPS URL. Six moves proven minimal, stale plan blocked, T01 conflict explained, four moves proven minimal after a consented split, three approved usher steps after reload. A separate sample import reproduced a heater failure and a two-move remedy. A fresh demo opened at revision 1 and preserved the approved copy at revision 5. |
| Public layout | At 360 and 1,440 CSS pixels the landing, planner, import and feedback pages fit the viewport. Both widths completed the six-move repair. No outside requests or page exceptions were observed in those checks. |
| Local AWS | The rebuilt Docker image passed the [SAM and DynamoDB Local sequence](sam-local-2026-12-18.md). Verified HTTP 409 for a stale proposal and HTTP 422 for a split without consent. The approved retry retained revision 5. The temporary event was removed. The original event remained at revision 1. |
| Recording | 1440 × 900 H.264, 25 frames per second, 151.92 seconds, English captions, no narration. The entire file decoded successfully. A download from GitHub Pages matched the source SHA-256. |

The original 18 December MP4, since replaced by the [narrated AWS film](../demo-script.md), had SHA-256 `fc0ada9c96d6ada30f77bc87131255572ca7bc369ef02c1aed6afb9d08f5ee8d`. The final AWS results panel summarises a separate local HTTP run against the same fictional dataset. No real wedding records are included.

## What these checks establish

The public version runs its solver in a browser worker. It shares changes between tabs in the same browser profile. The AWS version demonstrated in the video uses SAM CLI and DynamoDB Local. The two implementations reproduce the same core worked examples. Timings for the Python solver should not be extrapolated to WebAssembly.

The protected AWS stack and live Twilio delivery were not deployed or exercised against a real provider. Automated checks and AI proofing cannot demonstrate field usability or independent language acceptance. The [review invitation](../review-invitation.png) links to voluntary tasks. The QR code was decoded and checked against the public review URL.
