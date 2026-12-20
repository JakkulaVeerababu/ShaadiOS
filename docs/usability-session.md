# Field test with a wedding planner

**Awaiting an independent participant.** No wedding planner has provided feedback for this record. A team rehearsal or software test cannot establish field usability.

## Invite someone to try the demo

Send the [review link](https://jakkulaveerababu.github.io/ShaadiOS/#review) or the [printable QR invitation](review-invitation.png) directly to a wedding professional. Keep this observer guide and the walkthrough video out of the invitation so the participant can discover the solution themselves.

> Have you managed seating at a wedding? Would you try a short [fictional wedding rehearsal](https://jakkulaveerababu.github.io/ShaadiOS/#review) on your phone or laptop? We would like to know what gets in your way during a dinner rush. No account, real guest list or purchase is needed. You can stop at any time. If you’re comfortable sharing, download the private review file and return it to the person who invited you. We’ll ask separately before publishing any findings.

### Solo rehearsal

1. Choose **Wedding planner**. Open **Set up sample wedding** in a second tab. Select **Use sample sheets → Check sheets**. Leave the unseated guests pending, then select **Create wedding**. Use fictional records only.
2. Follow the task in the review tab. If you time the task, start at 392 seated and stop when you can explain the first move. An unfinished attempt is useful feedback too.
3. Return to the review tab and answer the three questions. Expand **Private review for wedding professionals**. Choose your role, device and rating. You may add a short suggestion. Leave out names, contact details and real wedding information.
4. If both statements apply, confirm them and select **Download private review**. Check the contents of `ShaadiOS-planner-review.txt` before returning it privately to the person who invited you. Downloading the file sends nothing. Switching review tracks or leaving the page clears the answers in the page. The downloaded file stays on your device.

The separate **Copy feedback** and **Open GitHub draft** actions include only the three answers and optional time. Opening the draft transfers those fields to GitHub. Publishing an issue makes the feedback and GitHub profile public. Keep the private file out of public issues.

### How to record a solo result

Confirm the participant's professional role, wedding seating experience and independence through the invitation channel. A downloaded file alone is a self-report. Store the file privately under a participant code outside the repository. Record the test date, browser, build and whether help was given. If the build or duration is unknown, leave it unknown. Keep solo results separate from observed sessions, count each person once and ask permission before publishing even an anonymous summary.

## Moderated rehearsal · 12 minutes

### Before the session

Invite a planner or banquet coordinator who has managed guest seating at a wedding and has not worked on ShaadiOS. Ask them to use whichever phone or laptop they would use at the venue. If using the local server on a laptop, a narrow browser window is sufficient for checking layout. Record a simulated viewport as such.

Open [New wedding](http://localhost:5173/#import) on a working local installation. Choose **Use sample sheets → Check sheets**, keep unseated guests pending and create an isolated wedding. Check that 392 guests are seated and eight are pending. Keep this session's link in a second tab, hidden until the disruption task. Leave the original demo and any other weddings untouched.

Use fictional data only. Keep external messaging turned off. Use a participant code and store raw notes outside the public repository. Leave names, contact information and any actual event details out of notes. Ask separately before recording or publishing a quotation.

### Opening, 1 minute

> We are testing the software. You can pause or stop at any time. This wedding is fictional. May I take anonymous notes about where the interface helps or gets in your way? Please say what you are trying to do as you go.

If they decline notes, skip data collection. Give the task prompts without naming buttons or suggesting solutions. Time each task from the end of the prompt. Record a hint if offered, and stop a task if the participant requests it.

### Tasks, 8 minutes

**1. A late family, 3 minutes**

> The Sharma family of eight just confirmed. Keep them together, respect existing promises and find seats. Before anyone moves, show me your proposed changes. Who moves first, and why?

Pause before approval. In the second tab, refresh the same wedding, find Nikhil and lock the college friends at T02. Return to the first tab. A planner who approved early can still finish the handoff task. Use a fresh copy for the disruption.

**2. A new promise, 3 minutes**

> Another coordinator has promised the college friends their current table. What would you do now? Show me anything that needs a family decision before you continue.

If the participant asks for permission to split the cousins, reply, “For this exercise, the cousins have agreed to sit in pairs.” Otherwise do not imply consent. Ask them to save the plan when they are ready.

**3. Handoff, 2 minutes**

> A colleague at the entrance needs to act on your decision. Show what they should see, switch to their preferred language, complete their first task and reload. What would you do if directions were paused?

### Observer's sheet

Fill in a private copy. Mark each task **independent**, **assisted**, **incomplete** or **skipped**. Distinguish observed actions from interpretations.

| Session metadata | Record |
|---|---|
| Participant code, role and relevant experience | |
| Date, build or commit, device and language | |
| Consent to notes, recording and quotation, each separately | |

| Check | Outcome | Seconds | Hint or observed difficulty |
|---|---|---:|---|
| Identifies the pending party and confirms all eight together | | | |
| Distinguishes six existing guests moving from eight first assignments | | | |
| Explains why two friends leave T02 before four cousins arrive | | | |
| Notices the newer revision and protects the promise at T02 | | | |
| Seeks consent before splitting the cousins | | | |
| Recognises four moves, 400 seated and zero waiting after approval | | | |
| Uses the saved usher instructions and retrieves a completed step after reload | | | |
| Explains when to stop and contact the organiser | | | |

### Debrief and follow-up, 3 minutes

Ask “Which decision would you double-check before sending an usher?” and “What would you change first for a real dinner rush?” Ask for a difficulty rating from 1 (very hard) to 5 (very easy) and the reason behind it.

Treat an unintended approval, unauthorised split or direction from an obsolete sheet as a priority issue. Record the action, its consequence and the smallest change to test next. Retest with a fresh wedding. Report only observed results with permission, the number of participants and the device used.

| Observation | Change or decision | Retest result and date |
|---|---|---|
| | | |
