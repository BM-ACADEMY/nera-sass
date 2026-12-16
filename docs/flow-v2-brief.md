# Getnera Flow V2: one-page brief (easy flow)

Task #562 · Draft for review · Nothing is built yet.
Facts below come from the code on `feat/openrouter-usage-analytics` (`server/routes/admin.js`, `server/controllers/authController.js`, `client/src/views/auth/SetPasswordPage.jsx`, `client/src/views/whatsapp/WhatsAppNumberPage.jsx`, `docs/pilot-onboarding.md`).

## 1. Today: a new customer needs a person on our side

There is no self-serve sign-up. "Get started" on the website goes to the login page, which only works for someone who already has an account.

| # | Step today | Who does it | Taps/forms for the customer |
|---|---|---|---|
| 1 | Customer asks (waitlist form or chat) | Customer | 1 form |
| 2 | Staff create the workspace in the admin panel and choose the owner's password | Staff | 0 |
| 3 | Staff hand the password over (WhatsApp message with a link) | Staff | 0 |
| 4 | Customer opens the link, sets a new password (10+ characters, a letter and a number) | Customer | 1 form |
| 5 | Customer signs in, then must set up a second check (MFA: app, email or WhatsApp code) | Customer | 3 to 4 taps |
| 6 | Staff set the plan (payments need an active plan) | Staff | 0 |
| 7 | WhatsApp: the customer's own number needs Phone Number ID, WABA ID and a token, entered by staff; verification then subscribes our app | Staff + customer | 0 to 2 (heavy for staff) |
| 8 | Customer finds the right section, sends or receives the first message | Customer | 5+ taps |

Result: first result is days away and depends on staff being free.

## 2. Flow V2: target 4 taps or fewer from sign-up to first result

1. **Sign up with phone number.** One field: WhatsApp number. Nothing else.
2. **Enter the 6-digit code** we send on WhatsApp (OTP sign-up). This proves the number, creates the workspace and the login in one go. No password to choose.
3. **Connect WhatsApp** with one "Connect WhatsApp" button (Meta embedded sign-up, already in the app and paused by design). API-only customers skip this and get their API key.
4. **First result, shown automatically:** a test message arrives on their own phone (OTP customers: a live test code; WhatsApp customers: a "hello" message, then the inbox opens on it).

Tap count: type number (1), type code (2), connect (3), see result (4).

## 3. What we remove

* Staff creating the workspace and choosing a password.
* The hand-over message and the first-login password change.
* The forced second-step setup at first sign-in (the OTP already proves the person; MFA stays for later, for owners who want it or when they change settings).
* Staff typing Phone Number ID, WABA ID and token for customers who can use the Connect button.
* Hunting through menus: the app opens on the one next step.

## 4. What runs automatically

* Workspace, owner login and default brand are created when the code is confirmed.
* A trial plan is attached so nothing is blocked by "no plan".
* WhatsApp verification, profile update, number registration and webhook subscription (these four already run together in verification).
* The first test message is sent and appears in the inbox or on the API dashboard.
* A short, dismissible checklist (Connect, Test, Invite a person) replaces the empty dashboard.

## 5. Open points (need Kamar's answer)

1. Free trial on sign-up: how long, and what limits? Today payments require a plan.
2. Is MFA skipped at first sign-in acceptable for owners, or only deferred (for example until the first campaign)?
3. Embedded sign-up is paused by design: switch it on for new sign-ups, or keep manual WABA for now?
4. Abuse control: OTP sign-up on WhatsApp costs us a message each time. Needs rate limits per number and per IP.

## 6. Design (Kamar, 13 Dec)

Dark is not mandatory. Every screen should look trending, impressive and animated, with one family feel across products. Proposal: light, airy canvas matching the Getnera landing page, with Framer Motion transitions between the four steps and a small success animation on the first result. Screenshots of the four screens go to Kamar before any building.

## 7. Files this change would touch (later, not now)

* New public sign-up routes in `server/routes/` (send code, verify code), reusing the OTP send/verify code from `server/routes/publicOtpDemo.js` and `server/services/provisioning`.
* New sign-up screens in `client/src/views/auth/`.
* First-run checklist in the client dashboard.
* Admin panel: unchanged for staff who still create workspaces by hand.
