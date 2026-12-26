'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  Scale,
  BookOpen,
  FileText,
  Users,
  Shield,
  Loader2,
  X,
  Download,
  Copy,
  Check,
  Sparkles,
  Filter,
  HelpCircle,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

interface SearchResponse {
  query: string;
  parsed?: {
    phrases: string[];
    mustTerms: string[];
    orTerms: string[];
    excludeTerms: string[];
    courtFilter?: string;
    benchFilter?: string;
    yearFilter?: string;
    isCitation: boolean;
    detectedSection?: string;
  };
  facets?: {
    courts: Record<string, number>;
    benches: Record<string, number>;
    years: Record<string, number>;
  };
  pagination?: {
    page: number;
    limit: number;
    totalJudgments: number;
    totalPages: number;
  };
  judgments: Array<any>;
  statuteSections: Array<any>;
  laws: Array<any>;
  forms: Array<any>;
  welfare: Array<any>;
  advocates: Array<any>;
}

const QUICK_EXAMPLES = [
  { label: 'Order 39 Rule 1 & 2', q: 'Order 39 Rule 1' },
  { label: 'Order 7 Rule 11', q: 'Order 7 Rule 11' },
  { label: '"specific performance"', q: '"specific performance"' },
  { label: 'SC 2025 Injunction', q: 'court:sc year:2025 injunction' },
  { label: 'Jaipur Tenancy / Revenue', q: 'bench:jaipur revenue' },
  { label: 'Limitation Act Sec. 5', q: 'Limitation Act' }
];

