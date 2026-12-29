import { NextResponse } from 'next/server';
import { supabaseAdmin, supabase, isSupabaseConfigured } from '@/lib/db/supabase';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const actCode = (searchParams.get('act') || '').trim();
  const q = (searchParams.get('q') || '').trim();

  const sbClient = supabaseAdmin || supabase;
  if (!isSupabaseConfigured || !sbClient) {
    return NextResponse.json({ acts: [], sections: [] });
  }

  try {
    // Mode 1: List all verified Bare Acts
    if (!actCode) {
      const { data: acts, error } = await sbClient
        .from('legal_acts')
        .select('id, act_code, title_en, short_title, jurisdiction, category, enactment_year, verified, metadata')
        .eq('verified', true)
        .order('jurisdiction', { ascending: false })
        .order('title_en', { ascending: true });

      if (error) {
        return NextResponse.json({ error: error.message, acts: [] }, { status: 500 });
      }
      return NextResponse.json({ acts: acts || [] });
    }

    // Mode 2: Fetch one Act's metadata + sections (filtered optionally by q)
    const { data: act, error: actErr } = await sbClient
      .from('legal_acts')
      .select('id, act_code, title_en, short_title, jurisdiction, category, enactment_year, source_name, verified, metadata')
      .ilike('act_code', actCode)
      .eq('verified', true)
      .single();

    if (actErr || !act) {
      return NextResponse.json({ error: 'Act not found or not verified', act: null, sections: [] }, { status: 404 });
    }

    let secQ = sbClient
      .from('legal_sections')
      .select('id, section_no, sort_key, unit_type, order_no, rule_no, heading, text_en, text_hi, status, source_page_no')
      .eq('act_id', act.id)
      .eq('verified', true)
      .order('sort_key', { ascending: true });

    if (q) {
      const esc = q.replace(/[%_,()]/g, ' ').trim();
      if (esc) {
        secQ = secQ.or(`section_no.ilike.%${esc}%,heading.ilike.%${esc}%,text_en.ilike.%${esc}%`);
      }
    }

    const { data: sections, error: secErr } = await secQ.limit(1000);
    if (secErr) {
      return NextResponse.json({ error: secErr.message, act, sections: [] }, { status: 500 });
    }

    return NextResponse.json({ act, sections: sections || [] });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Statutes fetch error' },
      { status: 500 }
    );
  }
}
