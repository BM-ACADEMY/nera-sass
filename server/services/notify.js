/**
 * Transactional email (plan A11): invitations and password resets.
 *
 * Delivery mode (EMAIL_DELIVERY, or chosen automatically):
 *   smtp    — NERA_SMTP_HOST/PORT/USER/PASS and NERA_MAIL_FROM are set
 *   outbox  — development only: each message is written to server/.dev-outbox/
 *             (git-ignored) so links can be opened locally
 *   memory  — automated tests: messages are kept in memory (outbox())
 *   off     — nothing is sent; callers get delivered: false
 * In production without SMTP, sending fails rather than silently dropping mail.
 * Message bodies contain one-time links, so they are never written to logs.
 */
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const { memberEmail } = require('../utils/memberEmail');

const memoryOutbox = [];
let transport = null;

const productName = () => process.env.NERA_PRODUCT_NAME || 'Nera';
const appUrl = () => (process.env.NERA_APP_URL || process.env.PORTAL_URL || 'http://localhost:5173').replace(/\/+$/, '');
const adminUrl = () => (process.env.NERA_ADMIN_URL || process.env.ADMIN_PANEL_URL || 'http://localhost:5174').replace(/\/+$/, '');

const siteUrl = () => (process.env.NERA_SITE_URL || 'https://getnera.in').replace(/\/+$/, '');

// NERA_SMTP_* wins; otherwise the EMAIL_* settings the rest of the server
// already uses (bookings, Mafiya) are reused.
function smtpSettings() {
  const env = process.env;
  const host = env.NERA_SMTP_HOST || env.EMAIL_HOST;
  const user = env.NERA_SMTP_USER || env.EMAIL_USER;
  return {
    host,
    port: Number(env.NERA_SMTP_PORT || env.EMAIL_PORT || 587),
    secure: (env.NERA_SMTP_SECURE || env.EMAIL_SECURE) === 'true',
    user,
    pass: env.NERA_SMTP_PASS || env.EMAIL_PASS,
    from: env.NERA_MAIL_FROM || env.EMAIL_FROM || (user ? `${productName()} <${user}>` : null),
  };
}

function smtpConfigured() {
  const s = smtpSettings();
  return Boolean(s.host && s.user && s.pass && s.from);
}

function deliveryMode() {
  const configured = String(process.env.EMAIL_DELIVERY || '').toLowerCase();
  if (['smtp', 'outbox', 'memory', 'off'].includes(configured)) return configured;
  if (process.env.NODE_ENV === 'test') return 'memory';
  if (smtpConfigured()) return 'smtp';
  return process.env.NODE_ENV === 'production' ? 'unconfigured' : 'outbox';
}

const maskEmail = (email) => String(email || '').replace(/^(.{2})[^@]*(@.*)$/, '$1***$2');

