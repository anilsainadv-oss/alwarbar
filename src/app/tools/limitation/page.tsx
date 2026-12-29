'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calculator,
  Calendar,
  Languages,
  AlertCircle,
  CheckCircle2,
  BookOpen,
  Search,
  Copy,
  Check
} from 'lucide-react';

interface LimitationRule {
  id: string;
  category: 'Appeal / Revision' | 'Suit' | 'Application' | 'Arbitration / Commercial';
  labelEn: string;
  labelHi: string;
  provision: string;
  durationType: 'days' | 'years';
  durationValue: number;
  sec5Applies: boolean;
  noteEn: string;
  noteHi: string;
  searchQuery: string;
}

const RULES: LimitationRule[] = [
  {
    id: 'cfa-hc',
    category: 'Appeal / Revision',
    labelEn: 'Civil First Appeal to High Court',
    labelHi: 'हाईकोर्ट में सिविल प्रथम अपील (First Appeal)',
    provision: 'Article 116(a), Limitation Act, 1963',
    durationType: 'days',
    durationValue: 90,
    sec5Applies: true,
    noteEn: 'From date of decree or order. Certified copy time is excluded under Sec. 12.',
    noteHi: 'डिक्री/आदेश की तिथि से। धारा 12 के तहत प्रमाणित प्रति का समय घटाया जाता है।',
    searchQuery: 'Section 96 First Appeal Limitation'
  },
  {
    id: 'cfa-dc',
    category: 'Appeal / Revision',
    labelEn: 'Civil First Appeal to District Court',
    labelHi: 'जिला न्यायालय में सिविल प्रथम अपील',
    provision: 'Article 116(b), Limitation Act, 1963',
    durationType: 'days',
    durationValue: 30,
    sec5Applies: true,
    noteEn: 'From date of decree or order of Subordinate Court. Sec. 12 exclusion applies.',
    noteHi: 'अधीनस्थ न्यायालय के निर्णय/आदेश से 30 दिन। धारा 12 लागू।',
    searchQuery: 'First Appeal District Court Limitation'
  },
  {
    id: 'csa-hc',
    category: 'Appeal / Revision',
    labelEn: 'Civil Second Appeal to High Court (Sec. 100 CPC)',
    labelHi: 'सिविल द्वितीय अपील (Second Appeal — Sec. 100 CPC)',
    provision: 'Article 116(a), Limitation Act, 1963',
    durationType: 'days',
    durationValue: 90,
    sec5Applies: true,
    noteEn: 'From date of appellate decree. Substantial question of law required.',
    noteHi: 'अपीलीय डिक्री से 90 दिन। विधि का सारभूत प्रश्न आवश्यक।',
    searchQuery: 'Second Appeal Section 100 Limitation'
  },
  {
    id: 'revision-115',
    category: 'Appeal / Revision',
    labelEn: 'Civil Revision Petition (Sec. 115 CPC)',
    labelHi: 'सिविल रिवीजन याचिका (Sec. 115 CPC)',
    provision: 'Article 131, Limitation Act, 1963',
    durationType: 'days',
    durationValue: 90,
    sec5Applies: true,
    noteEn: 'From date of decree or order sought to be revised.',
    noteHi: 'जिस आदेश का पुनरीक्षण (revision) चाहा गया है उसकी तिथि से 90 दिन।',
    searchQuery: 'Revision Petition Section 115 Limitation'
  },
  {
    id: 'review',
    category: 'Application',
    labelEn: 'Review of Judgment / Decree (Order 47 CPC)',
    labelHi: 'पुनर्विलोकन आवेदन (Review — Order 47 CPC)',
    provision: 'Article 124, Limitation Act, 1963',
    durationType: 'days',
    durationValue: 30,
    sec5Applies: true,
    noteEn: 'By a court other than the Supreme Court from date of decree or order.',
    noteHi: 'निर्णय/डिक्री की तिथि से 30 दिन। धारा 5 लागू।',
    searchQuery: 'Review Order 47 Limitation'
  },
  {
    id: 'o9r13',
    category: 'Application',
    labelEn: 'Set Aside Ex-Parte Decree (Order 9 Rule 13 CPC)',
    labelHi: 'एकपक्षीय डिक्री अपास्त (Order 9 Rule 13 CPC)',
    provision: 'Article 123, Limitation Act, 1963',
    durationType: 'days',
    durationValue: 30,
    sec5Applies: true,
    noteEn: 'From date of decree, or date of knowledge where summons was not duly served.',
    noteHi: 'डिक्री की तिथि से, या समन तामील न होने पर जानकारी की तिथि से 30 दिन।',
    searchQuery: 'Order 9 Rule 13 Limitation'
  },
  {
    id: 'o22r3',
    category: 'Application',
    labelEn: 'Substitution of Legal Representatives (Order 22 Rule 3/4 CPC)',
    labelHi: 'विधिक प्रतिनिधि प्रतिस्थापन (Order 22 Rule 3/4 CPC)',
    provision: 'Article 120, Limitation Act, 1963',
    durationType: 'days',
    durationValue: 90,
    sec5Applies: true,
    noteEn: 'From date of death of plaintiff/defendant. Setting aside abatement: extra 60 days (Art. 121).',
    noteHi: 'वादी/प्रतिवादी की मृत्यु की तिथि से 90 दिन। उपशमन अपास्त हेतु अतिरिक्त 60 दिन (Art. 121)।',
    searchQuery: 'Order 22 Rule 3 abatement Limitation'
  },
  {
    id: 'o22r9',
    category: 'Application',
    labelEn: 'Set Aside Abatement (Order 22 Rule 9 CPC)',
    labelHi: 'उपशमन अपास्त आवेदन (Set Aside Abatement)',
    provision: 'Article 121, Limitation Act, 1963',
    durationType: 'days',
    durationValue: 60,
    sec5Applies: true,
    noteEn: 'From date of abatement.',
    noteHi: 'वाद के उपशमन (abatement) की तिथि से 60 दिन।',
    searchQuery: 'Order 22 Rule 9 abatement'
  },
  {
    id: 'restoration',
    category: 'Application',
    labelEn: 'Restoration of Dismissed Suit (Order 9 Rule 4/9 CPC)',
    labelHi: 'खारिज वाद की बहाली (Restoration)',
    provision: 'Article 122, Limitation Act, 1963',
    durationType: 'days',
    durationValue: 30,
    sec5Applies: true,
    noteEn: 'From date of dismissal.',
    noteHi: 'वाद खारिज होने की तिथि से 30 दिन।',
    searchQuery: 'restoration Order 9 Rule 9'
  },
  {
    id: 'execution-decree',
    category: 'Application',
    labelEn: 'Execution of Civil Decree (Order 21 CPC)',
    labelHi: 'डिक्री निष्पादन (Execution of Decree)',
    provision: 'Article 136, Limitation Act, 1963',
    durationType: 'years',
    durationValue: 12,
    sec5Applies: false,
    noteEn: 'When decree becomes enforceable. Mandatory injunction decree: 3 years (Art. 135). Note: Sec. 5 does NOT apply.',
    noteHi: 'डिक्री प्रवर्तनीय होने से 12 वर्ष। आज्ञापक निषेधाज्ञा: 3 वर्ष (Art. 135)। धारा 5 लागू नहीं।',
    searchQuery: 'execution Article 136 Limitation'
  },
  {
    id: 'specific-perf',
    category: 'Suit',
    labelEn: 'Suit for Specific Performance of Contract',
    labelHi: 'विशिष्ट पालन का वाद (Specific Performance)',
    provision: 'Article 54, Limitation Act, 1963',
    durationType: 'years',
    durationValue: 3,
    sec5Applies: false,
    noteEn: 'From date fixed for performance, or when plaintiff has notice that performance is refused.',
    noteHi: 'पालन हेतु तय तिथि से, या इनकार की सूचना मिलने की तिथि से 3 वर्ष। धारा 5 लागू नहीं।',
    searchQuery: 'Specific Performance Article 54 Limitation'
  },
  {
    id: 'cancellation-deed',
    category: 'Suit',
    labelEn: 'Cancel / Set Aside Instrument (Sale Deed)',
    labelHi: 'दस्तावेज़ / विक्रय पत्र निरस्तीकरण वाद',
    provision: 'Article 59, Limitation Act, 1963',
    durationType: 'years',
    durationValue: 3,
    sec5Applies: false,
    noteEn: 'When facts entitling cancellation first become known to the plaintiff.',
    noteHi: 'निरस्तीकरण के तथ्यों की प्रथम जानकारी की तिथि से 3 वर्ष।',
    searchQuery: 'cancellation sale deed Article 59 Limitation'
  },
  {
    id: 'declaration',
    category: 'Suit',
    labelEn: 'Suit for Declaration (Other Suits)',
    labelHi: 'घोषणात्मक वाद (Declaration Suit)',
    provision: 'Article 58, Limitation Act, 1963',
    durationType: 'years',
    durationValue: 3,
    sec5Applies: false,
    noteEn: 'When the right to sue first accrues.',
    noteHi: 'वाद लाने का अधिकार प्रथम बार उत्पन्न होने से 3 वर्ष।',
    searchQuery: 'declaration Article 58 Limitation'
  },
  {
    id: 'possession-title',
    category: 'Suit',
    labelEn: 'Suit for Possession Based on Title',
    labelHi: 'स्वामित्व के आधार पर कब्जे का वाद',
    provision: 'Article 65, Limitation Act, 1963',
    durationType: 'years',
    durationValue: 12,
    sec5Applies: false,
    noteEn: 'When possession of defendant becomes adverse to the plaintiff.',
    noteHi: 'जब प्रतिवादी का कब्जा प्रतिकूल (adverse) हो जाए, तब से 12 वर्ष।',
    searchQuery: 'Article 65 adverse possession'
  },
  {
    id: 'money-suit',
    category: 'Suit',
    labelEn: 'Suit for Recovery of Money',
    labelHi: 'धन वसूली वाद (Money Recovery Suit)',
    provision: 'Articles 19–25, Limitation Act, 1963',
    durationType: 'years',
    durationValue: 3,
    sec5Applies: false,
    noteEn: 'Generally 3 years from date loan is made / payable / cause of action arises.',
    noteHi: 'सामान्यतः ऋण देने या देय होने की तिथि से 3 वर्ष।',
    searchQuery: 'money recovery Limitation Act'
  },
  {
    id: 'arb-34',
    category: 'Arbitration / Commercial',
    labelEn: 'Set Aside Arbitral Award (Sec. 34 Arbitration Act)',
    labelHi: 'आर्बिट्रेशन अवॉर्ड चुनौती (Sec. 34 Arbitration Act)',
    provision: 'Section 34(3), Arbitration & Conciliation Act, 1996',
    durationType: 'days',
    durationValue: 90,
    sec5Applies: false,
    noteEn: 'Strict 3 months + max 30 days extendable (sufficient cause). Sec. 5 Limitation Act does NOT apply beyond 30 extra days.',
    noteHi: '3 माह (90 दिन) + अधिकतम 30 दिन की छूट। इसके बाद धारा 5 लागू नहीं होती।',
    searchQuery: 'Section 34 Arbitration limitation'
  },
  {
    id: 'comm-appeal',
    category: 'Arbitration / Commercial',
    labelEn: 'Commercial Court Appeal (Sec. 13)',
    labelHi: 'कमर्शियल कोर्ट अपील (Sec. 13)',
    provision: 'Section 13(1A), Commercial Courts Act, 2015',
    durationType: 'days',
    durationValue: 60,
    sec5Applies: true,
    noteEn: '60 days from date of judgment or order.',
    noteHi: 'निर्णय या आदेश की तिथि से 60 दिन।',
    searchQuery: 'Commercial Courts Act appeal 60 days'
  }
];

