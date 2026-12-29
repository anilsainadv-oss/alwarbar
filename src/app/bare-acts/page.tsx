'use client';

import React, { Suspense, useEffect, useState } from 'react';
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
  Check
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
}

function BareActsContent() {
  const [acts, setActs] = useState<ActSummary[]>([]);
  const [loadingActs, setLoadingActs] = useState(true);
  const [actFilter, setActFilter] = useState('');
  const [jurFilter, setJurFilter] = useState<'all' | 'rajasthan' | 'central'>('all');

  const [selectedAct, setSelectedAct] = useState<ActSummary | null>(null);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [loadingSecs, setLoadingSecs] = useState(false);
  const [secSearch, setSecSearch] = useState('');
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

  const openAct = async (act: ActSummary, query = '') => {
    setSelectedAct(act);
    setLoadingSecs(true);
    try {
      const params = new URLSearchParams({ act: act.act_code });
      if (query.trim()) params.set('q', query.trim());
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
    const t = setTimeout(() => {
      openAct(selectedAct, secSearch);
    }, 300);
    return () => clearTimeout(t);
  }, [secSearch]);

  const filteredActs = acts.filter(a => {
    if (jurFilter !== 'all' && a.jurisdiction !== jurFilter) return false;
    if (!actFilter.trim()) return true;
    const q = actFilter.toLowerCase();
    return (
      a.title_en.toLowerCase().includes(q) ||
      a.act_code.toLowerCase().includes(q) ||
      (a.category || '').toLowerCase().includes(q)
    );
  });

  const copySection = (act: ActSummary, s: SectionRow) => {
    const label = s.unit_type === 'order_rule' ? `Order ${s.order_no} Rule ${s.rule_no}` : `Section ${s.section_no}`;
    navigator.clipboard.writeText(`${act.title_en} — ${label}: ${s.heading}\n${s.text_en}`);
    setCopiedId(s.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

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
              ? `${selectedAct.act_code} • ${sections.length} verified sections / rules loaded`
              : `${acts.length} verified Bare Acts • Searchable section-by-section with instant copy`}
          </p>
        </div>

        {selectedAct ? (
          <button
            type="button"
            onClick={() => {
              setSelectedAct(null);
              setSecSearch('');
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

      {/* VIEW 1: ALL ACTS INDEX */}
      {!selectedAct && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row gap-3 shadow-sm">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={actFilter}
                onChange={e => setActFilter(e.target.value)}
                placeholder="Search Act name or code (e.g. CPC, Tenancy, Limitation, Constitution)..."
                className="w-full pl-9 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {actFilter && (
                <button type="button" onClick={() => setActFilter('')} className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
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
            </div>
          </div>

          {loadingActs ? (
            <div className="py-16 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-700" /> Loading verified Bare Acts...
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
                      {act.title_en}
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
        </div>
      )}

      {/* VIEW 2: SELECTED ACT READER */}
      {selectedAct && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex items-center gap-3 sticky top-2 z-10">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={secSearch}
                onChange={e => setSecSearch(e.target.value)}
                placeholder="Search inside this Act (e.g. O39R1, 115, injunction, limitation)..."
                className="w-full pl-9 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {secSearch && (
                <button type="button" onClick={() => setSecSearch('')} className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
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
                        {s.unit_type === 'order_rule' ? `Order ${s.order_no} Rule ${s.rule_no}` : `Sec. ${s.section_no}`}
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
                        onClick={() => copySection(selectedAct, s)}
                        className="text-[11px] font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1"
                      >
                        {copiedId === s.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === s.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <h3 className="font-serif font-bold text-sm sm:text-base text-legal-navy">{s.heading}</h3>
                  {showHindiMap[s.id] && (hindiMap[s.id] || s.text_hi) ? (
                    <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 space-y-1">
                      <p className="text-xs sm:text-sm text-slate-900 leading-relaxed whitespace-pre-wrap">
                        {hindiMap[s.id] || s.text_hi}
                      </p>
                      <p className="text-[10px] text-amber-800 font-medium">
                        सहायक हिंदी अनुवाद (संदर्भ हेतु) — कोर्ट में उपयोग से पहले मूल अंग्रेज़ी पाठ से मिलान करें।
                      </p>
                    </div>
                  ) : (
                    s.text_en && (
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{s.text_en}</p>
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