async function send({ to, subject, text, html, from, attachments }) {
  const mode = deliveryMode();
  if (mode === 'off') return { delivered: false, mode };
  if (mode === 'unconfigured') throw new Error('Email delivery is not configured (set NERA_SMTP_* and NERA_MAIL_FROM)');
  // Replies go to the support inbox, not the noreply sender (NERA_MAIL_REPLY_TO / EMAIL_REPLY_TO).
  const replyTo = process.env.NERA_MAIL_REPLY_TO || process.env.EMAIL_REPLY_TO || undefined;
  const message = { from: from || smtpSettings().from || `${productName()} <no-reply@localhost>`, to, subject, text, html, ...(replyTo && { replyTo }), ...(attachments?.length && { attachments }) };
  let messageId = null;

  if (mode === 'memory') {
    memoryOutbox.push({ ...message, at: new Date() });
  } else if (mode === 'outbox') {
    const dir = path.join(__dirname, '..', '.dev-outbox');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}-${String(to).replace(/[^a-z0-9@.]/gi, '_')}.json`);
    fs.writeFileSync(file, JSON.stringify({ ...message, at: new Date() }, null, 2));
  } else {
    const s = smtpSettings();
    const key = `${s.host}:${s.port}:${s.secure}:${s.user}:${s.pass}`;
    if (!transport || transport._key !== key) {
      transport = nodemailer.createTransport({ host: s.host, port: s.port, secure: s.secure, auth: { user: s.user, pass: s.pass } });
      transport._key = key;
    }
    try {
      const info = await transport.sendMail(message);
      messageId = info.messageId || null;
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(`[notify] SMTP delivery failed (${err.message}). Falling back to .dev-outbox.`);
        const dir = path.join(__dirname, '..', '.dev-outbox');
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${Date.now()}-${String(to).replace(/[^a-z0-9@.]/gi, '_')}.json`);
        fs.writeFileSync(file, JSON.stringify({ ...message, at: new Date(), smtpError: err.message }, null, 2));
        console.log(`[notify] "${subject}" written to .dev-outbox (${path.basename(file)})`);
        return { delivered: true, mode: 'outbox' };
      }
      throw err;
    }
  }
  console.log(`[notify] "${subject}" to ${maskEmail(to)} via ${mode}`);
  return { delivered: true, mode, messageId };
}

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function layout(title, paragraphs, button) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px">${escapeHtml(p)}</p>`).join('');
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1e293b;max-width:520px">
<h2 style="font-size:19px">${escapeHtml(title)}</h2>${body}
<p><a href="${escapeHtml(button.url)}" style="background:#2563eb;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;display:inline-block">${escapeHtml(button.label)}</a></p>
<p style="color:#64748b;font-size:13px">If the button does not work, copy this link into your browser:<br>${escapeHtml(button.url)}</p></div>`;
}

function invitationEmail({ to, inviteeName, workspaceName, inviterName, role, url, expiresAt, staff, passwordPreset = false }) {
  const product = productName();
  // People invited to a customer workspace get the designed team email.
  if (!staff) return send({ to, ...memberEmail({ method: 'invite', product, to, name: inviteeName, workspaceName, inviterName, role, url, expiresAt }) });
  const where = `the ${product} admin panel`;
  const roleName = { founder: 'Admin (Owner)', ops: 'Staff' }[role] || role;
  const title = `You're invited to ${product}`;
  const lines = [
    `Hi ${inviteeName || 'there'},`,
    `${inviterName || 'An administrator'} invited you to join ${where} as ${roleName}.`,
    passwordPreset
      ? `Open the link below and accept the invitation. We then email you your login details. The link works once and expires on ${new Date(expiresAt).toUTCString()}.`
      : `Open the link below to set your own password. It works once and expires on ${new Date(expiresAt).toUTCString()}.`,
  ];
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n\n${url}\n`, html: layout(title, lines, { url, label: 'Accept invitation' }) });
}

// A workspace login created with a temporary password (Team page, or the admin
// panel's workspace page). Takes no password: whoever added them shares it.
function memberAddedEmail({ to, name, workspaceName, inviterName, role }) {
  return send({ to, ...memberEmail({ method: 'password', product: productName(), to, name, workspaceName, inviterName, role, url: `${appUrl()}/login` }) });
}

const STAFF_ROLE_OVERVIEW = {
  founder: {
    name: 'Admin (Owner)',
    access: 'Full access: workspaces and billing, customers, WhatsApp numbers, reports, settings and managing the team.',
  },
  ops: {
    name: 'Staff',
    access: 'Workspaces, customers, WhatsApp numbers and reports. Billing and team changes stay with the Admin.',
  },
};

// Sent after a team member accepts an invitation whose password the Admin
// chose: what they can do, where to sign in, and the login details.
function staffWelcomeEmail({ to, name, role, password }) {
  const product = productName();
  const overview = STAFF_ROLE_OVERVIEW[role] || { name: role, access: '' };
  const loginUrl = `${adminUrl()}/login`;
  const title = `Welcome to the ${product} admin panel`;
  const lines = [
    `Hi ${name || 'there'},`,
    `Your account is ready. You joined the ${product} admin panel as ${overview.name}.`,
    `What you can do: ${overview.access}`,
    'Your login details:',
    `Login page: ${loginUrl}`,
    `Email: ${to}`,
    `Password: ${password}`,
    'For your safety, change this password after you sign in (Settings > Change Administrator Password) and delete this email.',
  ];
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n`, html: layout(title, lines, { url: loginUrl, label: 'Sign in' }) });
}

