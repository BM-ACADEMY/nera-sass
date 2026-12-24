// How a billing order (GET /api/billing/orders) reads to a customer. An order
// is stored before the payment, so "created" means nothing was paid yet.
export const ORDER_STATUS = {
  fulfilled: { label: 'Paid', badge: 'success', hint: 'Payment received' },
  paid: { label: 'Paid', badge: 'success', hint: 'Payment received' },
  failed: { label: 'Failed', badge: 'danger', hint: 'The payment did not go through' },
  created: { label: 'Pending', badge: 'warning', hint: 'No payment received yet' },
};

export function orderTitle(order) {
  if (order.purpose === 'wallet_topup') return 'Wallet top-up';
  const name = order.plan_name || order.plan_code || 'Plan';
  return order.upgrade ? `${name} (upgrade)` : name;
}