function highlightText(text: string, terms: string[]) {
  const clean = (text || '').trim();
  const valid = Array.from(new Set(terms.map(t => t.trim()).filter(t => t.length >= 2)));
  if (!clean || valid.length === 0) return clean;
  const escaped = valid.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  return clean.split(regex).map((part, i) =>
    valid.some(t => t.toLowerCase() === part.toLowerCase()) ? (
      <mark key={i} className="bg-amber-200/90 text-slate-950 rounded px-0.5 font-medium">
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

function UnifiedSearchContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [inputQ, setInputQ] = useState(searchParams.get('q') || '');
  const [activeQ, setActiveQ] = useState(searchParams.get('q') || '');
  const [typeFilter, setTypeFilter] = useState(searchParams.get('type') || 'all');
  const [courtFilter, setCourtFilter] = useState(searchParams.get('court') || 'ALL');
  const [benchFilter, setBenchFilter] = useState(searchParams.get('bench') || 'ALL');
  const [yearFilter, setYearFilter] = useState(searchParams.get('year') || 'ALL');
  const [fromDate, setFromDate] = useState(searchParams.get('fromdate') || '');
  const [toDate, setToDate] = useState(searchParams.get('todate') || '');
  const [judgeFilter, setJudgeFilter] = useState(searchParams.get('judge') || '');
  const [sortBy, setSortBy] = useState(searchParams.get('sort') || 'newest');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showSyntax, setShowSyntax] = useState(false);
  const [libraryFacets, setLibraryFacets] = useState<{
    acts: Array<{ label: string; query: string; count: number }>;
    sections: Array<{ label: string; query: string; count: number }>;
  }>({ acts: [], sections: [] });

  useEffect(() => {
    fetch('/api/public/search/facets?scope=published')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (d) setLibraryFacets({ acts: d.acts || [], sections: d.sections || [] });
      })
      .catch(() => {});
  }, []);

  const runSearch = async (qVal: string, pageVal = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (qVal.trim()) params.set('q', qVal.trim());
      params.set('type', typeFilter);
      if (courtFilter !== 'ALL') params.set('court', courtFilter);
      if (benchFilter !== 'ALL') params.set('bench', benchFilter);
      if (yearFilter !== 'ALL') params.set('year', yearFilter);
      if (fromDate) params.set('fromdate', fromDate);
      if (toDate) params.set('todate', toDate);
      if (judgeFilter.trim()) params.set('judge', judgeFilter.trim());
      params.set('sort', sortBy);
      params.set('page', String(pageVal));
      params.set('limit', '20');

      const res = await fetch(`/api/public/search?${params.toString()}`);
      const json = (await res.json()) as SearchResponse;
      setData(json);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSearch(activeQ, page);
  }, [activeQ, typeFilter, courtFilter, benchFilter, yearFilter, fromDate, toDate, judgeFilter, sortBy, page]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveQ(inputQ);
    const params = new URLSearchParams();
    if (inputQ.trim()) params.set('q', inputQ.trim());
    router.replace(`/search${params.toString() ? `?${params.toString()}` : ''}`);
  };

  const applyQuick = (q: string) => {
    setInputQ(q);
    setPage(1);
    setActiveQ(q);
  };

  const copyCitation = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const hlTerms = [
    ...(data?.parsed?.phrases || []),
    ...(data?.parsed?.mustTerms || []),
    ...(data?.parsed?.orTerms || [])
  ];

  const totalOther =
    (data?.statuteSections?.length || 0) +
    (data?.laws?.length || 0) +
    (data?.forms?.length || 0) +
    (data?.welfare?.length || 0) +
    (data?.advocates?.length || 0);

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl space-y-6">
      {/* Unified Search Hero Bar */}
      <div className="bg-gradient-to-br from-slate-900 via-legal-navy to-slate-800 text-white rounded-2xl p-6 sm:p-8 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-serif font-bold text-2xl sm:text-3xl flex items-center gap-2.5">
              <Scale className="w-6 h-6 text-amber-400" />
              <span>Unified Legal Search Engine</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              Search Supreme Court & Rajasthan HC judgments, laws, sections, citations, forms & advocates — all in one box.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSyntax(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-amber-300 text-xs font-semibold transition"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Search Syntax</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
            <input
              type="text"
              value={inputQ}
              onChange={e => setInputQ(e.target.value)}
              placeholder='Search laws, court judgments, "exact phrase", 2025 INSC 1025, court:sc year:2025...'
              className="w-full pl-11 pr-10 py-3 rounded-xl bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-inner"
            />
            {inputQ && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setInputQ('');
                  setActiveQ('');
                  setPage(1);
                }}
                className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm shadow transition shrink-0"
          >
            Search
          </button>
        </form>

        {/* Quick Examples */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-300 font-semibold mr-1">Try:</span>
          {QUICK_EXAMPLES.map(ex => (
            <button
              key={ex.label}
              type="button"
              onClick={() => applyQuick(ex.q)}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-amber-500 hover:text-slate-950 border border-white/15 text-[11px] font-medium transition"
            >
              {ex.label}
            </button>
          ))}
        </div>

        {/* Syntax Cheat Sheet */}
        {showSyntax && (
          <div className="bg-slate-950/60 border border-white/15 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            <div><code className="text-amber-300 font-mono">&quot;exact phrase&quot;</code> — Exact sentence match</div>
            <div><code className="text-amber-300 font-mono">court:sc</code> / <code className="text-amber-300 font-mono">court:hc</code> — Filter court</div>
            <div><code className="text-amber-300 font-mono">bench:jaipur</code> / <code className="text-amber-300 font-mono">bench:jodhpur</code> — HC bench</div>
            <div><code className="text-amber-300 font-mono">year:2025</code> — Filter decision year</div>
            <div><code className="text-amber-300 font-mono">fromdate:2025-01-01</code> — Start date</div>
            <div><code className="text-amber-300 font-mono">todate:2025-12-31</code> — End date</div>
            <div><code className="text-amber-300 font-mono">judge:sharma</code> — Judge / author</div>
            <div><code className="text-amber-300 font-mono">injunction OR stay</code> — Match either word</div>
            <div><code className="text-amber-300 font-mono">appeal -criminal</code> — Exclude word</div>
          </div>
        )}
      </div>

      {/* Main Grid: Facet Sidebar + Results */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left Facet Sidebar */}
        <aside className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
            <h2 className="font-bold text-xs uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-legal-navy" />
              <span>Filter Results</span>
            </h2>

            {/* Type */}
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Category</div>
              {[
                { key: 'all', label: 'All Sources' },
                { key: 'judgments', label: `Court Judgments (${data?.pagination?.totalJudgments ?? 0})` },
                { key: 'laws', label: 'Laws & Sections' },
                { key: 'forms', label: 'Legal Forms' },
                { key: 'welfare', label: 'Welfare Schemes' },
                { key: 'advocates', label: 'Advocates' }
              ].map(t => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setTypeFilter(t.key);
                    setPage(1);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    typeFilter === t.key
                      ? 'bg-legal-navy text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Courts */}
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Court</div>
              {[
                { key: 'ALL', label: 'All Courts' },
                { key: 'Supreme Court', label: `Supreme Court (${data?.facets?.courts?.['Supreme Court'] ?? 0})` },
                { key: 'High Court', label: `Rajasthan HC (${data?.facets?.courts?.['High Court'] ?? 0})` }
              ].map(c => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => {
                    setCourtFilter(c.key);
                    setPage(1);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    courtFilter === c.key ? 'bg-amber-100 text-amber-950 font-bold' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {/* Bench */}
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <div className="text-[11px] font-bold text-slate-500 uppercase">HC Bench</div>
              {[
                { key: 'ALL', label: 'All Benches' },
                { key: 'Jaipur', label: `Jaipur (${data?.facets?.benches?.Jaipur ?? 0})` },
                { key: 'Jodhpur', label: `Jodhpur (${data?.facets?.benches?.Jodhpur ?? 0})` }
              ].map(b => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => {
                    setBenchFilter(b.key);
                    setPage(1);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    benchFilter === b.key ? 'bg-amber-100 text-amber-950 font-bold' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            {/* Year */}
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Year</div>
              {[
                { key: 'ALL', label: 'All Years' },
                { key: '2026', label: `2026 (${data?.facets?.years?.['2026'] ?? 0})` },
                { key: '2025', label: `2025 (${data?.facets?.years?.['2025'] ?? 0})` }
              ].map(y => (
                <button
                  key={y.key}
                  type="button"
                  onClick={() => {
                    setYearFilter(y.key);
                    setPage(1);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    yearFilter === y.key ? 'bg-amber-100 text-amber-950 font-bold' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {y.label}
                </button>
              ))}
            </div>

            {/* Date Range & Judge Filters */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Date Range</div>
              <div className="grid grid-cols-1 gap-1.5">
                <input
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={e => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                <input
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={e => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
              <div className="text-[11px] font-bold text-slate-500 uppercase pt-1">Judge / Author</div>
              <input
                type="text"
                value={judgeFilter}
                onChange={e => {
                  setJudgeFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="e.g. Justice Sharma..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
              {(fromDate || toDate || judgeFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                    setJudgeFilter('');
                    setPage(1);
                  }}
                  className="text-[11px] font-bold text-rose-700 hover:underline"
                >
                  Clear date / judge filters
                </button>
              )}
            </div>

            {/* Live Acts in Library */}
            {libraryFacets.acts.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Acts in Library</div>
                <div className="max-h-56 overflow-y-auto space-y-0.5 pr-1">
                  {libraryFacets.acts.map(a => (
                    <button
                      key={a.label}
                      type="button"
                      onClick={() => applyQuick(a.query)}
                      className="w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[11px] text-slate-700 hover:bg-amber-50 hover:text-amber-950 transition"
                    >
                      <span className="truncate pr-2">{a.label}</span>
                      <span className="px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-700 font-bold text-[10px] shrink-0">
                        {a.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live Sections in Library */}
            {libraryFacets.sections.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Sections &amp; Orders</div>
                <div className="max-h-56 overflow-y-auto space-y-0.5 pr-1">
                  {libraryFacets.sections.map(s => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => applyQuick(s.query)}
                      className="w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[11px] text-slate-700 hover:bg-indigo-50 hover:text-indigo-950 transition"
                    >
                      <span className="truncate pr-2">{s.label}</span>
                      <span className="px-1.5 py-0.2 rounded-full bg-indigo-50 text-indigo-800 font-bold text-[10px] shrink-0">
                        {s.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Upgrade link to AI Legal Research */}
          <Link
            href="/my-case/research"
            className="block bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-2xl p-4 transition space-y-1"
          >
            <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <span>AI Judgment Reader</span>
            </div>
            <p className="text-[11px] text-amber-900/80 leading-relaxed">
              Open judgments with 8-color highlights, Hindi translation &amp; Talk with Judgment AI.
            </p>
          </Link>
        </aside>

        {/* Results Stream */}
        <main className="lg:col-span-3 space-y-5">
          {/* Active parsed chips + Sort */}
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-600">
              {loading ? (
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching across judgments &amp; laws...
                </span>
              ) : (
                <span>
                  Found <strong>{data?.pagination?.totalJudgments ?? 0}</strong> judgments
                  {totalOther > 0 ? ` + ${totalOther} other records` : ''}
                  {activeQ ? ` for "${activeQ}"` : ''}
                </span>
              )}
            </div>
            <select
              aria-label="Sort results"
              value={sortBy}
              onChange={e => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none"
            >
              <option value="newest">Date (Newest First)</option>
              <option value="oldest">Date (Oldest First)</option>
              <option value="citation">Citation (A → Z)</option>
            </select>
          </div>

          {/* Exact Statute Hits */}
          {(data?.statuteSections?.length || 0) > 0 && (
            <div className="space-y-2.5">
              <h3 className="font-bold text-xs uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4" />
                <span>Exact Statute Matches</span>
              </h3>
              {data!.statuteSections.map((s: any) => (
                <div key={s.id} className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs font-bold text-emerald-950">
                    {s.title_en} — Section {s.section_no} {s.heading ? `: ${s.heading}` : ''}
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed line-clamp-3">{s.text_en}</p>
                </div>
              ))}
            </div>
          )}

          {/* Judgment Results */}
          {(typeFilter === 'all' || typeFilter === 'judgments') && (
            <div className="space-y-3">
              {data?.judgments && data.judgments.length > 0 ? (
                data.judgments.map((doc: any) => (
                  <article
                    key={doc.id}
                    className="bg-white border border-slate-200 hover:border-amber-300 rounded-xl p-4 shadow-sm hover:shadow transition space-y-2"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono font-bold bg-slate-900 text-amber-300 px-2 py-0.5 rounded">
                        {doc.citation}
                      </span>
                      <span className="font-semibold text-slate-700">{doc.court_name}</span>
                      {doc.bench && (
                        <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-semibold">
                          {doc.bench}
                        </span>
                      )}
                      {doc.judgment_date && (
                        <span className="text-slate-500">• {doc.judgment_date}</span>
                      )}
                    </div>

                    <h3 className="font-serif font-bold text-base text-legal-navy leading-snug">
                      {highlightText(doc.title, hlTerms)}
                    </h3>

                    {doc.snippet && (
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {highlightText(doc.snippet, hlTerms)}
                      </p>
                    )}

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
                      <Link
                        href={`/my-case/research?q=${encodeURIComponent(doc.citation || doc.title)}`}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold inline-flex items-center gap-1 transition"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Open in AI Reader</span>
                      </Link>
                      {doc.has_pdf && (
                        <a
                          href={`/api/public/judgments/download?id=${encodeURIComponent(doc.id)}&format=pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold inline-flex items-center gap-1 transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => copyCitation(`${doc.title} — ${doc.citation} (${doc.court_name}, ${doc.judgment_date})`, doc.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 transition"
                      >
                        {copiedId === doc.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === doc.id ? 'Copied' : 'Copy Citation'}</span>
                      </button>
                    </div>
                  </article>
                ))
              ) : (
                !loading && (
                  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                    <Scale className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">No matching judgments found</p>
                    <p className="text-xs text-slate-500">Try shorter keywords, remove a filter, or use quotes for exact phrases.</p>
                  </div>
                )
              )}

              {/* Pagination */}
              {data?.pagination && data.pagination.totalPages > 1 && (
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    Page <strong>{data.pagination.page}</strong> of <strong>{data.pagination.totalPages}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage(p => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-semibold inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= data.pagination.totalPages || loading}
                      onClick={() => setPage(p => p + 1)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-semibold inline-flex items-center gap-1"
                    >
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Secondary Categories */}
          {(data?.laws?.length || 0) > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-indigo-600" />
                <span>Laws &amp; Legal Updates ({data!.laws.length})</span>
              </h3>
              <div className="divide-y divide-slate-100">
                {data!.laws.map((l: any) => (
                  <Link key={l.id} href="/laws" className="block py-2 hover:bg-slate-50 rounded px-1">
                    <div className="text-xs font-bold text-slate-900">{highlightText(l.title_en, hlTerms)}</div>
                    <div className="text-[11px] text-slate-600 line-clamp-1">{l.summary_en}</div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {(data?.forms?.length || 0) > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-amber-600" />
                <span>Legal Forms ({data!.forms.length})</span>
              </h3>
              <div className="divide-y divide-slate-100">
                {data!.forms.map((f: any) => (
                  <Link key={f.id} href="/forms" className="block py-2 hover:bg-slate-50 rounded px-1">
                    <div className="text-xs font-bold text-slate-900">{highlightText(f.title_en, hlTerms)}</div>
                    <div className="text-[11px] text-slate-500">{f.category}</div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {(data?.welfare?.length || 0) > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-emerald-600" />
                <span>Welfare Schemes ({data!.welfare.length})</span>
              </h3>
              <div className="divide-y divide-slate-100">
                {data!.welfare.map((w: any) => (
                  <Link key={w.id} href="/welfare" className="block py-2 hover:bg-slate-50 rounded px-1">
                    <div className="text-xs font-bold text-slate-900">{highlightText(w.title_en, hlTerms)}</div>
                    <div className="text-[11px] text-slate-600 line-clamp-1">{w.benefits_summary}</div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {(data?.advocates?.length || 0) > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-sky-600" />
                <span>Advocates ({data!.advocates.length})</span>
              </h3>
              <div className="divide-y divide-slate-100">
                {data!.advocates.map((a: any) => (
                  <Link
                    key={a.id}
                    href={`/advocates/${encodeURIComponent(a.bar_council_enrollment_no || '')}`}
                    className="block py-2 hover:bg-slate-50 rounded px-1"
                  >
                    <div className="text-xs font-bold text-slate-900">{a.user?.full_name || 'Advocate'}</div>
                    <div className="text-[11px] text-slate-500">{a.bar_council_enrollment_no}</div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function UnifiedSearchPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500">Loading Unified Legal Search...</div>}>
      <UnifiedSearchContent />
    </Suspense>
  );
}
