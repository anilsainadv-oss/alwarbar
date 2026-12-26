import { NextResponse } from 'next/server';
import { supabaseAdmin, supabase, isSupabaseConfigured } from '@/lib/db/supabase';

export const dynamic = 'force-dynamic';

const ROMAN_MAP: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };

function romanToInt(str: string): number {
  if (/^\d+$/.test(str)) return parseInt(str, 10);
  const s = str.toUpperCase();
  let total = 0;
  let prev = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    const val = ROMAN_MAP[s[i]] || 0;
    if (val < prev) total -= val;
    else total += val;
    prev = val;
  }
  return total;
}

/**
 * Normalizes human phrases like "Order XXXIX Rule 1 CPC" -> { actCode: 'CPC-1908', query: 'O39R1' }
 * or "Section 115 CPC" -> { actCode: 'CPC-1908', query: '115' }
 */
function normalizeStatuteQuery(raw: string, explicitAct?: string): { actCode: string | null; query: string } {
  const s = (raw || '').trim();
  const oMatch = s.match(/Order\s+([IVXLC\d]+)\s+Rule\s+(\d+[A-Z]?)/i);
  if (oMatch) {
    const oNum = romanToInt(oMatch[1]);
    return { actCode: explicitAct || 'CPC-1908', query: `O${oNum}R${oMatch[2].toUpperCase()}` };
  }
  const secMatch = s.match(/(?:Section|Sec\.?|S\.)\s*(\d+[A-Z]{0,3})/i);
  const qNum = secMatch ? secMatch[1].toUpperCase() : s;

  let actCode: string | null = explicitAct || null;
  if (!actCode) {
    if (/\bc\.?p\.?c\.?|civil procedure/i.test(s)) actCode = 'CPC-1908';
    else if (/\blimitation/i.test(s)) actCode = 'LIM-1963';
    else if (/\btenancy/i.test(s)) actCode = 'RAJ-TEN-1955';
    else if (/\bsurcharge/i.test(s)) actCode = 'RAJ-LRS-1960';
    else if (/\brest|rent control/i.test(s)) actCode = 'RAJ-RC-2001';
    else if (/\barbitration/i.test(s)) actCode = 'ARB-1996';
    else if (/\btransfer of property|\bt\.?p\.?\s*act/i.test(s)) actCode = 'TPA-1882';
    else if (/\bcontract/i.test(s)) actCode = 'ICA-1872';
    else if (/\bregistration/i.test(s)) actCode = 'REG-1908';
    else if (/\bsarfaesi/i.test(s)) actCode = 'SARFAESI-2002';
    else if (/\bni act|negotiable/i.test(s)) actCode = 'NI-1881';
    else if (/\bmotor vehicles/i.test(s)) actCode = 'MVA-1988';
    else if (/\bhindu marriage/i.test(s)) actCode = 'HMA-1955';
    else if (/\bhindu succession/i.test(s)) actCode = 'HSA-1956';
  }
  return { actCode, query: qNum };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawQ = (searchParams.get('q') || '').trim();
  const explicitAct = searchParams.get('act') || undefined;

  if (!rawQ) {
    return NextResponse.json({ error: 'Query q is required' }, { status: 400 });
  }

  const sbClient = supabaseAdmin || supabase;
  if (!isSupabaseConfigured || !sbClient) {
    return NextResponse.json({ results: [] });
  }

  const { actCode, query } = normalizeStatuteQuery(rawQ, explicitAct);
  const { data, error } = await sbClient.rpc('lookup_statute_section', {
    p_act_code: actCode,
    p_query: query
  });

  if (error) {
    return NextResponse.json({ error: error.message, results: [] }, { status: 500 });
  }

  return NextResponse.json({
    query: rawQ,
    normalized: { actCode, query },
    results: data || []
  });
}
