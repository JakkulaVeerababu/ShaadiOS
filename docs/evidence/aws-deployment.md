# ShaadiOS on AWS

**20 December 2026 · Mumbai (`ap-south-1`) · Fictional wedding**

[Try the public wedding](https://jakkulaveerababu.github.io/ShaadiOS/#plan) · [Sign in to the AWS workspace by invitation](https://demo.d2nd8pqydnvdke.amplifyapp.com/) · [Deploy a separate workspace](../cloud-deploy.md)

The public demo runs in your browser. The AWS workspace serves the planner through Amplify Hosting and stores weddings and memberships in separate DynamoDB tables. Cognito handles sign-in. API Gateway checks the identity token, then Lambda checks the caller’s role for the requested wedding.

## Hosted sign-in

The initial deployment returned HTTP 401 for two valid sign-ins. Our [access check](../../backend/shaadios/access.py) expected a numeric expiry. The [backend fix at `5beec7d`](https://github.com/JakkulaVeerababu/ShaadiOS/commit/5beec7d421d0bc895ac601e6bac287a6b8f3124b) also accepts the UTC date format sent by REST API Gateway. The [regression test](../../tests/test_access.py) covers both formats and rejects expired and malformed values. The [frontend source at `712447d`](https://github.com/JakkulaVeerababu/ShaadiOS/tree/712447dbb08bd9303edb72f01d342c7c7fdcd862/web) stayed unchanged.

| Check | Observed result |
|---|---|
| Open the site signed out | Amplify returned HTTPS 200. The browser requested no guest data before sign-in. |
| Open the planner after the fix | The invited organiser confirmed the planner opened. A separate test viewer completed Cognito authenticator setup and saw the read-only workspace. The viewer’s role and wedding requests both returned 200. |
| Call the API anonymously | The event, access and usher routes returned 401. We repeated the access check after the fix and still received 401. |
| Run the local tests | 129 backend tests passed after the fix. Six frontend sign-in tests passed on the unchanged client. |

## Seating trial on Lambda and DynamoDB

Before the sign-in fix, we invoked the deployed Lambda directly with a simulated API Gateway identity and an isolated copy of the [400-guest wedding](../../examples/wedding-400.json). This exercised the cloud solver, storage and permissions independently of browser authentication.

| Action | Result |
|---|---|
| Read as viewer, then request a proposal | Read succeeded (200). The proposal was refused (403). |
| Switch the test membership to organiser and confirm eight arrivals | The wedding advanced to revision 2 with eight guests waiting. |
| Find a plan | CP-SAT proved **six moves** were necessary. All seven rule checks passed. |
| Approve the proposal | Revision 3 seated **400 guests**. Of the original 392, 386 stayed and six moved. Eight received their first places. |
| Edit using revision 2, then request the usher sheet | The stale edit failed (409). The approved sheet returned three instructions. |

The [Python solver](../../backend/shaadios/solver.py) recorded **1.144 seconds** in this single run, excluding network and cold-start time. The wedding protected 386 promised places, leaving only six seated guests free to move. See the [separate browser trials](planner-release.md) for larger cases without locks.

We removed the temporary wedding, test accounts and grants. The original wedding remained at revision 1 with one organiser. Live WhatsApp and SMS delivery stayed disabled. These checks used fictional records and did not include an independent wedding planner evaluation.

[Cloud template](../../infra/cloud-template.yaml) · [Sign-in client](../../web/src/session.ts) · [API routes](../../backend/shaadios/api.py) · [Storage and revision checks](../../backend/shaadios/storage.py)
