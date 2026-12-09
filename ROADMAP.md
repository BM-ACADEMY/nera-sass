# Getnera roadmap

Updated 2026-12-08. Tick a box when done. Dates are targets.

Getnera is the WhatsApp inbox, CRM and AI reply product. Pilots are free: each
customer brings their own WhatsApp Business account and pays Meta directly.
Prices confirmed by Kamar (14 Nov): Desk ₹799, WhatsApp ₹1999, Complete ₹3999, plus GST.

## How sprints use this roadmap (standing rule, 6 Dec 2026)

Nothing planned is dropped. Every sprint plan follows these steps:
1. Before the sprint is planned, list every open box (`- [ ]`) in this file, in order of Due date and Priority.
2. Each open item either goes into the sprint, or gets a new Due date and a one-line reason why not now. Write the reason next to the item.
3. When an item goes into a sprint, add `Sprint: <name or date>` under its heading. When it ships, tick the box and add a line to History.
4. Anything agreed in chat or in a doc (a project doc, a brief, a pull request) that is not here is added here the same day.
5. Before the sprint is closed, the unticked items are carried to the next sprint, not forgotten.

Other plans that hold Getnera work and must be pulled into sprints too: the Messaging API sprint and dev brief (project docs), and the AI Brain proposals doc.

## Done

