import { NextResponse } from 'next/server';
import { supabaseAdmin, supabase, isSupabaseConfigured } from '@/lib/db/supabase';

export const dynamic = 'force-dynamic';

interface FacetItem {
  label: string;
  query: string;
  count: number;
  kind: 'act' | 'section';
}

const ACT_PATTERNS: Array<{ label: string; query: string; re: RegExp }> = [
  { label: 'CPC', query: 'CPC', re: /\b(?:c\.?p\.?c\.?|code of civil procedure)\b/i },
  { label: 'Constitution of India', query: 'Constitution', re: /\bconstitution of india|\barticle\s+(?:14|19|21|32|136|142|226|227)\b/i },
  { label: 'Limitation Act', query: 'Limitation', re: /\blimitation\s+act\b|\bcondonation of delay\b/i },
  { label: 'Specific Relief Act', query: 'Specific Relief', re: /\bspecific\s+relief\b|\bspecific\s+performance\b/i },
  { label: 'Transfer of Property Act', query: 'Transfer of Property', re: /\btransfer of property\b|\bt\.?p\.?\s*act\b/i },
  { label: 'Indian Contract Act', query: 'Contract Act', re: /\bcontract\s+act\b/i },
  { label: 'Arbitration Act', query: 'Arbitration', re: /\barbitration(?:\s+and\s+conciliation)?\s+act\b|\barbitral\s+award\b/i },
  { label: 'Evidence Act / BSA', query: 'Evidence Act', re: /\bevidence\s+act\b|\bbharatiya\s+sakshya\b/i },
  { label: 'Registration Act', query: 'Registration Act', re: /\bregistration\s+act\b/i },
  { label: 'Rajasthan Tenancy Act', query: 'Tenancy', re: /\btenancy\s+act\b|\bkhatedari\b|\bkhatedar\b/i },
  { label: 'Rajasthan Land Revenue Act', query: 'Land Revenue', re: /\bland\s+revenue\b|\bjamabandi\b|\bkhasra\b|\bmutation\b/i },
  { label: 'Rent Control / Eviction', query: 'Eviction', re: /\brent\s+control\b|\beviction\b|\bbonafide\s+necessity\b|\btenant\b/i },
  { label: 'Motor Vehicles Act', query: 'Motor Vehicles', re: /\bmotor\s+vehicles?\s+act\b|\bmact\b/i },
  { label: 'SARFAESI Act', query: 'SARFAESI', re: /\bsarfaesi\b/i },
  { label: 'IBC (Insolvency)', query: 'IBC', re: /\binsolvency\s+and\s+bankruptcy\b|\bibc\b|\bnclt\b/i },
  { label: 'Land Acquisition Act', query: 'Land Acquisition', re: /\bland\s+acquisition\b/i },
  { label: 'Hindu Succession / Marriage', query: 'Hindu', re: /\bhindu\s+(?:marriage|succession|adoption)\s+act\b/i },
  { label: 'NI Act (138)', query: '138', re: /\bnegotiable\s+instruments?\s+act\b|\bsection\s+138\b/i },
  { label: 'Consumer Protection Act', query: 'Consumer Protection', re: /\bconsumer\s+protection\b/i },
  { label: 'Income Tax Act', query: 'Income Tax', re: /\bincome\s+tax\b/i },
  { label: 'Stamp Act', query: 'Stamp Act', re: /\bstamp\s+act\b/i },
  { label: 'Partition / Easements', query: 'Partition', re: /\bpartition\s+suit\b|\beasement(?:s)?\s+act\b/i }
];

const SECTION_PATTERNS: Array<{ label: string; query: string; re: RegExp }> = [
  { label: 'Order 7 Rule 11', query: 'Order 7 Rule 11', re: /\border\s+(?:vii|7)\s+rule\s+11\b/i },
  { label: 'Order 39 Rule 1 & 2', query: 'Order 39', re: /\border\s+(?:xxxix|39)\s+rule\s+[12]/i },
  { label: 'Order 6 Rule 17', query: 'Order 6 Rule 17', re: /\border\s+(?:vi|6)\s+rule\s+17\b/i },
  { label: 'Order 9 Rule 13', query: 'Order 9 Rule 13', re: /\border\s+(?:ix|9)\s+rule\s+13\b/i },
  { label: 'Order 22 Rule 3/4', query: 'Order 22', re: /\border\s+(?:xxii|22)\s+rule\s+[349]\b/i },
  { label: 'Order 41 Rule 27', query: 'Order 41', re: /\border\s+(?:xli|41)\s+rule\s+\d+/i },
  { label: 'Order 21 (Execution)', query: 'Order 21', re: /\border\s+(?:xxi|21)\s+rule\s+\d+/i },
  { label: 'Section 100 CPC', query: 'Section 100', re: /\bsection\s+100\s+(?:of\s+(?:the\s+)?)?c\.?p\.?c\b|\bsecond\s+appeal\b/i },
  { label: 'Section 96 CPC', query: 'Section 96', re: /\bsection\s+96\b|\bfirst\s+appeal\b/i },
  { label: 'Section 115 CPC', query: 'Section 115', re: /\bsection\s+115\b|\brevision\s+petition\b/i },
  { label: 'Section 151 CPC', query: 'Section 151', re: /\bsection\s+151\b/i },
  { label: 'Section 11 (Res Judicata)', query: 'res judicata', re: /\bres\s+judicata\b|\bsection\s+11\s+c\.?p\.?c\b/i },
  { label: 'Section 5 Limitation', query: 'Section 5', re: /\bsection\s+5\s+(?:of\s+(?:the\s+)?)?limitation\b/i },
  { label: 'Article 226', query: 'Article 226', re: /\barticle\s+226\b/i },
  { label: 'Article 227', query: 'Article 227', re: /\barticle\s+227\b/i },
  { label: 'Article 136', query: 'Article 136', re: /\barticle\s+136\b/i },
  { label: 'Section 34 Arbitration', query: 'Section 34', re: /\bsection\s+34\s+(?:of\s+(?:the\s+)?)?(?:the\s+)?arbitration|\bsection\s+34\b/i },
  { label: 'Section 11 Arbitration', query: 'Section 11', re: /\bsection\s+11\s+(?:of\s+(?:the\s+)?)?(?:the\s+)?arbitration/i }
];

