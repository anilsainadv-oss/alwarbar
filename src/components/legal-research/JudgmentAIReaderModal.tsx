'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Download,
  Copy,
  Check,
  X,
  Loader2,
  Send,
  Scale,
  BookOpen,
  Languages,
  Filter,
  MessageSquare,
  Search,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import type { FullJudgmentRecord } from '@/lib/precedents/judgment-store';

export type JudgmentSectionRole =
  | 'facts'
  | 'issues'
  | 'petitioner_arguments'
  | 'respondent_arguments'
  | 'analysis_of_law'
  | 'precedent_analysis'
  | 'court_reasoning'
  | 'conclusion';

interface AnalysisData {
  held_en: string;
  held_hi: string;
  relief_outcome: string;
  statutes_applied: string[];
  key_precedents_cited: string[];
  courtroom_points_en: string[];
  courtroom_points_hi: string[];
  sections: Record<JudgmentSectionRole, number[]>;
  provider: string;
}

interface JudgmentAIReaderModalProps {
  judgment: FullJudgmentRecord;
  locale: 'en' | 'hi';
  downloading: boolean;
  onDownloadPdf: (citation: string, title?: string) => void;
  onClose: () => void;
}

const SECTION_META: Array<{
  key: JudgmentSectionRole;
  labelEn: string;
  labelHi: string;
  btnClass: string;
  activeClass: string;
  paraClass: string;
  badgeClass: string;
}> = [
  {
    key: 'facts',
    labelEn: 'Facts',
    labelHi: 'तथ्य (Facts)',
    btnClass: 'bg-yellow-50 border-yellow-200 text-yellow-900 hover:bg-yellow-100',
    activeClass: 'bg-yellow-300/80 border-yellow-500 text-yellow-950 ring-2 ring-yellow-400',
    paraClass: 'bg-yellow-50/80 border-l-4 border-yellow-400',
    badgeClass: 'bg-yellow-200 text-yellow-900'
  },
  {
    key: 'issues',
    labelEn: 'Issues',
    labelHi: 'विवादित प्रश्न (Issues)',
    btnClass: 'bg-rose-50 border-rose-200 text-rose-900 hover:bg-rose-100',
    activeClass: 'bg-rose-200 border-rose-500 text-rose-950 ring-2 ring-rose-400',
    paraClass: 'bg-rose-50/80 border-l-4 border-rose-400',
    badgeClass: 'bg-rose-200 text-rose-900'
  },
  {
    key: 'petitioner_arguments',
    labelEn: "Petitioner's Args",
    labelHi: 'याची तर्क (Petitioner)',
    btnClass: 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100',
    activeClass: 'bg-emerald-200 border-emerald-500 text-emerald-950 ring-2 ring-emerald-400',
    paraClass: 'bg-emerald-50/80 border-l-4 border-emerald-500',
    badgeClass: 'bg-emerald-200 text-emerald-900'
  },
  {
    key: 'respondent_arguments',
    labelEn: "Respondent's Args",
    labelHi: 'प्रत्यर्थी तर्क (Respondent)',
    btnClass: 'bg-teal-50 border-teal-200 text-teal-900 hover:bg-teal-100',
    activeClass: 'bg-teal-200 border-teal-500 text-teal-950 ring-2 ring-teal-400',
    paraClass: 'bg-teal-50/80 border-l-4 border-teal-500',
    badgeClass: 'bg-teal-200 text-teal-900'
  },
  {
    key: 'analysis_of_law',
    labelEn: 'Analysis of Law',
    labelHi: 'विधि विश्लेषण (Law)',
    btnClass: 'bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100',
    activeClass: 'bg-sky-200 border-sky-500 text-sky-950 ring-2 ring-sky-400',
    paraClass: 'bg-sky-50/80 border-l-4 border-sky-500',
    badgeClass: 'bg-sky-200 text-sky-900'
  },
  {
    key: 'precedent_analysis',
    labelEn: 'Precedent Analysis',
    labelHi: 'पूर्वदृष्टांत (Precedents)',
    btnClass: 'bg-purple-50 border-purple-200 text-purple-900 hover:bg-purple-100',
    activeClass: 'bg-purple-200 border-purple-500 text-purple-950 ring-2 ring-purple-400',
    paraClass: 'bg-purple-50/80 border-l-4 border-purple-500',
    badgeClass: 'bg-purple-200 text-purple-900'
  },
  {
    key: 'court_reasoning',
    labelEn: "Court's Reasoning",
    labelHi: 'न्यायालय का तर्क (Reasoning)',
    btnClass: 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100',
    activeClass: 'bg-amber-200 border-amber-500 text-amber-950 ring-2 ring-amber-400',
    paraClass: 'bg-amber-50/80 border-l-4 border-amber-500',
    badgeClass: 'bg-amber-200 text-amber-900'
  },
  {
    key: 'conclusion',
    labelEn: 'Conclusion / Held',
    labelHi: 'निष्कर्ष (Conclusion)',
    btnClass: 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200',
    activeClass: 'bg-slate-300 border-slate-600 text-slate-950 ring-2 ring-slate-400',
    paraClass: 'bg-slate-100 border-l-4 border-slate-600',
    badgeClass: 'bg-slate-300 text-slate-900'
  }
];

