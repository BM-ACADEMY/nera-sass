import { cn } from '@/lib/utils';
import './loader.css';

// The Getnera loader for buttons and lines of text: its bouncing dot, in the
// colour of the button. Whole pages, cards and dialogs use loader.jsx.
function Spinner({ className, ...props }) {
  return <span data-slot="spinner" role="status" aria-label="Loading" className={cn('gn-spinner size-4', className)} {...props} />;
}

export { Spinner };
