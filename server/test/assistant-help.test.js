/**
 * The how-to topics of Getnera AI: matching, who gets which topic, and that
 * every topic still matches the panels (its page exists, its labels are there).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { TOPICS, findHelp } = require('../services/assistantHelp');
const { SECTIONS } = require('../services/permissions');

const customer = (role, { sections = [], type = 'full' } = {}) => ({ panel: 'client', tenant: { workspace_type: type }, identity: { kind: 'tenant', role, sections } });
const owner = customer('owner');
const apiOwner = customer('owner', { type: 'api_only' });
const staffOf = (staffRole) => ({ panel: 'admin', tenant: null, identity: { kind: 'staff', staffRole } });
const ids = (question, who = owner) => findHelp(question, who).topics.map((topic) => topic.id);

test('the best topic comes first', () => {
  const expected = {
    'How do I send a campaign?': 'campaign-create', 'schedule a campaign for later': 'campaign-schedule', 'where is the campaign report': 'campaign-results',
    'how to connect my WhatsApp number': 'connect-whatsapp', 'create a template': 'template-create', 'why was my template rejected': 'template-rejected',
    'template categories marketing or utility': 'template-categories', 'assign a chat to staff': 'lead-assign', '24 hour reply window': 'reply-window', 'quick replies': 'quick-replies',
    'add a lead': 'lead-add', 'import leads from excel': 'lead-import', 'change lead status': 'lead-status', 'keyword replies automation': 'automations',
    'turn on AI replies': 'ai-brain', 'add a team member': 'team-add', 'change role of staff': 'team-roles', 'renew my plan': 'billing-plan',
    'download invoice': 'billing-invoice', 'add money to wallet': 'billing-wallet', 'create an API key': 'api-keys', 'how much api usage is left': 'api-usage',
    'upgrade the messaging api plan': 'api-plan', 'set up webhooks': 'delivery-log', 'change my password': 'password', 'where are notifications': 'notifications', 'raise a support ticket': 'support-ticket',
  };
  for (const [question, id] of Object.entries(expected)) assert.strictEqual(ids(question)[0], id, `${question}: ${ids(question)}`);
  assert.ok(ids('campaign template lead import billing team').length <= 3);
  for (const question of ['', 'weather in Chennai', 'who won the match']) assert.deepStrictEqual(findHelp(question, owner), { topics: [], hidden: false });
});

test('API only workspaces never get topics of pages they do not have', () => {
  for (const question of ['How do I send a campaign?', 'bulk broadcast', 'import leads', 'turn on ai brain', 'whatsapp chat inbox', 'google calendar', 'pay billing plan invoice']) {
    for (const topic of findHelp(question, apiOwner).topics) assert.ok(topic.workspace_types.includes('api_only'), `${question}: ${topic.id}`);
  }
  assert.deepStrictEqual(findHelp('How do I send a campaign?', apiOwner), { topics: [], hidden: true });
  assert.strictEqual(ids('create an api key', apiOwner)[0], 'api-keys');
  assert.strictEqual(ids('create a template', apiOwner)[0], 'template-create');
});

test('topics follow the role and the sections', () => {
  const agent = customer('staff', { sections: ['leads'] });
  assert.deepStrictEqual(findHelp('renew my plan and pay', agent), { topics: [], hidden: true });
  for (const question of ['download invoice', 'wallet top up', 'create api key', 'connect whatsapp number', 'send a campaign']) {
    for (const topic of findHelp(question, agent).topics) assert.ok(!topic.permission && (!topic.section || topic.section === 'leads'), `${question}: ${topic.id}`);
  }
  assert.strictEqual(ids('add a lead', agent)[0], 'lead-add');
  assert.ok(!ids('create api key', customer('admin', { sections: SECTIONS })).includes('api-keys'), 'API keys are for the Owner');
});

test('each panel has its own topics; staff see only what they may do', () => {
  assert.strictEqual(ids('grant a plan', staffOf('founder'))[0], 'admin-grant-plan');
  assert.ok(!ids('grant a plan', staffOf('ops')).includes('admin-grant-plan'));
  assert.strictEqual(ids('razorpay payments', staffOf('ops'))[0], 'admin-payments');
  assert.strictEqual(ids('create workspace', staffOf('founder'))[0], 'admin-workspace-create');
  for (const topic of TOPICS) {
    const other = topic.panel === 'admin' ? owner : staffOf('founder');
    assert.ok(!findHelp(topic.keywords.join(' '), other).topics.includes(topic), topic.id);
  }
});

// The visible texts of a panel's source, with JSX tags and entities taken out.
function sourceOf(root) {
  const files = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!/^(allience|alliance|assistant|__tests__)$/.test(entry.name)) walk(full); } else if (/\.jsx?$/.test(entry.name) && !/\.test\./.test(entry.name)) files.push(fs.readFileSync(full, 'utf8'));
  });
  walk(root);
  return files.join('\n').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
}

test('every topic is complete, and its page and labels exist in the panel', () => {
  const repo = path.join(__dirname, '..', '..');
  const source = { client: sourceOf(path.join(repo, 'client', 'src')), admin: sourceOf(path.join(repo, 'admin', 'src')) };
  assert.strictEqual(new Set(TOPICS.map((topic) => topic.id)).size, TOPICS.length);
  // Built from parts in the code, or a sentence with a value in it: checked by hand.
  const composed = new Set(['Review before sending', 'Review before scheduling', 'Pay', 'Full', 'Under']);
  const missing = [];
  for (const topic of TOPICS) {
    const lines = topic.steps.split('\n').length;
    assert.ok(lines >= 3 && lines <= 8, `${topic.id}: ${lines} lines`);
    if (topic.section) assert.ok(SECTIONS.includes(topic.section), topic.id);
    if (topic.panel === 'client') assert.ok(topic.workspace_types.length, topic.id);
    if (topic.path) {
      assert.match(topic.path, /^\/[a-z0-9/-]+$/);
      const page = topic.panel === 'admin' ? topic.path.replace('/dashboard/', '') : topic.path.replace(/^\/settings\/.*/, '/settings');
      assert.ok(source[topic.panel].includes(page), `${topic.id}: no page ${topic.path}`);
    }
    for (const [, label] of topic.steps.matchAll(/\*\*([^*]+)\*\*/g)) {
      if (!composed.has(label) && !source[topic.panel].includes(label)) missing.push(`${topic.id}: ${label}`);
    }
  }
  assert.deepStrictEqual(missing, [], 'labels that are not in the panel');
});
