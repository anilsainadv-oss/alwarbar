'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Search,
  Loader2,
  X,
  ArrowLeft,
  Scale,
  CheckCircle2,
  Copy,
  Check,
  Sparkles,
  ExternalLink
} from 'lucide-react';

interface ActSummary {
  id: string;
  act_code: string;
  title_en: string;
  short_title: string;
  jurisdiction: string;
  category: string;
  enactment_year: number;
  metadata?: { parsed_sections?: number; parsed_order_rules?: number; pages?: number };
}

interface SectionRow {
  id: string;
  section_no: string;
  sort_key: string;
  unit_type: string;
  order_no?: string | null;
  rule_no?: string | null;
  heading: string;
  text_en: string;
  text_hi?: string | null;
  status: string;
  source_page_no?: number | null;
  // Present on global search results
  act_code?: string;
  act_title?: string;
  act_short_title?: string;
  jurisdiction?: string;
}

const QUICK_SEARCHES = [
  'Order 39 Rule 1',
  'Order 7 Rule 11',
  'Section 115 CPC',
  'Section 100 CPC',
  'Article 226',
  'Injunction',
  'Specific Performance',
  'Partition',
  'Limitation',
  'Bail'
];

const STOP_HIGHLIGHT = new Set([
  'the', 'of', 'and', 'in', 'to', 'for', 'on', 'by', 'with',
  'sec', 'section', 'art', 'article', 'rule', 'order', 'act'
]);

