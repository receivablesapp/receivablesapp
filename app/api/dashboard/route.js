// GET /api/dashboard: invoice data, current decision version and active totals.
import { serverClient } from '../../../lib/supabaseServer';

async function fetchAll(supa, table) {
  const out = [];
  let from = 0;
  const page = 1000;
  for (;;) {
    const { data, error } = await supa.from(table).select('*').range(from, from + page - 1);
    if (error) throw new Error(table + ': ' + error.message);
    out.push(...data);
    if (data.length < page) break;
    from += page;
  }
  return out;
}

export async function GET() {
  try {
    const supa = serverClient();
    const [receivables, decisions] = await Promise.all([
      fetchAll(supa, 'receivables'),
      fetchAll(supa, 'decisions'),
    ]);

    const decByKey = new Map();
    for (const d of decisions) decByKey.set(d.country + '|' + d.invoice_number, d);

    const records = receivables
      .filter((r) => Number(r.balance_local) > 0)
      .map((r) => {
        const d = decByKey.get(r.country + '|' + r.doc_number) || {};
        return {
          country: r.country,
          invoice: r.doc_number,
          client: r.customer_name,
          category: r.receivable_category,
          currency: r.local_currency,
          balance: Number(r.balance_local),
          comment: d.comment || '',
          resolution: d.resolution || 'Not Classified',
          version: Number.isInteger(d.version) ? d.version : 0,
        };
      })
      .sort((a, b) => b.balance - a.balance);

    const totals = {};
    for (const r of records) {
      if (r.resolution === 'Churn') continue;
      totals[r.currency] = (totals[r.currency] || 0) + r.balance;
    }

    return Response.json({
      generatedAt: new Date().toISOString(),
      records,
      totals,
      openCount: records.filter((r) => r.resolution !== 'Churn').length,
    });
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 500 });
  }
}
