import { useEffect, useRef, useState } from 'react';
import { PANEL as C } from '../../constants/theme.js';
import { api } from '../../services/api.js';
import { campaignsApi } from '../../services/campaignsApi.js';
import { failureAdvice, friendlyError } from './helpers.js';

const CHECKS = 5; // WhatsApp can refuse a message a few seconds after accepting it
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const adviceFor = (test) => (/not opted in/i.test(test.error_message || '')
  ? { reason: 'This number has not agreed to receive offers', action: 'To test on your own phone, save its number in Settings > Profile first.' }
  : failureAdvice(test));

/** "Send a test": the current message to one number, with the result in plain words. */
export function TestSendModal({ message, ui, onClose }) {
  const { Modal, ModalHeader, Field, TONES, inputStyle, primaryButton, secondaryButton } = ui;
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { tone, title, action }
  const open = useRef(true);
  const edited = useRef(false);

  useEffect(() => {
    open.current = true;
    // `own` is the signed-in person's number (Settings > Profile).
    api.getSupportPhone().then((d) => { if (open.current && !edited.current && d?.own) setPhone(`+${d.own}`); }).catch(() => {});
    return () => { open.current = false; };
  }, []);

  const showFailure = (test) => {
    const { reason, action } = adviceFor(test);
    setResult({ tone: 'red', title: reason, action });
  };

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      let { test } = await campaignsApi.testSend({ ...message, phone });
      if (!open.current) return;
      if (!test.ok) { showFailure(test); return; }
      setResult({ tone: 'green', title: 'Test sent. Check WhatsApp on that phone.' });
      for (let i = 0; i < CHECKS; i += 1) {
        await wait(2000);
        if (!open.current) return;
        const last = test;
        ({ test } = await campaignsApi.testSendStatus(last.id).catch(() => ({ test: last })));
        if (!open.current) return;
        if (!test.ok) { showFailure(test); return; }
      }
    } catch (err) {
      if (open.current) setResult({ tone: 'red', title: friendlyError(err, 'Could not send the test. Please try again.') });
    } finally {
      if (open.current) setBusy(false);
    }
  };

  const disabled = busy || !phone.trim();
  return (
    <Modal label="Send a test" maxWidth={440}>
      <ModalHeader title="Send a test" subtitle="Sends this message to one number now. It counts toward your daily limit." onClose={onClose} />
      <form onSubmit={send}>
        <div style={{ padding: 20 }}>
          <Field label="WhatsApp number" hint="With country code, e.g. +91 98765 43210">
            <input type="tel" autoFocus value={phone} onChange={(e) => { edited.current = true; setPhone(e.target.value); }} maxLength={20} style={inputStyle} />
          </Field>
          {result && (
            <p role={result.tone === 'red' ? 'alert' : 'status'} style={{ fontSize: 13, color: TONES[result.tone].fg, background: TONES[result.tone].bg, border: `1px solid ${TONES[result.tone].border}`, padding: '9px 11px', borderRadius: 8 }}>
              {result.title}
              {result.action && <span style={{ display: 'block', color: C.text, marginTop: 3 }}>{result.action}</span>}
            </p>
          )}
        </div>
        <div style={{ padding: '12px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={secondaryButton}>Close</button>
          <button type="submit" disabled={disabled} style={{ ...primaryButton, opacity: disabled ? 0.7 : 1 }}>{busy ? (result ? 'Checking…' : 'Sending…') : 'Send test'}</button>
        </div>
      </form>
    </Modal>
  );
}
