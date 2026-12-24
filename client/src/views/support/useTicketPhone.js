import { useEffect, useState } from 'react';
import { api } from '../../services/api.js';

/**
 * Asks for a WhatsApp number while a ticket is raised, only when neither
 * the person nor the workspace has one. Optional: left empty, updates come by email.
 */
export function useTicketPhone() {
  const [ask, setAsk] = useState(false);
  const [phone, setPhone] = useState('');
  useEffect(() => {
    let alive = true;
    api.getSupportPhone().then((d) => { if (alive) setAsk(d.enabled && !d.phone); }).catch(() => {}); // the ticket works without it
    return () => { alive = false; };
  }, []);
  // Before the ticket is made, so its first message already has a number. Throws when it is not valid.
  const save = async () => {
    if (ask && phone.trim()) await api.saveSupportPhone(phone);
  };
  return { ask, phone, setPhone, save };
}
