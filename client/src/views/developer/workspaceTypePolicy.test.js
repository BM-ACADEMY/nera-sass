import test from 'node:test';
import assert from 'node:assert';
import { isApiOnly, menuForWorkspace, hiddenForWorkspace } from './workspaceTypePolicy.js';

const MENU = [
  { label: 'Overview', items: [{ path: '/dashboard' }] },
  { label: 'Sales', items: [{ path: '/leads' }, { path: '/sales-tasks' }] },
  { label: 'Workspace', items: [{ path: '/team' }] },
  { label: 'WhatsApp', items: [{ path: '/inbox' }, { path: '/whatsapp' }, { path: '/templates' }, { path: '/campaigns' }] },
  { label: 'AI', items: [{ path: '/brain' }] },
  { label: 'Plugins', items: [{ path: '/plugins' }, { path: '/calendar' }] },
  { label: 'Insights', items: [{ path: '/reports' }] },
  { label: 'Developer', items: [{ path: '/developer/api-keys' }, { path: '/developer/delivery-log' }, { path: '/developer/usage' }, { path: '/developer/docs' }] },
  { label: 'Help', items: [{ path: '/support' }] },
];
const paths = (menu) => menu.flatMap((g) => g.items.map((i) => i.path));

test('api_only only when the server says so', () => {
  assert.strictEqual(isApiOnly({ tenant: { workspace_type: 'api_only' } }), true);
  for (const data of [null, {}, { tenant: {} }, { tenant: { workspace_type: 'full' } }, { tenant: { workspace_type: 'API_ONLY' } }]) assert.strictEqual(isApiOnly(data), false);
});

test('full workspace: menu unchanged', () => {
  assert.strictEqual(menuForWorkspace(MENU, false), MENU);
});

test('api_only workspace: Dashboard, Team, WhatsApp Number, Templates, Developer and Support only', () => {
  const menu = menuForWorkspace(MENU, true);
  assert.deepStrictEqual(paths(menu), ['/dashboard', '/team', '/whatsapp', '/templates', '/developer/api-keys', '/developer/delivery-log', '/developer/usage', '/developer/docs', '/support']);
  assert.deepStrictEqual(menu.map((g) => g.label), ['Overview', 'Workspace', 'WhatsApp', 'Developer', 'Help']);
});

test('route guard: hidden sidebar pages leave, the rest stay', () => {
  for (const p of ['/leads', '/inbox', '/campaigns', '/brain', '/plugins', '/calendar', '/reports', '/sales-tasks']) assert.strictEqual(hiddenForWorkspace(p, MENU, true), true, p);
  for (const p of ['/dashboard', '/whatsapp', '/templates', '/templates/new', '/team', '/developer/usage', '/settings', '/billing', '/account/sessions']) assert.strictEqual(hiddenForWorkspace(p, MENU, true), false, p);
  for (const p of ['/leads', '/campaigns']) assert.strictEqual(hiddenForWorkspace(p, MENU, false), false, p);
  assert.strictEqual(hiddenForWorkspace('/leadsx', MENU, true), false);
});
