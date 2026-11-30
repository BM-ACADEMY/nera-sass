/**
 * Brand labels (services/brandLabels.js): the lead gets the brand's label when
 * the brand rule decides the brand. Pure test: the models, leadLabels and the
 * activity log are replaced by in-memory fakes, so no database is needed.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const stub = (relative, exports) => {
  const file = require.resolve(path.join('..', relative));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};

let labels;
let links;
let clients;
let brains;
let logs;
let nextLabelId;

const fakeLabels = {
  NAME_MAX: 40,
  create: async ({ name, color }) => {
    if (labels.some((l) => l.name.toLowerCase() === name.toLowerCase())) { const e = new Error('exists'); e.code = 'LABEL_EXISTS'; throw e; }
    const label = { id: nextLabelId++, name, color };
    labels.push(label);
    return label;
  },
  attach: async (leadId, labelId) => {
    if (links.some((l) => l.lead_id === leadId && l.label_id === labelId)) return { added: false };
    links.push({ lead_id: leadId, label_id: labelId });
    return { added: true };
  },
};
const fakeModels = {
  Labels: {
    find: () => ({ lean: async () => labels.map((l) => ({ ...l })) }),
    findOne: ({ name_key }) => ({ lean: async () => labels.find((l) => l.name.toLowerCase() === name_key) || null }),
  },
  LeadLabelLinks: { exists: async ({ lead_id, label_id }) => links.some((l) => l.lead_id === lead_id && label_id.$in.includes(l.label_id)) },
  Clients: { find: () => ({ lean: async () => clients }) },
  BrainProfiles: { find: () => ({ lean: async () => brains }) },
};

test.before(() => {
  stub('models', fakeModels);
  stub('services/leadLabels', fakeLabels);
  stub('services/activity', { EVENTS: { LEAD_LABEL_ADDED: 'LEAD_LABEL_ADDED' }, log: async (req, event, detail) => { logs.push({ event, ...detail }); } });
  stub('services/tenantContext', { currentTenantId: () => 12 });
});

test.beforeEach(() => {
  labels = [];
  links = [];
  clients = [{ name: 'BM TechX' }, { name: 'BM Academy' }];
  brains = [{ brand_name: null, profile: { business_name: 'BM TechX' } }];
  logs = [];
  nextLabelId = 1;
});

const { key, tagLead } = require('../services/brandLabels');

test('brand names match ignoring case, spaces and punctuation', () => {
  assert.strictEqual(key('BM TechX'), key('Bmtechx'));
  assert.strictEqual(key('bm-techx'), key('BM  TechX'));
  assert.notStrictEqual(key('BM Academy'), key('BM TechX'));
});

test('uses the label staff already made (Bmtechx) and logs it as automatic', async () => {
  labels.push({ id: 7, name: 'Bmtechx', color: 'orange' });
  nextLabelId = 8;
  const result = await tagLead({ leadId: 100, brandName: 'BM TechX', why: 'brand rule: keywords' });
  assert.strictEqual(result.added, true);
  assert.strictEqual(result.created, false);
  assert.deepStrictEqual(links, [{ lead_id: 100, label_id: 7 }]);
  assert.strictEqual(labels.length, 1, 'no second label is made');
  assert.strictEqual(logs.length, 1);
  assert.strictEqual(logs[0].actor.actor_type, 'system');
  assert.strictEqual(logs[0].tenantId, 12);
  assert.strictEqual(logs[0].meta.automatic, true);
});

test('creates the brand label when the workspace has none', async () => {
  const result = await tagLead({ leadId: 5, brandName: 'BM Academy' });
  assert.strictEqual(result.added, true);
  assert.strictEqual(result.created, true);
  assert.strictEqual(labels[0].name, 'BM Academy');
  assert.deepStrictEqual(links, [{ lead_id: 5, label_id: labels[0].id }]);
});

test('never adds a second brand when a person already chose one', async () => {
  labels.push({ id: 1, name: 'BM Academy' }, { id: 2, name: 'BM TechX' });
  links.push({ lead_id: 9, label_id: 1 });
  const result = await tagLead({ leadId: 9, brandName: 'BM TechX' });
  assert.strictEqual(result.added, false);
  assert.strictEqual(result.skipped, 'already has a brand label');
  assert.strictEqual(links.length, 1);
  assert.strictEqual(logs.length, 0);
});

test('keeps other labels and is safe to run twice', async () => {
  labels.push({ id: 1, name: 'Hot lead' }, { id: 2, name: 'BM TechX' });
  links.push({ lead_id: 3, label_id: 1 });
  assert.strictEqual((await tagLead({ leadId: 3, brandName: 'BM TechX' })).added, true);
  assert.strictEqual((await tagLead({ leadId: 3, brandName: 'BM TechX' })).added, false);
  assert.deepStrictEqual(links.filter((l) => l.lead_id === 3).map((l) => l.label_id).sort(), [1, 2]);
  assert.strictEqual(logs.length, 1, 'logged once');
});

test('no brand name means nothing happens, and a failure never throws', async () => {
  assert.strictEqual((await tagLead({ leadId: 1, brandName: '' })).added, false);
  assert.strictEqual(links.length, 0);
  const real = fakeLabels.attach;
  fakeLabels.attach = async () => { throw new Error('db down'); };
  const quiet = console.error;
  console.error = () => {};
  try {
    const result = await tagLead({ leadId: 1, brandName: 'BM TechX' });
    assert.strictEqual(result.added, false);
    assert.strictEqual(result.skipped, 'error');
  } finally {
    fakeLabels.attach = real;
    console.error = quiet;
  }
});