function passwordResetEmail({ to, name, url, expiresMinutes }) {
  const title = `Reset your ${productName()} password`;
  const lines = [
    `Hi ${name || 'there'},`,
    `Someone asked to reset the password for this account. Open the link below to choose a new one. It works once and expires in ${expiresMinutes} minutes.`,
    'If this wasn\'t you, ignore this email; your password stays the same.',
  ];
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n\n${url}\n`, html: layout(title, lines, { url, label: 'Choose a new password' }) });
}

// Admin panel "Forgot password" code, in a branded layout: logo header, code
// box, footer. Logo and support address can be changed by env.
function passwordResetCodeEmail({ to, name, code, minutes, staff = true }) {
  const product = productName();
  const logo = process.env.NERA_EMAIL_LOGO_URL || 'https://getnera.in/email-logo.png';
  const support = process.env.NERA_SUPPORT_EMAIL || 'support@getnera.in';
  const year = new Date().getFullYear();
  const title = `Reset your ${product} password`;
  const lines = [
    `Hi ${name || 'there'},`,
    `Use this code to reset your ${product}${staff ? ' admin' : ''} password: ${code}`,
    `It expires in ${minutes} minutes and works once. Do not share it with anyone; ${product} staff will never ask for it.`,
    'If you did not ask for this, ignore this email. Your password stays the same.',
    `Need help? ${support}`,
  ];
  const e = escapeHtml;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f1f5f9">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 12px;font-family:Arial,Helvetica,sans-serif">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td align="center" style="background:#0f172a;padding:24px"><img src="${e(logo)}" alt="${e(product)}" width="96" style="display:block;border:0;height:auto"></td></tr>
<tr><td style="padding:32px 32px 8px;color:#1e293b;font-size:15px;line-height:1.6">
<h1 style="margin:0 0 16px;font-size:20px;color:#0f172a">Reset your password</h1>
<p style="margin:0 0 14px">Hi ${e(name || 'there')},</p>
<p style="margin:0 0 20px">Use this code to reset your ${e(product)}${staff ? ' admin' : ''} password. It expires in <b>${e(minutes)} minutes</b> and works once.</p>
<div style="text-align:center;margin:0 0 20px"><span style="display:inline-block;background:#eef2ff;color:#3730a3;font-size:32px;font-weight:700;letter-spacing:10px;padding:14px 24px;border-radius:10px;font-family:'Courier New',monospace">${e(code)}</span></div>
<p style="margin:0 0 14px;color:#475569;font-size:14px">Do not share this code with anyone. ${e(product)} staff will never ask for it.</p>
<p style="margin:0 0 24px;color:#475569;font-size:14px">If you did not ask for this, ignore this email. Your password stays the same.</p>
</td></tr>
<tr><td style="border-top:1px solid #e2e8f0;padding:20px 32px;color:#94a3b8;font-size:12px;line-height:1.6;text-align:center">
Need help? Write to <a href="mailto:${e(support)}" style="color:#2563eb;text-decoration:none">${e(support)}</a><br>
&copy; ${year} ${e(product)} &middot; Afra Ventures Pvt Ltd<br>
You got this email because a password reset was asked for on your account.
</td></tr>
</table></td></tr></table></body></html>`;
  // The subject is logged by send(), so it never carries the code.
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n`, html });
}

// Security notice: a two-step method was turned on or off (by the user, or
// reset by platform staff). Sent so the owner notices a change they did not make.
const METHOD_NAMES = { totp: 'the authenticator app', email: 'email codes', whatsapp: 'WhatsApp codes', all: 'all two-step methods' };
function twoStepChangedEmail({ to, name, method, action, byStaff = false, staff = false }) {
  const product = productName();
  const what = METHOD_NAMES[method] || 'a two-step method';
  const title = action === 'added' ? `Two-step verification added on ${product}`
    : action === 'recovery_codes' ? `New recovery codes created on ${product}` : `Two-step verification removed on ${product}`;
  const lines = [
    `Hi ${name || 'there'},`,
    action === 'recovery_codes' ? 'New two-step recovery codes were created for your account. The old ones no longer work.'
    : action === 'added'
      ? `Two-step verification with ${what} was turned on for your account.`
      : byStaff
        ? `Platform staff reset two-step verification on your account (${what} removed). You will set it up again at your next sign-in.`
        : `Two-step verification with ${what} was turned off for your account.`,
    'If this was not you, change your password now and contact support.',
  ];
  const url = staff ? adminUrl() : appUrl();
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n`, html: layout(title, lines, { url, label: `Open ${product}` }) });
}

