'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, Search, BookOpen, Copy, Check, X } from 'lucide-react';

interface LawMapping {
  pair: 'Evidence ↔ BSA' | 'IPC ↔ BNS' | 'CrPC ↔ BNSS';
  oldSec: string;
  oldTitle: string;
  newSec: string;
  newTitle: string;
  note: string;
}

const MAPPINGS: LawMapping[] = [
  // EVIDENCE ACT 1872 <-> BSA 2023
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 3', oldTitle: 'Interpretation / Definitions', newSec: 'Section 2', newTitle: 'Definitions', note: 'Electronic records explicitly covered in document definition.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 24', oldTitle: 'Confession by inducement/threat', newSec: 'Section 22', newTitle: 'Confession caused by inducement, threat, coercion', note: 'Coercion explicitly added.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 27', oldTitle: 'How much of information received from accused may be proved', newSec: 'Section 23(2) Proviso', newTitle: 'Discovery statement proviso', note: 'Merged as proviso under Sec. 23.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 32', oldTitle: 'Dying declaration / statements of dead persons', newSec: 'Section 26', newTitle: 'Cases in which statement of relevant fact by dead person is relevant', note: 'Structure retained.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 45', oldTitle: 'Opinions of experts', newSec: 'Section 39', newTitle: 'Opinions of experts', note: 'Electronic evidence examiner included.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 61–63', oldTitle: 'Proof of contents, primary & secondary evidence', newSec: 'Section 56–58', newTitle: 'Primary & secondary evidence', note: 'Expanded electronic forms.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 65A', oldTitle: 'Special provisions for electronic records', newSec: 'Section 62', newTitle: 'Special provisions as to evidence relating to electronic record', note: 'Read with Sec. 63.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 65B', oldTitle: 'Admissibility of electronic records (Certificate)', newSec: 'Section 63', newTitle: 'Admissibility of electronic records', note: 'Schedule certificate format added.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 73', oldTitle: 'Comparison of signature, writing or seal', newSec: 'Section 72', newTitle: 'Comparison of signature, writing or seal', note: 'Digital signature covered.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 91–92', oldTitle: 'Exclusion of oral by documentary evidence', newSec: 'Section 94–95', newTitle: 'Exclusion of oral by documentary evidence', note: 'Core civil trial rule.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 101–102', oldTitle: 'Burden of proof', newSec: 'Section 104–105', newTitle: 'Burden of proof', note: 'Unchanged principle.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 114', oldTitle: 'Court may presume existence of certain facts', newSec: 'Section 119', newTitle: 'Court may presume existence of certain facts', note: 'Illustrations retained.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 115', oldTitle: 'Estoppel', newSec: 'Section 121', newTitle: 'Estoppel', note: 'Core civil rule.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 126', oldTitle: 'Professional communications (Advocate-Client)', newSec: 'Section 132', newTitle: 'Professional communications', note: 'Client privilege intact.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 137–138', oldTitle: 'Examination-in-chief, cross & re-examination', newSec: 'Section 142–143', newTitle: 'Order of examinations', note: 'Trial sequence unchanged.' },
  { pair: 'Evidence ↔ BSA', oldSec: 'Section 165', oldTitle: 'Judge’s power to put questions or order production', newSec: 'Section 168', newTitle: 'Judge’s power to put questions', note: 'Broadly retained.' },

  // IPC 1860 <-> BNS 2023 (frequently referenced in civil/property disputes)
  { pair: 'IPC ↔ BNS', oldSec: 'Section 120B', oldTitle: 'Criminal conspiracy', newSec: 'Section 61(2)', newTitle: 'Criminal conspiracy', note: 'Consolidated under Sec. 61.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 191–193', oldTitle: 'False evidence / perjury', newSec: 'Section 227–229', newTitle: 'Giving / fabricating false evidence', note: 'Important in civil affidavits.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 302', oldTitle: 'Murder', newSec: 'Section 103', newTitle: 'Punishment for murder', note: 'Sub-section (2) added for mob lynching.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 304A', oldTitle: 'Death by negligence', newSec: 'Section 106', newTitle: 'Causing death by negligence', note: 'Relevant in MACT matters.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 405–406', oldTitle: 'Criminal breach of trust', newSec: 'Section 316', newTitle: 'Criminal breach of trust', note: 'Combined into one section.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 415–420', oldTitle: 'Cheating & dishonestly inducing delivery', newSec: 'Section 318', newTitle: 'Cheating', note: 'Civil vs criminal cheating distinction.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 441–447', oldTitle: 'Criminal trespass', newSec: 'Section 329', newTitle: 'Criminal trespass and house-trespass', note: 'Property disputes.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 463–468', oldTitle: 'Forgery (forged sale deed / will)', newSec: 'Section 336', newTitle: 'Forgery', note: 'Frequently raised in property suits.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 471', oldTitle: 'Using as genuine a forged document', newSec: 'Section 340(2)', newTitle: 'Forged document or electronic record', note: 'Covers electronic records.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 499–500', oldTitle: 'Defamation', newSec: 'Section 356', newTitle: 'Defamation', note: 'Community service added.' },
  { pair: 'IPC ↔ BNS', oldSec: 'Section 506', oldTitle: 'Criminal intimidation', newSec: 'Section 351', newTitle: 'Criminal intimidation', note: 'All sub-clauses grouped.' },

  // CrPC 1973 <-> BNSS 2023 (property/maintenance/procedure overlaps)
  { pair: 'CrPC ↔ BNSS', oldSec: 'Section 125', oldTitle: 'Order for maintenance of wives, children, parents', newSec: 'Section 144', newTitle: 'Order for maintenance', note: 'Frequently used alongside Family/HMA.' },
  { pair: 'CrPC ↔ BNSS', oldSec: 'Section 133', oldTitle: 'Conditional order for removal of public nuisance', newSec: 'Section 152', newTitle: 'Conditional order for removal of nuisance', note: 'SDM court proceedings.' },
  { pair: 'CrPC ↔ BNSS', oldSec: 'Section 145', oldTitle: 'Disputes concerning land/water (breach of peace)', newSec: 'Section 164', newTitle: 'Procedure where dispute concerning land/water', note: 'Revenue/possession overlaps.' },
  { pair: 'CrPC ↔ BNSS', oldSec: 'Section 154', oldTitle: 'First Information Report (FIR)', newSec: 'Section 173', newTitle: 'Information in cognizable cases (Zero/e-FIR)', note: 'e-FIR recognized.' },
  { pair: 'CrPC ↔ BNSS', oldSec: 'Section 156(3)', oldTitle: 'Magistrate order for investigation', newSec: 'Section 175(3)', newTitle: 'Magistrate power to order investigation', note: 'Affidavit & inquiry safeguards.' },
  { pair: 'CrPC ↔ BNSS', oldSec: 'Section 340', oldTitle: 'Procedure in cases of perjury in court', newSec: 'Section 379', newTitle: 'Procedure in cases mentioned in Sec. 215', note: 'False affidavits in civil suits.' },
  { pair: 'CrPC ↔ BNSS', oldSec: 'Section 438', oldTitle: 'Anticipatory bail', newSec: 'Section 482', newTitle: 'Direction for grant of bail to person apprehending arrest', note: 'Core bail provision.' },
  { pair: 'CrPC ↔ BNSS', oldSec: 'Section 439', oldTitle: 'Regular bail (Sessions / High Court)', newSec: 'Section 483', newTitle: 'Special powers of High Court or Court of Session', note: 'Core bail provision.' },
  { pair: 'CrPC ↔ BNSS', oldSec: 'Section 482', oldTitle: 'Inherent powers of High Court', newSec: 'Section 528', newTitle: 'Saving of inherent powers of High Court', note: 'Quashing petitions.' }
];

