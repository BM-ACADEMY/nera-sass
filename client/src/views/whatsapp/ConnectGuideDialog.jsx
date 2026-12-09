import { FiCheckCircle, FiSmartphone, FiUser, FiBriefcase, FiClock, FiAlertTriangle, FiLink } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const NEED = [
  [FiUser, 'Your Facebook login', 'You sign in with Facebook in a Meta window. Use the account that runs your business page.'],
  [FiSmartphone, 'A phone number for WhatsApp', 'It must not be on the WhatsApp or WhatsApp Business app. Keep the phone with you: Meta sends a code by SMS or call.'],
  [FiBriefcase, 'Your business details', 'Business name, email, category and website.'],
];

const STEPS = [
  'Sign in with Facebook and press Continue.',
  'Type your phone number and the code Meta sends you.',
  'Choose or create your business and WhatsApp account.',
  'Fill in your business details, then press Finish (you can skip adding a payment method for now).',
  'Stay on this page until it shows "Connected". It takes a few seconds after Meta closes.',
];

/** Shown before Meta's window opens, so the customer knows what to have ready. */
export default function ConnectGuideDialog({ open, onOpenChange, onStart }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Connect your WhatsApp number</DialogTitle>
          <DialogDescription>About 5 minutes. Meta opens in a small window; this page waits for it.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 text-sm">
          <div>
            <div className="mb-2 font-semibold">Have these ready</div>
            <ul className="flex flex-col gap-2.5">
              {NEED.map(([Icon, head, text]) => (
                <li key={head} className="flex gap-3">
                  <Icon className="mt-0.5 size-4 shrink-0 text-[#128c7e]" />
                  <span><span className="font-medium">{head}.</span> <span className="text-muted-foreground">{text}</span></span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="mb-2 font-semibold">What happens</div>
            <ol className="flex flex-col gap-2">
              {STEPS.map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-green-50 text-[11px] font-bold text-[#128c7e]">{i + 1}</span>
                  <span className="text-muted-foreground">{step}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-800">
            <FiAlertTriangle className="mt-0.5 shrink-0" />
            <span>A number that is still on the WhatsApp app is moved off it, and its chats on that phone are lost. Use a new number or one you no longer use in the app.</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><FiClock /> If your browser blocks the window, allow pop-ups for this site and try again.</div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Not now</Button>
          <Button onClick={onStart}><FiLink /> Start</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** After a customer connects their own number: the next things to do, ticked off as they are done. */
export function SetupChecklist({ profile, templates, onEditProfile, onTemplates }) {
  const items = [
    { done: Boolean(profile?.about), label: 'Add an About line', hint: 'Customers see it under your name in WhatsApp.', action: onEditProfile, cta: 'Edit profile' },
    { done: Boolean(profile?.description || profile?.address || profile?.email), label: 'Add your description, address or email', hint: 'Helps customers trust your business.', action: onEditProfile, cta: 'Edit profile' },
    { done: (templates?.total || 0) > 0, label: 'Create your first message template', hint: 'Needed to message customers first (reminders, offers).', action: onTemplates, cta: 'Templates' },
  ];
  if (items.every((i) => i.done)) return null;
  const left = items.filter((i) => !i.done).length;
  return (
    <div className="rounded-xl border border-green-200 bg-green-50/60 px-5 py-4">
      <div className="mb-1 flex items-center gap-2 text-[15px] font-bold"><FiCheckCircle className="text-[#128c7e]" /> Your number is connected. Finish setting up</div>
      <p className="mb-3 text-[13px] text-muted-foreground">{left} {left === 1 ? 'step' : 'steps'} left.</p>
      <ul className="flex flex-col gap-2.5">
        {items.map((item) => (
          <li key={item.label} className="flex items-center justify-between gap-3">
            <span className="flex items-start gap-2.5">
              <FiCheckCircle className={item.done ? 'mt-0.5 shrink-0 text-[#25D366]' : 'mt-0.5 shrink-0 text-muted-foreground/40'} />
              <span className="text-sm">
                <span className={item.done ? 'text-muted-foreground line-through' : 'font-medium'}>{item.label}</span>
                {!item.done && <span className="block text-xs text-muted-foreground">{item.hint}</span>}
              </span>
            </span>
            {!item.done && item.action && <Button size="sm" variant="outline" onClick={item.action}>{item.cta}</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The empty WhatsApp Number page as a step-by-step guide, with the Connect button at the end. */
export function ConnectGuide({ onStart, connecting, disabled, reason, error }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 text-left">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-green-50 text-[#25D366]"><FiLink size={24} /></span>
        <div className="text-xl font-bold">Connect your WhatsApp number</div>
        <p className="max-w-lg text-sm text-muted-foreground">Connect your own WhatsApp Business number in about 5 minutes. Then chat with customers, send templates and run campaigns from Getnera.</p>
      </div>

      <div>
        <div className="mb-3 text-sm font-semibold">1. Have these ready</div>
        <div className="grid gap-3 sm:grid-cols-3">
          {NEED.map(([Icon, head, text]) => (
            <div key={head} className="rounded-xl border bg-card px-4 py-3">
              <Icon className="mb-2 size-5 text-[#128c7e]" />
              <div className="text-sm font-medium">{head}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{text}</div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-3 text-sm font-semibold">2. Steps in the Meta window</div>
        <ol className="flex flex-col gap-2.5 rounded-xl border bg-card px-4 py-4">
          {STEPS.map((step, i) => (
            <li key={step} className="flex gap-3 text-sm">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-green-50 text-xs font-bold text-[#128c7e]">{i + 1}</span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-800">
        <FiAlertTriangle className="mt-0.5 shrink-0" />
        <span>A number that is still on the WhatsApp app is moved off it, and its chats on that phone are lost. Use a new number or one you no longer use in the app.</span>
      </div>

      <div className="flex flex-col items-center gap-2">
        <div className="text-sm font-semibold">3. Start</div>
        <Button size="lg" disabled={disabled || connecting} title={reason || ''} onClick={onStart}>
          <FiLink /> {connecting ? 'Waiting for Meta…' : 'Connect WhatsApp'}
        </Button>
        {connecting && <p className="text-xs text-muted-foreground">Finish the steps in the Meta window. Keep this page open until it shows Connected.</p>}
        {disabled && reason && <p className="max-w-sm text-center text-xs text-muted-foreground">{reason}</p>}
        {error && <p className="max-w-sm text-center text-xs text-red-600">{error}</p>}
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><FiClock /> If your browser blocks the window, allow pop-ups for this site and try again.</p>
      </div>
    </div>
  );
}
