import { NextResponse } from 'next/server';
import { supabaseAdmin, supabase, isSupabaseConfigured } from '@/lib/db/supabase';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const sectionId = String(body?.section_id || '').trim();
    if (!sectionId) {
      return NextResponse.json({ error: 'section_id is required' }, { status: 400 });
    }

    const sbClient = supabaseAdmin || supabase;
    if (!isSupabaseConfigured || !sbClient) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    }

    const { data: sec, error: secErr } = await sbClient
      .from('legal_sections')
      .select('id, section_no, heading, text_en, text_hi')
      .eq('id', sectionId)
      .single();

    if (secErr || !sec) {
      return NextResponse.json({ error: 'Section not found' }, { status: 404 });
    }

    // Permanent DB cache hit (0ms, zero AI quota!)
    if (sec.text_hi && String(sec.text_hi).trim().length > 0) {
      return NextResponse.json({ success: true, text_hi: sec.text_hi, cached: true });
    }

    const apiKey = (process.env.AI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return NextResponse.json({ error: 'Gemini API key not configured' }, { status: 503 });
    }

    const srcText = `${sec.heading || ''}\n${sec.text_en || ''}`.trim().slice(0, 5000);
    const prompt = `Translate this Indian statutory Bare Act section into clear, faithful, easy-to-understand Hindi (सरल विधिक हिंदी). Preserve section numbers, sub-section numbers (1), (a), (i), and Act names accurately. Return ONLY the Hindi translation without preamble.\n\n${srcText}`;

    const models = ['gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-3.5-flash'];
    let translated = '';
    let lastStatus = 500;
    for (const m of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1 }
        }),
        signal: AbortSignal.timeout(25000)
      });
      lastStatus = res.status;
      if (res.ok) {
        const data = await res.json();
        translated = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
        if (translated) break;
      }
      if (res.status !== 503 && res.status !== 429) break;
    }

    if (!translated) {
      return NextResponse.json({ error: `Translation unavailable (HTTP ${lastStatus})` }, { status: 502 });
    }

    // Save permanently in Supabase so every future advocate gets instant 0ms Hindi
    if (supabaseAdmin) {
      await supabaseAdmin
        .from('legal_sections')
        .update({ text_hi: translated })
        .eq('id', sec.id);
    }

    return NextResponse.json({ success: true, text_hi: translated, cached: false });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Translation error' },
      { status: 500 }
    );
  }
}
