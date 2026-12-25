import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover',
        destructive: 'bg-destructive text-white shadow-xs hover:bg-destructive/90',
        outline: 'border border-border bg-transparent shadow-xs hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-md gap-1.5 px-3',
        lg: 'h-10 rounded-md px-6',
        icon: 'size-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

// A button with a <Spinner> in it keeps the width it had before.
function useSteadyWidth(ref) {
  const button = React.useRef(null);
  const idle = React.useRef(0);
  React.useLayoutEffect(() => {
    const el = button.current;
    if (!el) return;
    const locked = el.hasAttribute('data-steady');
    if (!el.querySelector('[data-slot=spinner]')) {
      if (locked) {
        el.style.minWidth = el.style.maxWidth = '';
        el.removeAttribute('data-steady');
        el.removeAttribute('data-tight');
      }
      idle.current = parseFloat(getComputedStyle(el).width) || 0;
      return;
    }
    if (!idle.current) return;
    el.style.minWidth = el.style.maxWidth = `${idle.current}px`;
    el.setAttribute('data-steady', '');
    el.removeAttribute('data-tight');
    const content = document.createRange();
    content.selectNodeContents(el);
    el.toggleAttribute('data-tight', content.getBoundingClientRect().width > el.getBoundingClientRect().width - 12);
  });
  return React.useCallback((node) => {
    button.current = node;
    if (typeof ref !== 'function') { if (ref) ref.current = node; return undefined; }
    const cleanup = ref(node);
    return typeof cleanup === 'function' ? () => { button.current = null; cleanup(); } : undefined;
  }, [ref]);
}

function Button({ className, variant, size, asChild = false, ref, ...props }) {
  const Comp = asChild ? Slot : 'button';
  const steady = useSteadyWidth(ref);
  return <Comp ref={steady} data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, buttonVariants };
