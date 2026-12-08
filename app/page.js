'use client';
import { useEffect, useState, useCallback } from 'react';

const money = (v, c) => {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency: c, maximumFractionDigits: 0 }).format(v || 0); }
  catch { return (c || '') + ' ' + Math.round(v || 0).toLocaleString(); }
};

export default function Page() {
  const [data, setData] = useState(null);
  const [edits, setEdits] = useState({});
  const [message, setMessage] = useState('Loading...');

  const load = useCallback(async () => {
    const res = await fetch('/api/dashboard', { cache: 'no-store' });
    const json = await res.json();
    if (!res.ok || json.error) { setMessage('Load error: ' + (json.error || res.statusText)); return; }
    setData(json);
    const seed = {};
    for (const r of json.records) {
      seed[r.invoice] = {
        comment: r.comment,
        resolution: r.resolution,
        version: r.version,
        initialComment: r.comment,
        initialResolution: r.resolution,
      };
    }
    setEdits(seed);
    setMessage('Loaded ' + json.records.length + ' open invoices.');
  }, []);

  useEffect(() => { load(); }, [load]);

  const setField = (invoice, field, value) =>
    setEdits((current) => ({ ...current, [invoice]: { ...current[invoice], [field]: value } }));

  const save = async (r) => {
    const e = edits[r.invoice] || {};
    const changes = {};
    if (e.comment !== e.initialComment) changes.comment = e.comment;
    if (e.resolution !== e.initialResolution) changes.resolution = e.resolution;
    if (!Object.keys(changes).length) { setMessage('No changes to save for ' + r.invoice + '.'); return; }

    setMessage('Saving ' + r.invoice + '...');
    const res = await fetch('/api/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        country: r.country,
        invoice: r.invoice,
        client: r.client,
        category: r.category,
        expectedVersion: e.version,
        changes,
      }),
    });
    const json = await res.json();
    if (res.status === 409) {
      setMessage('Conflict: ' + r.invoice + ' was changed by another user. Loading the latest decision.');
      await load();
      return;
    }
    if (!res.ok || json.error) { setMessage('Save failed: ' + (json.error || res.statusText)); return; }
    setMessage('Saved ' + r.invoice + '.');
    await load();
  };

  if (!data) return <main style={{ padding: 24 }}><p>{message}</p></main>;

  return (
    <main style={{ padding: 24, maxWidth: 1100, margin: '0 auto' }}>
      <h1 style={{ color: '#1f3a5f' }}>Receivables Management</h1>
      <p style={{ color: '#4a5663' }} data-testid="message" role="status">{message}</p>
      <section style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '16px 0' }} data-testid="totals">
        {Object.keys(data.totals).sort().map((cur) => (
          <div key={cur} data-testid={'total-' + cur}
               style={{ background: '#fff', border: '1px solid #d8e0ea', borderRadius: 8, padding: '12px 16px', minWidth: 180 }}>
            <div style={{ fontSize: 12, color: '#6b7785' }}>Active outstanding · {cur}</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{money(data.totals[cur], cur)}</div>
          </div>
        ))}
      </section>
      <table style={{ borderCollapse: 'collapse', width: '100%', background: '#fff', fontSize: 14 }}>
        <thead><tr style={{ background: '#1f3a5f', color: '#fff', textAlign: 'left' }}>
          <th style={{ padding: 8 }}>Client / Invoice</th><th style={{ padding: 8 }}>Country</th>
          <th style={{ padding: 8 }}>Balance</th><th style={{ padding: 8 }}>Comment</th>
          <th style={{ padding: 8 }}>Resolution</th><th style={{ padding: 8 }}>Status</th><th style={{ padding: 8 }}></th>
        </tr></thead>
        <tbody>{data.records.map((r) => {
          const e = edits[r.invoice] || { comment: '', resolution: 'Not Classified' };
          return <tr key={r.invoice} data-testid={'row-' + r.invoice} style={{ borderBottom: '1px solid #eef1f5' }}>
            <td style={{ padding: 8 }}><b>{r.client}</b><div style={{ color: '#6b7785', fontSize: 12 }}>{r.invoice}</div></td>
            <td style={{ padding: 8 }}>{r.country}</td>
            <td style={{ padding: 8, textAlign: 'right' }}>{money(r.balance, r.currency)}</td>
            <td style={{ padding: 8 }}><input data-testid={'comment-' + r.invoice} value={e.comment}
              onChange={(ev) => setField(r.invoice, 'comment', ev.target.value)} style={{ width: 180 }} /></td>
            <td style={{ padding: 8 }}><select data-testid={'resolution-' + r.invoice} value={e.resolution}
              onChange={(ev) => setField(r.invoice, 'resolution', ev.target.value)}>
              <option>Not Classified</option><option>Churn</option><option>Write-off</option>
            </select></td>
            <td style={{ padding: 8 }} data-testid={'status-' + r.invoice}>{r.resolution}</td>
            <td style={{ padding: 8 }}><button data-testid={'save-' + r.invoice} onClick={() => save(r)}>Save</button></td>
          </tr>;
        })}</tbody>
      </table>
    </main>
  );
}
