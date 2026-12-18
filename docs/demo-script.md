# Recording script (target 2:40, hard limit under 3:00)

The core seating results were reproduced on 18 December 2026 through `sam local start-api` and in the
Playwright journey test. If a take shows anything different, narrate what the screen shows.

## Before you press record

1. Start the AWS path: `./scripts/local-aws.ps1` (Docker Desktop running). Wait for
   `Running on http://127.0.0.1:3000`.
2. Start the client with `npm run dev` from `web`. Open [New wedding](http://localhost:5173/#import), load and check the sample sheets, keep RSVPs pending and create a wedding. This gives each take a fresh copy.
3. Open the new wedding URL in both browser windows. Use tab A as the organiser and tab B as the second coordinator.
4. Browser zoom 110–125 % so numbers read on a phone. Hide bookmarks and notifications.
5. Make the SAM terminal small, with a large font, below the browser windows. Clear it just before recording.
6. Check the footer identifies DynamoDB Local.

## Shots

| Time | Do this (Tab A unless stated) | Say |
|---|---|---|
| 0:00–0:15 | Type `Dadi` in the guest search. Click her. Show **Locked — promised this table**. Hover T01 on the map (4 free seats). | "Dinner's about to start. Eight places are free and a family of eight just confirmed. Only T01 is warm with a wheelchair place, and Dadi is already promised her seat there." |
| 0:15–0:35 | Click **Sharma family · 8 people** under *RSVP waiting*. Point at Nani's **Requires warmth** and **Requires wheelchair place**. Click **Confirm all 8 as one party**. Waiting becomes 8. | "We confirm them as one party. Free places are spread over three tables, and we won't move anyone who's been promised a seat." |
| 0:35–1:00 | Click **Find a plan**. Let the arcs draw. Point at the big **6** and the three numbered instructions. | "Two college friends move first. That frees room for the four cousins at T02, and the family sits with Dadi. Six people move, the fewest possible, and that's proven." |
| 1:00–1:25 | **Tab B**: search `College friends`, select, **Lock at T02**. **Tab A**: click **Approve plan**. Show the stale revision banner, then pan to the SAM terminal line with `"status": 409`. | "Meanwhile a second coordinator has already seated the friends. Our local AWS service rejects the outdated plan with a conditional write, so their decision survives." |
| 1:25–1:50 | Click **Load revision 3**, then **Find a plan**. Read out the explanation and the **Can Cousins sit in pairs?** card. | "Now there's no valid plan. ShaadiOS says why: T01 is the only table that fits both groups. Before suggesting anything, it tested a fix on a copy: could the cousins sit in pairs?" |
| 1:50–2:20 | Click **They agreed — split into pairs…**. Tick **The family has agreed to this split.** Click **Save split**, then **Find a plan**, then **Approve plan**. | "Only with their permission: two cousins at each table. Four people move. The friends and Dadi stay put." |
| 2:20–2:40 | Reload the page (stats unchanged: 400 seated, 0 waiting). Switch to **Usher**. Scroll the three instructions; click **Print sheet** if time allows. | "Saved: all 400 guests seated, and 388 of the original 392 kept their tables. The usher sees only the approved moves, never private notes." |

## Captions to burn in

- 0:40 `CP-SAT: fewest moves first, then warmth wishes`
- 1:10 `HTTP 409: revision 2 is stale; revision 3 is current`
- 2:30 `Local AWS: SAM CLI + DynamoDB Local · fictional data`

## After recording

- Upload as public or unlisted and check it plays while signed out.
- Put the link in the README and the submission form.
- Delete demo state: `python scripts/seed.py --delete winter-wedding-demo`.
