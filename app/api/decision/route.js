// POST   /api/decision -> save only changed fields with optimistic concurrency
// DELETE /api/decision -> remove a decision (test/reset helper)
import { serverClient } from '../../../lib/supabaseServer';

const RESOLUTIONS = ['Not Classified', 'Churn', 'Write-off'];

export async function POST(req) {
  try {
    const p = await req.json();
    if (!p?.country || !p?.invoice) {
      return Response.json({ error: 'Country and invoice are required.' }, { status: 400 });
    }
    if (!Number.isInteger(p.expectedVersion) || p.expectedVersion < 0) {
      return Response.json({ error: 'A valid expectedVersion is required.' }, { status: 400 });
    }

    const changes = p.changes;
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
      return Response.json({ error: 'Decision changes are required.' }, { status: 400 });
    }
    const updateComment = Object.prototype.hasOwnProperty.call(changes, 'comment');
    const updateResolution = Object.prototype.hasOwnProperty.call(changes, 'resolution');
    if (!updateComment && !updateResolution) {
      return Response.json({ error: 'No editable fields were supplied.' }, { status: 400 });
    }
    if (updateResolution && !RESOLUTIONS.includes(String(changes.resolution).trim())) {
      return Response.json({ error: 'Invalid resolution.' }, { status: 400 });
    }

const supa = serverClient();

const saveStarted = performance.now();

const { data, error } = await supa.rpc('save_decision', {
      p_country: p.country,
      p_invoice: p.invoice,
      p_client: p.client ?? '',
      p_category: p.category ?? null,
      p_comment: updateComment ? String(changes.comment ?? '') : null,
      p_update_comment: updateComment,
      p_resolution: updateResolution ? String(changes.resolution).trim() : null,
      p_update_resolution: updateResolution,
      p_expected_version: p.expectedVersion,
      p_updated_by: 'unknown', // No authenticated-user integration exists in this starter app.
    });
    const saveElapsedMs = performance.now() - saveStarted;

console.log(
  `[Decision Save] ${p.invoice} | RPC duration: ${saveElapsedMs.toFixed(2)}ms`
);

if (error) {
  if (error.code === '55P03') {
    return Response.json({
      error: 'Decision save exceeded the database lock-wait budget. Please retry.',
      lockTimeout: true,
      retryable: true,
    }, { status: 503 });
  }

  const status = error.code === '22023' ? 400 : 500;

  return Response.json({ error: error.message }, { status });
}
    if (data?.status === 'conflict') {
      return Response.json({
        error: 'This invoice changed after you opened it. The latest decision has been loaded.',
        conflict: true,
        currentVersion: data.version,
      }, { status: 409 });
    }
    if (data?.status !== 'saved') {
      return Response.json({ error: 'Unexpected save response.' }, { status: 500 });
    }
    return Response.json({ success: true, version: data.version });
  } catch (e) {
    if (e.code === '55P03') {
      return Response.json({
        error: 'Decision save exceeded the database lock-wait budget. Please retry.',
        lockTimeout: true,
        retryable: true,
      }, { status: 503 });
    }
  
    return Response.json({
      error: String(e.message || e)
    }, { status: 500 });
  }
}

export async function DELETE(req) {
  try {
    const { searchParams } = new URL(req.url);
    const country = searchParams.get('country');
    const invoice = searchParams.get('invoice');
    if (!country || !invoice) {
      return Response.json({ error: 'country and invoice required' }, { status: 400 });
    }
    const supa = serverClient();
    const { error } = await supa.from('decisions').delete()
      .eq('country', country).eq('invoice_number', invoice);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ success: true });
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 500 });
  }
}
