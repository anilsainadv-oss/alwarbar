import { NextResponse } from 'next/server';
import { localDb } from '@/lib/db';
import { supabaseAdmin, supabase, isSupabaseConfigured } from '@/lib/db/supabase';
import { parseKanoonQuery, buildSnippet } from '@/lib/search/kanoon-query-parser';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawQ = (searchParams.get('q') || '').trim();
  const typeFilter = (searchParams.get('type') || 'all').toLowerCase();
  const uiCourt = searchParams.get('court') || 'ALL';
  const uiBench = searchParams.get('bench') || 'ALL';
  const uiYear = searchParams.get('year') || 'ALL';
  const uiFromDate = searchParams.get('fromdate') || '';
  const uiToDate = searchParams.get('todate') || '';
  const uiJudge = (searchParams.get('judge') || '').trim().toLowerCase();
  const sort = searchParams.get('sort') || 'relevance';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(50, Math.max(5, parseInt(searchParams.get('limit') || '20', 10) || 20));
  const offset = (page - 1) * limit;

  const parsed = parseKanoonQuery(rawQ);
  const effectiveCourt = uiCourt !== 'ALL' ? uiCourt : parsed.courtFilter || 'ALL';
  const effectiveBench = uiBench !== 'ALL' ? uiBench : parsed.benchFilter || 'ALL';
  const effectiveYear = uiYear !== 'ALL' ? uiYear : parsed.yearFilter || 'ALL';
  const effectiveFrom = /^\d{4}-\d{2}-\d{2}$/.test(uiFromDate) ? uiFromDate : parsed.fromDate || '';
  const effectiveTo = /^\d{4}-\d{2}-\d{2}$/.test(uiToDate) ? uiToDate : parsed.toDate || '';
  const effectiveJudge = uiJudge || parsed.authorFilter || '';

  const qLower = rawQ.toLowerCase();
  const matchTerms = [...parsed.phrases, ...parsed.mustTerms, ...parsed.orTerms].filter(t => t.length >= 2);
  const snippetTerms = matchTerms.length > 0 ? matchTerms : rawQ ? [rawQ] : [];

  // ---------------------------------------------------------------------------
  // 1. JUDGMENTS (Live Supabase published + approved repository)
  // ---------------------------------------------------------------------------
  let judgments: Array<Record<string, any>> = [];
  let totalJudgments = 0;
  let facets = {
    courts: { 'Supreme Court': 0, 'High Court': 0 } as Record<string, number>,
    benches: { Jaipur: 0, Jodhpur: 0 } as Record<string, number>,
    years: {} as Record<string, number>
  };

  const sbClient = supabaseAdmin || supabase;
  if ((typeFilter === 'all' || typeFilter === 'judgments') && isSupabaseConfigured && sbClient) {
    try {
      const COLS =
        'id, title, citation, case_number, court_name, court_level, bench, judgment_date, legal_subject, statutes, judge_names, summary, r2_storage_key, approval_status, publication_status';

      let jQuery = sbClient
        .from('legal_documents')
        .select(COLS, { count: 'exact' })
        .eq('publication_status', 'published')
        .eq('approval_status', 'approved');

      if (effectiveCourt !== 'ALL') jQuery = jQuery.eq('court_level', effectiveCourt);
      if (effectiveBench !== 'ALL') jQuery = jQuery.eq('bench', effectiveBench);
      if (effectiveYear !== 'ALL' && /^\d{4}$/.test(effectiveYear)) {
        jQuery = jQuery.gte('judgment_date', `${effectiveYear}-01-01`).lte('judgment_date', `${effectiveYear}-12-31`);
      }
      if (effectiveFrom) {
        jQuery = jQuery.gte('judgment_date', effectiveFrom);
      }
      if (effectiveTo) {
        jQuery = jQuery.lte('judgment_date', effectiveTo);
      }

      if (effectiveJudge) {
        const jClean = effectiveJudge.replace(/[%_,()]/g, ' ').trim();
        if (jClean) {
          jQuery = jQuery.or(`title.ilike.%${jClean}%,full_text.ilike.%${jClean}%`);
        }
      }

      // Apply exact phrases & must terms across indexed metadata columns
      const requiredTerms = [...parsed.phrases, ...parsed.mustTerms];
      if (parsed.isCitation && parsed.citationNorm) {
        const cEsc = parsed.citationNorm.replace(/[%_,()]/g, ' ').trim();
        jQuery = jQuery.or(`citation.ilike.%${cEsc}%,case_number.ilike.%${cEsc}%,title.ilike.%${cEsc}%`);
      } else if (requiredTerms.length > 0) {
        for (const t of requiredTerms.slice(0, 4)) {
          const esc = t.replace(/[%_,()]/g, ' ').trim();
          if (!esc) continue;
          jQuery = jQuery.or(
            `title.ilike.%${esc}%,citation.ilike.%${esc}%,case_number.ilike.%${esc}%,summary.ilike.%${esc}%,full_text.ilike.%${esc}%`
          );
        }
      } else if (parsed.orTerms.length > 0) {
        const orClauses = parsed.orTerms
          .slice(0, 5)
          .map(t => {
            const esc = t.replace(/[%_,()]/g, ' ').trim();
            return esc ? `title.ilike.%${esc}%,summary.ilike.%${esc}%,citation.ilike.%${esc}%` : '';
          })
          .filter(Boolean)
          .join(',');
        if (orClauses) jQuery = jQuery.or(orClauses);
      }

      if (sort === 'oldest') {
        jQuery = jQuery.order('judgment_date', { ascending: true, nullsFirst: false });
      } else if (sort === 'citation') {
        jQuery = jQuery.order('citation', { ascending: true });
      } else {
        jQuery = jQuery.order('judgment_date', { ascending: false, nullsFirst: false });
      }

      const [jRes, scCountRes, hcCountRes, jaiCountRes, jodhCountRes, y2026Res, y2025Res] = await Promise.all([
        jQuery.range(offset, offset + limit - 1),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('publication_status', 'published').eq('approval_status', 'approved').eq('court_level', 'Supreme Court'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('publication_status', 'published').eq('approval_status', 'approved').eq('court_level', 'High Court'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('publication_status', 'published').eq('approval_status', 'approved').eq('bench', 'Jaipur'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('publication_status', 'published').eq('approval_status', 'approved').eq('bench', 'Jodhpur'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('publication_status', 'published').eq('approval_status', 'approved').gte('judgment_date', '2026-01-01').lte('judgment_date', '2026-12-31'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('publication_status', 'published').eq('approval_status', 'approved').gte('judgment_date', '2025-01-01').lte('judgment_date', '2025-12-31')
      ]);

      facets = {
        courts: {
          'Supreme Court': scCountRes.count ?? 0,
          'High Court': hcCountRes.count ?? 0
        },
        benches: {
          Jaipur: jaiCountRes.count ?? 0,
          Jodhpur: jodhCountRes.count ?? 0
        },
        years: {
          '2026': y2026Res.count ?? 0,
          '2025': y2025Res.count ?? 0
        }
      };

      if (!jRes.error && Array.isArray(jRes.data)) {
        let rows = jRes.data as Array<Record<string, any>>;
        // Exclude terms client-side on returned slice
        if (parsed.excludeTerms.length > 0) {
          rows = rows.filter(r => {
            const hay = `${r.title || ''} ${r.summary || ''} ${r.citation || ''}`.toLowerCase();
            return !parsed.excludeTerms.some(ex => hay.includes(ex));
          });
        }
        totalJudgments = jRes.count ?? rows.length;
        judgments = rows.map(r => ({
          id: r.id,
          title: r.title,
          citation: r.citation,
          case_number: r.case_number,
          court_name: r.court_name,
          court_level: r.court_level,
          bench: r.bench,
          judgment_date: r.judgment_date,
          legal_subject: r.legal_subject,
          statutes: r.statutes,
          judge_names: r.judge_names,
          snippet: buildSnippet(r.summary, snippetTerms, 280),
          has_pdf: Boolean(r.r2_storage_key)
        }));
      }
    } catch (err) {
      console.error('Public search judgment query error:', err);
    }
  }

  // ---------------------------------------------------------------------------
  // 2. STATUTE SECTIONS (if legal_sections table populated)
  // ---------------------------------------------------------------------------
  let statuteSections: Array<Record<string, any>> = [];
  if ((typeFilter === 'all' || typeFilter === 'laws') && isSupabaseConfigured && sbClient && rawQ) {
    try {
      const lookupQ = parsed.detectedSection || rawQ;
      const { data: secData } = await sbClient.rpc('lookup_statute_section', {
        p_act_code: null,
        p_query: lookupQ
      });
      if (Array.isArray(secData) && secData.length > 0) {
        statuteSections = secData.slice(0, 10);
      }
    } catch {
      // Table/RPC optional until statute acts are ingested
    }
  }

  // ---------------------------------------------------------------------------
  // 3. LAWS, WELFARE, ADVOCATES, FORMS (Local Repository)
  // ---------------------------------------------------------------------------
  const matchLocal = (hay: string) => {
    if (!qLower) return true;
    const h = hay.toLowerCase();
    if (parsed.excludeTerms.some(ex => h.includes(ex))) return false;
    const req = [...parsed.phrases, ...parsed.mustTerms];
    if (req.length > 0) return req.every(t => h.includes(t.toLowerCase()));
    return h.includes(qLower);
  };

  const defaultLimit = rawQ ? 15 : 8;
  const laws =
    typeFilter === 'all' || typeFilter === 'laws'
      ? localDb
          .getLegalUpdates()
          .filter(l => matchLocal(`${l.title_en} ${l.title_hi} ${l.act_or_case_name} ${l.summary_en}`))
          .slice(0, defaultLimit)
      : [];

  const welfare =
    typeFilter === 'all' || typeFilter === 'welfare'
      ? localDb
          .getWelfareSchemes()
          .filter(w => matchLocal(`${w.title_en} ${w.title_hi} ${w.benefits_summary}`))
          .slice(0, defaultLimit)
      : [];

  const advocates =
    typeFilter === 'all' || typeFilter === 'advocates'
      ? localDb
          .getAdvocateProfiles()
          .filter(a =>
            matchLocal(
              `${a.user?.full_name || ''} ${a.bar_council_enrollment_no || ''} ${Array.isArray(a.practice_areas) ? a.practice_areas.join(' ') : ''}`
            )
          )
          .slice(0, defaultLimit)
      : [];

  const forms =
    typeFilter === 'all' || typeFilter === 'forms'
      ? localDb
          .getLegalForms()
          .filter(f => matchLocal(`${f.title_en} ${f.title_hi} ${f.category}`))
          .slice(0, defaultLimit)
      : [];

  return NextResponse.json({
    query: rawQ,
    parsed,
    facets,
    pagination: {
      page,
      limit,
      totalJudgments,
      totalPages: Math.max(1, Math.ceil(totalJudgments / limit))
    },
    judgments,
    statuteSections,
    laws,
    welfare,
    advocates,
    forms
  });
}
