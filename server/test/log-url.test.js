const test = require('node:test');
const assert = require('node:assert/strict');
const { logUrl } = require('../utils/logUrl');

test('webhook verify tokens are hidden in the request log', () => {
  assert.equal(
    logUrl('/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=secret123&hub.challenge=12345'),
    '/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=[hidden]&hub.challenge=12345',
  );
  assert.equal(
    logUrl('/webhook/whatsapp?hub.mode=subscribe&hub.challenge=7&hub.verify_token=a&hub_mode=subscribe&hub_challenge=7&hub_verify_token=a'),
    '/webhook/whatsapp?hub.mode=subscribe&hub.challenge=7&hub.verify_token=[hidden]&hub_mode=subscribe&hub_challenge=7&hub_verify_token=[hidden]',
  );
  assert.equal(logUrl('/x?access_token=EAAB&y=1'), '/x?access_token=[hidden]&y=1');
});

test('one-time path tokens are still hidden; other URLs unchanged', () => {
  assert.equal(logUrl('/reset-password/abc123?x=1'), '/reset-password/[token]?x=1');
  assert.equal(logUrl('/api/auth/invitations/abc/accept'), '/api/auth/invitations/[token]/accept');
  assert.equal(logUrl('/api/auth/invitations/accept'), '/api/auth/invitations/accept');
  assert.equal(logUrl('/api/leads?page=2'), '/api/leads?page=2');
  assert.equal(logUrl(undefined), '');
});
