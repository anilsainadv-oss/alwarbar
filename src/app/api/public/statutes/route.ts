import { NextResponse } from 'next/server';
import { supabaseAdmin, supabase, isSupabaseConfigured } from '@/lib/db/supabase';

export const dynamic = 'force-dynamic';

const ROMAN_MAP: Record<string, number> = {
  I: 1, V: 5, X: 10, L: 50, C: 100
};

function romanToInt(str: string): number | null {
  const s = str.toUpperCase().trim();
  if (!/^[IVXLC]+$/.test(s)) return null;
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = ROMAN_MAP[s[i]];
    const next = ROMAN_MAP[s[i + 1]];
    if (!cur) return null;
    total += next && cur < next ? -cur : cur;
  }
  return total > 0 && total <= 100 ? total : null;
}

function normalizeNumToken(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d+[A-Za-z]*$/.test(trimmed)) return trimmed.toUpperCase();
  const r = romanToInt(trimmed);
  return r ? String(r) : trimmed.toUpperCase();
}

interface ParsedQuery {
  raw: string;
  orderNo: string | null;
  ruleNo: string | null;
  sectionToken: string | null;
  keywords: string[];
  actHint: string | null;
}

const ACT_HINTS: Array<{ regex: RegExp; codes: string[] }> = [
  { regex: /\bcpc\b|civil procedure/i, codes: ['CPC-1908'] },
  { regex: /\bcrpc\b/i, codes: ['CRPC-1973'] },
  { regex: /\bbnss\b/i, codes: ['BNSS-2023'] },
  { regex: /\bbns\b/i, codes: ['BNS-2023'] },
  { regex: /\bipc\b/i, codes: ['IPC-1860'] },
  { regex: /\bbsa\b/i, codes: ['BSA-2023'] },
  { regex: /\bevidence\b/i, codes: ['EVID-1872'] },
  { regex: /\blimitation\b/i, codes: ['LIM-1963'] },
  { regex: /\bsra\b|specific relief/i, codes: ['SRA-1963'] },
  { regex: /\bconstitution\b|\bcoi\b|\barticle\b|\bart\./i, codes: ['COI-1950'] },
  { regex: /\btenancy\b/i, codes: ['RAJ-TEN-1955'] },
  { regex: /\btransfer of property\b|\btpa\b/i, codes: ['TPA-1882'] },
  { regex: /\bcontract\b|\bica\b/i, codes: ['ICA-1872'] },
  { regex: /\bregistration\b/i, codes: ['REG-1908'] },
  { regex: /\barbitration\b/i, codes: ['ARB-1996'] },
  { regex: /\bni act\b|negotiable/i, codes: ['NI-1881'] },
  { regex: /\bstamp\b/i, codes: ['RAJ-STAMP-1998'] },
];

const STOP_WORDS = new Set([
  'the', 'of', 'and', 'in', 'to', 'for', 'a', 'an', 'on', 'by', 'with',
  'sec', 'section', 'sections', 'art', 'article', 'articles', 'rule', 'order', 'act', 's', 'o', 'r'
]);

