/**
 * How-to answers for the Getnera AI assistant (tool get_help).
 *
 * Every step names the menus and buttons as the panels show them: change a
 * label in client/ or admin/, change it here too. A topic is offered only to
 * people who can open its page:
 *   panel            'client' (default) or 'admin'
 *   workspace_types  workspaces that have the page (client only)
 *   section          one of permissions.SECTIONS
 *   permission       one of permissions.TENANT_PERMISSIONS / STAFF_PERMISSIONS
 * keywords are matched as word starts ("template" also finds "templates").
 */
const { hasSection, can } = require('./permissions');
const { typeOf } = require('./workspaceType');

const BOTH = ['full', 'api_only'];
const FULL = ['full'];
const MAX_TOPICS = 3;

const CLIENT_TOPICS = [
  {
    id: 'connect-whatsapp', title: 'Connect a WhatsApp number', page: 'WhatsApp Number', path: '/whatsapp', permission: 'whatsapp.manage', workspace_types: BOTH,
    keywords: ['connect whatsapp', 'whatsapp number', 'connect number', 'connect my number', 'add number', 'link number', 'change number', 'number connect', 'verification pending', 'banned', 'quality'],
    steps: `1. Open **WhatsApp Number** in the menu. Only the Owner sees this page.
2. If no number is connected, press **Connect WhatsApp**. When that button is off, press **Contact Getnera support**: our team connects the number.
3. Keep your Meta Business account and the number ready.
4. The page then shows **Connected**, or **Verification pending** while our team finishes it.
5. **Quality** (High, Medium, Low) is Meta's rating of your number.`,
  },
  {
    id: 'whatsapp-profile', title: 'Change the WhatsApp business profile', page: 'WhatsApp Number', path: '/whatsapp', permission: 'whatsapp.manage', workspace_types: BOTH,
    keywords: ['whatsapp profile', 'business profile', 'profile photo', 'profile picture', 'logo', 'whatsapp about', 'whatsapp description'],
    steps: `1. Open **WhatsApp Number** in the menu.
2. In **WhatsApp business profile** press **Edit**.
3. Change the photo, About, Description, Address or Email, and save.
4. The website is set by the Getnera team: contact support to change it.`,
  },
  {
    id: 'template-create', title: 'Create a WhatsApp template', page: 'Templates', path: '/templates', section: 'templates', workspace_types: BOTH,
    keywords: ['template', 'create template', 'new template', 'add template', 'make template', 'submit template', 'template variable', 'template approval'],
    steps: `1. Open **Templates** in the menu and press **Create template**.
2. In **Set up your template** choose Marketing, Utility or Authentication and the type of message, then press **Next**.
3. Fill in **Template name and language**. A template cannot be renamed later.
4. Write the **Body**; use **Add variable** for values such as a name, and give a sample value for each.
5. Header, Footer and Buttons are optional.
6. Press **Submit for review**. Meta usually answers within minutes; some take up to 24 hours. Only approved templates can be sent.`,
  },
  {
    id: 'template-rejected', title: 'Why a template was rejected, and how to fix it', page: 'Templates', path: '/templates', section: 'templates', workspace_types: BOTH,
    keywords: ['template reject', 'rejected', 'reject', 'not approved', 'resubmit', 'disapproved'],
    steps: `1. Open **Templates** in the menu. A rejected template shows **Rejected by Meta:** with the reason.
2. Press **Fix and resubmit**, correct it and press **Submit changes**.
- Wrong category: anything that promotes is Marketing, not Utility.
- Wrong format: number the variables in order, never two next to each other, and give sample values.
- Looks like a scam: do not ask for passwords, card numbers or codes.`,
  },
  {
    id: 'template-categories', title: 'Template categories', page: 'Templates', path: '/templates', section: 'templates', workspace_types: BOTH,
    keywords: ['template category', 'template categories', 'category', 'categories', 'marketing or utility', 'utility', 'authentication template', 'otp template', 'which category'],
    steps: `- **Marketing**: offers, welcome messages, news. Goes only to customers who agreed to receive them.
- **Utility**: about an order, booking, payment or account the customer already has.
- **Authentication**: one-time login codes, with Meta's fixed wording.
You choose the category first, under **Templates** > **Create template**.`,
  },
  {
    id: 'campaign-create', title: 'Send a campaign', page: 'Campaigns', path: '/campaigns', section: 'campaigns', workspace_types: FULL,
    keywords: ['campaign', 'send campaign', 'create campaign', 'new campaign', 'bulk', 'broadcast', 'mass message', 'many contacts', 'send offer', 'all customers', 'test send'],
    steps: `1. Open **Campaigns** in the menu and press **New Campaign**.
2. Under **Campaign setup** type the **Campaign name** and choose the brand.
3. Under **Who gets this message?** choose **Select leads**, **Upload a list**, **By label** or **By lead stage**.
4. Under **Message & schedule** choose an **Approved template** and fill in its values.
5. Choose **Send now** or **Schedule later**. **Send a test** sends it to one number first.
6. Press **Review before sending**, check the numbers, then press **Confirm and send**.
Marketing messages go only to contacts who agreed to receive offers.`,
  },
  {
    id: 'campaign-schedule', title: 'Schedule, change or cancel a campaign', page: 'Campaigns', path: '/campaigns', section: 'campaigns', workspace_types: FULL,
    keywords: ['schedule', 'schedule campaign', 'later', 'send later', 'cancel campaign', 'stop campaign', 'edit campaign', 'reschedule', 'campaign time'],
    steps: `1. In **Campaigns** press **New Campaign** and fill it in.
2. Under **When to send** choose **Schedule later** and pick the **Send date and time**.
3. Press **Review before scheduling**, then **Confirm and schedule**.
4. To change it before it starts, press **Edit** on that campaign, then **Save changes**.
5. To stop it before it starts, press **Cancel**, then **Cancel campaign**.`,
  },
  {
    id: 'campaign-results', title: 'See campaign results', page: 'Campaigns', path: '/campaigns', section: 'campaigns', workspace_types: FULL,
    keywords: ['campaign result', 'campaign report', 'campaign failed', 'delivered', 'who read', 'retry', 'skipped', 'failed messages', 'daily limit', 'sending limit'],
    steps: `1. Open **Campaigns** in the menu.
2. Press **Report** on the campaign.
3. It shows **Sent**, **Delivered**, **Read**, **Replied**, **Failed** and **Skipped**; press one to see those people and the reason.
4. Press **Retry** to send the failed messages again.
Skipped means the person had not agreed to offers, asked to stop, or has an invalid number.`,
  },
  {
    id: 'chat', title: 'Reply to customers in WhatsApp Chat', page: 'WhatsApp Chat', path: '/inbox', section: 'inbox', workspace_types: FULL,
    keywords: ['inbox', 'whatsapp chat', 'reply to', 'answer customer', 'send message', 'send photo', 'voice message', 'chat with', 'resume ai', 'ai paused', 'attach'],
    steps: `1. Open **WhatsApp Chat** in the menu and pick a chat on the left. **Search name or number** finds one.
2. Type in **Type a message** and press **Send**. The clip adds photos and files; the microphone records a voice message.
3. The spark button writes a reply suggestion with AI.
4. When the chat says **AI paused**, press **Resume AI** to let the AI answer it again.`,
  },
  {
    id: 'reply-window', title: 'The 24-hour reply window', page: 'WhatsApp Chat', path: '/inbox', section: 'inbox', workspace_types: FULL,
    keywords: ['24 hour', '24 hours', '24-hour', '24h', 'reply window', 'window closed', 'cannot reply', 'cant reply', "can't reply", 'reopen chat'],
    steps: `- WhatsApp lets you write freely for 24 hours after the customer's last message.
- After that the chat shows **Reply window closed**. Sending then first sends an approved reopen template.
- When the customer answers, you can write freely again for 24 hours.
This is Meta's rule for every WhatsApp business number.`,
  },
  {
    id: 'quick-replies', title: 'Quick replies (saved answers)', page: 'WhatsApp Chat', path: '/inbox', section: 'inbox', workspace_types: FULL,
    keywords: ['quick reply', 'quick replies', 'saved reply', 'saved replies', 'canned', 'saved answer', 'shortcut'],
    steps: `- WhatsApp Chat has no list of saved replies today.
- The spark button beside the message box writes a reply suggestion with AI; check it and press **Send**.
- To answer common questions automatically, add them in **AI Brain** under **Knowledge**.
- Quick reply buttons inside a message are part of a template (**Templates** > **Create template** > **Buttons**).`,
  },
  {
    id: 'lead-assign', title: 'Assign a chat or lead to a team member', page: 'Leads', path: '/leads', section: 'leads', workspace_types: FULL,
    keywords: ['assign', 'assign lead', 'assign chat', 'assignee', 'give lead', 'hand over', 'unassign', 'transfer lead', 'transfer chat'],
    steps: `1. Open **Leads** in the menu.
2. Press the three dots at the end of the lead's row.
3. Choose **Assign to** and pick the person, or **Nobody (unassign)**.
4. For many leads: tick them and use **Assign to…** above the list.
Chats have no separate assign button: the person assigned to the lead owns its chat.`,
  },
  {
    id: 'lead-add', title: 'Add a lead', page: 'Leads', path: '/leads', section: 'leads', workspace_types: FULL,
    keywords: ['add lead', 'new lead', 'create lead', 'add contact', 'add customer', 'new contact', 'lead add'],
    steps: `1. Open **Leads** in the menu and press **Add lead**.
2. Fill in **Name**, **Phone** (with country code), **Interested in**, **Source** and **Assign to**.
3. Press **Add lead**.
People who write to your WhatsApp number are added on their own.`,
  },
  {
    id: 'lead-import', title: 'Import or export leads', page: 'Leads', path: '/leads', section: 'leads', workspace_types: FULL,
    keywords: ['import', 'import lead', 'excel', 'csv', 'upload lead', 'upload contact', 'export', 'export lead', 'download lead', 'sheet'],
    steps: `1. Open **Leads** in the menu and press **Import**.
2. Press **Download a sample file** to see the columns.
3. Press **Choose a file** and pick your Excel or CSV file.
4. Rows that could not be added are listed with the reason. A phone number already in your leads is updated, not added twice.
To download leads press **Export** (Owners and Admins only).`,
  },
  {
    id: 'lead-status', title: 'Lead statuses, sources and labels', page: 'Leads', path: '/leads', section: 'leads', workspace_types: FULL,
    keywords: ['lead status', 'change status', 'status of lead', 'hot lead', 'lead source', 'source', 'label', 'tag', 'lead stage', 'filter lead', 'lead note'],
    steps: `1. Open **Leads** in the menu. Filter with **Source**, **Status**, **Assigned to**, **Campaign** and **Ad**.
2. Press the three dots at the end of a lead's row.
3. **Change status**: New, Hot, Warm, Cold, Converted or Lost.
4. **Labels** adds labels such as VIP; **Add note** writes a note only your team sees.
5. For many leads: tick them and use **Change status…** above the list.
The source shows where the lead came from, for example WhatsApp, Manual or an ad.`,
  },
  {
    id: 'facebook-leads', title: 'Get Facebook Lead Form leads', page: 'Settings > Integrations', path: '/settings/integrations', permission: 'integrations.manage', workspace_types: FULL,
    keywords: ['facebook', 'instagram', 'lead form', 'lead ads', 'facebook page', 'integration'],
    steps: `1. Open the profile menu at the bottom left and choose **Settings**, then **Integrations**.
2. Under **Facebook Lead Ads** press **Connect Facebook** and sign in.
3. Tick the Pages and press **Connect selected Pages**.
New Lead Form leads then appear on the **Leads** page. Leads from Click-to-WhatsApp ads arrive without this.`,
  },
  {
    id: 'sales-task', title: 'Sales tasks and follow-ups', page: 'Sales Task', path: '/sales-tasks', section: 'sales_tasks', workspace_types: FULL,
    keywords: ['sales task', 'task', 'to-do', 'todo', 'follow up', 'follow-up', 'followup', 'call back', 'reminder'],
    steps: `1. Open **Sales Task** in the menu and press **New task**.
2. Fill in **Task**, **Lead**, **Assigned to**, **Due date** and **Time**, then press **Add task**.
3. Tick a task to mark it as done.
4. **Add sales note** tells the AI what was agreed; a call-back time in the note moves the automatic follow-up to that time.
Hot leads, booked calls and follow-ups are added here on their own.`,
  },
  {
    id: 'automations', title: 'Automatic replies and keyword replies', page: 'AI Brain', path: '/brain', section: 'ai_brain', workspace_types: FULL,
    keywords: ['automation', 'automatic reply', 'automatic replies', 'auto reply', 'auto-reply', 'keyword reply', 'keyword replies', 'keyword', 'chatbot', 'bot', 'flow', 'welcome message', 'away message'],
    steps: `- There is no separate page for automations or keyword replies. Automatic answers come from **AI Brain**.
1. Open **AI Brain** in the menu.
2. In **Business details** fill in the boxes; **Message when closed** is sent outside your hours.
3. In **Knowledge** press **Add knowledge** and add the questions customers ask, with your answers.
4. Try it in **Test**, then press **Turn on**.`,
  },
  {
    id: 'ai-brain', title: 'Set up AI Brain and turn AI replies on or off', page: 'AI Brain', path: '/brain', section: 'ai_brain', workspace_types: FULL,
    keywords: ['ai brain', 'ai reply', 'ai replies', 'turn on ai', 'turn off ai', 'ai on', 'ai off', 'ai not reply', 'ai not answer', 'train ai', 'knowledge', 'business hours', 'business details', 'upload pdf', 'price list', 'tone'],
    steps: `1. Open **AI Brain** in the menu.
2. In **Business details** fill in all required boxes and press **Save**.
3. In **Knowledge** press **Add knowledge**, then **Type** or **Upload PDF or text**.
4. In **Test** chat as a customer. Nothing is sent on WhatsApp.
5. Press **Turn on** at the top. **Turn off** stops it for every chat.
If the AI does not answer: check that it is on, a number is connected, and the plan has AI replies left.`,
  },
  {
    id: 'calendar', title: 'Let the AI book meetings (Google Calendar)', page: 'Plugins', path: '/plugins', section: 'plugins', workspace_types: FULL,
    keywords: ['calendar', 'google calendar', 'google meet', 'meeting', 'booking', 'appointment', 'plugin', 'working hours', 'cancel meeting'],
    steps: `1. Open **Plugins** in the menu. Only the Owner can change plugins.
2. Under **Google Calendar** press **Connect Google** and sign in.
3. **Turn on bookings** lets the AI book; **Google Meet** adds a video link to every booking.
4. Set the hours in **Calendar** under **Booking rules**, then press **Save**.
5. **Calendar** also lists **Upcoming meetings**, where you can cancel one.`,
  },
  {
    id: 'reports', title: 'See reports', page: 'Reports', path: '/reports', section: 'reports', workspace_types: FULL,
    keywords: ['report', 'reports', 'analytics', 'conversion rate', 'revenue', 'export pdf', 'performance'],
    steps: `1. Open **Reports** in the menu.
2. Choose the **Period**, or your own dates and press **Show report**.
3. It shows new leads, converted leads, revenue, conversion rate and where leads come from.
4. Press **Export PDF** to download it.`,
  },
  {
    id: 'team-add', title: 'Add a team member', page: 'Team', path: '/team', permission: 'team.view', workspace_types: BOTH,
    keywords: ['team', 'add person', 'add user', 'add staff', 'add member', 'team member', 'invite', 'new staff', 'new user', 'seat', 'employee', 'agent'],
    steps: `1. Open **Team** in the menu and press **Add person**.
2. Fill in **Name**, **Email** and **Role**, and tick what they can open.
3. Choose **Set a temporary password** or **Send an invitation email**.
4. Press **Add person** or **Send invitation**.
Each person uses one seat. With no seats left, buy an extra seat or disable someone.`,
  },
  {
    id: 'team-roles', title: 'Roles, and changing or removing a person', page: 'Team', path: '/team', permission: 'team.view', workspace_types: BOTH,
    keywords: ['role', 'roles', 'permission', 'access', 'remove person', 'remove user', 'remove staff', 'delete user', 'disable user', 'disable staff', 'reset password for', 'staff password', 'change role'],
    steps: `- **Owner**: everything, also billing, the WhatsApp number and settings. **Admin**: the sections ticked for them, and can manage Staff. **Staff**: only the sections ticked for them.
1. Open **Team** in the menu.
2. Press the three dots at the end of the person's row.
3. Choose **Edit** (role and sections), **Reset password**, **Sign out everywhere**, **Disable** or **Remove**.
Their past work stays in the workspace.`,
  },
  {
    id: 'billing-plan', title: 'Pay, renew or change the plan', page: 'Billing', path: '/billing', permission: 'billing.view', workspace_types: FULL,
    keywords: ['billing', 'plan', 'pay', 'payment', 'renew', 'upgrade', 'change plan', 'buy plan', 'price', 'pricing', 'subscription', 'expired', 'razorpay', 'upi'],
    steps: `1. Open the profile menu at the bottom left and choose **Billing**.
2. **Current plan** shows your plan and when it ends. Press **Change or renew plan**.
3. Under **Plans** choose Nera Desk, AI WhatsApp or Nera Complete and pay with Razorpay (card, UPI, net banking).
4. The plan starts as soon as the payment is confirmed.
Only the Owner can pay. GST is added to the price.`,
  },
  {
    id: 'billing-invoice', title: 'Get an invoice, or change its name and GSTIN', page: 'Billing', path: '/billing', permission: 'billing.view', workspace_types: FULL,
    keywords: ['invoice', 'bill', 'gst', 'gstin', 'receipt', 'tax invoice', 'download invoice'],
    steps: `1. Open the profile menu at the bottom left and choose **Billing**.
2. Under **Invoices** press **Open** to print the invoice or save it as a PDF.
3. To change the business name or GSTIN, fill in **Invoice details** and press **Save details**. It applies to new invoices.`,
  },
  {
    id: 'billing-wallet', title: 'The wallet', page: 'Billing', path: '/billing', permission: 'billing.view', workspace_types: FULL,
    keywords: ['wallet', 'top up', 'topup', 'top-up', 'add money', 'recharge', 'balance', 'extra seat', 'extra number'],
    steps: `1. Open the profile menu at the bottom left and choose **Billing**.
2. **Wallet** shows the balance. It pays for extra AI replies, seats and numbers.
3. If **Top up (₹)** is shown, type the amount and press **Add money**. If it is not shown, top-ups are not open yet: contact support.
4. **Wallet history** lists every movement.`,
  },
  {
    id: 'api-keys', title: 'Create or revoke an API key', page: 'API Keys', path: '/developer/api-keys', permission: 'api_keys.manage', workspace_types: BOTH,
    keywords: ['api key', 'api keys', 'create key', 'test key', 'live key', 'revoke', 'secret key', 'new key', 'lost key', 'token'],
    steps: `1. Under **Developer** in the menu open **API Keys** and press **Create key**.
2. Give it a name and choose **Live** (sends real messages) or **Test** (sends nothing).
3. Press **Create key**, then **Copy key** and store it on your server. It is shown only once.
4. To stop a key, open its menu and choose **Revoke**.
No **Developer** menu? The Messaging API is off: ask Getnera support to switch it on.`,
  },
  {
    id: 'api-usage', title: 'API usage and alerts', page: 'Usage & Plan', path: '/developer/usage', permission: 'api_keys.manage', workspace_types: BOTH,
    keywords: ['api usage', 'usage', 'messages left', 'usage & plan', 'usage and plan', 'usage alert', 'alert', 'api limit', 'otp left'],
    steps: `1. Under **Developer** in the menu open **Usage & Plan**.
2. The first card shows the messages left this month and the free OTPs left.
3. **Messages sent** splits them into OTPs and notifications.
4. Under **Alerts** choose when (80%, 100%) and how (email, WhatsApp) the Owner is told, then press **Save**.`,
  },
  {
    id: 'api-plan', title: 'Pay, renew or upgrade the Messaging API plan', page: 'Usage & Plan', path: '/developer/usage', permission: 'api_keys.manage', workspace_types: BOTH,
    keywords: ['api plan', 'messaging api', 'messaging api plan', 'pay api', 'renew api', 'upgrade api', 'buy api', 'api price', 'otp price', 'starter', 'growth', 'scale'],
    steps: `1. Under **Developer** in the menu open **Usage & Plan** and go to **API plans**.
2. Starter is ₹299 for 10,000 messages a month, Growth ₹799 for 30,000, Scale ₹1,999 for 100,000, plus GST.
3. Press **Pay** on a plan. Each payment covers 30 days.
4. **Renew for 30 days** adds time to your plan; **Upgrade (pay the difference)** moves to a bigger one now.
If the button says **Contact us to change plan**, online payment is not open for you: contact support.`,
  },
  {
    id: 'api-send', title: 'Send OTPs and notifications with the API', page: 'API Docs', path: '/developer/docs', permission: 'api_keys.manage', workspace_types: BOTH,
    keywords: ['send otp', 'otp', 'api docs', 'documentation', 'endpoint', 'postman', 'integrate', 'send notification', 'use the api', 'code example', 'api error'],
    steps: `1. Ask Getnera support to switch the Messaging API on and approve your sending number.
2. In **Templates** get an Authentication template approved for codes, or a Utility template for notifications.
3. Create a test key under **Developer** > **API Keys**.
4. Follow **Developer** > **API Docs**: it has the endpoints, code examples, errors and a Postman collection.
5. When it works, switch to a live key.`,
  },
  {
    id: 'delivery-log', title: 'Check if an API message was delivered; webhooks', page: 'Delivery Log', path: '/developer/delivery-log', permission: 'api_keys.manage', workspace_types: BOTH,
    keywords: ['delivery log', 'webhook', 'webhooks', 'callback', 'otp not received', 'otp not delivered', 'otp failed', 'refused', 'message status', 'delivery status', 'not delivered'],
    steps: `1. Under **Developer** in the menu open **Delivery Log**.
2. Filter by number (last digits), type, status, API key or date and press **Apply**.
3. Press a message to see why it failed or was refused. **Export CSV** downloads the list.
There is no page to set up webhooks today. Ask Getnera support if your system needs one.`,
  },
  {
    id: 'settings', title: 'Settings and your profile', page: 'Settings', path: '/settings', workspace_types: BOTH,
    keywords: ['setting', 'settings', 'my profile', 'language', 'workspace name', 'brand profile', 'activity log', 'timezone', 'workspace id'],
    steps: `1. Open the profile menu at the bottom left and choose **Settings**.
2. **Profile & workspace**: your sign-in details, the workspace and its language.
3. **Brand profile**: business name, category and automated replies.
4. Owners also have **Activity**, which shows who changed what.
Workspace name and ID are set by the Getnera team: contact support to change them.`,
  },
  {
    id: 'password', title: 'Password, two-step verification and signing out devices', page: 'Settings', path: '/settings/password', workspace_types: BOTH,
    keywords: ['password', 'change password', 'my password', 'two-step', 'two step', '2-step', '2fa', 'authenticator', 'sign out', 'logout', 'log out', 'session', 'device'],
    steps: `1. Open the profile menu at the bottom left and choose **Settings**.
2. **Password & sessions**: type the current and the new password and press **Update password**.
3. **Two-step verification** asks for a code from your phone when you sign in.
4. **My sessions** in the profile menu lists your devices; **Sign out other devices** signs them out.
Forgot it? Use **Forgot password** on the sign-in page.`,
  },
  {
    id: 'notifications', title: 'Notifications', page: null, path: null, workspace_types: BOTH,
    keywords: ['notification bell', 'notifications', 'bell', 'notice', 'notices', 'mark as read', 'unread alert'],
    steps: `1. Press the bell at the top right.
2. It lists workspace alerts, for example a rejected template, a low wallet or a failed payment.
3. **Mark all as read** clears the unread mark.
Alerts are also sent by email.`,
  },
  {
    id: 'support-ticket', title: 'Raise a support ticket', page: 'Support', path: '/support', workspace_types: BOTH,
    keywords: ['support', 'ticket', 'raise ticket', 'contact getnera', 'contact support', 'help', 'complaint', 'talk to', 'human', 'refund', 'problem'],
    steps: `1. Open **Support** in the menu and press **New ticket**.
2. Fill in **Subject**, **Type** and **Description**, and attach images or PDFs up to 5 MB each.
3. Press **Create ticket**. We reply within 24 hours, here and by email.
4. **My tickets** shows the answers. Replying to a resolved ticket opens it again.`,
  },
];

