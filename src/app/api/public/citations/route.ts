import { NextResponse } from 'next/server';
import { supabaseAdmin, supabase, isSupabaseConfigured } from '@/lib/db/supabase';

export const dynamic = 'force-dynamic';

export type TreatmentType = 'followed' | 'distinguished' | 'overruled' | 'cited';

export interface CitationEdge {
  citation: string;
  treatment: TreatmentType;
  linkedDocId?: string;
  linkedTitle?: string;
}

const CITATION_REGEX =
  /\b(?:\d{4}\s+INSC\s+\d+|\(\d{4}\)\s*\d+\s*SCC\s+\d+|AIR\s+\d{4}\s+SC\s+\d+|\[\d{4}\]\s*\d+\s*S\.?C\.?R\.?\s*\d+|\d{4}\s+SCC\s+OnLine\s+[A-Za-z]+\s+\d+|RJHC\d{6,})\b/gi;

function detectTreatment(context: string): TreatmentType {
  const c = context.toLowerCase();
  if (/\b(overrul(?:ed|ing)|set\s+aside|no\s+longer\s+good\s+law|per\s+incuriam)\b/.test(c)) return 'overruled';
  if (/\b(distinguish(?:ed|able)|not\s+applicable|inapplicable)\b/.test(c)) return 'distinguished';
  if (/\b(relied\s+(?:up)?on|followed|reaffirm(?:ed|ing)|reiterat(?:ed|ing)|approved|applied)\b/.test(c)) return 'followed';
  return 'cited';
}

const citCache = new Map<string, { ts: number; data: any }>();
const TTL = 10 * 60 * 1000;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const docId = (searchParams.get('id') || '').trim();
  const citationHint = (searchParams.get('citation') || '').trim();

  if (!docId && !citationHint) {
    return NextResponse.json({ error: 'id or citation required' }, { status: 400 });
  }

  const cacheKey = `${docId}|${citationHint}`;
  const cached = citCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < TTL) {
    return NextResponse.json({ ...cached.data, cached: true });
  }

  const sbClient = supabaseAdmin || supabase;
  if (!isSupabaseConfigured || !sbClient) {
    return NextResponse.json({ cites: [], citedBy: [], citesCount: 0, citedByCount: 0 });
  }

  try {
    // 1. Load target doc full_text + citation
    let doc: { id: string; citation: string; full_text: string } | null = null;
    if (docId && !docId.startsWith('dyn-')) {
      const { data } = await sbClient
        .from('legal_documents')
        .select('id, citation, full_text')
        .eq('id', docId)
        .single();
      if (data) doc = data as any;
    }

    const selfCit = (doc?.citation || citationHint || '').trim();
    const selfNorm = selfCit.replace(/\s+/g, ' ').toLowerCase();
    const text = doc?.full_text || '';

    // 2. Extract citations mentioned inside this judgment + surrounding treatment
    const found = new Map<string, TreatmentType>();
    let match: RegExpExecArray | null;
    CITATION_REGEX.lastIndex = 0;
    while ((match = CITATION_REGEX.exec(text)) !== null) {
      const rawCit = match[0].replace(/\s+/g, ' ').trim();
      const key = rawCit.toLowerCase();
      if (key === selfNorm || selfNorm.includes(key)) continue;
      const ctxStart = Math.max(0, match.index - 140);
      const ctxEnd = Math.min(text.length, match.index + rawCit.length + 140);
      const tr = detectTreatment(text.slice(ctxStart, ctxEnd));
      const existing = found.get(rawCit);
      const rank: Record<TreatmentType, number> = { overruled: 3, distinguished: 2, followed: 1, cited: 0 };
      if (!existing || rank[tr] > rank[existing]) {
        found.set(rawCit, tr);
      }
      if (found.size >= 40) break;
    }

    // 3. Cross-link against our live DB (which cited docs already exist in our library!)
    const { data: allCits } = await sbClient
      .from('legal_documents')
      .select('id, title, citation')
      .eq('publication_status', 'published')
      .eq('approval_status', 'approved')
      .limit(2000);

    const citLookup = new Map<string, { id: string; title: string }>();
    for (const r of allCits || []) {
      const norm = String(r.citation || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (norm) citLookup.set(norm, { id: r.id, title: r.title });
    }

    const cites: CitationEdge[] = Array.from(found.entries()).map(([citation, treatment]) => {
      const hit = citLookup.get(citation.toLowerCase());
      return {
        citation,
        treatment,
        linkedDocId: hit?.id,
        linkedTitle: hit?.title
      };
    });

    // Sort: linked internal docs & non-'cited' treatments first
    cites.sort((a, b) => {
      const lA = a.linkedDocId ? 1 : 0;
      const lB = b.linkedDocId ? 1 : 0;
      if (lB !== lA) return lB - lA;
      const rank: Record<TreatmentType, number> = { overruled: 3, distinguished: 2, followed: 1, cited: 0 };
      return rank[b.treatment] - rank[a.treatment];
    });

    // 4. Reverse lookup: which other judgments in our DB cite THIS judgment?
    let citedBy: Array<{ id: string; title: string; citation: string; court_name: string; judgment_date: string }> = [];
    const inscMatch = selfCit.match(/\b\d{4}\s+INSC\s+\d+\b/i) || selfCit.match(/\bRJHC\d{6,}\b/i);
    if (inscMatch) {
      const needle = inscMatch[0];
      let revQ = sbClient
        .from('legal_documents')
        .select('id, title, citation, court_name, judgment_date')
        .eq('publication_status', 'published')
        .eq('approval_status', 'approved')
        .ilike('full_text', `%${needle}%`);
      if (doc?.id) revQ = revQ.neq('id', doc.id);
      const { data: revData } = await revQ.limit(20);
      citedBy = (revData || []) as any;
    }

    const payload = {
      cites,
      citedBy,
      citesCount: cites.length,
      citedByCount: citedBy.length
    };
    citCache.set(cacheKey, { ts: Date.now(), data: payload });
    return NextResponse.json({ ...payload, cached: false });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Citation graph error', cites: [], citedBy: [], citesCount: 0, citedByCount: 0 },
      { status: 500 }
    );
  }
}