function parseStatuteQuery(rawInput: string): ParsedQuery {
  const raw = rawInput.trim();
  let working = raw;
  let orderNo: string | null = null;
  let ruleNo: string | null = null;
  let sectionToken: string | null = null;
  let actHint: string | null = null;

  for (const h of ACT_HINTS) {
    if (h.regex.test(raw)) {
      actHint = h.codes[0];
      break;
    }
  }

  // Order + Rule (e.g., "Order 39 Rule 1", "Order XXXIX Rule 1", "O39R1", "O. 7 R. 11")
  const orMatch = working.match(/\b(?:order|o)\.?\s*([0-9]+|[IVXLC]+)\s*[,/-]?\s*(?:rule|r)\.?\s*([0-9]+[A-Za-z]?)\b/i)
    || working.match(/\bo([0-9]+)r([0-9]+[A-Za-z]?)\b/i);
  if (orMatch) {
    orderNo = normalizeNumToken(orMatch[1]);
    ruleNo = orMatch[2].toUpperCase();
    working = working.replace(orMatch[0], ' ');
  } else {
    // Order only (e.g., "Order 39", "O39")
    const oMatch = working.match(/\b(?:order|o)\.?\s*([0-9]+|[IVXLC]+)\b/i)
      || working.match(/\bo([0-9]+)\b/i);
    if (oMatch) {
      orderNo = normalizeNumToken(oMatch[1]);
      working = working.replace(oMatch[0], ' ');
    }
  }

  // Explicit Section / Article (e.g., "Section 115", "Sec. 30DD", "Art 226", "s. 138")
  if (!orderNo) {
    const sMatch = working.match(/\b(?:section|sec|article|art|s)\.?\s*([0-9]+[A-Za-z]*)\b/i);
    if (sMatch) {
      sectionToken = sMatch[1].toUpperCase();
      working = working.replace(sMatch[0], ' ');
    } else if (/^[0-9]+[A-Za-z]*$/.test(raw)) {
      sectionToken = raw.toUpperCase();
      working = '';
    }
  }

  // Clean remaining keywords (strip punctuation that breaks PostgREST .or())
  const cleaned = working
    .replace(/[%_,()'"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const keywords = cleaned
    .split(' ')
    .map(w => w.trim())
    .filter(w => w.length >= 2 && !STOP_WORDS.has(w.toLowerCase()))
    // Skip duplicate act abbreviation when we already inferred actHint and have other tokens
    .slice(0, 4);

  return { raw, orderNo, ruleNo, sectionToken, keywords, actHint };
}

function sanitize(term: string): string {
  return term.replace(/[%_,()'"\\]/g, ' ').trim();
}

interface ScoreableSection {
  section_no: string;
  order_no?: string | null;
  rule_no?: string | null;
  heading?: string | null;
  text_en?: string | null;
  text_hi?: string | null;
  sort_key?: string | null;
  act_code?: string;
}

function scoreSection(s: ScoreableSection, parsed: ParsedQuery): number {
  let score = 0;
  const secNo = (s.section_no || '').toUpperCase();
  const rawUpper = parsed.raw.toUpperCase();
  const heading = (s.heading || '').toLowerCase();
  const textEn = (s.text_en || '').toLowerCase();
  const textHi = (s.text_hi || '').toLowerCase();

  if (parsed.orderNo && parsed.ruleNo) {
    if (s.order_no === parsed.orderNo && (s.rule_no || '').toUpperCase() === parsed.ruleNo) score += 200;
    else if (s.order_no === parsed.orderNo) score += 60;
  } else if (parsed.orderNo) {
    if (s.order_no === parsed.orderNo) score += 120;
  }

  if (parsed.sectionToken) {
    if (secNo === parsed.sectionToken) score += 200;
    else if (secNo.startsWith(parsed.sectionToken)) score += 90;
    else if (secNo.includes(parsed.sectionToken)) score += 40;
  }

  if (parsed.actHint && s.act_code === parsed.actHint) {
    score += 35;
  }

  const rawLower = parsed.raw.toLowerCase();
  if (rawLower.length >= 3 && heading.includes(rawLower)) {
    score += 80;
  } else if (rawLower.length >= 3 && (textEn.includes(rawLower) || textHi.includes(rawLower))) {
    score += 25;
  }

  for (const kw of parsed.keywords) {
    const kl = kw.toLowerCase();
    if (secNo === kw.toUpperCase() || secNo === rawUpper) score += 100;
    if (heading.includes(kl)) score += 30;
    if (textEn.includes(kl)) score += 8;
    if (textHi.includes(kl)) score += 12;
  }

  return score;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const actCode = (searchParams.get('act') || '').trim();
  const q = (searchParams.get('q') || '').trim();
  const jurisdiction = (searchParams.get('jurisdiction') || 'all').trim().toLowerCase();
  const unitType = (searchParams.get('unit_type') || 'all').trim().toLowerCase();

  const sbClient = supabaseAdmin || supabase;
  if (!isSupabaseConfigured || !sbClient) {
    return NextResponse.json({ acts: [], sections: [], results: [] });
  }

  try {
    // Mode 1: List all verified Bare Acts (when neither act nor q is supplied)
    if (!actCode && !q) {
      let actsQ = sbClient
        .from('legal_acts')
        .select('id, act_code, title_en, short_title, jurisdiction, category, enactment_year, verified, metadata')
        .eq('verified', true)
        .order('jurisdiction', { ascending: false })
        .order('title_en', { ascending: true });

      if (jurisdiction === 'rajasthan' || jurisdiction === 'central') {
        actsQ = actsQ.eq('jurisdiction', jurisdiction);
      }

      const { data: acts, error } = await actsQ;
      if (error) {
        return NextResponse.json({ error: error.message, acts: [] }, { status: 500 });
      }
      return NextResponse.json({ acts: acts || [] });
    }

    // Mode 3: Global Cross-Act Section Search (when q is supplied without act)
    if (!actCode && q) {
      const parsed = parseStatuteQuery(q);

      // Load verified acts lookup map for joining metadata & optional jurisdiction filter
      const { data: allActs } = await sbClient
        .from('legal_acts')
        .select('id, act_code, title_en, short_title, jurisdiction, category, enactment_year')
        .eq('verified', true);

      const actList = (allActs || []).filter(a =>
        jurisdiction === 'all' || a.jurisdiction === jurisdiction
      );
      const actMap = new Map(actList.map(a => [a.id, a]));
      const actIds = actList.map(a => a.id);

      if (actIds.length === 0) {
        return NextResponse.json({ results: [], total: 0, parsed });
      }

      let secQ = sbClient
        .from('legal_sections')
        .select('id, act_id, section_no, sort_key, unit_type, order_no, rule_no, heading, text_en, text_hi, status, source_page_no')
        .eq('verified', true)
        .in('act_id', actIds);

      if (parsed.orderNo && parsed.ruleNo) {
        secQ = secQ.eq('order_no', parsed.orderNo).ilike('rule_no', parsed.ruleNo);
      } else if (parsed.orderNo) {
        secQ = secQ.eq('order_no', parsed.orderNo);
      } else if (parsed.sectionToken) {
        const sTok = sanitize(parsed.sectionToken);
        secQ = secQ.or(`section_no.ilike.${sTok},section_no.ilike.${sTok}%,heading.ilike.%${sTok}%`);
      }

      // Remove act-hint words from strict AND filter when actHint matched
      const meaningfulKeywords = parsed.keywords.filter(kw => {
        if (!parsed.actHint) return true;
        return !['cpc', 'crpc', 'bnss', 'bns', 'ipc', 'bsa', 'coi', 'sra', 'tpa', 'ica'].includes(kw.toLowerCase());
      });

      if (meaningfulKeywords.length > 0) {
        for (const kw of meaningfulKeywords) {
          const esc = sanitize(kw);
          if (!esc) continue;
          secQ = secQ.or(`heading.ilike.%${esc}%,text_en.ilike.%${esc}%,text_hi.ilike.%${esc}%,section_no.ilike.%${esc}%`);
        }
      } else if (!parsed.orderNo && !parsed.sectionToken) {
        const esc = sanitize(q);
        if (esc) {
          secQ = secQ.or(`heading.ilike.%${esc}%,text_en.ilike.%${esc}%,text_hi.ilike.%${esc}%,section_no.ilike.%${esc}%`);
        }
      }

      const { data: rows, error: secErr } = await secQ.limit(120);
      if (secErr) {
        return NextResponse.json({ error: secErr.message, results: [] }, { status: 500 });
      }

      const enriched = (rows || [])
        .map(r => {
          const act = actMap.get(r.act_id);
          if (!act) return null;
          return {
            ...r,
            act_code: act.act_code,
            act_title: act.title_en,
            act_short_title: act.short_title,
            jurisdiction: act.jurisdiction,
            category: act.category,
            enactment_year: act.enactment_year,
            _score: scoreSection({ ...r, act_code: act.act_code }, parsed)
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => b._score - a._score || (a.sort_key || '').localeCompare(b.sort_key || ''))
        .slice(0, 60)
        .map(({ _score, ...rest }) => rest);

      return NextResponse.json({
        results: enriched,
        total: enriched.length,
        parsed: {
          orderNo: parsed.orderNo,
          ruleNo: parsed.ruleNo,
          sectionToken: parsed.sectionToken,
          actHint: parsed.actHint,
          keywords: meaningfulKeywords
        }
      });
    }

    // Mode 2: Fetch one Act's metadata + sections (filtered optionally by q and unit_type)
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

    if (unitType === 'section' || unitType === 'order_rule') {
      secQ = secQ.eq('unit_type', unitType);
    }

    let parsed: ParsedQuery | null = null;
    if (q) {
      parsed = parseStatuteQuery(q);
      if (parsed.orderNo && parsed.ruleNo) {
        secQ = secQ.eq('order_no', parsed.orderNo).ilike('rule_no', parsed.ruleNo);
      } else if (parsed.orderNo) {
        secQ = secQ.eq('order_no', parsed.orderNo);
      } else if (parsed.sectionToken) {
        const sTok = sanitize(parsed.sectionToken);
        secQ = secQ.or(`section_no.ilike.${sTok},section_no.ilike.${sTok}%,heading.ilike.%${sTok}%`);
      }

      if (parsed.keywords.length > 0) {
        for (const kw of parsed.keywords) {
          const esc = sanitize(kw);
          if (!esc) continue;
          secQ = secQ.or(`section_no.ilike.%${esc}%,heading.ilike.%${esc}%,text_en.ilike.%${esc}%,text_hi.ilike.%${esc}%`);
        }
      } else if (!parsed.orderNo && !parsed.sectionToken) {
        const esc = sanitize(q);
        if (esc) {
          secQ = secQ.or(`section_no.ilike.%${esc}%,heading.ilike.%${esc}%,text_en.ilike.%${esc}%,text_hi.ilike.%${esc}%`);
        }
      }
    }

    const { data: sections, error: secErr } = await secQ.limit(1000);
    if (secErr) {
      return NextResponse.json({ error: secErr.message, act, sections: [] }, { status: 500 });
    }

    let finalSections = sections || [];
    if (parsed) {
      finalSections = [...finalSections].sort(
        (a, b) => scoreSection({ ...b, act_code: act.act_code }, parsed!) - scoreSection({ ...a, act_code: act.act_code }, parsed!) || (a.sort_key || '').localeCompare(b.sort_key || '')
      );
    }

    return NextResponse.json({ act, sections: finalSections });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Statutes fetch error' },
      { status: 500 }
    );
  }
}