export default function LawConverterPage() {
  const [query, setQuery] = useState('');
  const [pairFilter, setPairFilter] = useState<'ALL' | 'Evidence ↔ BSA' | 'IPC ↔ BNS' | 'CrPC ↔ BNSS'>('ALL');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MAPPINGS.filter(m => {
      if (pairFilter !== 'ALL' && m.pair !== pairFilter) return false;
      if (!q) return true;
      return `${m.oldSec} ${m.oldTitle} ${m.newSec} ${m.newTitle} ${m.note}`.toLowerCase().includes(q);
    });
  }, [query, pairFilter]);

  const copyRow = (m: LawMapping, idx: number) => {
    navigator.clipboard.writeText(`${m.pair}: Old ${m.oldSec} (${m.oldTitle})  ⇄  New ${m.newSec} (${m.newTitle})`);
    setCopiedKey(String(idx));
    setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl space-y-6">
      <div className="bg-gradient-to-br from-slate-900 via-legal-navy to-slate-800 text-white rounded-2xl p-6 sm:p-8 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-bold uppercase tracking-wider">
            <ArrowLeftRight className="w-4 h-4" />
            <span>Old Law ⇄ New Law Converter</span>
          </div>
          <h1 className="font-serif font-bold text-2xl sm:text-3xl">
            Evidence / IPC / CrPC ⇄ BSA / BNS / BNSS
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            Instant courtroom section mapping for civil trials, affidavits, property disputes &amp; electronic evidence (e.g. 65B → 63).
          </p>
        </div>
        <Link
          href="/bare-acts"
          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5"
        >
          <BookOpen className="w-4 h-4" />
          <span>Bare Acts (36)</span>
        </Link>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search old or new section (e.g. 65B, 63, 420, 318, 125, 144, estoppel)..."
            className="w-full pl-9 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'Evidence ↔ BSA', 'IPC ↔ BNS', 'CrPC ↔ BNSS'] as const).map(p => (
            <button
              key={p}
              type="button"
              onClick={() => setPairFilter(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                pairFilter === p
                  ? 'bg-legal-navy text-white border-legal-navy'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {p === 'ALL' ? 'All' : p}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-900 text-amber-300 uppercase text-[11px]">
            <tr>
              <th className="px-4 py-3">Act Pair</th>
              <th className="px-4 py-3">Old Section</th>
              <th className="px-4 py-3">New Section (2023)</th>
              <th className="px-4 py-3">Court Note</th>
              <th className="px-4 py-3 text-right">Copy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((m, idx) => (
              <tr key={`${m.pair}-${m.oldSec}`} className="hover:bg-amber-50/40">
                <td className="px-4 py-3 font-bold text-slate-600 whitespace-nowrap">{m.pair}</td>
                <td className="px-4 py-3">
                  <div className="font-mono font-bold text-rose-800">{m.oldSec}</div>
                  <div className="text-slate-600">{m.oldTitle}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-mono font-bold text-emerald-800">{m.newSec}</div>
                  <div className="text-slate-700 font-medium">{m.newTitle}</div>
                </td>
                <td className="px-4 py-3 text-slate-600">{m.note}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => copyRow(m, idx)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1"
                  >
                    {copiedKey === String(idx) ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === String(idx) ? 'Copied' : 'Copy'}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