function addDuration(startStr: string, type: 'days' | 'years', value: number, extraCopyDays: number): Date | null {
  if (!startStr) return null;
  const parts = startStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  if (type === 'days') {
    dt.setDate(dt.getDate() + value);
  } else {
    dt.setFullYear(dt.getFullYear() + value);
  }
  if (extraCopyDays > 0) dt.setDate(dt.getDate() + extraCopyDays);
  return dt;
}

function formatDate(dt: Date): string {
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric', weekday: 'short' });
}

export default function LimitationCalculatorPage() {
  const [lang, setLang] = useState<'en' | 'hi'>('hi');
  const isHi = lang === 'hi';

  const todayStr = new Date().toISOString().slice(0, 10);
  const [selectedId, setSelectedId] = useState(RULES[0].id);
  const [baseDate, setBaseDate] = useState(todayStr);
  const [copyDays, setCopyDays] = useState('0');
  const [copied, setCopied] = useState(false);

  const rule = RULES.find(r => r.id === selectedId) || RULES[0];
  const extraDays = Math.max(0, Math.min(365, parseInt(copyDays, 10) || 0));

  const result = useMemo(() => {
    const deadline = addDuration(baseDate, rule.durationType, rule.durationValue, extraDays);
    if (!deadline) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    return { deadline, diffDays };
  }, [baseDate, rule, extraDays]);

  const copyResult = () => {
    if (!result) return;
    const text = [
      `Case / Remedy: ${rule.labelEn}`,
      `Provision: ${rule.provision}`,
      `Base Date: ${baseDate}`,
      `Limitation Period: ${rule.durationValue} ${rule.durationType}${extraDays > 0 ? ` + ${extraDays} certified copy days (Sec. 12)` : ''}`,
      `Last Filing Date: ${formatDate(result.deadline)}`,
      `Section 5 Condonation: ${rule.sec5Applies ? 'Applicable (with sufficient cause)' : 'NOT Applicable'}`
    ].join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-br from-slate-900 via-legal-navy to-slate-800 text-white rounded-2xl p-6 sm:p-8 shadow-lg flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-bold uppercase tracking-wider">
            <Calculator className="w-4 h-4" />
            <span>{isHi ? 'दैनिक कोर्ट टूल' : 'Daily Court Tool'}</span>
          </div>
          <h1 className="font-serif font-bold text-2xl sm:text-3xl">
            {isHi ? 'लिमिटेशन कैलकुलेटर (Limitation Act, 1963)' : 'Smart Limitation Calculator'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            {isHi
              ? 'अपील, रिवीजन, सूट और आवेदन की अंतिम फाइलिंग तारीख तुरंत निकालें — धारा 12 कॉपी छूट के साथ।'
              : 'Instantly calculate last filing dates for Civil Appeals, Revisions, Suits, Applications & Arbitration.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setLang(l => (l === 'en' ? 'hi' : 'en'))}
          className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
        >
          <Languages className="w-4 h-4" />
          <span>{isHi ? 'English' : 'हिंदी'}</span>
        </button>
      </div>

      {/* Calculator Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-600 block">
              {isHi ? 'केस / अपील / आवेदन का प्रकार चुनें' : 'Select Suit / Appeal / Application'}
            </label>
            <select
              value={selectedId}
              onChange={e => setSelectedId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {RULES.map(r => (
                <option key={r.id} value={r.id}>
                  [{r.category}] {isHi ? r.labelHi : r.labelEn} — ({r.durationValue} {r.durationType})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-700" />
              <span>{isHi ? 'आदेश / कारण उत्पन्न तिथि' : 'Order / Cause of Action Date'}</span>
            </label>
            <input
              type="date"
              value={baseDate}
              onChange={e => setBaseDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-600 block">
              {isHi ? 'प्रमाणित प्रति (Sec. 12) के दिन (Optional)' : 'Certified Copy Days — Sec. 12 (Optional)'}
            </label>
            <input
              type="number"
              min="0"
              max="365"
              value={copyDays}
              onChange={e => setCopyDays(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* Result Box */}
        {result && (
          <div className={`rounded-2xl p-5 border-2 space-y-3 ${
            result.diffDays < 0
              ? 'bg-rose-50 border-rose-300'
              : result.diffDays <= 15
                ? 'bg-amber-50 border-amber-300'
                : 'bg-emerald-50 border-emerald-300'
          }`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  {isHi ? 'अंतिम फाइलिंग तिथि (Last Filing Date)' : 'Estimated Last Filing Date'}
                </div>
                <div className="font-serif font-bold text-2xl sm:text-3xl text-slate-950 mt-0.5">
                  {formatDate(result.deadline)}
                </div>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                result.diffDays < 0
                  ? 'bg-rose-600 text-white'
                  : result.diffDays <= 15
                    ? 'bg-amber-600 text-white'
                    : 'bg-emerald-600 text-white'
              }`}>
                {result.diffDays < 0
                  ? isHi ? `${Math.abs(result.diffDays)} दिन बीत चुके` : `${Math.abs(result.diffDays)} days overdue`
                  : result.diffDays === 0
                    ? isHi ? 'आज अंतिम दिन!' : 'Due TODAY!'
                    : isHi ? `${result.diffDays} दिन शेष` : `${result.diffDays} days remaining`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-2 border-t border-black/10">
              <div>
                <strong>{isHi ? 'लागू प्रावधान:' : 'Provision:'}</strong> {rule.provision}
              </div>
              <div className="flex items-center gap-1.5 font-semibold">
                {rule.sec5Applies ? (
                  <><CheckCircle2 className="w-4 h-4 text-emerald-700" /> <span>{isHi ? 'धारा 5 माफी आवेदन लागू' : 'Sec. 5 Condonation: Applicable'}</span></>
                ) : (
                  <><AlertCircle className="w-4 h-4 text-rose-700" /> <span>{isHi ? 'धारा 5 लागू नहीं' : 'Sec. 5 Condonation: NOT Applicable'}</span></>
                )}
              </div>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">
              {isHi ? rule.noteHi : rule.noteEn}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={copyResult}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied!' : isHi ? 'रिज़ल्ट कॉपी करें' : 'Copy Calculation'}</span>
              </button>
              <Link
                href={`/search?q=${encodeURIComponent(rule.searchQuery)}`}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{isHi ? 'संबंधित निर्णय खोजें' : 'Find Relevant Judgments'}</span>
              </Link>
              <Link
                href="/bare-acts"
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{isHi ? 'Limitation Act पढ़ें' : 'Read Bare Act'}</span>
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Disclaimer */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 leading-relaxed">
        <strong>{isHi ? 'महत्वपूर्ण नोट:' : 'Important Note:'}</strong>{' '}
        {isHi
          ? 'यदि अंतिम दिन न्यायालय में अवकाश (holiday) है तो धारा 4 के तहत अगला कार्यदिवस अंतिम तिथि होगी। फाइलिंग से पहले वास्तविक कोर्ट रिकॉर्ड और प्रमाणित प्रति के दिनों का मिलान अवश्य करें।'
          : 'If the last day falls on a court holiday, the next working day applies under Section 4. Always verify exact filing deadlines against court records and certified copy dates.'}
      </div>
    </div>
  );
}
