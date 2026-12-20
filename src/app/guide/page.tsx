'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/lib/i18n/context';
import {
  BookOpen,
  UserPlus,
  Users,
  Search,
  FileText,
  CreditCard,
  Clock,
  Languages,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  Scale,
  Gavel
} from 'lucide-react';

interface GuideStep {
  num: number;
  icon: React.ReactNode;
  accent: string;
  titleEn: string;
  titleHi: string;
  summaryEn: string;
  summaryHi: string;
  itemsEn: string[];
  itemsHi: string[];
  links: Array<{ href: string; labelEn: string; labelHi: string }>;
}

const STEPS: GuideStep[] = [
  {
    num: 1,
    icon: <ShieldCheck className="w-5 h-5" />,
    accent: 'bg-sky-600 text-white',
    titleEn: 'Explore Free Public Resources (No Login Needed)',
    titleHi: 'बिना लॉगिन के पब्लिक सुविधाएँ देखें',
    summaryEn: 'A newly enrolled advocate can immediately access key bar and court references.',
    summaryHi: 'नए अधिवक्ता बिना अकाउंट बनाए ही ये ज़रूरी सेवाएँ तुरंत उपयोग कर सकते हैं।',
    itemsEn: [
      'Verify enrollment status and view Bar Council of Rajasthan (BCR) services.',
      'Download standard court forms and browse Rajasthan & Central Acts.',
      'Read latest published Supreme Court and Rajasthan High Court judgments.',
      'Check association notices, welfare schemes, news, and join the forum.'
    ],
    itemsHi: [
      'अपना एनरोलमेंट वेरीफाई करें और बार काउंसिल ऑफ राजस्थान (BCR) सेवाएँ देखें।',
      'कोर्ट फ़ॉर्म डाउनलोड करें और राजस्थान व केंद्रीय अधिनियम (Acts) पढ़ें।',
      'प्रकाशित सुप्रीम कोर्ट और राजस्थान हाईकोर्ट के नवीनतम निर्णय देखें।',
      'बार नोटिस, वेलफेयर योजनाएँ, समाचार देखें और फ़ोरम में चर्चा करें।'
    ],
    links: [
      { href: '/verify', labelEn: 'Verify Enrollment', labelHi: 'एनरोलमेंट जाँचें' },
      { href: '/bcr-services', labelEn: 'BCR Services', labelHi: 'BCR सेवाएँ' },
      { href: '/forms', labelEn: 'Legal Forms', labelHi: 'फ़ॉर्म' },
      { href: '/laws', labelEn: 'Acts & Laws', labelHi: 'कानून' }
    ]
  },
  {
    num: 2,
    icon: <UserPlus className="w-5 h-5" />,
    accent: 'bg-emerald-600 text-white',
    titleEn: 'Create Your Account & Open My Case Office',
    titleHi: 'अकाउंट बनाएँ और My Case ऑफ़िस खोलें',
    summaryEn: 'Register once to unlock your private, encrypted legal office workspace.',
    summaryHi: 'एक बार रजिस्टर करके अपना सुरक्षित डिजिटल लीगल ऑफ़िस शुरू करें।',
    itemsEn: [
      'Go to Register and create your advocate account with email and password.',
      'Sign in from the Login page to enter your personal dashboard.',
      'Your client records, documents, and notes stay private to your account.'
    ],
    itemsHi: [
      'Register पेज पर जाकर अपने ईमेल और पासवर्ड से अकाउंट बनाएँ।',
      'Login करके अपने पर्सनल डैशबोर्ड में प्रवेश करें।',
      'आपके क्लाइंट, दस्तावेज़ और नोट्स पूरी तरह निजी व सुरक्षित रहते हैं।'
    ],
    links: [
      { href: '/auth/register', labelEn: 'Register Now', labelHi: 'रजिस्टर करें' },
      { href: '/auth/login', labelEn: 'Login', labelHi: 'लॉगिन' },
      { href: '/my-case/dashboard', labelEn: 'My Case Dashboard', labelHi: 'डैशबोर्ड' }
    ]
  },
  {
    num: 3,
    icon: <Users className="w-5 h-5" />,
    accent: 'bg-indigo-600 text-white',
    titleEn: 'Add Clients, Cases, Diary & Tasks',
    titleHi: 'क्लाइंट, केस, डायरी और टास्क जोड़ें',
    summaryEn: 'Organize every active brief, hearing date, and follow-up in one place.',
    summaryHi: 'हर केस, अगली तारीख और काम को एक जगह व्यवस्थित रखें।',
    itemsEn: [
      'Add client name, phone number, and basic contact details.',
      'Create each case with title, court name, case number, sections, and next date.',
      'Track daily court hearings in Diary and follow-up reminders in Tasks.'
    ],
    itemsHi: [
      'क्लाइंट का नाम, मोबाइल नंबर और आवश्यक जानकारी दर्ज करें।',
      'केस टाइटल, कोर्ट नाम, केस नंबर, धारा और अगली तारीख जोड़ें।',
      'Diary में रोज़ की सुनवाई और Tasks में ज़रूरी फॉलो-अप ट्रैक करें।'
    ],
    links: [
      { href: '/my-case/clients', labelEn: 'Clients', labelHi: 'क्लाइंट्स' },
      { href: '/my-case/cases', labelEn: 'Cases', labelHi: 'केसेस' },
      { href: '/my-case/diary', labelEn: 'Court Diary', labelHi: 'कोर्ट डायरी' },
      { href: '/my-case/tasks', labelEn: 'Tasks', labelHi: 'टास्क' }
    ]
  },
  {
    num: 4,
    icon: <Search className="w-5 h-5" />,
    accent: 'bg-amber-600 text-white',
    titleEn: 'Find Judgments & Prepare Arguments with AI Reader',
    titleHi: 'AI लीगल रिसर्च और जजमेंट रीडर से बहस तैयार करें',
    summaryEn: 'The fastest tool for new advocates to understand and cite court judgments accurately.',
    summaryHi: 'नए अधिवक्ताओं के लिए निर्णय समझने और कोर्ट में सटीक उद्धरण देने का सबसे तेज़ तरीका।',
    itemsEn: [
      'Search by section or topic (e.g., "Order 39 Rule 1 & 2 injunction" or "Revenue appeal").',
      'Open any judgment to view auto-highlighted 8 sections (Facts, Issues, Reasoning, Conclusion, etc.).',
      'Check original PDF Page # and Pt. # badges on every paragraph for accurate court citation.',
      'Click "हिंदी में सारांश" for fast Hindi headnote and full paragraph translation.',
      'Use Talk with Judgment buttons: 3-Line Ratio, हिंदी में समझाइए, and Counter / Weakness.'
    ],
    itemsHi: [
      'धारा या विषय लिखकर खोजें (जैसे "Order 39 Rule 1 & 2" या "Revenue appeal")।',
      'निर्णय खोलते ही 8 भाग (तथ्य, मुद्दे, तर्क, निष्कर्ष आदि) अलग-अलग रंग में हाइलाइट मिलते हैं।',
      'हर पैराग्राफ पर मूल PDF का Page # और Pt. # देखें ताकि कोर्ट में सही हवाला दे सकें।',
      '"हिंदी में सारांश" दबाते ही हेडनोट और पूरा निर्णय सरल हिंदी में तेज़ी से अनुवाद होता है।',
      'दाईं ओर 3-Line Ratio, हिंदी में समझाइए और Counter / Weakness बटन का उपयोग करें।'
    ],
    links: [
      { href: '/my-case/research', labelEn: 'Open AI Legal Research', labelHi: 'AI लीगल रिसर्च खोलें' },
      { href: '/judgments', labelEn: 'Public Judgments', labelHi: 'निर्णय संग्रह' }
    ]
  },
  {
    num: 5,
    icon: <FileText className="w-5 h-5" />,
    accent: 'bg-purple-600 text-white',
    titleEn: 'Manage Documents, Drafting & AI Assistant',
    titleHi: 'डॉक्यूमेंट्स, ड्राफ्टिंग और AI असिस्टेंट उपयोग करें',
    summaryEn: 'Store case PDFs securely and draft notices, replies, and applications faster.',
    summaryHi: 'केस के PDF सुरक्षित रखें और नोटिस, जवाब व प्रार्थना-पत्र तेज़ी से तैयार करें।',
    itemsEn: [
      'Upload pleadings, notices, and orders inside Documents.',
      'Prepare structured legal drafts inside Drafting.',
      'Use AI Assistant for argument structuring, issue checklists, and draft review.'
    ],
    itemsHi: [
      'Documents में याचिका, नोटिस और कोर्ट ऑर्डर सुरक्षित अपलोड करें।',
      'Drafting में नोटिस, जवाब और प्रार्थना-पत्र तैयार करें।',
      'AI Assistant से बहस के बिंदु और ड्राफ्ट सुधार में मदद लें।'
    ],
    links: [
      { href: '/my-case/documents', labelEn: 'Documents', labelHi: 'डॉक्यूमेंट्स' },
      { href: '/my-case/drafting', labelEn: 'Drafting', labelHi: 'ड्राफ्टिंग' },
      { href: '/my-case/ai-assistant', labelEn: 'AI Assistant', labelHi: 'AI असिस्टेंट' }
    ]
  },
  {
    num: 6,
    icon: <CreditCard className="w-5 h-5" />,
    accent: 'bg-slate-700 text-white',
    titleEn: 'Billing, Saved Library, Team & Settings',
    titleHi: 'बिलिंग, लाइब्रेरी, टीम और सेटिंग्स',
    summaryEn: 'Run your chamber cleanly with transparent fee logs and saved research.',
    summaryHi: 'फीस रिकॉर्ड, सेव किए गए जजमेंट और जूनियर/क्लर्क एक्सेस आसानी से मैनेज करें।',
    itemsEn: [
      'Track fees, invoices, and pending payments in Billing.',
      'Revisit bookmarked judgments and notes inside Library.',
      'Configure office members and profile preferences in Team & Settings.'
    ],
    itemsHi: [
      'Billing में क्लाइंट फीस, बिल और बकाया भुगतान दर्ज करें।',
      'Library में सेव किए गए महत्वपूर्ण निर्णय व नोट्स दोबारा देखें।',
      'Team व Settings में स्टाफ एक्सेस और प्रोफ़ाइल अपडेट करें।'
    ],
    links: [
      { href: '/my-case/billing', labelEn: 'Billing', labelHi: 'बिलिंग' },
      { href: '/my-case/library', labelEn: 'Library', labelHi: 'लाइब्रेरी' },
      { href: '/my-case/team', labelEn: 'Team', labelHi: 'टीम' },
      { href: '/my-case/settings', labelEn: 'Settings', labelHi: 'सेटिंग्स' }
    ]
  }
];

