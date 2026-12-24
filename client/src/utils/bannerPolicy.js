/** Resolves to null when `promise` takes longer than `ms`. */
export function within(promise, ms) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

const DIALOGS = '[role="dialog"], [role="alertdialog"], .razorpay-container';

/** A dialog, side sheet, chat panel or Razorpay checkout is on screen now. Some stay in the page while hidden. */
export function blockingDialogOpen(root = document) {
  return [...root.querySelectorAll(DIALOGS)].some((element) => {
    const { display, visibility } = getComputedStyle(element);
    return display !== 'none' && visibility !== 'hidden' && element.getClientRects().length > 0;
  });
}
