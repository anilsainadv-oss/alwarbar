'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  ChevronUp,
  Printer,
  Bookmark,
  FileDown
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
    btnClass: 'bg-yellow-50 border-yellow-300 text-yellow-900 hover:bg-yellow-100',
    activeClass: 'bg-yellow-300 border-yellow-600 text-yellow-950 ring-2 ring-yellow-500',
    paraClass: 'bg-yellow-200/75 border-l-8 border-yellow-600 shadow-sm',
    badgeClass: 'bg-yellow-500 text-slate-950'
  },
  {
    key: 'issues',
    labelEn: 'Issues',
    labelHi: 'विवादित प्रश्न (Issues)',
    btnClass: 'bg-rose-50 border-rose-300 text-rose-900 hover:bg-rose-100',
    activeClass: 'bg-rose-300 border-rose-600 text-rose-950 ring-2 ring-rose-500',
    paraClass: 'bg-rose-100 border-l-8 border-rose-600 shadow-sm',
    badgeClass: 'bg-rose-600 text-white'
  },
  {
    key: 'petitioner_arguments',
    labelEn: "Petitioner's Args",
    labelHi: 'याची तर्क (Petitioner)',
    btnClass: 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100',
    activeClass: 'bg-emerald-300 border-emerald-600 text-emerald-950 ring-2 ring-emerald-500',
    paraClass: 'bg-emerald-100 border-l-8 border-emerald-600 shadow-sm',
    badgeClass: 'bg-emerald-700 text-white'
  },
  {
    key: 'respondent_arguments',
    labelEn: "Respondent's Args",
    labelHi: 'प्रत्यर्थी तर्क (Respondent)',
    btnClass: 'bg-teal-50 border-teal-300 text-teal-900 hover:bg-teal-100',
    activeClass: 'bg-teal-300 border-teal-600 text-teal-950 ring-2 ring-teal-500',
    paraClass: 'bg-teal-100 border-l-8 border-teal-600 shadow-sm',
    badgeClass: 'bg-teal-700 text-white'
  },
  {
    key: 'analysis_of_law',
    labelEn: 'Analysis of Law',
    labelHi: 'विधि विश्लेषण (Law)',
    btnClass: 'bg-sky-50 border-sky-300 text-sky-900 hover:bg-sky-100',
    activeClass: 'bg-sky-300 border-sky-600 text-sky-950 ring-2 ring-sky-500',
    paraClass: 'bg-sky-100 border-l-8 border-sky-600 shadow-sm',
    badgeClass: 'bg-sky-700 text-white'
  },
  {
    key: 'precedent_analysis',
    labelEn: 'Precedent Analysis',
    labelHi: 'पूर्वदृष्टांत (Precedents)',
    btnClass: 'bg-purple-50 border-purple-300 text-purple-900 hover:bg-purple-100',
    activeClass: 'bg-purple-300 border-purple-600 text-purple-950 ring-2 ring-purple-500',
    paraClass: 'bg-purple-100 border-l-8 border-purple-600 shadow-sm',
    badgeClass: 'bg-purple-700 text-white'
  },
  {
    key: 'court_reasoning',
    labelEn: "Court's Reasoning",
    labelHi: 'न्यायालय का तर्क (Reasoning)',
    btnClass: 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100',
    activeClass: 'bg-amber-300 border-amber-600 text-amber-950 ring-2 ring-amber-500',
    paraClass: 'bg-amber-200/75 border-l-8 border-amber-600 shadow-sm',
    badgeClass: 'bg-amber-600 text-white'
  },
  {
    key: 'conclusion',
    labelEn: 'Conclusion / Held',
    labelHi: 'निष्कर्ष (Conclusion)',
    btnClass: 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200',
    activeClass: 'bg-slate-400 border-slate-700 text-slate-950 ring-2 ring-slate-600',
    paraClass: 'bg-slate-200 border-l-8 border-slate-700 shadow-sm',
    badgeClass: 'bg-slate-800 text-white'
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
  const [activeSections, setActiveSections] = useState<JudgmentSectionRole[]>(
    SECTION_META.map(m => m.key)
  );
  const [showOnlyHighlighted, setShowOnlyHighlighted] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [inDocSearch, setInDocSearch] = useState('');
  const [headnoteExpanded, setHeadnoteExpanded] = useState(true);
  const [translatedParas, setTranslatedParas] = useState<string[] | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translateProgress, setTranslateProgress] = useState<{ done: number; total: number } | null>(null);
  const [translateError, setTranslateError] = useState('');
  const translatedKeyRef = useRef<string | null>(null);
  const [citationGraph, setCitationGraph] = useState<{
    cites: Array<{ citation: string; treatment: 'followed' | 'distinguished' | 'overruled' | 'cited'; linkedDocId?: string; linkedTitle?: string }>;
    citedBy: Array<{ id: string; title: string; citation: string }>;
    citesCount: number;
    citedByCount: number;
  } | null>(null);
  const [statutePopup, setStatutePopup] = useState<{
    query: string;
    loading: boolean;
    results: Array<{ id: string; act_code: string; title_en: string; section_no: string; heading: string; text_en: string; status: string }>;
  } | null>(null);
  const [isBookmarked, setIsBookmarked] = useState(false);

  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem('aba_saved_folder_v1') || '[]') as Array<{ id: string }>;
      setIsBookmarked(list.some(item => item.id === (judgment.id || judgment.citation)));
    } catch {
      setIsBookmarked(false);
    }
  }, [judgment.id, judgment.citation]);

  const toggleBookmark = () => {
    const key = judgment.id || judgment.citation;
    try {
      const list = JSON.parse(localStorage.getItem('aba_saved_folder_v1') || '[]') as Array<any>;
      if (list.some(i => i.id === key)) {
        const next = list.filter(i => i.id !== key);
        localStorage.setItem('aba_saved_folder_v1', JSON.stringify(next));
        setIsBookmarked(false);
      } else {
        list.unshift({
          id: key,
          citation: judgment.citation,
          case_title: judgment.case_title,
          court: judgment.court,
          decision_date: judgment.decision_date,
          savedAt: new Date().toISOString()
        });
        localStorage.setItem('aba_saved_folder_v1', JSON.stringify(list.slice(0, 100)));
        setIsBookmarked(true);
      }
    } catch {
      // Ignore storage errors
    }
  };

  const handleExportCourtBriefDoc = () => {
    const esc = (s: string) =>
      String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const held = readerLang === 'hi'
      ? analysis?.held_hi || judgment.held_proposition_hi || judgment.held_proposition
      : analysis?.held_en || judgment.held_proposition;
    const pts = (readerLang === 'hi' ? analysis?.courtroom_points_hi : analysis?.courtroom_points_en) || [];
    const statutes = (analysis?.statutes_applied || []).join(', ');
    const cites = (citationGraph?.cites || []).slice(0, 12).map(c => `${c.citation} [${c.treatment.toUpperCase()}]`).join('; ');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(judgment.citation)} Argument Sheet</title></head>
      <body style="font-family:Georgia,serif;color:#111;line-height:1.6;">
      <h2 style="margin:0;">COURT ARGUMENT SHEET / SYNOPSIS</h2>
      <p style="font-size:12px;color:#444;border-bottom:2px solid #111;padding-bottom:6px;">
        <strong>${esc(judgment.case_title)}</strong><br/>
        Citation: <strong>${esc(judgment.citation)}</strong> | Court: ${esc(judgment.court)} | Date: ${esc(judgment.decision_date)}
        ${analysis?.relief_outcome ? ` | Outcome: <strong>${esc(analysis.relief_outcome)}</strong>` : ''}
      </p>
      ${held ? `<h3>Ratio Decidendi / Held</h3><p>${esc(held)}</p>` : ''}
      ${statutes ? `<h3>Statutes Applied</h3><p>${esc(statutes)}</p>` : ''}
      ${pts.length > 0 ? `<h3>Courtroom Oral Argument Points</h3><ol>${pts.map(p => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
      ${cites ? `<h3>Citations &amp; Precedent Treatment</h3><p>${esc(cites)}</p>` : ''}
      <p style="font-size:10px;color:#666;margin-top:20px;border-top:1px solid #ccc;padding-top:4px;">Generated via Alwar Advocates Portal (alwarbar.mangallaxmi.com) — Verify exact text against official court PDF before filing.</p>
      </body></html>`;
    const blob = new Blob([html], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(judgment.citation || 'Court_Brief').replace(/[^A-Za-z0-9_-]+/g, '_')}_Argument_Sheet.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openStatuteLookup = async (label: string) => {
    setStatutePopup({ query: label, loading: true, results: [] });
    try {
      const res = await fetch(`/api/public/statutes/lookup?q=${encodeURIComponent(label)}`);
      const d = await res.json();
      setStatutePopup({ query: label, loading: false, results: Array.isArray(d.results) ? d.results : [] });
    } catch {
      setStatutePopup({ query: label, loading: false, results: [] });
    }
  };

  const handlePrintCourtCopy = () => {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;
    const escHtml = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const held = readerLang === 'hi'
      ? analysis?.held_hi || judgment.held_proposition_hi || judgment.held_proposition
      : analysis?.held_en || judgment.held_proposition;
    const parasHtml = paraDetails
      .map((d, i) => {
        const body = readerLang === 'hi' && translatedParas?.[i] ? translatedParas[i] : d.cleanPara;
        const loc = d.pointNum ? `Page ${d.pageNum}, Pt. ${d.pointNum}` : `Page ${d.pageNum}, P${i + 1}`;
        return `<p style="margin:0 0 12px 0;text-align:justify;line-height:1.65;"><span style="font-size:10px;color:#555;font-family:monospace;margin-right:8px;">[${escHtml(loc)}]</span>${escHtml(body)}</p>`;
      })
      .join('');
    win.document.write(`<!doctype html><html><head><title>${escHtml(judgment.citation)} - Court Copy</title>
      <style>@page{margin:18mm;}body{font-family:Georgia,serif;color:#111;max-width:780px;margin:0 auto;padding:16px;}h1{font-size:18px;margin:4px 0;}.meta{font-size:12px;color:#444;border-bottom:2px solid #222;padding-bottom:8px;margin-bottom:14px;}.headnote{background:#f9f6ee;border-left:4px solid #b45309;padding:10px 14px;margin-bottom:16px;font-size:13px;}@media print{.noprint{display:none;}}</style>
      </head><body>
      <div class="noprint" style="text-align:right;margin-bottom:10px;"><button onclick="window.print()" style="padding:6px 14px;font-weight:bold;cursor:pointer;">Print / Save as PDF</button></div>
      <div class="meta"><strong>${escHtml(judgment.court)}</strong> &bull; <strong>${escHtml(judgment.citation)}</strong> &bull; ${escHtml(judgment.decision_date)}<h1>${escHtml(judgment.case_title)}</h1></div>
      ${held ? `<div class="headnote"><strong>Ratio / Headnote:</strong> ${escHtml(held)}</div>` : ''}
      <div style="font-size:13.5px;">${parasHtml}</div>
      <div style="margin-top:24px;font-size:10px;color:#666;border-top:1px solid #ddd;padding-top:6px;">Generated via Alwar Advocates Portal (alwarbar.mangallaxmi.com) &bull; Verify against official court PDF before filing.</div>
      </body></html>`);
    win.document.close();
  };

  // Talk with Judgment Chat State
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    setAnalyzing(true);
    setAnalysis(null);
    setTranslatedParas(null);
    setTranslateProgress(null);
    setTranslateError('');
    translatedKeyRef.current = null;
    setActiveSections(SECTION_META.map(m => m.key));
    setChatMessages([]);
    setCitationGraph(null);

    fetch(`/api/public/citations?id=${encodeURIComponent(judgment.id || '')}&citation=${encodeURIComponent(judgment.citation || '')}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!cancelled && d) setCitationGraph(d);
      })
      .catch(() => {});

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

  const paraDetails = useMemo(() => {
    let currentPage = 1;
    return paragraphs.map(raw => {
      const pageMatches = raw.match(/\[Page\s+(\d+)\]/gi);
      if (pageMatches && pageMatches.length > 0) {
        const last = pageMatches[pageMatches.length - 1].match(/\d+/);
        if (last) currentPage = parseInt(last[0], 10);
      }
      const cleanPara = raw.replace(/\[Page\s+\d+\]\s*/gi, '').trim();
      const ptMatch = cleanPara.match(/^(?:Para\.?\s*)?\(?(\d{1,3})\)?[.)]\s+/i);
      const pointNum = ptMatch ? ptMatch[1] : null;
      return { pageNum: currentPage, pointNum, cleanPara };
    });
  }, [paragraphs]);

  useEffect(() => {
    if (readerLang !== 'hi' || paraDetails.length === 0) return;

    const allTexts = paraDetails.map(d => d.cleanPara);
    const cacheKey = `aba_hi_trans_v1:${judgment.id || judgment.citation}:${allTexts.length}`;
    if (translatedKeyRef.current === cacheKey) return;
    translatedKeyRef.current = cacheKey;

    let cancelled = false;

    // Instant 0ms restore from browser localStorage if already translated
    try {
      const saved = localStorage.getItem(cacheKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === allTexts.length) {
          setTranslatedParas(parsed);
          return;
        }
      }
    } catch {
      // Ignore storage access errors
    }

    setTranslating(true);
    setTranslateError('');
    setTranslateProgress({ done: 0, total: allTexts.length });

    const fetchBatch = async (start: number, slice: string[], batchIndex: number) => {
      const res = await fetch('/api/my-case/research/analyze-judgment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'translate',
          document_id: judgment.id,
          citation: judgment.citation,
          paragraphs_to_translate: slice,
          batch_index: batchIndex
        })
      });
      const raw = await res.text();
      const data = JSON.parse(raw);
      if (!res.ok || !Array.isArray(data.translated)) {
        throw new Error(data.error || 'Translation temporarily unavailable.');
      }
      return { start, translated: data.translated as string[] };
    };

    (async () => {
      try {
        const result: string[] = [...allTexts];
        let doneCount = 0;

        // 1) Translate first 10 paragraphs immediately so top screen shows Hindi fast
        const FIRST_BATCH = 10;
        const firstSlice = allTexts.slice(0, FIRST_BATCH);
        const firstOut = await fetchBatch(0, firstSlice, 0);
        if (cancelled) return;
        for (let j = 0; j < firstOut.translated.length; j++) {
          result[firstOut.start + j] = firstOut.translated[j];
        }
        doneCount += firstSlice.length;
        setTranslatedParas([...result]);
        setTranslateProgress({ done: doneCount, total: allTexts.length });

        // 2) Translate remaining paragraphs in larger parallel batches (max 3 concurrent)
        const BATCH = 20;
        const jobs: Array<{ start: number; slice: string[]; batchIndex: number }> = [];
        for (let i = FIRST_BATCH; i < allTexts.length; i += BATCH) {
          jobs.push({
            start: i,
            slice: allTexts.slice(i, i + BATCH),
            batchIndex: Math.floor((i - FIRST_BATCH) / BATCH) + 1
          });
        }

        const CONCURRENCY = 3;
        let cursor = 0;
        let firstError: string | null = null;
        const worker = async () => {
          while (cursor < jobs.length && !cancelled) {
            const job = jobs[cursor++];
            try {
              const out = await fetchBatch(job.start, job.slice, job.batchIndex);
              if (cancelled) return;
              for (let j = 0; j < out.translated.length; j++) {
                result[out.start + j] = out.translated[j];
              }
              doneCount += job.slice.length;
              setTranslatedParas([...result]);
              setTranslateProgress({ done: doneCount, total: allTexts.length });
            } catch (err: any) {
              if (!firstError) firstError = err?.message || 'Translation temporarily unavailable.';
            }
          }
        };

        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, () => worker()));

        if (!cancelled) {
          if (firstError) {
            setTranslateError(firstError);
            translatedKeyRef.current = null;
          } else {
            try {
              localStorage.setItem(cacheKey, JSON.stringify(result));
            } catch {
              // Ignore quota exceeded
            }
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setTranslateError(err?.message || 'Translation temporarily unavailable.');
          translatedKeyRef.current = null;
        }
      } finally {
        if (!cancelled) {
          setTranslating(false);
          setTranslateProgress(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [readerLang, paraDetails, judgment.id, judgment.citation]);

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
              {citationGraph && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setHeadnoteExpanded(true);
                      setTimeout(() => {
                        document.getElementById('reader-citation-graph')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }, 80);
                    }}
                    className="text-[10px] font-bold bg-indigo-500/30 hover:bg-indigo-500/50 text-indigo-100 border border-indigo-400/50 px-2 py-0.5 rounded transition cursor-pointer"
                    title="Jump to cited precedents"
                  >
                    Cites {citationGraph.citesCount}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeadnoteExpanded(true);
                      setTimeout(() => {
                        document.getElementById('reader-citation-graph')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }, 80);
                    }}
                    className="text-[10px] font-bold bg-purple-500/30 hover:bg-purple-500/50 text-purple-100 border border-purple-400/50 px-2 py-0.5 rounded transition cursor-pointer"
                    title="Jump to judgments citing this case"
                  >
                    Cited by {citationGraph.citedByCount}
                  </button>
                </>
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
              onClick={toggleBookmark}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 border transition ${
                isBookmarked
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-200 border-slate-700'
              }`}
              title={isBookmarked ? 'Saved in My Folder (click to remove)' : 'Bookmark judgment to My Folder'}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-slate-950' : ''}`} />
              <span className="hidden md:inline">{isBookmarked ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCourtBriefDoc}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded-lg text-xs font-semibold flex items-center space-x-1 border border-slate-700"
              title="Download 1-page Argument Sheet (.doc)"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Brief</span>
            </button>

            <button
              type="button"
              onClick={handlePrintCourtCopy}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1 border border-slate-700"
              title="Open clean A4 Print / Court Copy"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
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
                          <button
                            key={idx}
                            type="button"
                            onClick={() => openStatuteLookup(st)}
                            title="Click to read exact Bare Act section"
                            className="text-[10px] font-semibold bg-white/95 hover:bg-indigo-50 text-indigo-900 border border-indigo-200 hover:border-indigo-400 px-2 py-0.5 rounded-md underline decoration-dotted transition cursor-pointer"
                          >
                            {st}
                          </button>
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

                  {citationGraph && (citationGraph.cites.length > 0 || citationGraph.citedBy.length > 0) && (
                    <div id="reader-citation-graph" className="space-y-2 pt-2 border-t border-amber-200/70">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-900 block">
                        {readerLang === 'hi'
                          ? `साइटेशन ग्राफ (${citationGraph.citesCount} उद्धृत, ${citationGraph.citedByCount} द्वारा उद्धृत):`
                          : `Citation Graph (Cites ${citationGraph.citesCount} • Cited by ${citationGraph.citedByCount}):`}
                      </span>
                      {citationGraph.cites.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {citationGraph.cites.slice(0, 14).map((edge, idx) => {
                            const badgeCls =
                              edge.treatment === 'overruled'
                                ? 'bg-rose-100 hover:bg-rose-200 text-rose-900 border-rose-300'
                                : edge.treatment === 'distinguished'
                                  ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300'
                                  : edge.treatment === 'followed'
                                    ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border-emerald-300'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300';
                            const trLabel =
                              edge.treatment === 'overruled'
                                ? 'Overruled'
                                : edge.treatment === 'distinguished'
                                  ? 'Distinguished'
                                  : edge.treatment === 'followed'
                                    ? 'Followed'
                                    : 'Cited';
                            const targetHref = edge.linkedDocId
                              ? `/my-case/research?q=${encodeURIComponent(edge.citation)}`
                              : `/search?q=${encodeURIComponent(edge.citation)}`;
                            return (
                              <a
                                key={idx}
                                href={targetHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={edge.linkedTitle ? `Open in Library: ${edge.linkedTitle}` : `Search ${edge.citation}`}
                                className={`text-[10px] font-semibold border px-2 py-0.5 rounded-md inline-flex items-center gap-1 transition ${badgeCls}`}
                              >
                                <span className="underline decoration-dotted">{edge.citation}</span>
                                <span className="opacity-75 text-[9px] uppercase">• {trLabel}</span>
                                {edge.linkedDocId && <span className="text-[9px] font-bold">↗</span>}
                              </a>
                            );
                          })}
                        </div>
                      )}
                      {citationGraph.citedBy.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-900 block">
                            {readerLang === 'hi' ? 'इन निर्णयों में यह केस उद्धृत है (Cited by):' : 'Cited by Judgments in Library:'}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {citationGraph.citedBy.slice(0, 10).map(rev => (
                              <a
                                key={rev.id}
                                href={`/my-case/research?q=${encodeURIComponent(rev.citation)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] font-semibold bg-purple-100 hover:bg-purple-200 text-purple-950 border border-purple-300 px-2 py-0.5 rounded-md inline-flex items-center gap-1 transition"
                                title={rev.title}
                              >
                                <span className="underline decoration-dotted">{rev.citation}</span>
                                <span className="text-[9px]">↗</span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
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
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {readerLang === 'hi' ? 'पूर्ण निर्णय पाठ' : 'Judgment Transcript'} ({paragraphs.length} paras)
                </span>
                {translating && (
                  <span className="text-[11px] font-semibold text-amber-700 flex items-center gap-1 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                    <Loader2 className="w-3 h-3 animate-spin" /> हिंदी अनुवाद...
                    {translateProgress ? ` (${translateProgress.done}/${translateProgress.total})` : ''}
                  </span>
                )}
                {translateError && readerLang === 'hi' && (
                  <span className="text-[10px] text-rose-600 font-semibold">{translateError}</span>
                )}
              </div>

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

                const detail = paraDetails[idx] || { pageNum: 1, pointNum: null, cleanPara: para };
                const displayText =
                  readerLang === 'hi' && translatedParas?.[idx]
                    ? translatedParas[idx]
                    : detail.cleanPara;

                const renderParaText = (txt: string) => {
                  const STATUTE_RE = /(Order\s+(?:[IVXLC]+|\d+)\s+Rule\s+\d+[A-Z]?|Section\s+\d+[A-Z]{0,3}(?:\s+of\s+(?:the\s+)?(?:CPC|C\.P\.C\.|Limitation\s+Act|Specific\s+Relief\s+Act|Transfer\s+of\s+Property\s+Act|Arbitration\s+Act|Contract\s+Act|Evidence\s+Act))?)/gi;
                  const pieces = txt.split(STATUTE_RE);
                  const renderSearchHighlight = (chunk: string, keyPrefix: string) => {
                    if (!searchTerm) return chunk;
                    const escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    return chunk.split(new RegExp(`(${escaped})`, 'gi')).map((part, i) =>
                      part.toLowerCase() === searchTerm ? (
                        <mark key={`${keyPrefix}-${i}`} className="bg-amber-300 text-slate-950 px-0.5 rounded font-semibold">
                          {part}
                        </mark>
                      ) : (
                        <React.Fragment key={`${keyPrefix}-${i}`}>{part}</React.Fragment>
                      )
                    );
                  };
                  return pieces.map((piece, idxPiece) => {
                    if (idxPiece % 2 === 1) {
                      return (
                        <button
                          key={`st-${idxPiece}`}
                          type="button"
                          onClick={() => openStatuteLookup(piece)}
                          title={`Open Bare Act text for ${piece}`}
                          className="text-indigo-800 hover:text-indigo-600 underline decoration-dotted font-semibold hover:bg-indigo-50 rounded px-0.5 transition cursor-pointer inline"
                        >
                          {renderSearchHighlight(piece, `st-${idxPiece}`)}
                        </button>
                      );
                    }
                    return (
                      <React.Fragment key={`tx-${idxPiece}`}>
                        {renderSearchHighlight(piece, `tx-${idxPiece}`)}
                      </React.Fragment>
                    );
                  });
                };

                const citeLocation = detail.pointNum
                  ? `Page ${detail.pageNum}, Point ${detail.pointNum}`
                  : `Page ${detail.pageNum}, Para ${pNum}`;

                return (
                  <div
                    id={`judgment-para-${pNum}`}
                    key={pNum}
                    className={`group p-3.5 rounded-xl text-[13px] leading-[1.7] text-slate-900 transition ${
                      isHighlighted && meta ? meta.paraClass : 'bg-slate-50/70 border border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-300">
                          Page {detail.pageNum}
                        </span>
                        <span className="text-[10px] font-mono font-bold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                          {detail.pointNum ? `Pt. ${detail.pointNum}` : `P${pNum}`}
                        </span>
                        {isHighlighted && meta && (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${meta.badgeClass}`}>
                            {readerLang === 'hi' ? meta.labelHi : meta.labelEn}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(`"${displayText}"\n— ${judgment.citation} [${citeLocation}]`, `para-${pNum}`)}
                        className="opacity-80 group-hover:opacity-100 text-[10px] font-semibold text-slate-600 hover:text-indigo-700 flex items-center gap-1 bg-white px-2 py-0.5 rounded border border-slate-300"
                        title="Copy quote with page & point citation"
                      >
                        {copiedId === `para-${pNum}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === `para-${pNum}` ? 'Copied' : 'Cite Quote'}</span>
                      </button>
                    </div>
                    <p className="font-sans">{renderParaText(displayText)}</p>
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

      {/* Inline Bare Act Section Lookup Popup */}
      {statutePopup && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setStatutePopup(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[80vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-3 bg-indigo-950 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">Bare Act Section Lookup</div>
                <div className="text-sm font-serif font-bold truncate">{statutePopup.query}</div>
              </div>
              <button
                type="button"
                onClick={() => setStatutePopup(null)}
                className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm text-slate-800 leading-relaxed">
              {statutePopup.loading ? (
                <div className="py-10 text-center text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-700" />
                  <span>Loading Bare Act text...</span>
                </div>
              ) : statutePopup.results.length > 0 ? (
                statutePopup.results.map(r => (
                  <div key={r.id} className="space-y-2 border-b border-slate-100 pb-4 last:border-b-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-mono font-bold bg-indigo-100 text-indigo-900 px-2 py-0.5 rounded">
                        {r.act_code}
                      </span>
                      <span className="text-xs font-bold text-slate-900">{r.title_en}</span>
                      <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                        Verified
                      </span>
                    </div>
                    <h4 className="font-serif font-bold text-base text-legal-navy">
                      {r.section_no}: {r.heading}
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {r.text_en || '(Full text included in heading above)'}
                    </p>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center space-y-2">
                  <p className="text-slate-700 font-semibold">Exact section match not found in verified Bare Acts yet.</p>
                  <a
                    href={`/search?q=${encodeURIComponent(statutePopup.query)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    Search across all judgments &amp; laws ↗
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