function highlightText(text: string, query: string): React.ReactNode {
  if (!text || !query.trim()) return text;
  const tokens = Array.from(
    new Set(
      query
        .replace(/[%_,()'"\\]/g, ' ')
        .split(/\s+/)
        .map(t => t.trim())
        .filter(t => t.length >= 2 && !STOP_HIGHLIGHT.has(t.toLowerCase()))
    )
  ).slice(0, 5);

  if (tokens.length === 0) return text;
  const escaped = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, i) =>
    regex.test(part) ? (
      <mark key={i} className="bg-amber-200 text-slate-950 px-0.5 rounded font-semibold">
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

function sectionBadge(s: SectionRow): string {
  return s.unit_type === 'order_rule' ? `Order ${s.order_no} Rule ${s.rule_no}` : `Sec. ${s.section_no}`;
}

function BareActsContent() {
  const [acts, setActs] = useState<ActSummary[]>([]);
  const [loadingActs, setLoadingActs] = useState(true);
  const [actFilter, setActFilter] = useState('');
  const [jurFilter, setJurFilter] = useState<'all' | 'rajasthan' | 'central'>('all');
  const [catFilter, setCatFilter] = useState<string>('all');

  // Global cross-act section search state
  const [globalResults, setGlobalResults] = useState<SectionRow[]>([]);
  const [loadingGlobal, setLoadingGlobal] = useState(false);
  const [globalSearched, setGlobalSearched] = useState(false);

  // Selected Act reader state
  const [selectedAct, setSelectedAct] = useState<ActSummary | null>(null);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [loadingSecs, setLoadingSecs] = useState(false);
  const [secSearch, setSecSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState<'all' | 'section' | 'order_rule'>('all');

  // Shared copy + Hindi translation state
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hindiMap, setHindiMap] = useState<Record<string, string>>({});
  const [showHindiMap, setShowHindiMap] = useState<Record<string, boolean>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);

  const toggleHindi = async (s: SectionRow) => {
    if (showHindiMap[s.id]) {
      setShowHindiMap(prev => ({ ...prev, [s.id]: false }));
      return;
    }
    const existing = hindiMap[s.id] || s.text_hi;
    if (existing) {
      setHindiMap(prev => ({ ...prev, [s.id]: existing }));
      setShowHindiMap(prev => ({ ...prev, [s.id]: true }));
      return;
    }
    setTranslatingId(s.id);
    try {
      const res = await fetch('/api/public/statutes/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section_id: s.id })
      });
      const d = await res.json();
      if (res.ok && d.text_hi) {
        setHindiMap(prev => ({ ...prev, [s.id]: d.text_hi }));
        setShowHindiMap(prev => ({ ...prev, [s.id]: true }));
      }
    } finally {
      setTranslatingId(null);
    }
  };

  useEffect(() => {
    setLoadingActs(true);
    fetch('/api/public/statutes')
      .then(r => (r.ok ? r.json() : { acts: [] }))
      .then(d => setActs(d.acts || []))
      .catch(() => setActs([]))
      .finally(() => setLoadingActs(false));
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    acts.forEach(a => {
      if (a.category) set.add(a.category);
    });
    return ['all', ...Array.from(set).sort()];
  }, [acts]);

  // Debounced Global Cross-Act Section Search
  useEffect(() => {
    if (selectedAct) return;
    const q = actFilter.trim();
    if (q.length < 2) {
      setGlobalResults([]);
      setGlobalSearched(false);
      setLoadingGlobal(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingGlobal(true);
      try {
        const params = new URLSearchParams({ q });
        if (jurFilter !== 'all') params.set('jurisdiction', jurFilter);
        const res = await fetch(`/api/public/statutes?${params.toString()}`);
        const d = await res.json();
        setGlobalResults(d.results || []);
        setGlobalSearched(true);
      } catch {
        setGlobalResults([]);
        setGlobalSearched(true);
      } finally {
        setLoadingGlobal(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [actFilter, jurFilter, selectedAct]);

  const openAct = async (act: ActSummary, query = '', uType: 'all' | 'section' | 'order_rule' = 'all') => {
    setSelectedAct(act);
    setSecSearch(query);
    setUnitFilter(uType);
    setLoadingSecs(true);
    try {
      const params = new URLSearchParams({ act: act.act_code });
      if (query.trim()) params.set('q', query.trim());
      if (uType !== 'all') params.set('unit_type', uType);
      const res = await fetch(`/api/public/statutes?${params.toString()}`);
      const d = await res.json();
      setSections(d.sections || []);
    } catch {
      setSections([]);
    } finally {
      setLoadingSecs(false);
    }
  };

  useEffect(() => {
    if (!selectedAct) return;
    const t = setTimeout(async () => {
      setLoadingSecs(true);
      try {
        const params = new URLSearchParams({ act: selectedAct.act_code });
        if (secSearch.trim()) params.set('q', secSearch.trim());
        if (unitFilter !== 'all') params.set('unit_type', unitFilter);
        const res = await fetch(`/api/public/statutes?${params.toString()}`);
        const d = await res.json();
        setSections(d.sections || []);
      } catch {
        setSections([]);
      } finally {
        setLoadingSecs(false);
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secSearch, unitFilter]);

  const filteredActs = acts.filter(a => {
    if (jurFilter !== 'all' && a.jurisdiction !== jurFilter) return false;
    if (catFilter !== 'all' && a.category !== catFilter) return false;
    if (!actFilter.trim()) return true;
    const q = actFilter.toLowerCase();
    return (
      a.title_en.toLowerCase().includes(q) ||
      a.act_code.toLowerCase().includes(q) ||
      (a.category || '').toLowerCase().includes(q)
    );
  });

  const copySection = (actTitle: string, s: SectionRow) => {
    navigator.clipboard.writeText(`${actTitle} — ${sectionBadge(s)}: ${s.heading}\n${s.text_en}`);
    setCopiedId(s.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const hasOrderRules = (selectedAct?.metadata?.parsed_order_rules || 0) > 0;

  return (
    <div className="container mx-auto px-4 py-8 max-w-6xl space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-br from-slate-900 via-legal-navy to-slate-800 text-white rounded-2xl p-6 sm:p-8 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-bold uppercase tracking-wider">
            <BookOpen className="w-4 h-4" />
            <span>Verified Bare Acts Library</span>
          </div>
          <h1 className="font-serif font-bold text-2xl sm:text-3xl">
            {selectedAct ? selectedAct.title_en : 'Civil & Revenue Bare Acts (Central & Rajasthan)'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            {selectedAct
              ? `${selectedAct.act_code} • ${sections.length} matching sections / rules`
              : `${acts.length} verified Bare Acts • Search across ALL Acts, Sections, Order-Rules & Hindi text`}
          </p>
        </div>

        {selectedAct ? (
          <button
            type="button"
            onClick={() => {
              setSelectedAct(null);
              setSecSearch('');
              setUnitFilter('all');
              setSections([]);
            }}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Bare Acts</span>
          </button>
        ) : (
          <Link
            href="/search"
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-amber-300 font-semibold text-xs inline-flex items-center gap-1.5 transition"
          >
            <Search className="w-4 h-4" />
            <span>Unified Search</span>
          </Link>
        )}
      </div>

      {/* VIEW 1: ALL ACTS INDEX + GLOBAL CROSS-ACT POWER SEARCH */}
      {!selectedAct && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-sm">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={actFilter}
                  onChange={e => setActFilter(e.target.value)}
                  placeholder="Search ANY Act, Section, Order-Rule or Keyword (e.g. Order 39 Rule 1, Sec 115 CPC, Article 226, injunction, कब्ज़ा)..."
                  className="w-full pl-9 pr-8 py-2.5 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {actFilter && (
                  <button
                    type="button"
                    onClick={() => setActFilter('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                    title="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'rajasthan', 'central'] as const).map(j => (
                  <button
                    key={j}
                    type="button"
                    onClick={() => setJurFilter(j)}
                    className={`px-3 py-2 rounded-lg text-xs font-bold capitalize border transition ${
                      jurFilter === j
                        ? 'bg-legal-navy text-white border-legal-navy'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {j === 'all' ? 'All' : j}
                  </button>
                ))}
                <select
                  value={catFilter}
                  onChange={e => setCatFilter(e.target.value)}
                  className="px-2.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 capitalize"
                >
                  {categories.map(c => (
                    <option key={c} value={c}>
                      {c === 'all' ? 'All Categories' : c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick Search Chips */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1 mr-1">
                <Sparkles className="w-3 h-3 text-amber-500" /> Quick Search:
              </span>
              {QUICK_SEARCHES.map(chip => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setActFilter(chip)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                    actFilter.toLowerCase() === chip.toLowerCase()
                      ? 'bg-indigo-900 text-amber-300 border-indigo-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          {/* GLOBAL CROSS-ACT SECTION RESULTS */}
          {actFilter.trim().length >= 2 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-serif font-bold text-base text-slate-900 flex items-center gap-2">
                  <Scale className="w-4 h-4 text-indigo-700" />
                  <span>Matching Sections Across All Bare Acts</span>
                  {!loadingGlobal && globalSearched && (
                    <span className="text-xs font-sans font-bold bg-indigo-100 text-indigo-900 px-2 py-0.5 rounded-full">
                      {globalResults.length} results
                    </span>
                  )}
                </h2>
              </div>

              {loadingGlobal ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-700" /> Searching all verified Bare Acts...
                </div>
              ) : globalResults.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                  Is query ke liye koi exact section match nahi mila — neeche matching Acts dekhein ya alag keyword try karein.
                </div>
              ) : (
                <div className="space-y-3">
                  {globalResults.map(s => {
                    const parentAct = acts.find(a => a.act_code === s.act_code);
                    return (
                      <article key={s.id} className="bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-4 shadow-sm space-y-2 transition">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-mono font-bold bg-indigo-900 text-amber-300 px-2 py-0.5 rounded">
                              {sectionBadge(s)}
                            </span>
                            <span className="text-[11px] font-bold bg-slate-100 text-slate-800 px-2 py-0.5 rounded">
                              {s.act_title || s.act_code}
                            </span>
                            {s.jurisdiction && (
                              <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                {s.jurisdiction}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => toggleHindi(s)}
                              disabled={translatingId === s.id}
                              className="text-[11px] font-bold px-2.5 py-0.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              {translatingId === s.id ? (
                                <><Loader2 className="w-3 h-3 animate-spin" /><span>अनुवाद...</span></>
                              ) : showHindiMap[s.id] ? (
                                <span>English</span>
                              ) : (
                                <span>हिंदी में पढ़ें</span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => copySection(s.act_title || s.act_code || '', s)}
                              className="text-[11px] font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1"
                            >
                              {copiedId === s.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copiedId === s.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            {parentAct && (
                              <button
                                type="button"
                                onClick={() => openAct(parentAct, s.unit_type === 'order_rule' ? `Order ${s.order_no} Rule ${s.rule_no}` : s.section_no)}
                                className="text-[11px] font-bold text-slate-700 hover:text-indigo-800 inline-flex items-center gap-1"
                              >
                                <span>Open Act</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        <h3 className="font-serif font-bold text-sm sm:text-base text-legal-navy">
                          {highlightText(s.heading, actFilter)}
                        </h3>

                        {showHindiMap[s.id] && (hindiMap[s.id] || s.text_hi) ? (
                          <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 space-y-1">
                            <p className="text-xs sm:text-sm text-slate-900 leading-relaxed whitespace-pre-wrap">
                              {highlightText(hindiMap[s.id] || s.text_hi || '', actFilter)}
                            </p>
                            <p className="text-[10px] text-amber-800 font-medium">
                              सहायक हिंदी अनुवाद (संदर्भ हेतु) — कोर्ट में उपयोग से पहले मूल अंग्रेज़ी पाठ से मिलान करें।
                            </p>
                          </div>
                        ) : (
                          s.text_en && (
                            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap line-clamp-5">
                              {highlightText(s.text_en, actFilter)}
                            </p>
                          )
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* MATCHING / ALL ACTS GRID */}
          <section className="space-y-3">
            {actFilter.trim().length >= 2 && (
              <h2 className="font-serif font-bold text-sm text-slate-700">
                Matching Bare Acts ({filteredActs.length})
              </h2>
            )}
            {loadingActs ? (
              <div className="py-16 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-700" /> Loading verified Bare Acts...
              </div>
            ) : filteredActs.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                Is naam ka koi Act card nahi mila — upar section matches dekhein.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredActs.map(act => {
                  const count = (act.metadata?.parsed_sections || 0) + (act.metadata?.parsed_order_rules || 0);
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => openAct(act)}
                      className="text-left bg-white border border-slate-200 hover:border-indigo-400 rounded-xl p-4 shadow-sm hover:shadow transition space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold bg-indigo-100 text-indigo-900 px-2 py-0.5 rounded">
                          {act.act_code}
                        </span>
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> {act.jurisdiction}
                        </span>
                      </div>
                      <h2 className="font-serif font-bold text-sm text-slate-900 leading-snug line-clamp-2">
                        {highlightText(act.title_en, actFilter)}
                      </h2>
                      <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
                        <span className="capitalize">{act.category} • {act.enactment_year}</span>
                        <span className="font-bold text-slate-700">{count} units →</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* VIEW 2: SELECTED ACT READER */}
      {selectedAct && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3 sticky top-2 z-10">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={secSearch}
                onChange={e => setSecSearch(e.target.value)}
                placeholder="Search inside this Act (e.g. Order 39 Rule 1, Sec 115, injunction, Hindi text)..."
                className="w-full pl-9 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {secSearch && (
                <button type="button" onClick={() => setSecSearch('')} className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {hasOrderRules && (
              <div className="flex items-center gap-1.5 shrink-0">
                {([
                  { id: 'all', label: 'All' },
                  { id: 'section', label: 'Sections' },
                  { id: 'order_rule', label: 'Orders & Rules' }
                ] as const).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setUnitFilter(tab.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                      unitFilter === tab.id
                        ? 'bg-legal-navy text-white border-legal-navy'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2.5 py-1.5 rounded-lg shrink-0">
              {sections.length} found
            </span>
          </div>

          {loadingSecs ? (
            <div className="py-16 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-700" /> Loading sections...
            </div>
          ) : sections.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <Scale className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No matching sections found</p>
            </div>
          ) : (
            <div className="space-y-3">
              {sections.map(s => (
                <article key={s.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-mono font-bold bg-indigo-900 text-amber-300 px-2 py-0.5 rounded">
                        {sectionBadge(s)}
                      </span>
                      {s.source_page_no && (
                        <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          Page {s.source_page_no}
                        </span>
                      )}
                      {s.status && s.status !== 'in_force' && (
                        <span className="text-[10px] font-bold uppercase bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded">
                          {s.status}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleHindi(s)}
                        disabled={translatingId === s.id}
                        className="text-[11px] font-bold px-2.5 py-0.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        {translatingId === s.id ? (
                          <><Loader2 className="w-3 h-3 animate-spin" /><span>अनुवाद...</span></>
                        ) : showHindiMap[s.id] ? (
                          <span>English</span>
                        ) : (
                          <span>हिंदी में पढ़ें</span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => copySection(selectedAct.title_en, s)}
                        className="text-[11px] font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1"
                      >
                        {copiedId === s.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === s.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <h3 className="font-serif font-bold text-sm sm:text-base text-legal-navy">
                    {highlightText(s.heading, secSearch)}
                  </h3>
                  {showHindiMap[s.id] && (hindiMap[s.id] || s.text_hi) ? (
                    <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 space-y-1">
                      <p className="text-xs sm:text-sm text-slate-900 leading-relaxed whitespace-pre-wrap">
                        {highlightText(hindiMap[s.id] || s.text_hi || '', secSearch)}
                      </p>
                      <p className="text-[10px] text-amber-800 font-medium">
                        सहायक हिंदी अनुवाद (संदर्भ हेतु) — कोर्ट में उपयोग से पहले मूल अंग्रेज़ी पाठ से मिलान करें।
                      </p>
                    </div>
                  ) : (
                    s.text_en && (
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {highlightText(s.text_en, secSearch)}
                      </p>
                    )
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function BareActsPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500">Loading Bare Acts Library...</div>}>
      <BareActsContent />
    </Suspense>
  );
}