const ADMIN_TOPICS = [
  {
    id: 'admin-workspace-create', title: 'Create a workspace', page: 'Workspaces', path: '/dashboard/workspaces', permission: 'platform.tenants.create',
    keywords: ['create workspace', 'new workspace', 'provision', 'add workspace', 'add customer', 'new customer', 'onboard', 'new client'],
    steps: `1. Open **Workspaces** and press **Provision workspace**.
2. Fill in the business name and the owner's name, email and password.
3. Copy the details with **Copy login details**, or press **Send to client** to send a set-password link on WhatsApp.
The new workspace has no plan until you grant one.`,
  },
  {
    id: 'admin-workspace-manage', title: 'Manage or suspend a workspace', page: 'Workspaces', path: '/dashboard/workspaces', permission: 'platform.tenants.manage',
    keywords: ['workspace', 'manage workspace', 'suspend', 'reinstate', 'reactivate', 'owner login', 'reset 2-step', 'send to client', 'customer login', 'edit workspace', 'set-password'],
    steps: `1. Open **Workspaces**, find the workspace and press **Manage**.
2. **Suspend** stops the workspace; **Reinstate** opens it again.
3. **Owner login** has **Sign out everywhere**, **Reset 2-step** and **Deactivate**.
4. **Send to client** sends the owner a set-password link on WhatsApp.
5. **Activity** shows who did what, and when.`,
  },
  {
    id: 'admin-workspace-type', title: 'Switch a workspace between Full and API only', page: 'Workspaces', path: '/dashboard/workspaces', permission: 'platform.tenants.manage',
    keywords: ['workspace type', 'api only', 'api-only', 'full app', 'switch type', 'hide page'],
    steps: `1. Open **Workspaces** and press **Manage** on the workspace.
2. In **Workspace type** choose the other type and read what is hidden and what comes back.
3. Enter your password and press **Confirm**.
Before going back to Full, switch the Messaging API off first.`,
  },
  {
    id: 'admin-grant-plan', title: 'Grant a plan, trial or extra days', page: 'Workspaces', path: '/dashboard/workspaces', permission: 'platform.billing.manage',
    keywords: ['grant plan', 'plan', 'give plan', 'free plan', 'trial', 'start trial', 'add days', 'extend plan', 'activate plan', 'grant'],
    steps: `1. Open **Workspaces** and press **Manage** on the workspace.
2. In **Plan and AI replies** press **Grant plan**, **Start 7-day trial** or **Add days**.
3. Write a note and confirm. No payment is taken and no invoice is made.
A granted plan starts one month from today. Every change is audited.`,
  },
  {
    id: 'admin-messaging-api', title: 'Switch on the Messaging API and give an API plan', page: 'Workspaces', path: '/dashboard/workspaces', permission: 'platform.messaging_api.manage',
    keywords: ['messaging api', 'api plan', 'grant api plan', 'switch on api', 'enable api', 'approved number', 'extend api', 'otp plan', 'otp', 'api'],
    steps: `1. Open **Workspaces** and press **Manage** on an API only workspace.
2. In **Messaging API** press **Switch on**.
3. Add the WhatsApp phone number ids under **Approved sending numbers** and save.
4. Press **Grant API plan** to give a plan for a number of days, or **Extend** to add days. Leave **No plan** if the customer will pay.
The same card shows this month's use and the plan left.`,
  },
  {
    id: 'admin-payments', title: 'See Razorpay payments and invoices', page: 'Payments', path: '/dashboard/payments', permission: 'platform.billing.view',
    keywords: ['payment', 'payments', 'razorpay', 'invoice', 'revenue', 'who paid', 'paid', 'gst', 'money received', 'transaction'],
    steps: `1. Open **Payments** in the menu.
2. Filter by status, type, workspace type and dates, or search a payment id, order id or workspace.
3. **Paid** and **GST** at the top are the totals for the filters you chose.
4. Open the invoice from its row.
Plans given by staff are not listed. One workspace's payments are also on its own page, under **Payments**.`,
  },
  {
    id: 'admin-support', title: 'Answer support tickets', page: 'Support Tickets', path: '/dashboard/support-tickets', permission: 'platform.support',
    keywords: ['support', 'ticket', 'reply to customer', 'resolve', 'internal note', 'close ticket', 'assign ticket'],
    steps: `1. Open **Support Tickets** and choose a ticket.
2. Choose **Reply to customer** or **Internal note**, write it and press **Send reply** or **Add note**. The customer gets the reply in the panel and by email.
3. Set **Status**, **Priority** and **Assigned to** at the side.
4. For many tickets: tick them in the list and press **Mark resolved**.`,
  },
  {
    id: 'admin-campaigns', title: 'Send a campaign from the Getnera number', page: 'Campaigns', path: '/dashboard/campaigns', permission: 'platform.campaigns',
    keywords: ['campaign', 'bulk', 'broadcast', 'send offer', 'schedule', 'campaign report', 'mass message'],
    steps: `1. Open **Campaigns** and press **New Campaign**.
2. Type the **Campaign name** and choose **Select contacts**, **Upload a list**, **By label** or **All contacts**.
3. Choose an **Approved template**, fill in its values and choose when to send.
4. **Send a test** sends it to one number first.
5. Press the review button, check the numbers and confirm.
**Report** on a campaign shows its results. It is sent from the admin WhatsApp number.`,
  },
  {
    id: 'admin-numbers', title: 'Connect or assign a WhatsApp number', page: 'WhatsApp Numbers', path: '/dashboard/whatsapp-numbers', permission: 'platform.meta',
    keywords: ['whatsapp number', 'assign number', 'connect number', 'add phone', 'sync meta', 'waba', 'unassign', 'register', 'admin whatsapp', 'meta account'],
    steps: `1. Open **WhatsApp Numbers** and choose the WhatsApp account.
2. If the number is missing, press **Add phone number**, then **Sync Meta Now**.
3. Under **Unassigned numbers** choose the workspace and press **Assign**. A workspace uses one number.
4. **Unassign** frees a number.
5. **Admin WhatsApp** makes a number the one for this panel's chat, templates and campaigns.`,
  },
  {
    id: 'admin-templates', title: 'Getnera and client templates', page: 'Templates', path: '/dashboard/templates', permission: 'platform.meta',
    keywords: ['template', 'create template', 'client template', 'rejected'],
    steps: `1. Open **Templates**. It lists Getnera's own templates and those of every client.
2. For a Getnera template press **Create template**, fill it in and submit it for review.
3. A rejected template shows **Rejected by Meta:** with the reason.
Client templates appear after the Meta inventory sync.`,
  },
  {
    id: 'admin-staff', title: 'Invite a Getnera team member', page: 'Users & Team', path: '/dashboard/users', permission: 'platform.staff.manage',
    keywords: ['invite', 'team', 'staff', 'add admin', 'add user', 'team member', 'role', 'users'],
    steps: `1. Open **Users & Team** and press **Invite team member**.
2. Fill in the name, email and password, and choose **Staff** or **Admin (Owner)**.
3. They get an invitation email; **Pending invites** shows who has not accepted yet.
4. The menu on a person's row changes their role, signs them out or deactivates them.`,
  },
];
for (const topic of CLIENT_TOPICS) topic.panel = 'client';
for (const topic of ADMIN_TOPICS) topic.panel = 'admin';
const TOPICS = [...CLIENT_TOPICS, ...ADMIN_TOPICS];

