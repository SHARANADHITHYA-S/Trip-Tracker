import { getActor, getDb } from '../../../../../server/runtime.ts';
import { exportCsv } from '../../../../../server/ops/reports.ts';
import { AppError } from '../../../../../server/errors.ts';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string; what: string }> }) {
  const { id, what } = await ctx.params;
  if (what !== 'expenses' && what !== 'settlements') return new Response('Not found', { status: 404 });
  try {
    const text = await exportCsv(await getDb(), await getActor(), id, what);
    return new Response('\uFEFF' + text, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="trip-${what}.csv"`, 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof AppError) return new Response(e.message, { status: e.code === 'NOT_FOUND' ? 404 : e.code === 'FORBIDDEN' ? 403 : 400 });
    return new Response('Something went wrong', { status: 500 });
  }
}