export default function NewAdvocateGuidePage() {
  const { locale } = useLanguage();
  const [lang, setLang] = useState<'en' | 'hi'>(locale === 'hi' ? 'hi' : 'en');
  const isHi = lang === 'hi';

  return (
    <div className="container mx-auto px-4 py-10 max-w-5xl space-y-8">
      {/* Header */}
      <div className="bg-gradient-to-br from-slate-900 via-legal-navy to-slate-800 text-white rounded-2xl p-6 sm:p-10 shadow-lg relative overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 relative z-10">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-semibold">
              <BookOpen className="w-3.5 h-3.5" />
              <span>{isHi ? 'नए अधिवक्ता के लिए मार्गदर्शिका' : 'New Advocate Quick-Start Guide'}</span>
            </div>
            <h1 className="font-serif font-bold text-2xl sm:text-4xl leading-tight">
              {isHi
                ? 'अलवर एडवोकेट्स पोर्टल का उपयोग कैसे करें — स्टेप-बाय-स्टेप'
                : 'How to Use Alwar Advocates Portal — Step by Step'}
            </h1>
            <p className="text-sm text-slate-200 leading-relaxed">
              {isHi
                ? 'अकाउंट बनाने से लेकर कोर्ट बहस के लिए सुप्रीम कोर्ट और राजस्थान हाईकोर्ट के निर्णय खोजने तक — हर काम मिनटों में सीखें।'
                : 'From verifying your enrollment and setting up My Case to preparing court arguments with our AI Judgment Reader.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setLang(prev => (prev === 'en' ? 'hi' : 'en'))}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-amber-300 text-xs font-bold transition shrink-0"
          >
            <Languages className="w-4 h-4" />
            <span>{isHi ? 'Read in English' : 'हिंदी में पढ़ें'}</span>
          </button>
        </div>

        <div className="mt-6 flex flex-wrap gap-3 relative z-10">
          <Link
            href="/my-case/research"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm transition shadow"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isHi ? 'AI लीगल रिसर्च शुरू करें' : 'Start AI Legal Research'}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/auth/register"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/25 font-semibold text-xs sm:text-sm transition"
          >
            <UserPlus className="w-4 h-4" />
            <span>{isHi ? 'नया अकाउंट बनाएँ' : 'Create Free Account'}</span>
          </Link>
        </div>
      </div>

      {/* Daily 5-Minute Routine */}
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 space-y-4">
        <h2 className="font-serif font-bold text-lg text-slate-900 flex items-center gap-2">
          <Clock className="w-5 h-5 text-amber-700" />
          <span>{isHi ? 'दैनिक 5-मिनट कोर्ट रूटीन' : 'Daily 5-Minute Court Routine'}</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              step: '1',
              en: 'Open Diary to check today’s hearings.',
              hi: 'सुबह Diary में आज की सुनवाई देखें।'
            },
            {
              step: '2',
              en: 'Search judgment in AI Research & copy brief + Page/Pt.',
              hi: 'AI Research में निर्णय खोजें व Page/Pt. नोट करें।'
            },
            {
              step: '3',
              en: 'Check "Counter / Weakness" before arguments.',
              hi: 'बहस से पहले "Counter / Weakness" जाँचें।'
            },
            {
              step: '4',
              en: 'Update next hearing date in Cases.',
              hi: 'सुनवाई के बाद अगली तारीख Cases में अपडेट करें।'
            }
          ].map(item => (
            <div key={item.step} className="bg-white border border-amber-200/80 rounded-xl p-3.5 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wide text-amber-700 mb-1">
                {isHi ? `चरण ${item.step}` : `Step ${item.step}`}
              </div>
              <p className="text-xs text-slate-800 leading-relaxed font-medium">
                {isHi ? item.hi : item.en}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* 6 Detailed Steps */}
      <div className="space-y-5">
        {STEPS.map(step => (
          <div
            key={step.num}
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition"
          >
            <div className="flex items-start gap-4">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${step.accent}`}>
                {step.icon}
              </div>
              <div className="flex-1 min-w-0 space-y-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {isHi ? `स्टेप ${step.num} / 6` : `Step ${step.num} of 6`}
                  </span>
                  <h3 className="font-serif font-bold text-lg sm:text-xl text-slate-900">
                    {isHi ? step.titleHi : step.titleEn}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                    {isHi ? step.summaryHi : step.summaryEn}
                  </p>
                </div>

                <ul className="space-y-1.5">
                  {(isHi ? step.itemsHi : step.itemsEn).map((line, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs sm:text-sm text-slate-700">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap gap-2 pt-1">
                  {step.links.map(lnk => (
                    <Link
                      key={lnk.href}
                      href={lnk.href}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-800 hover:text-amber-950 text-xs font-semibold transition border border-slate-200"
                    >
                      <span>{isHi ? lnk.labelHi : lnk.labelEn}</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Footer Note */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-xs sm:text-sm text-slate-700">
          <Scale className="w-5 h-5 text-legal-navy shrink-0" />
          <span>
            {isHi
              ? 'नोट: सभी AI सारांश और अनुवाद सहायता के लिए हैं — कोर्ट में पेश करने से पहले मूल PDF निर्णय से मिलान अवश्य करें।'
              : 'Note: AI summaries and translations are research aids — always verify exact quotes against the original court PDF before citing.'}
          </span>
        </div>
        <Link
          href="/forum"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-legal-navy hover:bg-slate-800 text-white text-xs font-bold transition shrink-0"
        >
          <Gavel className="w-3.5 h-3.5" />
          <span>{isHi ? 'फ़ोरम में मदद माँगें' : 'Ask on Forum'}</span>
        </Link>
      </div>
    </div>
  );
}
