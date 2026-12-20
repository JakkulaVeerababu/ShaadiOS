# Hindi and Telugu usher instructions

**AI review completed on 18 December 2026. Independent human review is pending for both languages.** OpenAI Codex compared [the usher strings](../web/src/usherText.ts) with the English instructions and the actions available to venue staff. The review covers the usher sheet. The organiser interface remains primarily in English.

## Changes and checks

- The Hindi heading uses **समूह** for a party of guests. **प्रवेश द्वार** and **ప్రవేశ ద్వారం** identify the physical entrance.
- Telugu instructions now describe making room for the guests. The previous phrase could be read as making space for the table itself.
- **कृपया रुकें** and **దయచేసి ఆగండి** ask staff to stop when a plan needs confirmation. A coordinated move separately asks them to meet the organiser before directing guests.
- Progress counts finished instructions. Ticking the last box records that checklist's completion. It cannot establish that the whole wedding has been seated.
- Guest names and table IDs remain as entered. A translated checkbox name includes the step number, starting point and destination.

[Unit tests](../web/src/usherText.test.ts) cover language selection, counts, routes and warnings. A [Chromium test](../web/e2e/live.spec.ts) supplies synthetic instructions at a 320-pixel viewport. It checks both scripts, mixed-language names, one guest and several guests, order, completion after reload, a pause and print styling. These checks establish software behaviour. A fluent reader still needs to assess naturalness and understanding in context.

## Human review checklist

For a quick first pass, open **Review the demo** (`#review`) in the browser demo and select **हिन्दी** or **తెలుగు**. The examples use the same wording as the live sheet. Reviewers can copy their answers privately. Opening the GitHub draft sends the selected answers and optional timer value to GitHub. Posting makes the feedback and the reviewer's GitHub profile public.

Ask one fluent Hindi reader and one fluent Telugu reader who did not write the translations to review independently. Use the [planner session](usability-session.md) for a fictional wedding. Ask readers to explain the instructions in their own words before showing the English version.

For a private correction, open the [review page](https://jakkulaveerababu.github.io/ShaadiOS/#review) and choose the language. Read the one-guest and two-guest routes and the three warnings. Answer the questions, stop the timer if used, and expand the private language review. Choose a device and rating, suggest a replacement in the original script and confirm both statements if they apply. **Download private review** saves `ShaadiOS-hi-review.txt` or `ShaadiOS-te-review.txt` locally. Return the file privately to the inviter. Suggested wording, device, rating and consent stay out of the GitHub draft.

- [ ] Identify the entrance, origin and destination. Read the table IDs and guest names aloud.
- [ ] Distinguish one guest from several and a step number from the revision number.
- [ ] Explain whether a proposal can be acted on before approval.
- [ ] Explain what to do when a step requires in-person coordination and when the whole sheet is paused. Show both warnings from the language file if a test wedding lacks a swap.
- [ ] Check the printed sheet and a small phone for clipped characters, joined letters, missing glyphs and an understandable reading order.
- [ ] Suggest any local phrasing improvements. Retest corrections with the reader.

Record results in a private copy using reviewer codes. Publish only consented, anonymised findings.

| Language | Reviewer code and date | Device and build | Issue or suggested wording | Retest |
|---|---|---|---|---|
| Hindi | Pending | | | |
| Telugu | Pending | | | |
