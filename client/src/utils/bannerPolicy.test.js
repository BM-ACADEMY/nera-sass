import assert from 'node:assert/strict';
import test from 'node:test';
import { blockingDialogOpen, within } from './bannerPolicy.js';

test('a banner that is not ready in time is skipped', async () => {
  assert.equal(await within(Promise.resolve('ready'), 50), 'ready');
  assert.equal(await within(new Promise(() => {}), 10), null);
  await assert.rejects(within(Promise.reject(new Error('offline')), 50), /offline/);
});

test('only a dialog that is on screen blocks the banner', () => {
  const page = (...items) => ({ querySelectorAll: () => items.map(([display, boxes]) => ({ display, getClientRects: () => Array(boxes) })) });
  globalThis.getComputedStyle = (element) => ({ display: element.display, visibility: 'visible' });
  assert.equal(blockingDialogOpen(page()), false);
  assert.equal(blockingDialogOpen(page(['none', 0])), false);
  assert.equal(blockingDialogOpen(page(['none', 0], ['block', 1])), true);
});
