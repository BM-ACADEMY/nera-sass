import { FormRow } from '../settings/SettingsKit.jsx';
import { Input } from '@/components/ui/input';

// The question of useTicketPhone.js.
export const TicketPhone = ({ field, disabled }) => field.ask && (
  <FormRow label="Your WhatsApp number (optional)" htmlFor="ticket-phone" hint="We message you when the ticket is received and solved. Leave it empty for email only.">
    <Input id="ticket-phone" type="tel" autoComplete="tel" maxLength={20} placeholder="98765 43210" value={field.phone} onChange={(e) => field.setPhone(e.target.value)} disabled={disabled} />
  </FormRow>
);
