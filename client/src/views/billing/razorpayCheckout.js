import { C } from '../../constants/theme.js';
import { api } from '../../services/api.js';

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

// Loads Razorpay Checkout once. Only the public key id ever reaches the browser.
export function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${CHECKOUT_SRC}"]`);
    if (existing) { existing.addEventListener('load', resolve); existing.addEventListener('error', reject); return; }
    const script = document.createElement('script');
    script.src = CHECKOUT_SRC;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not open the payment window. Check your connection and try again.'));
    document.body.appendChild(script);
  });
}

// Opens Checkout for an order the server created; resolves with Razorpay's result.
// onOpen runs just before the window opens, onPaid when the customer has paid.
export function pay({ checkout, me, onOpen, onPaid }) {
  return new Promise((resolve, reject) => {
    const razorpay = new window.Razorpay({
      key: checkout.key_id,
      amount: checkout.amount,
      currency: checkout.currency,
      name: 'Getnera',
      description: checkout.name,
      order_id: checkout.order_id,
      prefill: { name: me?.name || '', email: me?.email || '' },
      theme: { color: C.accent },
      handler: (result) => { onPaid?.(); resolve(result); },
      modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
    });
    razorpay.on('payment.failed', (event) => reject(new Error(event?.error?.description || 'The payment did not go through. No money was taken.')));
    onOpen?.();
    razorpay.open();
  });
}

// Server order → Checkout → server verifies the signature. Resolves with the verify answer.
export async function payOrder(order, me, { onOpen, onPaid } = {}) {
  await loadCheckout();
  const { checkout } = await api.createBillingOrder(order);
  const result = await pay({ checkout, me, onOpen, onPaid });
  return api.verifyBillingPayment({
    razorpay_order_id: result.razorpay_order_id,
    razorpay_payment_id: result.razorpay_payment_id,
    razorpay_signature: result.razorpay_signature,
  });
}
