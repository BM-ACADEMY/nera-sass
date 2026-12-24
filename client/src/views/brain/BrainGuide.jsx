import { useState } from 'react';
import { FiBookOpen, FiCheck, FiChevronDown } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const HIDDEN_KEY = 'getnera_brain_guide_hidden';

// What to write in each required box. `missing` is the name the server uses
// for a box that is still empty (services/aiBrain.js).
const BOXES = [
  { missing: 'Business name', label: 'Business name', write: 'The name your customers know.', example: 'Smile Dental Clinic' },
  { missing: 'Business description', label: 'What the business does', write: 'Who you are, what you do and for whom, in 2 or 3 lines.', example: 'Family dental clinic in Anna Nagar, Chennai since 2012. We treat children and adults.' },
  { missing: 'Products and services', label: 'Products and services', write: 'One on each line. Add the price if the AI may share it.', example: 'Teeth cleaning - Rs 800\nBraces - from Rs 25,000' },
  { missing: 'Business hours', label: 'Business hours', write: 'Tick the open days, then set the opening and closing time.', example: 'Mon to Sat, 10:00 to 20:00' },
  { missing: 'Timezone', label: 'Timezone', write: 'Keep Asia/Kolkata if your business is in India.', example: 'Asia/Kolkata' },
  { missing: 'After-hours message', label: 'Message when closed', write: 'What customers get when you are closed.', example: "We're closed now. We will reply at 10 AM." },
  { missing: 'Conversation goal', label: 'Goal of the conversation', write: 'What the AI should reach in each chat.', example: 'Book an appointment' },
  { missing: 'Qualifying questions (2 to 5)', label: 'Questions to ask', write: '2 to 5 questions, one on each line.', example: 'Which treatment do you need?\nWhich day suits you?' },
  { missing: 'Tone', label: 'Tone', write: 'How the AI should sound.', example: 'Warm and professional' },
  { missing: 'Languages', label: 'Languages', write: 'The languages your customers write in, with commas.', example: 'English, Tamil' },
  { missing: 'Pricing policy', label: 'Pricing', write: 'Whether the AI may tell prices.', example: 'Share listed prices' },
  { missing: 'Handoff contacts', label: 'Who takes over', write: 'Who answers when the AI cannot.', example: 'Front desk team' },
];

/** "How to fill your AI Brain": the steps in order, and what to write in each box with an example. */
export default function BrainGuide({ missing, enabled, onTab }) {
  const [open, setOpen] = useState(() => !enabled && localStorage.getItem(HIDDEN_KEY) !== '1');
  const toggle = () => {
    localStorage.setItem(HIDDEN_KEY, open ? '1' : '0');
    setOpen(!open);
  };
  const left = BOXES.filter((box) => missing.includes(box.missing)).length;
  const steps = [
    { title: 'Fill Business details', text: left ? `${left} required ${left === 1 ? 'box is' : 'boxes are'} still empty. Press Save when you finish.` : 'All required boxes are filled.', done: !missing.length, tab: 'business', action: 'Fill details' },
    { title: 'Add knowledge', text: 'Add the questions customers ask most, your price list and policies. You can type them or upload a PDF.', tab: 'knowledge', action: 'Add knowledge' },
    { title: 'Test it', text: 'Chat as a customer and check the answers. Nothing is sent on WhatsApp.', tab: 'test', action: 'Open test' },
    { title: 'Turn on AI replies', text: enabled ? 'AI replies are on.' : 'Press Turn on above when the answers look right.', done: enabled },
  ];
  return (
    <Card className="gap-0 p-0">
      <button type="button" aria-expanded={open} onClick={toggle} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-5 py-4 text-left">
        <FiBookOpen className="size-5 shrink-0 text-teal-700" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold">How to fill your AI Brain</span>
          <span className="block text-sm text-muted-foreground">What to write in each box, with examples</span>
        </span>
        <FiChevronDown className={cn('size-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="grid gap-6 border-t border-border p-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ol className="flex flex-col gap-4">
            {steps.map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold', step.done ? 'border-teal-700 bg-teal-700 text-white' : 'border-border text-muted-foreground')}>
                  {step.done ? <FiCheck aria-label="Done" /> : i + 1}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{step.title}</div>
                  <p className="mt-0.5! text-[13px] text-muted-foreground">{step.text}</p>
                  {step.tab && !step.done && <Button size="sm" variant="outline" className="mt-2" onClick={() => onTab(step.tab)}>{step.action}</Button>}
                </div>
              </li>
            ))}
          </ol>
          <dl className="grid content-start gap-x-6 sm:grid-cols-2">
            {BOXES.map((box) => {
              const empty = missing.includes(box.missing);
              return (
                <div key={box.label} className="border-b border-border py-3">
                  <dt className="flex items-center justify-between gap-2 text-[13px] font-semibold">
                    {box.label}
                    <span className={cn('shrink-0 text-xs font-medium', empty ? 'text-amber-700' : 'text-teal-700')}>{empty ? 'Empty' : 'Filled'}</span>
                  </dt>
                  <dd className="mt-0.5 text-[13px] text-muted-foreground">{box.write}</dd>
                  <dd className="mt-1 text-[13px] whitespace-pre-line text-slate-700">Example: {box.example}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </Card>
  );
}
