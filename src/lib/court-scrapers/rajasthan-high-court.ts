/**
 * Official Rajasthan High Court Source Connector (updated)
 * Target: https://hcraj.nic.in/cishcraj-jp/JudgementFilters/ (Jaipur)
 *         https://hcraj.nic.in/cishcraj-jod/JudgementFilters/ (Jodhpur)
 */

import { validatePdfIntegrity } from '../storage/r2-client';
import { ingestAndIndexLegalDocument } from '../legal-research/indexing-pipeline';
import { legalResearchRepository } from '../db/repositories/legal-research';
import type { LegalDocument, HighCourtBench } from '@/types/legal-research';

export interface RajasthanHighCourtSearchParams {
  bench?: 'Jaipur' | 'Jodhpur' | 'All';
  dateFrom?: string;
  dateTo?: string;
  caseType?: string;
  partyName?: string;
  advocateName?: string;
  judgeName?: string;
  decisionType?: 'Judgment' | 'Order' | 'All';
  reportableOnly?: boolean;
  citationNumber?: string;
  rjjpNumber?: string;
  limit?: number;
}

export interface OfficialCourtJudgmentCandidate {
  source: 'Rajasthan High Court' | 'Supreme Court of India';
  courtCode: 'HCRAJ-JP' | 'HCRAJ-JD' | 'INSC';
  courtName: string;
  bench: HighCourtBench | string | null;
  caseType: string;
  caseNumber: string;
  diaryNumber?: string;
  caseTitle: string;
  petitioner?: string;
  respondent?: string;
  advocateNames?: string[];
  judgeNames: string[];
  judgmentDate: string;
  citation: string;
  reportableStatus: boolean;
  decisionType: 'Judgment' | 'Order';
  officialSourceUrl: string;
  officialPdfUrl?: string;
  summary?: string;
  fullText?: string;
  requiresManualCaptcha: boolean;
}

export interface RajasthanSearchResponse {
  success: boolean;
  sourceUrl: string;
  candidates: OfficialCourtJudgmentCandidate[];
  totalFound: number;
  captchaStatus: {
    challenged: boolean;
    message?: string;
  };
  filterEcho: RajasthanHighCourtSearchParams;
}

/**
 * Local database me search (live portal search abhi nahi hai)
 */
export async function searchRajasthanHighCourt(
  params: RajasthanHighCourtSearchParams
): Promise<RajasthanSearchResponse> {
  const bench = params.bench || 'Jaipur';
  const baseUrl = bench === 'Jodhpur'
    ? 'https://hcraj.nic.in/cishcraj-jod/JudgementFilters/'
    : 'https://hcraj.nic.in/cishcraj-jp/JudgementFilters/';

  const candidates: OfficialCourtJudgmentCandidate[] = [];

  const existingDocs = await legalResearchRepository.getDocuments({
    court_level: 'High Court'
  });

  const matchedExisting = existingDocs.filter(d => {
    if (params.bench && params.bench !== 'All' && d.bench !== params.bench) return false;
    if (params.caseType && !(d.case_type || d.case_number || '').toLowerCase().includes(params.caseType.toLowerCase())) return false;
    if (params.partyName) {
      const partyStr = Array.isArray(d.parties) ? d.parties.join(' ') : (d.parties || d.title);
      if (!partyStr.toLowerCase().includes(params.partyName.toLowerCase())) return false;
    }
    if (params.judgeName) {
      const judgesStr = Array.isArray(d.judge_names) ? d.judge_names.join(' ') : (d.judge_names || '');
      if (!judgesStr.toLowerCase().includes(params.judgeName.toLowerCase())) return false;
    }
    if (params.citationNumber && !d.citation.toLowerCase().includes(params.citationNumber.toLowerCase())) return false;
    if (params.dateFrom && d.judgment_date && d.judgment_date < params.dateFrom) return false;
    if (params.dateTo && d.judgment_date && d.judgment_date > params.dateTo) return false;
    return true;
  });

  for (const doc of matchedExisting) {
    candidates.push({
      source: 'Rajasthan High Court',
      courtCode: doc.court_code === 'HCRAJ-JD' ? 'HCRAJ-JD' : 'HCRAJ-JP',
      courtName: doc.court_name,
      bench: (doc.bench as any) || (doc.court_name.includes('Jodhpur') ? 'Jodhpur' : 'Jaipur'),
      caseType: doc.case_type || 'Civil / Criminal',
      caseNumber: doc.case_number || 'D.B. Reference',
      caseTitle: doc.title,
      petitioner: Array.isArray(doc.parties) ? doc.parties[0] : (doc.parties || doc.title.split(' v. ')[0]),
      respondent: Array.isArray(doc.parties) ? doc.parties[1] : (doc.parties || doc.title.split(' v. ')[1]),
      judgeNames: Array.isArray(doc.judge_names) ? doc.judge_names : [doc.judge_names || "Hon'ble Court"],
      judgmentDate: doc.judgment_date || '',
      citation: doc.citation,
      reportableStatus: doc.reportable_status ?? true,
      decisionType: (doc.decision_type as any) || 'Judgment',
      officialSourceUrl: doc.original_source_url || doc.document_url || baseUrl,
      officialPdfUrl: doc.document_url || undefined,
      summary: doc.summary,
      fullText: doc.full_text,
      requiresManualCaptcha: false
    });
  }

  let challengedByCaptcha = false;
  let captchaMessage: string | undefined;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    const res = await fetch(baseUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-IN,en;q=0.9,hi;q=0.8'
      },
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (res.ok) {
      const html = await res.text();
      if (html.includes('captcha') || html.includes('Captcha') || html.includes('security code')) {
        challengedByCaptcha = true;
        captchaMessage = 'Rajasthan High Court portal requires optical CAPTCHA verification for direct search queries.';
      }
    }
  } catch {
    challengedByCaptcha = true;
    captchaMessage = 'Direct portal query timed out or is protected. Use the Manual Import / PDF URL option below.';
  }

  return {
    success: true,
    sourceUrl: baseUrl,
    candidates: candidates.slice(0, params.limit || 20),
    totalFound: candidates.length,
    captchaStatus: {
      challenged: challengedByCaptcha,
      message: captchaMessage
    },
    filterEcho: params
  };
}

