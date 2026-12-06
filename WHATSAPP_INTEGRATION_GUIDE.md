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
3. Check the notice on **Dispatch Tracking**. **Twilio accepted** means Twilio created the message. Use the message reference in Twilio Console **Monitor → Logs → Messaging** to see its final status and any error code. [Twilio message statuses](https://www.twilio.com/docs/messaging/api/message-resource)
4. If WhatsApp fails, the dispatch remains recorded. Check the message log before retrying to avoid a duplicate dispatch or notification.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Twilio is unconfigured | Confirm the SID and token are in `backend/.env`, the backend environment has the dependencies installed, and the service was restarted. |
| Error 63031 | The sender and recipient match. Use the Twilio Sandbox sender and keep the monitoring phone as the recipient. |
| Error 63015 | Rejoin the Sandbox using the current join code. Sandbox enrollment expires after three days. |
| Error 63016 | The dispatch uses a free-form message. Send an inbound WhatsApp message to the Sandbox to reopen the 24-hour customer service window, or configure an approved template for outbound messages outside that window. |

See [Twilio WhatsApp delivery troubleshooting](https://help.twilio.com/articles/360009017934-Troubleshooting-Undelivered-Twilio-for-WhatsApp-Messages) and the [main project setup](./README.md).