### Live on production (app.getnera.in)
- [x] Signed webhooks, per-workspace WhatsApp credentials, STOP/START and consent (#8, #21; 9–18 Nov)
- [x] Staff send pause and appeal evidence export (#20); our app subscribed to the customer's WhatsApp account on verify (#19)
- [x] AI greeting, FAQ and appointment booking for clinics and education (N2)
- [x] Meta business verified; Getnera templates approved
- [x] Meta access token rotated (20 Nov); old n8n reply flow (WF1) turned off
- [x] The Plot One workspace live, AI and follow-ups off, owner not invited yet (20 Nov)
- [x] Every new subscription gets an id; plan grant to a second workspace tested (#25, 21 Nov)
- [x] Razorpay retry, 18% GST, pro-rata upgrades, GST invoices, migration 040 (#22–#24, 21 Nov). Payments still off (test keys)

### Live on staging only (staging-app.getnera.in, 21 Nov)
- [x] Campaigns: templates synced from Meta, template names unique per brand, migration 041 (#31)
- [x] Campaign builder: Schedule Later, audience counts, upload with sample file, daily Meta limit, live send progress (#33)
- [x] Plain-language errors with reference ids (#36)
- [x] Customer Settings in admin style, editable WhatsApp profile, website locked, Billing page (#34)
- [x] Customer WhatsApp Chat in the admin-chat look, faster loading (#37)
- [x] My sessions: signed-in devices, locations, sign out (#35)
- [x] Admin "Send to client" WhatsApp invite (#32)

### Monitoring
- [x] n8n health and workflow-failure alert that runs outside n8n (emails start once the addresses are set)

## Now (this week)

### Meta App Review
- Owner: Aakash · Priority: High
- [ ] Check the status of the submission (30 Oct); keep the reviewer workspace working

### Old token clean-up (call with Kamar)
- Owner: Aakash + Kamar · Due: when Kamar sets the time · Priority: High
- [ ] Move the remaining users of the old Meta token to the new one and test
- [ ] Move CoreTalents' n8n flows off the Alliance token and test
- [ ] Revoke the old Meta token and the Alliance token

### OpenRouter keys
- Owner: Aakash · Waiting on: Kamar · Priority: High
- [ ] Separate keys for the server and n8n, each with a monthly limit; test both; revoke the old key

### The Plot One go-live
- Owner: Aakash · Waiting on: Kamar · Priority: High
- [ ] AI allowance 300 replies a month (needs Kamar's OK on removing the test plan)
- [ ] Brain details from Kamar, build, Kamar approves, then AI on
- [ ] Invite the owner and the invitee list

### Team page in the customer app (missing)
- Owner: Aakash · Priority: High
Found 25 Nov while adding staff to BM Academy & BM TechX: the customer app has no way for an owner to add staff. The server side is ready (invite, list staff, change role, deactivate, seat limit from the plan), but no screen calls it. The admin panel's "Invite staff" adds Getnera's own staff, not a workspace's. Today a workspace's staff can be added only by a script on the server.
- [ ] Settings → Team: list of staff with role and status (active, invitation pending)
- [ ] Invite button: email, name and role (Agent or Manager); the person sets their own password from the email link
- [ ] Resend or cancel an invitation; deactivate and reactivate a staff member; sign them out everywhere
- [ ] Show seats used of the plan's seats ("3 of 5"); when full, point to the plan upgrade
- [ ] Admin panel: "Add user" on a workspace's page, so our team can add staff without a script
- [ ] Tests for the screens; check on staging, then Kamar's OK to deploy

### Alerts
- [ ] Add Kamar's 2 alert email addresses

## Next batch (Kamar's order)
- [ ] #28 AI follow-up on the day the customer names (sits on top of #27 orders-catalogue, so #27 ships with it)
- [ ] #29 GST invoices: gapless numbers and retry sweep (overlaps #38; keep one)
- [ ] Re-import the WF3 follow-up workflow after #28

## Later batch
- [ ] Merge the staging features #31–#37 after Aakash's check and Kamar's OK
  - [ ] #32: block "Send to client" for owners who already sign in, and shorten the link life (security review)
  - [ ] Submit the workspace_ready template; run migration 041 on production
- [ ] #39 Grant plan and Add days card in admin (Kamar checks it in the browser)
- [ ] Billing page client build, just before payments go live
- [ ] ₹799 + GST live test payment and its invoice, then Razorpay live keys
- [ ] #26 overnight summary for owners; #27 product list and AI order taking

## Before the first free pilot
Items from the 20 Nov draft. Owners and dates were guesses there; correct them as needed.

### Confirm the launch-critical slices work on the live server
- Owner: Aakash · Due: 2026-11-27 · Priority: High
- [x] Code is live: signed webhooks, per-workspace WhatsApp credentials, STOP and consent, subscribing our app to the customer's WhatsApp account (see Done)
- [ ] Check each one on the live server with the checks in docs/pilot-onboarding.md
- [ ] Remove the old global WhatsApp variables from the live settings (docs/launch-gap.md §4), after the old token clean-up

### Run one full pilot dry run on a test number
- Owner: Aakash · Due: 2026-11-30 · Priority: High
- [ ] Follow docs/pilot-onboarding.md end to end with a second phone: connect, verify, check webhook_subscribed, send a message and see it in the inbox, reply, send STOP and START. Write down anything that did not match the page.

### Fix the failing staff password change test
- Owner: Aakash · Due: 2026-12-04 · Priority: Normal
- [ ] test/phase1-security.test.js D1: after a staff user changes their password, the new token is rejected with 401. Check if it is still failing.

## Next, during the pilot

### Plans, limits and seats
- Owner: Aakash · Due: 2026-12-18 · Priority: Normal
- [x] Plans, subscriptions, wallet and plan grants are live (#22–#25)
- [ ] Check seats, numbers, contacts and campaigns are enforced per plan
- [x] One-login rule replaced by the plan's seat limit in the server (no plan = 1 login)
- [ ] Owners need the Team page to use those seats (see "Team page in the customer app")

### Check the AI reply polish with a sandbox test set
- Owner: Aakash · Due: 2026-12-11 · Priority: Normal
- [ ] Greeting that mirrors the customer, staying on the same brand and topic, saving the customer's name and phone from the chat. docs/n2-ai-booking.md covers greeting and booking for clinics and education; confirm what is left and run a sandbox set of real-style chats.

### AI Brain for every kind of business, with booking
- Owner: Aakash · Priority: Normal
Today the AI Brain mainly answers questions (FAQ and business info); booking works only for clinics and education (docs/n2-ai-booking.md).
- [ ] Business types: let the owner pick their type (shop, restaurant, salon, clinic, education, real estate, services, other) and give the AI the right questions, words and reply style for that type.
- [ ] Booking for any business: the owner sets what can be booked (appointment, table, visit, demo, service slot), the hours and the slot length; the AI offers free slots, books, confirms on WhatsApp and sends reminders.
- [ ] Owner control: the owner sees and edits each booking, and the AI hands over to a person when the customer asks for one or the AI is unsure.
- [ ] Test with real-style chats for each business type before turning it on for a customer.

### Show when customers report or block the WhatsApp number
- Owner: Aakash · Priority: High
Meta does not tell us "this customer reported you". It shows the effect: the number's quality rating drops, templates get paused, and the daily messaging limit can go down. Too many reports can get the number restricted.
- [ ] Listen to Meta's webhooks for quality rating changes, template pauses and messaging limit changes, and save each change.
- [ ] Customer app: a clear banner on WhatsApp Chat and Campaigns when quality is Medium or Low, or a template is paused, with what it means and what to do (send fewer marketing messages, only to people who opted in).
- [ ] Admin panel: the same warning per workspace, plus a list of workspaces at risk, so staff can pause sending before Meta restricts the number.
- [ ] Mark a contact who stopped replying after a marketing message, or who sent STOP, so they are not messaged again.

### Campaign cost preview
- Owner: Aakash · Due: 2027-01-15 · Priority: Low
- [ ] Show recipients × Meta's per-category price for India on the campaign screen, with the plan's remaining campaign allowance. No rate card exists in the code yet.

### Wallet charging for extras
- Owner: Aakash · Due: 2027-02-15 · Priority: Low
- [x] Wallet ledger and AI overage charging from the wallet are in the code (#22–#24)
- [ ] Charge for extra seats and extra numbers; check pricing with Kamar

### Meta App Review and Embedded Signup
- Owner: Aakash · Priority: Normal
- [ ] After App Review approval, build Embedded Signup so customers connect their own WhatsApp account

## Growth items approved by Kamar (6 Dec 2026)

### Payments, reschedule and follow-up in the AI Brain
- Owner: Aakash · Due: 2026-12-23 · Priority: High
- [ ] Payment status: Razorpay payment link per order from the owner's own account, order marked paid by webhook (needs refund and dispute policy)
- [ ] Reschedule by chat
- [ ] Follow-up on unpaid orders and no-shows (uses the existing send queue and consent rules)

### Messaging API: real status on 7 Dec (from Aakash's search of main and every branch)
- Owner: Aakash · Priority: High
- [x] API keys: create, revoke, show once, per-key rate limit (PR #70, merged 7 Dec; test-account check after Snega deploys)
- [ ] Messaging API switch: off by default, approved sending numbers (PR #71, in review)
- [ ] OTP send and verify (not built)
- [ ] Notification endpoint, approved utility templates only (not built)
- [ ] Usage counter for the API (not built; only the AI-reply allowance counter exists)
- [ ] Messaging API plans on the billing page: Starter 299, Growth 799, Scale 1,999 (not built)
- [ ] Delivery log for the API (not built; inbox statuses only)
- [ ] STOP and abuse limits for the API (app-side STOP and number-health caps exist; nothing for the API until send endpoints exist)
- [ ] Waitlist form and Embedded Signup (Embedded Signup waits for Meta App Review)
- 9 Dec: only API keys, plan prices and legal pages are described as working. The Messaging API is not called live.

### AI demo booking hours (7 Dec)
- Owner: Aakash · Due: 2026-12-08 · Priority: High
- [ ] Review, test and deploy PR #72: the AI keeps demo times to the working hours even when Google Calendar is not connected
- [ ] Connect Google Calendar for the Afra workspace with hello@thebmacademy.com (if Google blocks the sign-in, add it as a test user); check a booking gets a Meet link
- [ ] Afra workspace hours: Mon to Sat, 10:00 to 20:00 (Kamar changed End time on 7 Dec)
- [ ] Check the Afra AI Brain text and FAQs for any "8 AM" or "9 AM" wording

### Google Calendar verification (#452, status 8 Dec 2026)
- Owner: Aakash · Due: 2026-12-22 (check Google status; the decision itself is expected in a few weeks, about early January 2027, an estimate) · Priority: High
- Status: WAITING ON GOOGLE. Connecting Google works and the Calendar page shows Connected with booking rules saved. The `calendar.events` scope is declared and the demo video is recorded; the verification request is submitted on 2026-12-08.
- [x] 2026-12-08: consent screen checked. Google already verified our branding; it uses getnera.in, getnera.in/privacy-policy/, getnera.in/terms/ and support@getnera.in (Aakash)
- [x] 2026-12-08: submitted, status "under review", no Google reply yet. Aakash forwards any reply that reaches support@getnera.in; add each reply here with its date
- [x] 2026-12-08 (Aakash): test the BM Academy fix. Part 1 PASSED (screenshots 6:11 pm): "online demo tomorrow 11 AM" booked 9 Dec 2026 11:00 am, Meet link sent in chat, event in Calendar, booking email received. Part 2 PASSED (6:48 pm screenshot): "online demo book pannunga, tomorrow 8 AM" was refused ("slots only after 10 AM") and 11 AM offered. BM Academy booking fix DONE on 2026-12-08. Reminder also PASSED: the 60-minute WhatsApp reminder for the 9 Dec 11:00 am demo arrived at 10:00 am on 2026-12-09 (Aakash's screenshot). (AI used the wrong date and handed over; new rule books directly from the Calendar booking rules): "online demo, tomorrow 11 AM" must give a Meet link and a Calendar event, and an 8 AM request must be refused; note the result
- [ ] 2026-12-22: check the unverified-app user limit (about 100 users for the life of the project; 7 used on 8 Dec) is not reached before approval
- Until approved: Calendar booking is used only for Afra's own pilots; it is not promoted or demoed to outside customers (Kamar, 8 Dec 2026). Customers see "Google hasn't verified this app" and must click "Go to Getnera (unsafe)".

### Industry and source tracking
- Owner: Aakash · Due: 2026-12-11 · Priority: High
- [x] Staff pick industry, source and ad campaign when creating a workspace (PR #68)
- [ ] UTM and source tracking on the sites

### Booking rules for more industries
- Owner: Arsath · Due: 2026-12-31 · Priority: Normal
- [ ] Gym, real estate site visits, salon (real estate gets the strictest rules: no price or legal promises). Each needs one real pilot business to test.

### Customer dashboard and owner panel with AI agents
- Owner: Snega (screens), Aakash (review) · Due: 2026-12-31 for advice-only v1 · Priority: Normal
- [ ] Customer dashboard: own bookings, orders, paid, handovers
- [ ] Owner panel: signups by industry, Meta cost per lead, trial to paid
- [ ] Sales, marketing and quality agents, advice only; nothing launches or spends without Kamar's approval; a spending cap on every ad account and a monthly model-cost cap per agent
- [ ] Approved actions (Meta ad drafts, follow-ups) through an approval inbox: after v1, early January

### Signup for new customers (end of January 2027)
- Owner: Aakash and Snega · Due: 2027-01-31 · Priority: Normal
- [ ] B: request-access form on getnera.in that captures industry and Meta ad source; staff approve with one click and the workspace is created from it
- [ ] C: full self-signup (email and phone verification, plan and Razorpay payment, capped trial, no WhatsApp sending until Meta onboarding is done, staff can pause any account). Depends on Meta App Review and Embedded Signup above. Build it behind a switch and turn it on only after about 10 paying customers.

### Revenue push: prepaid plans, launch offer, tracking (decided by Kamar, 8 Dec 2026)
Target: Rs 4 to 5 lakh a month, profit first. Full numbers and rules: project docs `marketing-revenue-target-4-5L-v1` and `marketing-decision-log`.
- Owner: Aakash (billing, review), Snega (screens, tracking) · Due: 2026-12-18 unless shown · Priority: High
- [ ] Prepaid plans on the billing page, WhatsApp and Complete only: 3 months 5% off, 6 months 10% off, 12 months pay for 10 (Razorpay). No prepaid discount for Desk or Messaging API (would fall below the Rs 799 floor). Not stacked with the launch offer. A mid-period upgrade still pays the price difference. This is payment work: careful review and a real small-payment test before release.
- [ ] Launch offer: WhatsApp at Rs 1,499 for 6 months prepaid, first 50 customers only, with a counter that stops it at 50. Goes live only after the real AI cost per reply is checked.
- [ ] Messaging API: first month free on Starter for the first 20 waitlist customers (a coupon with a cap of 20). Opens only after Meta approves and PR #71 is tested.
- [ ] Billing and landing pages show Complete first (marked as recommended), list price crossed out when an offer applies
- [ ] Meta pixel and conversion tracking, plus a Click-to-WhatsApp demo landing page (Snega) · Due: 2026-12-11
- [ ] Weekly numbers for the 30-day plan: leads, demos, paying customers and cost per lead by source and campaign (feeds the owner panel above) · Due: 2026-12-15
- [ ] Check the real AI cost per reply from the Gemini bill (profit figures assume Rs 0.30) · Due: 2026-12-10
- [ ] Demo and onboarding owners: one named sales person and one named developer (Kamar to name; Aakash assigns the developer)
- [ ] Watch the Meta App Review result for the Messaging API (submitted by Kamar, expected about 14 to 15 Dec) and then open outside customers

### Thedal (repo BM-ACADEMY/leados-app; sold only through getnera.in)
- Owner: Aakash · Priority: High
- [ ] Merge, deploy and test leados-app PR #279 (Monthly PDF Report blank page) and PR #280 (Content Factory blog hardening) on Velai Vaaippu · Due: 2026-12-09
- [ ] Send the `[Thedal]` server log line for the failed blog generation on 7 Dec (POST /api/thedal/content/10/generate-blog) and check OPENROUTER_API_KEY and credit · Due: 2026-12-09
- [ ] Rank Drop Alert shows greyed out because of the client's plan; enable it on Velai Vaaippu's plan if Karthika needs it
- [ ] Give Kamar the cost per keyword check (SERP provider) and per blog draft · Due: 2026-12-10
- [ ] Thedal plan tiers in `thedal_plans`: Basic Rs 1,999, Growth Rs 3,999, Pro Rs 7,999 with keyword and draft limits (proposal: 10 / 30 / 100 keywords, 2 / 8 / 20 drafts); each tier must keep at least 50% margin once costs are known; Nera Complete keeps Thedal Basic · Due: 2026-12-15
- [ ] No paid ads for Thedal until the fixes are deployed and one real case study exists

### Parked until after the pilot
- Owner: Kamar to decide · Priority: Low
- [ ] Voice note to text for the AI Brain (about 3 days; adds model cost; decide after the pilot)
- [ ] Wallet GST: write the PR details after the CA confirms the voucher wording

## Decisions for Kamar

### Pilot customers and pricing
- Owner: Kamar · Due: 2026-12-04 · Priority: Normal
- [x] Paid plan prices: Desk ₹799, WhatsApp ₹1999, Complete ₹3999 + GST (confirmed 14 Nov)
- [ ] Which customers get the first free pilots, and for how long

## History
- 2026-11-20: first draft written from docs/launch-gap.md, docs/pilot-onboarding.md, docs/claude-pr-log.md and the code.
- 2026-11-21: updated with the production and staging deploys of 21 Nov; old draft items kept above with their owners and dates.
- 2026-11-23: added "AI Brain for every kind of business, with booking" and "Show when customers report or block the WhatsApp number".
- 2026-11-25: added "Team page in the customer app (missing)", found while setting up BM Academy & BM TechX.
- 2026-12-06: added "Growth items approved by Kamar" (payments, reschedule, follow-up, industry tracking, more industries, dashboards and AI agents, signup B and C by end of January).
- 2026-12-06: added the sprint rule ("How sprints use this roadmap") and a Parked section (voice notes, wallet GST).
- 2026-12-07: added the real Messaging API status after Aakash searched main and all branches.
- 2026-12-07: added "AI demo booking hours" (PR #72, Google Calendar connect).
- 2026-12-08: added the revenue push (prepaid plans, launch offer, free first month, tracking), Thedal fixes and Thedal tiers from Kamar's marketing and pricing decisions.
- 2026-12-08: added "Google Calendar verification (#452)" with status waiting on Google.
