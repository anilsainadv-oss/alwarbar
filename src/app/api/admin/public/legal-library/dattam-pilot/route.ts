import { NextResponse } from 'next/server';
import { getCurrentUser, assertPublicAdmin } from '@/lib/auth/guards';
import { runDattamHcrajPilot } from '@/lib/court-sync/dattam-hcraj-importer';
import { z } from 'zod';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const pilotRequestSchema = z.object({
  benches: z.array(z.enum(['Jaipur', 'Jodhpur'])).optional(),
  years: z.array(z.enum(['2025', '2026'])).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  dryRun: z.boolean().optional(),
  simulateInterruptAfter: z.number().int().min(1).max(20).optional(),
  persistCheckpointInDryRun: z.boolean().optional()
});

/**
 * POST /api/admin/public/legal-library/dattam-pilot
 * Controlled Rajasthan High Court (court=8_9) pilot batch importer from Dattam Labs S3.
 * Strictly capped at 10 judgments per run and restricted to Public Admin.
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    assertPublicAdmin(user);

    const body = await req.json().catch(() => ({}));
    const parse = pilotRequestSchema.safeParse(body);
    if (!parse.success) {
      return NextResponse.json(
        { error: parse.error.errors[0]?.message || 'Invalid pilot request parameters' },
        { status: 400 }
      );
    }

    const allowTestHooks = process.env.NODE_ENV !== 'production';
    const result = await runDattamHcrajPilot({
      benches: parse.data.benches,
      years: parse.data.years,
      limit: parse.data.limit ?? 10,
      dryRun: parse.data.dryRun === true,
      triggeredBy: user.email || user.id,
      ...(allowTestHooks && parse.data.simulateInterruptAfter
        ? { simulateInterruptAfter: parse.data.simulateInterruptAfter }
        : {}),
      ...(allowTestHooks && parse.data.persistCheckpointInDryRun
        ? { persistCheckpointInDryRun: true }
        : {})
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Dattam pilot import failed';
    const statusCode = message.includes('UNAUTHORIZED') ? 401 : message.includes('FORBIDDEN') ? 403 : 500;
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