// Staff sent a one-time set-password link for this login on WhatsApp (admin
// "Send to client"). A notice only: the link itself is never in the email.
function signInLinkSentEmail({ to, name, workspaceName, maskedNumber, expiresAt }) {
  const product = productName();
  const title = `A ${product} sign-in link was sent on WhatsApp`;
  const url = `${appUrl()}/login`;
  const lines = [
    `Hi ${name || 'there'},`,
    `${product} staff sent a one-time link to set the password of your ${workspaceName ? `${workspaceName} ` : ''}login to the WhatsApp number ${maskedNumber}. It works once and expires on ${new Date(expiresAt).toUTCString()}.`,
    'Using the link replaces your current password and signs you out everywhere.',
    'If you did not expect this, sign in now or use "Forgot password" on the sign-in page: that cancels the link.',
    `If that is not your number, or you did not ask for this, contact ${product} support now. Until the link is used, your password stays the same.`,
  ];
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n\n${url}\n`, html: layout(title, lines, { url, label: 'Sign in' }) });
}

// Six-digit sign-in / setup code. The code is the whole message, so it is
// shown large; nothing else in the mail is actionable.
function signInCodeEmail({ to, name, code, minutes, purpose }) {
  const product = productName();
  const title = {
    setup: `Confirm email verification for ${product}`,
    reauth: `Confirm a security change on ${product}`,
    confirm: `Your ${product} confirmation code`,
  }[purpose] || `Your ${product} sign-in code`;
  const intro = {
    setup: 'Use this code to turn on two-step verification by email.',
    reauth: 'Use this code to confirm a change to your two-step verification settings.',
    confirm: 'Use this code to confirm signing a device out of your account.',
  }[purpose] || 'Use this code to finish signing in.';
  const lines = [
    `Hi ${name || 'there'},`,
    intro,
    `Code: ${code}`,
    `It expires in ${minutes} minutes and works once.`,
    'If you did not try to sign in, change your password now: someone may know it.',
  ];
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1e293b;max-width:520px;margin:0 auto;padding:8px">
<div style="font-size:18px;font-weight:700;color:#0f172a;margin-bottom:18px">${escapeHtml(product)}</div>
<h2 style="font-size:19px;margin:0 0 12px">${escapeHtml(title)}</h2>
<p style="margin:0 0 14px">Hi ${escapeHtml(name || 'there')},</p>
<p style="margin:0 0 18px">${escapeHtml(intro)}</p>
<div style="background:#f1f5f9;border:1px solid #e2e8f0;border-radius:12px;padding:18px;text-align:center;margin:0 0 18px">
<div style="font-size:34px;font-weight:700;letter-spacing:10px;color:#0f172a;font-family:'Courier New',monospace">${escapeHtml(code)}</div>
<div style="font-size:13px;color:#64748b;margin-top:6px">Expires in ${escapeHtml(minutes)} minutes</div>
</div>
<p style="color:#64748b;font-size:13px;margin:0">If you did not try to sign in, change your password now: someone may know it. Never share this code with anyone, including ${escapeHtml(product)} staff.</p>
</div>`;
  // The subject is logged by send(), so it never carries the code.
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n`, html });
}

/**
 * Tells the workspace owner that Meta's quality signal for their WhatsApp
 * number changed: marketing paused (kind 'paused'), a warning while already
 * paused ('warning'), or marketing resumed ('resumed').
 */
function qualityAlertEmail({ to, ownerName, workspaceName, kind, rating, event, paused, dailyCap, detail }) {
  const product = productName();
  const where = workspaceName ? `the ${workspaceName} workspace` : 'your workspace';
  const signal = [rating && rating !== 'UNKNOWN' ? `quality rating ${rating}` : null, event ? `event ${event}` : null].filter(Boolean).join(', ') || 'a quality change';
  const title = kind === 'resumed'
    ? `WhatsApp marketing resumed for ${workspaceName || product}`
    : `WhatsApp marketing paused for ${workspaceName || product}`;
  const lines = [
    `Hi ${ownerName || 'there'},`,
    kind === 'resumed'
      ? `Meta reports that the WhatsApp number of ${where} is healthy again (${signal}). Marketing messages are flowing again with a daily limit of ${dailyCap} business-initiated messages.`
      : `Meta reported ${signal} for the WhatsApp number of ${where}. ${paused ? `Marketing messages are paused on this number and its daily limit is now ${dailyCap}.` : 'Please review recent sends.'} Replies to customers and transactional messages continue.`,
  ];
  if (detail) lines.push(String(detail).slice(0, 500));
  if (kind !== 'resumed') lines.push('Check which campaigns went out recently, remove contacts who did not opt in, and resume marketing from WhatsApp settings once the rating recovers.');
  const url = `${appUrl()}/settings/whatsapp`;
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n\n${url}\n`, html: layout(title, lines, { url, label: 'Open WhatsApp settings' }) });
}

