'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Columns2, Search, Scale, Loader2, ArrowRight } from 'lucide-react';

interface JudgmentItem {
  id: string;
  title: string;
  citation: string;
  case_number: string;
  court_name: string;
  court_level: string;
  bench?: string | null;
  judgment_date: string;
  legal_subject?: string;
  snippet?: string;
}

export default function CompareJudgmentsPage() {
  const [queryA, setQueryA] = useState('Order 39');
  const [queryB, setQueryB] = useState('injunction');
  const [listA, setListA] = useState<JudgmentItem[]>([]);
  const [listB, setListB] = useState<JudgmentItem[]>([]);
  const [docA, setDocA] = useState<JudgmentItem | null>(null);
  const [docB, setDocB] = useState<JudgmentItem | null>(null);
  const [loadingA, setLoadingA] = useState(false);
  const [loadingB, setLoadingB] = useState(false);

  const searchSlot = async (slot: 'A' | 'B', q: string) => {
    if (slot === 'A') setLoadingA(true);
    else setLoadingB(true);
    try {
      const res = await fetch(`/api/public/search?type=judgments&limit=10&q=${encodeURIComponent(q)}`);
      const d = await res.json();
      const rows = (d.judgments || []) as JudgmentItem[];
      if (slot === 'A') {
        setListA(rows);
        if (!docA && rows[0]) setDocA(rows[0]);
      } else {
        setListB(rows);
        if (!docB && rows[0]) setDocB(rows[0]);
      }
    } catch {
      if (slot === 'A') setListA([]);
      else setListB([]);
    } finally {
      if (slot === 'A') setLoadingA(false);
      else setLoadingB(false);
    }
  };

  useEffect(() => {
    searchSlot('A', queryA);
    searchSlot('B', queryB);
  }, []);

  const rows: Array<{ label: string; a: string; b: string }> = [
    { label: 'Citation', a: docA?.citation || '—', b: docB?.citation || '—' },
    { label: 'Case Title', a: docA?.title || '—', b: docB?.title || '—' },
    { label: 'Case Number', a: docA?.case_number || '—', b: docB?.case_number || '—' },
    { label: 'Court', a: docA?.court_name || '—', b: docB?.court_name || '—' },
    { label: 'Bench', a: docA?.bench || '—', b: docB?.bench || '—' },
    { label: 'Decision Date', a: docA?.judgment_date || '—', b: docB?.judgment_date || '—' },
    { label: 'Subject', a: docA?.legal_subject || 'Civil & Revenue', b: docB?.legal_subject || 'Civil & Revenue' },
    { label: 'Summary / Excerpt', a: docA?.snippet || '—', b: docB?.snippet || '—' }
  ];

  return (
    <div className="container mx-auto px-4 py-8 max-w-6xl space-y-6">
      <div className="bg-gradient-to-br from-slate-900 via-legal-navy to-slate-800 text-white rounded-2xl p-6 sm:p-8 shadow-lg space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-bold uppercase tracking-wider">
          <Columns2 className="w-4 h-4" />
          <span>CaseMine-Style Comparison</span>
        </div>
        <h1 className="font-serif font-bold text-2xl sm:text-3xl">Side-by-Side Judgment Compare</h1>
        <p className="text-xs sm:text-sm text-slate-300">
          Compare two Supreme Court / Rajasthan HC judgments side-by-side to distinguish opposite counsel’s precedent in court.
        </p>
      </div>

      {/* Pickers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(['A', 'B'] as const).map(slot => {
          const q = slot === 'A' ? queryA : queryB;
          const setQ = slot === 'A' ? setQueryA : setQueryB;
          const list = slot === 'A' ? listA : listB;
          const selected = slot === 'A' ? docA : docB;
          const setSelected = slot === 'A' ? setDocA : setDocB;
          const loading = slot === 'A' ? loadingA : loadingB;
          return (
            <div key={slot} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Judgment {slot} {slot === 'A' ? '(Your Authority)' : '(Opposite / Compare)'}
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  searchSlot(slot, q);
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={q}
                    onChange={e => setQ(e.target.value)}
                    placeholder="Citation or keyword..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Find'}
                </button>
              </form>
              <select
                value={selected?.id || ''}
                onChange={e => {
                  const hit = list.find(i => i.id === e.target.value);
                  if (hit) setSelected(hit);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-semibold text-slate-800"
              >
                {list.length === 0 && <option value="">No matches</option>}
                {list.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.citation} — {item.title.slice(0, 65)}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>

      {/* Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-900 text-amber-300 uppercase text-[11px]">
            <tr>
              <th className="px-4 py-3 w-40">Field</th>
              <th className="px-4 py-3 w-[42%]">Judgment A</th>
              <th className="px-4 py-3 w-[42%]">Judgment B</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(r => (
              <tr key={r.label} className="align-top hover:bg-slate-50">
                <td className="px-4 py-3 font-bold text-slate-600">{r.label}</td>
                <td className="px-4 py-3 text-slate-800 leading-relaxed">{r.a}</td>
                <td className="px-4 py-3 text-slate-800 leading-relaxed">{r.b}</td>
              </tr>
            ))}
            <tr className="bg-amber-50/40">
              <td className="px-4 py-3 font-bold text-slate-700">Open Reader</td>
              <td className="px-4 py-3">
                {docA && (
                  <Link
                    href={`/my-case/research?q=${encodeURIComponent(docA.citation)}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
                  >
                    <Scale className="w-3.5 h-3.5" /> Open A <ArrowRight className="w-3 h-3" />
                  </Link>
                )}
              </td>
              <td className="px-4 py-3">
                {docB && (
                  <Link
                    href={`/my-case/research?q=${encodeURIComponent(docB.citation)}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs"
                  >
                    <Scale className="w-3.5 h-3.5" /> Open B <ArrowRight className="w-3 h-3" />
                  </Link>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
