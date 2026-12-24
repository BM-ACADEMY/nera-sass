# Getnera Messaging API: when a message does not arrive

Written for the developer of the customer's app (task #517, 12 Dec 2026). There is **no SMS fallback**: Getnera sends only on WhatsApp. If a code or notification does not arrive, the app must say so and let the person try again or use another way to log in.

## Where the reason shows

1. **In the API reply** (when the send fails at once). The answer is `{ "error": "...", "code": "...", "meta_code": ... }`.
2. **In the delivery log** (`GET /api/api-keys/messages`, owner login; a screen for it comes later). Every send that did not go out has a row: time, masked number, type, template, status (`sent`, `failed`, `refused`), a reason code, the reason in words, and for WhatsApp errors the error number.
3. **Later failures.** WhatsApp can accept a message and report afterwards that it could not deliver it (for example the number is not on WhatsApp). The API reply was already "sent" then. The log row changes from `sent` to `failed` with reason `DELIVERY_FAILED` and the WhatsApp error (for example `WhatsApp error 131026: Message undeliverable`).

## Reply codes and what the app should do

| Status / code | Meaning | What the app does |
|---|---|---|
| 400 `INVALID_PHONE` | Number is not a full international number | Ask the person to correct the number. Do not retry. |
| 400 `COUNTRY_NOT_ALLOWED` | Only Indian numbers for now | Tell the person this number cannot get a code. Offer another login method. |
| 403 `RECIPIENT_OPTED_OUT` | The number asked us to stop (STOP) | Do not retry. Tell the person to use another way to log in. |
| 403 `MESSAGING_API_NOT_ENABLED`, `SEND_BLOCKED` | The workspace is not switched on or may not send | Developer problem, not the person's. Show a general error and contact Getnera. |
| 422 `TEMPLATE_NOT_FOUND`, `TEMPLATE_NOT_APPROVED`, `TEMPLATE_NOT_ALLOWED` | Template name wrong, not approved yet, or wrong category | Developer problem. Fix the template name or wait for approval. Do not retry in a loop. |
| 429 `RESEND_TOO_SOON` | A code was sent less than 30 seconds ago | Wait `retry_after_seconds`, then allow "Resend". |
| 429 `DAILY_LIMIT` | The number reached its daily limit (5 codes, 10 notifications) | Stop for today. Offer another way. |
| 429 `PLAN_LIMIT` | The API plan's messages for this month are used up | Do not retry. Offer another way and upgrade the plan. |
| 502 `SEND_FAILED` | WhatsApp refused or could not take the message | Show "We could not send the code on WhatsApp". Allow one retry after 30 seconds. Check `meta_code` and the log. |
| 5xx / network error | Our side or the network | Retry once after a few seconds; if it fails again show a general error. |

## When no code arrives (no error was returned)

- Show a "Resend code" button after 30 seconds. A new code replaces the old one.
- After 2 resends, or on `DELIVERY_FAILED` in the log, stop and offer another way to log in. Do not loop.
- Never tell the person the code, and never log it.

## Not allowed

- Do not use the Messaging API for marketing messages.
- Do not use Afra's own number for outside customers.