export default function JudgmentAIReaderModal({
  judgment,
  locale,
  downloading,
  onDownloadPdf,
  onClose
}: JudgmentAIReaderModalProps) {
  const [readerLang, setReaderLang] = useState<'en' | 'hi'>(locale);
  const [analyzing, setAnalyzing] = useState(true);
  const [analysis, setAnalysis] = useState<AnalysisData | null>(null);
  const [paragraphs, setParagraphs] = useState<string[]>([]);
  const [activeSections, setActiveSections] = useState<JudgmentSectionRole[]>([
    'facts',
    'issues',
    'court_reasoning',
    'conclusion'
  ]);
  const [showOnlyHighlighted, setShowOnlyHighlighted] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [inDocSearch, setInDocSearch] = useState('');
  const [headnoteExpanded, setHeadnoteExpanded] = useState(true);

  // Talk with Judgment Chat State
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    setAnalyzing(true);
    setAnalysis(null);
    setChatMessages([]);

    (async () => {
      try {
        const res = await fetch('/api/my-case/research/analyze-judgment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'analyze',
            document_id: judgment.id,
            citation: judgment.citation,
            full_text: judgment.full_judgment_text
          })
        });
        const raw = await res.text();
        const data = JSON.parse(raw);
        if (!cancelled && res.ok && data.success) {
          setAnalysis(data.analysis);
          setParagraphs(data.paragraphs || []);
        } else if (!cancelled) {
          setParagraphs(judgment.full_judgment_text.split(/\n{2,}/).filter(Boolean));
        }
      } catch {
        if (!cancelled) {
          setParagraphs(judgment.full_judgment_text.split(/\n{2,}/).filter(Boolean));
        }
      } finally {
        if (!cancelled) setAnalyzing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [judgment.id, judgment.citation, judgment.full_judgment_text]);

  const paraRoleMap = useMemo(() => {
    const map = new Map<number, JudgmentSectionRole>();
    if (!analysis?.sections) return map;
    for (const meta of SECTION_META) {
      const nums = analysis.sections[meta.key] || [];
      for (const n of nums) {
        if (!map.has(n)) map.set(n, meta.key);
      }
    }
    return map;
  }, [analysis]);

  const toggleSection = (key: JudgmentSectionRole) => {
    setActiveSections(prev => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter(k => k !== key) : [...prev, key];
      if (!exists) {
        const firstPara = analysis?.sections?.[key]?.[0];
        if (firstPara) {
          setTimeout(() => {
            document.getElementById(`judgment-para-${firstPara}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 80);
        }
      }
      return next;
    });
  };

  const copyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const buildCourtroomBrief = () => {
    const held = readerLang === 'hi' ? analysis?.held_hi || judgment.held_proposition_hi : analysis?.held_en || judgment.held_proposition;
    const pts = (readerLang === 'hi' ? analysis?.courtroom_points_hi : analysis?.courtroom_points_en) || [];
    const statutes = (analysis?.statutes_applied || []).join(', ');
    return [
      `CASE: ${judgment.case_title}`,
      `CITATION: ${judgment.citation}`,
      `COURT: ${judgment.court} | DATE: ${judgment.decision_date}`,
      statutes ? `STATUTES: ${statutes}` : '',
      `HELD / RATIO: ${held}`,
      pts.length > 0 ? `ORAL ARGUMENT POINTS:\n${pts.map((p, i) => `${i + 1}. ${p}`).join('\n')}` : ''
    ]
      .filter(Boolean)
      .join('\n\n');
  };

  const formatChatText = (text: string) => {
    return text.split(/(\*\*[^*]+\*\*)/g).map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={idx} className="font-bold text-slate-900">{part.slice(2, -2)}</strong>;
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const sendChatQuestion = async (
    qText: string,
    options?: { displayLabel?: string; forceLanguage?: 'en' | 'hi' }
  ) => {
    const q = qText.trim();
    if (!q || chatLoading) return;
    const displayMsg = options?.displayLabel || q;
    const targetLang = options?.forceLanguage || readerLang;
    const nextMsgs = [...chatMessages, { role: 'user' as const, content: displayMsg }];
    setChatMessages(nextMsgs);
    setChatInput('');
    setChatLoading(true);
    try {
      const res = await fetch('/api/my-case/research/analyze-judgment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'chat',
          document_id: judgment.id,
          citation: judgment.citation,
          full_text: judgment.full_judgment_text,
          question: q,
          language: targetLang,
          history: nextMsgs.slice(-4)
        })
      });
      const raw = await res.text();
      const data = JSON.parse(raw);
      if (!res.ok) throw new Error(data.error || 'Chat failed');
      setChatMessages([...nextMsgs, { role: 'assistant', content: data.answer }]);
    } catch (err: any) {
      setChatMessages([
        ...nextMsgs,
        { role: 'assistant', content: `Error: ${err?.message || 'Could not answer right now.'}` }
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl w-full max-w-[1400px] h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* TOP HEADER */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono bg-amber-500 text-slate-950 px-2 py-0.5 rounded font-bold">
                {judgment.citation}
              </span>
              <span className="text-xs text-slate-300 font-medium">{judgment.court}</span>
              <span className="text-[11px] text-slate-400">• {judgment.decision_date}</span>
              {analysis?.relief_outcome && (
                <span className="text-[10px] font-bold uppercase tracking-wide bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded">
                  {analysis.relief_outcome}
                </span>
              )}
            </div>
            <h3 className="font-serif font-bold text-sm sm:text-base text-white truncate mt-1">
              {judgment.case_title}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setReaderLang(prev => (prev === 'en' ? 'hi' : 'en'))}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold flex items-center space-x-1.5 border border-slate-700"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{readerLang === 'hi' ? 'Switch to English' : 'हिंदी में सारांश'}</span>
            </button>

            <button
              type="button"
              onClick={() => onDownloadPdf(judgment.citation, judgment.case_title)}
              disabled={downloading}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-xs font-bold flex items-center space-x-1 disabled:opacity-50"
            >
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              aria-label="Close reader"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 3-PANE BODY */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* LEFT SIDEBAR: 8-PART JUDGMENT MAP */}
          <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50 p-4 overflow-y-auto space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                <span>{readerLang === 'hi' ? 'निर्णय के भाग (AI Map)' : 'Parts of Judgment'}</span>
              </h4>
              <div className="flex items-center gap-1.5">
                {analyzing && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />}
                <button
                  type="button"
                  onClick={() => setActiveSections(SECTION_META.map(m => m.key))}
                  className="text-[10px] font-bold text-indigo-700 hover:underline"
                >
                  All
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSections([]);
                    setShowOnlyHighlighted(false);
                  }}
                  className="text-[10px] font-bold text-slate-500 hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 leading-snug">
              {readerLang === 'hi'
                ? 'किसी भी भाग पर क्लिक करें — उसके पैराग्राफ हाइलाइट होकर सामने आ जाएंगे।'
                : 'Click any section to highlight and jump straight to its paragraphs.'}
            </p>

            <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
              {SECTION_META.map(meta => {
                const count = analysis?.sections?.[meta.key]?.length || 0;
                const isActive = activeSections.includes(meta.key);
                return (
                  <button
                    key={meta.key}
                    type="button"
                    onClick={() => toggleSection(meta.key)}
                    className={`px-3 py-2 rounded-lg border text-left text-xs font-semibold transition flex items-center justify-between ${
                      isActive ? meta.activeClass : meta.btnClass
                    }`}
                  >
                    <span className="truncate">{readerLang === 'hi' ? meta.labelHi : meta.labelEn}</span>
                    <span className="text-[10px] font-mono opacity-80 ml-1">({count})</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-2">
              <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOnlyHighlighted}
                  onChange={e => setShowOnlyHighlighted(e.target.checked)}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                <span>{readerLang === 'hi' ? 'केवल चयनित भाग दिखाएं' : 'Show selected parts only'}</span>
              </label>
            </div>
          </div>

          {/* CENTER PANE: EXECUTIVE HEADNOTE + HIGHLIGHTED JUDGMENT */}
          <div className="lg:col-span-6 p-4 overflow-y-auto space-y-3 bg-white">
            {/* Collapsible Executive Headnote Card */}
            <div className="bg-gradient-to-br from-amber-50 to-orange-50/60 border border-amber-200 rounded-xl p-3.5 space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setHeadnoteExpanded(prev => !prev)}
                  className="text-[11px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5 hover:text-amber-700"
                >
                  <Scale className="w-3.5 h-3.5 text-amber-700" />
                  <span>{readerLang === 'hi' ? 'निर्णय का सार (Executive Headnote)' : 'Executive Headnote & Ratio Decidendi'}</span>
                  {headnoteExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                <div className="flex items-center gap-2">
                  {analyzing && (
                    <span className="text-[11px] text-amber-700 flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> AI Analyzing...
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => copyText(buildCourtroomBrief(), 'headnote-copy')}
                    className="text-[10px] font-bold text-amber-900 bg-white/80 hover:bg-white border border-amber-200 px-2 py-0.5 rounded flex items-center gap-1"
                  >
                    {copiedId === 'headnote-copy' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedId === 'headnote-copy' ? 'Copied' : 'Copy Brief'}</span>
                  </button>
                </div>
              </div>

              {headnoteExpanded && (
                <>
                  <p className="text-xs sm:text-sm text-slate-900 leading-relaxed font-medium">
                    {readerLang === 'hi'
                      ? analysis?.held_hi || judgment.held_proposition_hi || judgment.held_proposition
                      : analysis?.held_en || judgment.held_proposition}
                  </p>

                  {analysis && analysis.statutes_applied.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
                        {readerLang === 'hi' ? 'लागू धाराएं / अधिनियम:' : 'Statutes Applied:'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {analysis.statutes_applied.map((st, idx) => (
                          <span
                            key={idx}
                            className="text-[10px] font-semibold bg-white/90 text-slate-800 border border-amber-200 px-2 py-0.5 rounded-md"
                          >
                            {st}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {analysis && analysis.key_precedents_cited && analysis.key_precedents_cited.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-900 block">
                        {readerLang === 'hi' ? 'उद्धृत पूर्व निर्णय (Precedents Cited):' : 'Key Precedents Cited:'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {analysis.key_precedents_cited.map((pr, idx) => (
                          <span
                            key={idx}
                            className="text-[10px] font-medium bg-purple-50 text-purple-900 border border-purple-200 px-2 py-0.5 rounded-md"
                          >
                            {pr}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {analysis && ((readerLang === 'hi' ? analysis.courtroom_points_hi : analysis.courtroom_points_en)?.length > 0) && (
                    <div className="pt-2 border-t border-amber-200/70">
                      <p className="text-[11px] font-bold text-amber-900 mb-1">
                        {readerLang === 'hi' ? 'कोर्ट में बहस के मुख्य बिंदु:' : 'Courtroom Oral Argument Points:'}
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-slate-800">
                        {(readerLang === 'hi' ? analysis.courtroom_points_hi : analysis.courtroom_points_en).map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Sticky Transcript Toolbar + In-Judgment Search */}
            <div className="sticky top-0 z-10 bg-white/95 backdrop-blur py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                {readerLang === 'hi' ? 'पूर्ण निर्णय पाठ' : 'Judgment Transcript'} ({paragraphs.length} paras)
              </span>

              <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                  <input
                    type="text"
                    value={inDocSearch}
                    onChange={e => setInDocSearch(e.target.value)}
                    placeholder={readerLang === 'hi' ? 'निर्णय में खोजें...' : 'Find in judgment...'}
                    className="w-full pl-7 pr-6 py-1 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                  {inDocSearch && (
                    <button
                      type="button"
                      onClick={() => setInDocSearch('')}
                      className="absolute right-1.5 top-1.5 text-slate-400 hover:text-slate-600"
                      aria-label="Clear find"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => copyText(judgment.full_judgment_text, 'full-copy')}
                  className="text-xs text-indigo-700 hover:underline flex items-center gap-1 font-semibold shrink-0"
                >
                  {copiedId === 'full-copy' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'full-copy' ? 'Copied' : 'Copy All'}</span>
                </button>
              </div>
            </div>

            {/* Verbatim Color-Highlighted Paragraphs */}
            <div className="space-y-3">
              {paragraphs.map((para, idx) => {
                const pNum = idx + 1;
                const role = paraRoleMap.get(pNum);
                const meta = role ? SECTION_META.find(m => m.key === role) : undefined;
                const isHighlighted = Boolean(role && activeSections.includes(role));
                const searchTerm = inDocSearch.trim().toLowerCase();
                const matchesSearch = !searchTerm || para.toLowerCase().includes(searchTerm);

                if (showOnlyHighlighted && !isHighlighted) return null;
                if (searchTerm && !matchesSearch) return null;

                const pageMatch = para.match(/\[Page\s+(\d+)\]/i);
                const cleanPara = para.replace(/\[Page\s+\d+\]\s*/gi, '').trim();

                const renderParaText = (txt: string) => {
                  if (!searchTerm) return txt;
                  const escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                  const parts = txt.split(new RegExp(`(${escaped})`, 'gi'));
                  return parts.map((part, i) =>
                    part.toLowerCase() === searchTerm ? (
                      <mark key={i} className="bg-amber-300 text-slate-950 px-0.5 rounded font-semibold">
                        {part}
                      </mark>
                    ) : (
                      <React.Fragment key={i}>{part}</React.Fragment>
                    )
                  );
                };

                return (
                  <div
                    id={`judgment-para-${pNum}`}
                    key={pNum}
                    className={`group p-3.5 rounded-xl text-[13px] leading-[1.7] text-slate-800 transition ${
                      isHighlighted && meta ? meta.paraClass : 'bg-slate-50/60 border border-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono font-bold text-slate-500 bg-white/80 px-1.5 py-0.5 rounded border border-slate-200">
                          P{pNum}
                        </span>
                        {pageMatch && (
                          <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            Page {pageMatch[1]}
                          </span>
                        )}
                        {isHighlighted && meta && (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${meta.badgeClass}`}>
                            {readerLang === 'hi' ? meta.labelHi : meta.labelEn}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(`"${cleanPara}"\n— ${judgment.citation} [Para ${pNum}]`, `para-${pNum}`)}
                        className="opacity-70 group-hover:opacity-100 text-[10px] font-semibold text-slate-500 hover:text-indigo-700 flex items-center gap-1 bg-white/80 px-2 py-0.5 rounded border border-slate-200"
                        title="Copy quote with citation"
                      >
                        {copiedId === `para-${pNum}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === `para-${pNum}` ? 'Copied' : 'Cite Quote'}</span>
                      </button>
                    </div>
                    <p className="font-sans">{renderParaText(cleanPara)}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT SIDEBAR: TALK WITH THIS JUDGMENT */}
          <div className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50 flex flex-col min-h-[260px] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between shrink-0">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-amber-600" />
                <span>{readerLang === 'hi' ? 'इस निर्णय से बात करें' : 'Talk with Judgment'}</span>
              </span>
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            </div>

            <div className="p-3 border-b border-slate-200 space-y-1.5 bg-slate-50 shrink-0">
              {[
                {
                  label: '3-Line Ratio',
                  subtitle: readerLang === 'hi' ? 'कोर्ट का मुख्य नियम व एक best quote' : 'Issue, binding rule & 1 judge quote',
                  display: '3-Line Ratio & Court Rule',
                  forceLang: readerLang,
                  q: 'Provide a crisp courtroom summary with exact [P#] citations in these 4 short headings:\n1. Issue (1 line)\n2. Binding Ratio / Held (2 lines)\n3. Final Order / Relief (1 line)\n4. Best Quote to Read to Judge (1 short sentence from [P#])'
                },
                {
                  label: 'हिंदी में समझाइए',
                  subtitle: readerLang === 'hi' ? '4 सरल हिंदी बिंदुओं में पूरा केस' : '4 simple Hindi points for quick prep',
                  display: 'हिंदी में सरल सार',
                  forceLang: 'hi' as const,
                  q: 'इस पूरे निर्णय को अलवर/जिला एवं उच्च न्यायालय के अधिवक्ता के लिए बहुत सरल, स्पष्ट हिंदी में 4 छोटे बिंदुओं में समझाइए (हर बिंदु में [P#] पैराग्राफ नंबर लिखें):\n1. मामला क्या था (Facts - 2 लाइन)\n2. मुख्य कानूनी सवाल (Issue - 1 लाइन)\n3. कोर्ट का फैसला और कारण (Held & Reasoning - 3 लाइन)\n4. वकील के लिए कोर्ट में उपयोग (Courtroom Tip - 1-2 लाइन)'
                },
                {
                  label: 'Counter / Weakness',
                  subtitle: readerLang === 'hi' ? 'विपक्षी तर्क व उसका सटीक जवाब' : 'Opposing distinction & your rebuttal',
                  display: 'Counter & Distinguish Analysis',
                  forceLang: readerLang,
                  q: 'Give a practical opposing-counsel analysis with [P#] citations under 3 headings:\n1. How Opposing Counsel Can Distinguish This Case (2 factual/legal limitations)\n2. Your Counter-Reply in Court (2 points from the court reasoning)\n3. Caution (1 line on when NOT to cite this judgment)'
                }
              ].map((chip, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={chatLoading}
                  onClick={() => sendChatQuestion(chip.q, { displayLabel: chip.display, forceLanguage: chip.forceLang })}
                  className="w-full text-left px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-amber-400 hover:bg-amber-50 transition disabled:opacity-50"
                >
                  <div className="text-[11px] font-bold text-slate-900">{chip.label}</div>
                  <div className="text-[10px] text-slate-500">{chip.subtitle}</div>
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {chatMessages.length === 0 && (
                <p className="text-[11px] text-slate-500 text-center py-6">
                  {readerLang === 'hi'
                    ? 'ऊपर के किसी भी बटन पर क्लिक करें या अपना सवाल पूछें — AI केवल इसी फैसले के [P#] पैराग्राफ से जवाब देगा।'
                    : 'Click a quick button above or ask any question — answers cite exact [P#] paragraphs.'}
                </p>
              )}
              {chatMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-slate-900 text-white ml-6 font-medium'
                      : 'bg-white border border-slate-200 text-slate-800 mr-2 shadow-sm'
                  }`}
                >
                  <div>{m.role === 'assistant' ? formatChatText(m.content) : m.content}</div>
                  {m.role === 'assistant' && (
                    <div className="flex justify-end mt-1.5 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => copyText(m.content, `chat-copy-${idx}`)}
                        className="text-[10px] font-semibold text-slate-500 hover:text-indigo-700 flex items-center gap-1"
                      >
                        {copiedId === `chat-copy-${idx}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === `chat-copy-${idx}` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {chatLoading && (
                <div className="flex items-center gap-1.5 text-xs text-slate-500 p-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                  <span>Analyzing judgment...</span>
                </div>
              )}
            </div>

            <form
              onSubmit={e => {
                e.preventDefault();
                sendChatQuestion(chatInput);
              }}
              className="p-3 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                placeholder={readerLang === 'hi' ? 'सवाल पूछें...' : 'Ask about this judgment...'}
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="p-2 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950"
                aria-label="Send question"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