const clean = (text) => ` ${String(text || '').toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9&'-]+/g, ' ').trim()} `;

// A keyword counts more the more words it has; all of its words spread over the question count less.
function score(topic, question) {
  let total = 0;
  for (const keyword of topic.keywords) {
    const words = clean(keyword).trim().split(' ');
    if (question.includes(` ${words.join(' ')}`)) total += words.length * 2 + 1;
    else if (words.length > 1 && words.every((word) => question.includes(` ${word}`))) total += words.length * 2;
  }
  return total;
}

function available(topic, who) {
  if (topic.panel !== who.panel) return false;
  if (topic.workspace_types && !topic.workspace_types.includes(typeOf(who.tenant))) return false;
  if (topic.section && !hasSection(who.identity, topic.section)) return false;
  return !topic.permission || can(who.identity, topic.permission);
}

/** The best 1-3 topics this person can use, best first. `hidden`: the best match is one they cannot open. */
function findHelp(question, who) {
  const text = clean(question);
  const ranked = TOPICS.filter((topic) => topic.panel === who.panel)
    .map((topic) => ({ topic, points: score(topic, text) }))
    .filter((row) => row.points > 0)
    .sort((a, b) => b.points - a.points);
  const open = ranked.filter((row) => available(row.topic, who));
  // A weak match is left out: it would only distract from the good one.
  const topics = open.filter((row) => row.points * 2 > open[0].points).slice(0, MAX_TOPICS).map((row) => row.topic);
  return { topics, hidden: Boolean(ranked.length && (!open.length || ranked[0].points > open[0].points)) };
}

module.exports = { TOPICS, findHelp };