/**
 * Manual PDF import. Pipeline hi R2 upload, text extraction, metadata,
 * chunks aur Pending entry karta hai. Title/citation/date optional hain,
 * PDF text se nikale jayenge.
 */
export async function importRajasthanJudgmentFromBuffer(params: {
  buffer: Buffer;
  filename?: string;
  title?: string;
  citation?: string;
  caseNumber?: string;
  bench?: HighCourtBench | null;
  judgmentDate?: string;
  judgeNames?: string[];
  parties?: string[];
  statutes?: string[];
  legalSubjects?: string[];
  officialSourceUrl?: string;
  adminUserId?: string;
}): Promise<LegalDocument> {
  const integrity = validatePdfIntegrity(params.buffer);
  if (!integrity.valid) {
    throw new Error(`Invalid PDF: ${integrity.error}`);
  }

  const bench: 'Jaipur' | 'Jodhpur' = params.bench === 'Jodhpur' ? 'Jodhpur' : 'Jaipur';
  const courtName = `High Court of Judicature for Rajasthan, Bench at ${bench}`;

  const result = await ingestAndIndexLegalDocument({
    buffer: params.buffer,
    filename: params.filename || 'judgment.pdf',
    mimeType: 'application/pdf',
    title: params.title || undefined,
    citation: params.citation || undefined,
    case_number: params.caseNumber || undefined,
    court_level: 'High Court',
    court_name: courtName,
    bench,
    judgment_date: params.judgmentDate || undefined,
    judge_names: params.judgeNames,
    parties: params.parties,
    statutes: params.statutes,
    legal_subjects: params.legalSubjects,
    source_type: 'manual',
    document_url: params.officialSourceUrl || undefined,
    approval_status: 'pending',
    publication_status: 'draft',
    userId: params.adminUserId,
    userRole: 'public_admin'
  });

  return result.document;
}

/**
 * URL se PDF lekar manual import jaisa hi process.
 */
export async function importRajasthanJudgmentByUrl(params: {
  pdfUrl: string;
  title?: string;
  citation?: string;
  caseNumber?: string;
  bench?: HighCourtBench | null;
  judgmentDate?: string;
  judgeNames?: string[];
  adminUserId?: string;
}): Promise<LegalDocument> {
  const res = await fetch(params.pdfUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    }
  });

  if (!res.ok) {
    throw new Error(`Failed to retrieve official court PDF from URL: HTTP ${res.status}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());

  return await importRajasthanJudgmentFromBuffer({
    buffer,
    filename: params.pdfUrl.split('/').pop() || 'judgment.pdf',
    title: params.title,
    citation: params.citation,
    caseNumber: params.caseNumber,
    bench: params.bench,
    judgmentDate: params.judgmentDate,
    judgeNames: params.judgeNames,
    officialSourceUrl: params.pdfUrl,
    adminUserId: params.adminUserId
  });
}