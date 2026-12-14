const ist = ms => new Date(ms + 330 * 60000).toISOString();
export function periods(data, days) {
  const hourly = days === 1;
  const buckets = new Map();
  for (let ms = Date.parse(data.from); ms <= Date.parse(data.now); ms += hourly ? 3600000 : 86400000) {
    const local = ist(ms);
    const period = hourly ? local.slice(0, 13).replace('T', ' ') + ':00' : local.slice(0, 10);
    const label = hourly ? period.slice(-5) : new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    buckets.set(period, { period, label, rows: [] });
  }
  for (const row of data.series || []) buckets.get(row.period)?.rows.push(row);
  return Array.from(buckets.values());
}

export function formatMoney(amount, currency, rate) {
  if (amount == null) return '—';
  const value = currency === 'INR' ? amount * rate : amount;
  const precision = currency === 'USD' ? 6 : Math.abs(value) < 1 ? 4 : 2;
  return value.toLocaleString('en-IN', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: precision });
}

export function csvReport(data, days, currency) {
  const price = n => n == null ? '' : Number((n * (currency === 'INR' ? data.inrPerUsd : 1)).toFixed(8));
  const u = data.usage;
  const rows = [
    ['From (IST)', ist(Date.parse(data.from)).slice(0,16)], ['Through (IST)', ist(Date.parse(data.now)).slice(0,16)],
    ['Currency', currency], ['INR per USD', data.inrPerUsd], ['Rate source', data.rateSource, data.rateDate],
    ['OpenRouter', 'Amount'],
    ...[['Account balance',u.balance],['Key limit',u.limit],['Key remaining',u.remaining],['Today',u.today],['This week',u.week],['This month',u.month],['Lifetime',u.lifetime]].map(([name,n]) => [name,price(n)]),
    [], ['AI Brain estimates', 'Period IST', 'Name', 'Sent replies', 'Tokens', 'Estimated spend', 'Estimated cost per reply', 'Missing costs'],
  ];
  const add = (kind, r) => rows.push([kind, r.period, r.name, r.sent, r.tokens, r.unknown ? '' : price(r.cost), r.unknown || !r.sent ? '' : price(r.cost/r.sent), r.unknown]);
  for (const b of periods(data, days)) {
    if (!b.rows.length) add('Timeline', {period:b.period, sent:0,tokens:0,cost:0,unknown:0});
    b.rows.forEach(r => add('Timeline', r));
  }
  data.models.forEach(r => add('Model', r));
  data.workspaces.forEach(r => add('Workspace', r));
  const cell = value => {
    let s = String(value ?? '');
    if (typeof value === 'string' && /^\s*[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"','""') + '"';
  };
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}