const cache = new Map<string, { ts: number; data: any }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const scope = searchParams.get('scope') === 'all' ? 'all' : 'published';
  const refresh = searchParams.get('refresh') === '1';

  const cached = cache.get(scope);
  if (!refresh && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return NextResponse.json({ ...cached.data, cached: true });
  }

  const sbClient = supabaseAdmin || supabase;
  if (!isSupabaseConfigured || !sbClient) {
    return NextResponse.json({ totalDocs: 0, acts: [], sections: [], caseTypes: [] });
  }

  try {
    let q = sbClient
      .from('legal_documents')
      .select('id, title, case_number, summary, statutes, legal_subject, court_level, bench, judgment_date');

    if (scope === 'published') {
      q = q.eq('publication_status', 'published').eq('approval_status', 'approved');
    }

    const { data: docs, error } = await q.limit(2000);
    if (error || !Array.isArray(docs)) {
      return NextResponse.json({ error: error?.message || 'Failed to compute facets' }, { status: 500 });
    }

    const actCounts = new Map<string, number>();
    const sectionCounts = new Map<string, number>();
    const caseTypeCounts = new Map<string, number>();

    const CASE_TYPE_BUCKETS = [
      { label: 'SC Civil Appeal', query: 'CIVIL APPEAL', re: /\bcivil\s+appeal\b/i },
      { label: 'Civil Misc. Appeal', query: 'Miscellaneous Appeal', re: /\bcivil\s+misc(?:ellaneous)?\.?\s+appeal\b/i },
      { label: 'Civil Second Appeal', query: 'Second Appeal', re: /\bcivil\s+second\s+appeal\b/i },
      { label: 'Civil Revision', query: 'Revision Petition', re: /\bcivil\s+revision\b/i },
      { label: 'Civil First Appeal', query: 'First Appeal', re: /\bcivil\s+first\s+appeal\b/i },
      { label: 'Civil Writ Petition', query: 'Writ Petition', re: /\bcivil\s+writ\s+petition\b/i },
      { label: 'SLP (Civil)', query: 'SPECIAL LEAVE PETITION', re: /\bspecial\s+leave\s+petition\b|\bslp\b/i }
    ];

    for (const d of docs) {
      const statutesStr = Array.isArray(d.statutes) ? d.statutes.join(' ') : String(d.statutes || '');
      const hay = `${d.title || ''} ${d.case_number || ''} ${d.summary || ''} ${statutesStr} ${d.legal_subject || ''}`;

      for (const a of ACT_PATTERNS) {
        if (a.re.test(hay)) actCounts.set(a.label, (actCounts.get(a.label) || 0) + 1);
      }
      for (const s of SECTION_PATTERNS) {
        if (s.re.test(hay)) sectionCounts.set(s.label, (sectionCounts.get(s.label) || 0) + 1);
      }
      for (const ct of CASE_TYPE_BUCKETS) {
        if (ct.re.test(`${d.case_number || ''} ${d.title || ''}`)) {
          caseTypeCounts.set(ct.label, (caseTypeCounts.get(ct.label) || 0) + 1);
        }
      }
    }

    const acts: FacetItem[] = ACT_PATTERNS
      .map(a => ({ label: a.label, query: a.query, count: actCounts.get(a.label) || 0, kind: 'act' as const }))
      .filter(i => i.count > 0)
      .sort((a, b) => b.count - a.count);

    const sections: FacetItem[] = SECTION_PATTERNS
      .map(s => ({ label: s.label, query: s.query, count: sectionCounts.get(s.label) || 0, kind: 'section' as const }))
      .filter(i => i.count > 0)
      .sort((a, b) => b.count - a.count);

    const caseTypes = CASE_TYPE_BUCKETS
      .map(ct => ({ label: ct.label, query: ct.query, count: caseTypeCounts.get(ct.label) || 0 }))
      .filter(i => i.count > 0)
      .sort((a, b) => b.count - a.count);

    const payload = {
      scope,
      totalDocs: docs.length,
      acts,
      sections,
      caseTypes,
      updatedAt: new Date().toISOString()
    };

    cache.set(scope, { ts: Date.now(), data: payload });
    return NextResponse.json({ ...payload, cached: false });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Facet scan error' },
      { status: 500 }
    );
  }
}
