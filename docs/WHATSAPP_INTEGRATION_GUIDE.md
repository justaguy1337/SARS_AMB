# WhatsApp dispatch notifications

SARS submits a WhatsApp notification through Twilio when a dispatch is recorded. Initial dispatch notifications go to the monitoring recipient defined in `backend/services/sms_service.py`. The driver shown in the assignment and the delivery recipient can be different.

## Configure the Twilio Sandbox

1. Activate the WhatsApp Sandbox in the Twilio Console for the same account whose credentials the backend uses.
2. From the recipient's WhatsApp, send `join <your current sandbox code>` to **+1 415 523 8886** and wait for the confirmation reply.
3. Set these values in `backend/.env` and restart the backend.

```dotenv
TWILIO_ACCOUNT_SID=your_account_sid
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
```

`TWILIO_WHATSAPP_NUMBER` is the Twilio **sender**. Keep the monitoring recipient separate. If you use an approved WhatsApp sender instead of the Sandbox, use the sender registered to that Twilio account. [Twilio Sandbox setup](https://www.twilio.com/docs/whatsapp/sandbox)

## Dispatch and verify delivery

1. Sign in as a Dispatcher or Admin.
2. Open **Active Emergencies**, enter the incident, and choose **Review ambulance routes**. Dispatch now or let the five-second countdown run.
3. Check the notice on **Dispatch Tracking**. The app shows when the notification is queued, when Twilio accepts it, and whether delivery is confirmed once a status callback arrives. The message reference is also searchable in Twilio Console under **Monitor → Logs → Messaging**. [Twilio message statuses](https://www.twilio.com/docs/messaging/api/message-resource)
4. If Twilio confirms a failure, choose **Retry WhatsApp** on the existing active dispatch. This creates a new notification attempt for that dispatch. If submission is marked **unknown**, check the Twilio log first. The app blocks resends for ambiguous submissions to avoid duplicate messages.

## Enable delivery callbacks

Set `SARS_TWILIO_CALLBACK_BASE_URL` in `backend/.env` to the exact public HTTPS URL ending in `/api/dispatch/whatsapp/callback`. SARS adds the notification attempt ID to that URL and passes it to Twilio when sending. If the URL is unset, Twilio Console remains the place to check final delivery. The backend verifies the Twilio signature and account before updating the attempt. [Twilio webhook security](https://www.twilio.com/docs/usage/security)

For dispatch assignments outside the WhatsApp conversation window, set `SARS_TWILIO_ASSIGNMENT_CONTENT_SID` to an approved template on your Twilio account. The template must use `{{1}}` for the ambulance ID, `{{2}}` for the hospital name, `{{3}}` for the hospital address, and `{{4}}` for the pickup ETA. [Twilio template guidance](https://www.twilio.com/docs/api/errors/63016)

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Twilio is unconfigured | Confirm the SID and token are in `backend/.env`, the backend environment has the dependencies installed, and the service was restarted. |
| Error 63031 | The sender and recipient match. Use the Twilio Sandbox sender and keep the monitoring phone as the recipient. |
| Error 63015 | Rejoin the Sandbox using the current join code. Sandbox enrollment expires after three days. |
| Error 63016 | The dispatch uses a free-form message. Send an inbound WhatsApp message to the Sandbox to reopen the 24-hour customer service window, or configure an approved template for outbound messages outside that window. |

See [Twilio WhatsApp delivery troubleshooting](https://help.twilio.com/articles/360009017934-Troubleshooting-Undelivered-Twilio-for-WhatsApp-Messages) and the [main project setup](../README.md).
