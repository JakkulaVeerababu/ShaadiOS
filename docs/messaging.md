# Vendor updates

Open **Vendor updates** in the planner after approving the current seating chart. Choose the catering team, venue manager or usher lead. Each gets a short task and the approved revision and headcount. No guest names, needs, seating rules, phone lists or table assignments are included.

## Manual drafts

This is the default in every build. Enter the recipient's international number and confirm they agreed to receive this channel's updates. The planner prepares a WhatsApp or SMS link on the device. Opening the link hands the number and draft to the selected app. Review the recipient and text there before sending. The phone number is not saved by ShaadiOS. **Copy text** is available for devices without a compatible app. Carrier charges may apply.

## Optional Twilio integration

The hosted API can submit an individual text or an approved WhatsApp template to Twilio. Live dispatch is off by default. The unauthenticated local API cannot send through the provider. Configure the service only after agreeing on the provider costs, obtaining the recipient's channel-specific opt-in and arranging to remove opted-out numbers promptly.

1. Set up the [protected AWS deployment](cloud-deploy.md) with Cognito login and grant the operator the organizer role for that wedding.
2. Configure a Twilio sender for each intended channel. Use a [server-side API key](https://www.twilio.com/docs/usage/requests-to-twilio) with only the permissions required to submit messages. Set up an approved WhatsApp sender, Messaging Service and [approved content template](https://www.twilio.com/docs/content/send-templates-created-with-the-content-template-builder) before enabling WhatsApp.
3. In the same AWS region, create a Secrets Manager secret using the following structure. All values are placeholders. Replace the example wedding ID and add only opted-in contacts. Omit any unused channel or recipient. Keep the secret out of Git, Vite variables, SAM parameters and screenshots.
4. Set the cloud template parameters `EnableMessaging=true` and `TwilioSecretArn` to the secret's ARN. The API reads the current value when a send is requested. The web client receives only a capability flag.
5. In **Vendor updates**, choose **Delivery method → Send via Twilio**. Review the displayed message, confirm consent, authorize possible provider charges and choose **Send via Twilio**. The server takes the number from the allowlist for this event, vendor and channel. A browser cannot substitute a destination or freeform message.

```json
{
  "accountSid": "AC<32 hexadecimal characters>",
  "apiKeySid": "SK<32 hexadecimal characters>",
  "apiKeySecret": "<server-only key secret>",
  "smsFrom": "<SMS sender in E.164 format>",
  "whatsappFrom": "<WhatsApp sender in E.164 format>",
  "whatsappServiceSid": "MG<32 hexadecimal characters>",
  "whatsappContentSid": "HX<32 hexadecimal characters>",
  "recipients": {
    "winter-wedding-demo": {
      "venue": { "sms": "<E.164>", "whatsapp": "<E.164>" },
      "catering": { "sms": "<E.164>" },
      "ushers": { "whatsapp": "<E.164>" }
    }
  }
}
```

The WhatsApp Content SID must match this approved template for the preview to be accurate. Use variables 1, 2 and 3 for the revision, seated count and fixed vendor instruction.

> ShaadiOS | Revision {{1}} approved. {{2}} guests seated. {{3}} Reply STOP to opt out.

The SMS path uses this exact structure. Configure opt-out handling and monitor replies with the provider. ShaadiOS does not process replies, manage consent records or subscribe to delivery receipts. Remove a revoked channel from the secret before further sends. See Twilio's [message resource](https://www.twilio.com/docs/messaging/api/message-resource) and [WhatsApp notifications](https://www.twilio.com/docs/whatsapp/api) guidance.

## Duplicate protection and verification

`POST /events/{eventId}/messages` accepts `baseRevision`, `vendor`, `channel`, `consentConfirmed` and `sendConfirmed`. Both confirmations must be true. The API rejects missing approvals, stale plans, waiting guests and unsafe assignments. A single DynamoDB transaction checks the chart revision and claims the event, revision, vendor and channel combination before any Twilio request. At most one attempt is allowed for that combination. A later chart change requires a new approval. Manual drafts are outside that guarantee.

The reservation contains no phone number or message body. An accepted request is not a delivery receipt. After rejection, interruption or timeout, check the Twilio logs before coordinating manually. ShaadiOS never automatically retries a potentially billed request.

`python -m pytest tests/test_messaging.py -q` uses fake settings and an intercepted HTTP transport. The browser test `web/e2e/dispatch.spec.ts` inspects links without opening them and intercepts the send API. A separate DynamoDB Local exercise on 18 December 2026 verified that a temporary event's first reservation succeeded, duplicate attempts returned the existing outcome, and a stale revision was rejected. The temporary record was removed. No external messages were sent during these checks.
