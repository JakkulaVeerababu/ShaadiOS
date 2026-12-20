# ShaadiOS · A place for every guest

[Watch the 2:54 film](https://jakkulaveerababu.github.io/ShaadiOS/ShaadiOS-demo.mp4) · [English subtitles](ShaadiOS-English.srt) · [Try the wedding](https://jakkulaveerababu.github.io/ShaadiOS/#plan)

The film uses two fictional receptions. Its main sequence shows the local SAM rehearsal. At 2:14 it switches to the deployed AWS site and a summary of the cloud checks.

| Time | What to look for |
|---|---|
| 0:00 | Eight chairs are free, but a family needs seats together near a heater and a wheelchair place. |
| 0:18 | Import 40 tables and 400 guests. Confirm the Sharmas and check Dadi’s promised seat. |
| 0:37 | Two friends and four cousins move. The solver proves six is the minimum. |
| 0:54 | A coordinator locks the friends. The original approval becomes stale. |
| 1:06 | AWS SAM and DynamoDB Local show why revision 2 cannot overwrite revision 3. |
| 1:19 | Test a split on a copy. With family consent, four cousins can move while the friends stay. |
| 1:45 | Follow the approved steps in English, Hindi and Telugu. |
| 1:56 | A heater fails at another wedding. Directions pause until a new plan can be agreed. |
| 2:14 | The live Amplify sign-in page opens Cognito. The diagram summarises role checks after login. |
| 2:29 | The [separate Lambda and DynamoDB trial](evidence/aws-deployment.md) used a simulated API identity and the six-move case. The on-screen request summary comes from that trial. |
| 2:38 | The QR code opens the public browser rehearsal. |

## Narration

Dinner starts in five minutes. A family of eight just confirmed.

You've got eight empty seats. Easy, right?

Four here. Two here. Two over there.

They want to sit together, and one guest needs warmth and wheelchair access.

Meet ShaadiOS, a seating planner for winter weddings.

We import two spreadsheets. Forty tables. Four hundred guests.

The Sharmas confirm. Only one table works. And we promised Grandma her seat by the heater.

So who actually needs to move?

First, two friends move to table three. That makes room for four cousins at table two.

Now all eight Sharmas can sit with Grandma.

The solver proves six moves is the minimum. A separate checker verifies all seven rules.

But a second organiser just promised the friends they could stay.

Watch what happens when I try to approve the old plan.

The save is blocked. Their promise stands.

Here's why. AWS SAM runs our Python Lambda function locally in Docker.

DynamoDB Local checks the revision on every save. Revision two can't overwrite revision three.

Now twelve people need eight places. There is no valid plan.

ShaadiOS tests a change on a copy. Could the cousins sit in pairs?

Only with their permission. Once they agree, we run the solver again.

Just four guests move. Three hundred and eighty-eight keep their tables.

I approve. Four hundred seated. Nobody waiting.

At the door, ushers see only the approved moves, in order.

They can switch between English, Hindi and Telugu, without losing their place.

One more test. At another wedding, the heater at Grandma's table fails.

The app pauses directions and flags her seat. Can we move her and her companion?

The new plan moves just those two to a warm table. Everyone else stays put.

Let's open our private wedding on AWS Amplify.

Amazon Cognito checks your password and authenticator code.

API Gateway passes your identity to Lambda, which checks your role for this wedding.

In a separate cloud test, Lambda seated all four hundred guests. Six moved.

DynamoDB rejected an outdated edit.

Try it yourself in your browser. Lock a table, change a seat, or bring eight extra guests.

We're Elite Forces. This is ShaadiOS.

A place for every guest.