// Billing notices to a workspace owner (AI allowance or wallet at 20 percent,
// AI paused). Plain facts and a link to Billing; never an amount of money
// beyond what the message itself states.
function billingAlertEmail({ to, name, workspaceName, kind, message }) {
  const product = productName();
  const titles = {
    ai_allowance_low: `${workspaceName}: AI replies running low`,
    wallet_low: `${workspaceName}: wallet running low`,
    ai_blocked: `${workspaceName}: AI replies are paused`,
    plan_expired: `${workspaceName}: your plan has ended`,
  };
  const title = titles[kind] || `${workspaceName}: billing notice`;
  const url = `${appUrl()}/settings`;
  const lines = [
    `Hi ${name || 'there'},`,
    message,
    `Open Settings > Billing in ${product} to top up the wallet or change your plan.`,
  ];
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n\n${url}\n`, html: layout(title, lines, { url, label: 'Open Billing' }) });
}

/**
 * A customer notice (plan N4) by email: template rejected, wallet low, number
 * quality, unfinished setup, failed payment. `path` is a page of the customer
 * panel. Callers pass plain sentences only; no raw provider errors.
 */
function customerAlertEmail({ to, ownerName, workspaceName, title, lines, path: pagePath = '/' }) {
  const url = `${appUrl()}${String(pagePath).startsWith('/') ? pagePath : `/${pagePath}`}`;
  const body = [`Hi ${ownerName || 'there'},`, ...(workspaceName ? [`This is about the ${workspaceName} workspace.`] : []), ...lines];
  return send({ to, subject: title, text: `${body.join('\n\n')}\n\n${url}\n`, html: layout(title, body, { url, label: 'Open your panel' }) });
}

/**
 * Messaging API usage notice to a workspace owner: this India-time month's
 * messages reached 80 or 100 percent of the API plan. Plain numbers and a link
 * to Developer > Usage & Plan.
 */
function apiUsageAlertEmail({ to, name, workspaceName, threshold, used, limit, planName }) {
  const where = workspaceName || productName();
  const title = threshold >= 100
    ? `${where}: Messaging API plan used up this month`
    : `${where}: Messaging API at ${threshold}% of this month's plan`;
  const lines = [
    `Hi ${name || 'there'},`,
    `Your workspace has sent ${used} of the ${limit} messages in the ${planName || 'Messaging API'} plan this month (India time).`,
    threshold >= 100
      ? 'The plan for this month is used up. Check Usage & Plan and contact us if you need a bigger plan.'
      : 'Check Usage & Plan to see what is sending, or contact us if you need a bigger plan.',
  ];
  const url = `${appUrl()}/developer/usage`;
  return send({ to, subject: title, text: `${lines.join('\n\n')}\n\n${url}\n`, html: layout(title, lines, { url, label: 'Open Usage & Plan' }) });
}

/**
 * Support ticket mails to the customer: `kind` is created,
 * in_progress, reply or resolved.
 * The subject always carries [#GN-1001] so a later phase can thread inbound
 * mail, and never the ticket's own text: send() logs subjects.
 */
function supportTicketEmail({ to, name, kind, ticketNo, body = '', fileCount = 0 }) {
  const product = productName();
  const address = process.env.SUPPORT_EMAIL;
  const url = `${appUrl()}/support/tickets/${ticketNo}`;
  const files = fileCount === 1 ? '1 file is' : `${fileCount} files are`;
  const mail = {
    created: {
      title: 'We received your ticket',
      lines: [`We received your ticket #${ticketNo}, we will reply within 24 hours.`],
    },
    in_progress: {
      title: 'We are working on your ticket',
      lines: [`Our team is working on your ticket #${ticketNo}.`, 'You will get an email when we reply.'],
    },
    reply: {
      title: `New reply from ${product} support`,
      lines: [
        `We replied to your ticket #${ticketNo}:`,
        ...body.split(/\n+/).filter((line) => line.trim()),
        ...(fileCount ? [`${files} attached to this reply. Open the ticket to download.`] : []),
        'To answer, open the ticket in your panel.',
      ],
    },
    resolved: {
      title: 'Is your issue solved?',
      lines: [`We marked your ticket #${ticketNo} as resolved.`, 'Is your issue solved? Reply in the panel to reopen.'],
    },
  }[kind];
  const lines = [`Hi ${name || 'there'},`, ...mail.lines];
  return send({
    to,
    from: address ? `"${product} Support" <${address}>` : undefined,
    subject: `[#${ticketNo}] ${mail.title}`,
    text: `${lines.join('\n\n')}\n\n${url}\n`,
    html: layout(mail.title, lines, { url, label: 'Open ticket' }),
  });
}

/**
 * Mails about a ticket from the website form. The visitor may have no login, so
 * they carry everything (files are attached) and link to the form, not the panel.
 * `kind` as above; `topic` and `body` are what the visitor sent (created),
 * or `body` is the staff reply (reply).
 */
function websiteTicketEmail({ to, name, kind, ticketNo, topic = '', body = '', attachments = [] }) {
  const product = productName();
  const address = process.env.SUPPORT_EMAIL;
  const no = `#${ticketNo}`;
  const paragraphs = body.split(/\n+/).filter((line) => line.trim());
  const mail = {
    created: {
      title: `We received your request ${no}`,
      lines: ['We reply to this email address, usually within 24 hours. This is what you sent us:', `Help with: ${topic}`, ...paragraphs],
    },
    in_progress: {
      title: `Our team is working on ${no}`,
      lines: ['You will get an email when we reply.'],
    },
    reply: {
      title: `New reply from ${product} support on ${no}`,
      lines: [...paragraphs, `Need to add something? Write to us on the support page with your ticket number ${no}.`],
    },
    resolved: {
      title: `${no} is resolved`,
      lines: ['Not fixed? Reply on the support page with your ticket number.'],
    },
  }[kind];
  const lines = [`Hi ${name || 'there'},`, ...mail.lines];
  const url = `${siteUrl()}/customer-support`;
  return send({
    to,
    from: address ? `"${product} Support" <${address}>` : undefined,
    subject: `[${no}] ${mail.title}`,
    text: `${lines.join('\n\n')}\n\n${url}\n`,
    html: layout(mail.title, lines, { url, label: 'Open the support page' }),
    attachments,
  });
}

module.exports = {
  send,
  supportTicketEmail,
  websiteTicketEmail,
  apiUsageAlertEmail,
  customerAlertEmail,
  qualityAlertEmail,
  billingAlertEmail,
  signInCodeEmail,
  passwordResetCodeEmail,
  twoStepChangedEmail,
  deliveryMode,
  invitationEmail,
  memberAddedEmail,
  staffWelcomeEmail,
  passwordResetEmail,
  signInLinkSentEmail,
  appUrl,
  adminUrl,
  productName,
  outbox: () => memoryOutbox,
  clearOutbox: () => { memoryOutbox.length = 0; },
};
