/**
 * Dattam Labs AWS Open Data Connector — Rajasthan High Court (court=8_9)
 * Bucket: s3://indian-high-court-judgments (ap-south-1, anonymous public HTTPS read, CC-BY-4.0)
 *
 * Strictly scoped to:
 *   - Court ID: court=8_9 (High Court of Rajasthan)
 *   - Benches:  jaipur (HCRAJ-JP) and rhcjodh240618 (HCRAJ-JD)
 *   - Years:    2025, 2026
 */

import type { HighCourtBench } from '@/types/legal-research';

export const DATTAM_HC_BUCKET = 'indian-high-court-judgments';
export const DATTAM_HC_REGION = 'ap-south-1';
export const DATTAM_HC_S3_ORIGIN = `https://${DATTAM_HC_BUCKET}.s3.${DATTAM_HC_REGION}.amazonaws.com`;
export const DATTAM_RJ_COURT_ID = '8_9';

export type DattamBenchSlug = 'jaipur' | 'rhcjodh240618';
export type DattamPilotYear = '2025' | '2026';

export const DATTAM_RJ_BENCHES: Record<HighCourtBench, { slug: DattamBenchSlug; courtCode: 'HCRAJ-JP' | 'HCRAJ-JD' }> = {
  Jaipur: { slug: 'jaipur', courtCode: 'HCRAJ-JP' },
  Jodhpur: { slug: 'rhcjodh240618', courtCode: 'HCRAJ-JD' }
};

export interface DattamHcCandidate {
  s3MetadataKey: string;
  s3PdfKey: string;
  s3PdfUrl: string;
  s3MetadataUrl: string;
  year: DattamPilotYear;
  bench: HighCourtBench;
  benchSlug: DattamBenchSlug;
  courtCode: 'HCRAJ-JP' | 'HCRAJ-JD';
  cnr: string;
  caseNumber: string;
  title: string;
  petitioner?: string;
  respondent?: string;
  judgeNames: string[];
  judgmentDate: string; // YYYY-MM-DD
  disposalNature: string;
  citation: string;
}

const ALLOWED_FINAL_DISPOSALS = new Set([
  'ALLOWED',
  'DISPOSED',
  'DISMISSED',
  'PARTLY ALLOWED',
  'QUASHED',
  'SETTLED',
  'DECREED',
  'ACQUITTED',
  'CONVICTED',
  'REJECTED'
]);

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&#038;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDdMmYyyy(input?: string): string | null {
  if (!input) return null;
  const m = input.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function isSubstantiveJudgmentMetadata(candidate: DattamHcCandidate): boolean {
  const disposal = candidate.disposalNature.toUpperCase().trim();
  if (!ALLOWED_FINAL_DISPOSALS.has(disposal)) return false;
  if (!candidate.cnr || !candidate.judgmentDate) return false;
  const label = `${candidate.caseNumber} ${candidate.title}`;
  if (/adjournment|daily\s+order|cause\s+list/i.test(label)) return false;
  // Exclude routine bail, suspension-of-sentence, and interlocutory applications to preserve free-tier storage
  if (
    /\b(bail\s+application|anticipatory\s+bail|interim\s+bail|suspension\s+of\s+sentence|stay\s+application|restoration\s+application|recalling\s+application|condonation\s+of\s+delay)\b/i.test(
      label
    )
  ) {
    return false;
  }
  return true;
}

export function isSubstantiveJudgmentText(cleanedText: string): boolean {
  const trimmed = cleanedText.trim();
  const len = trimmed.length;
  // Require substantive multi-page judgment length (~500+ words); 1-2 page routine orders are typically < 3500 chars
  if (len < 3500) return false;

  // Reject explicit Rajasthan HC "Order" PDFs (mirroring SC type=j vs type=o)
  const headerSlice = trimmed.slice(0, 4000);
  const hasJudgmentHeading = /(?:^|\n)\s*J\s*U\s*D\s*G\s*M\s*E\s*N\s*T\s*(?:\n|$)/i.test(headerSlice);
  const hasOrderHeading = /(?:^|\n)\s*O\s*R\s*D\s*E\s*R\s*(?:\n|$)/i.test(headerSlice);
  if (hasOrderHeading && !hasJudgmentHeading) {
    return false;
  }

  // Require an explicit "Judgment" heading (or long reasoned "Judgment / Order" >= 5000 chars)
  const hasCombinedHeading = /(?:^|\n)\s*Judgment\s*\/\s*Order\s*(?:\n|$)/i.test(headerSlice);
  if (!hasJudgmentHeading && !(hasCombinedHeading && len >= 5000)) {
    return false;
  }

  // Exclude non-merit summary disposals (withdrawn, infructuous, default, routine bail grant)
  if (
    len < 6500 &&
    /\b(dismissed\s+as\s+withdrawn|dismissed\s+for\s+non[- ]prosecution|dismissed\s+in\s+default|rendered\s+infructuous|become\s+infructuous|released\s+on\s+bail)\b/i.test(
      trimmed
    )
  ) {
    return false;
  }

  // Exclude routine procedural listing orders
  if (len < 5000 && /\b(list\s+after|put\s+up\s+on|adjourned\s+to|issue\s+notice)\b/i.test(trimmed)) {
    return false;
  }

  return true;
}

export function parseDattamHcMetadata(
  rawJson: Record<string, any>,
  metaKey: string,
  year: DattamPilotYear,
  bench: HighCourtBench
): DattamHcCandidate | null {
  if (rawJson.downloaded === false || !rawJson.pdf_link) return null;

  const { slug: benchSlug, courtCode } = DATTAM_RJ_BENCHES[bench];
  const fileName = metaKey.split('/').pop() || '';
  const baseName = fileName.replace(/\.json$/i, '');
  if (!baseName) return null;

  const s3PdfKey = `data/pdf/year=${year}/court=${DATTAM_RJ_COURT_ID}/bench=${benchSlug}/${baseName}.pdf`;
  const plain = decodeEntities(String(rawJson.raw_html || ''));

  const cnrMatch = plain.match(/\bCNR\s*:\s*(RJHC[A-Z0-9]+)/i) || baseName.match(/^(RJHC[A-Z0-9]+)/i);
  const cnr = (cnrMatch?.[1] || baseName.split('_')[0]).toUpperCase();

  const decisionMatch = plain.match(/Decision Date\s*:\s*(\d{2}-\d{2}-\d{4})/i);
  const fileDateMatch = baseName.match(/_(\d{4}-\d{2}-\d{2})$/);
  const judgmentDate =
    normalizeDdMmYyyy(decisionMatch?.[1]) ||
    fileDateMatch?.[1] ||
    `${year}-01-01`;

  const disposalMatch = plain.match(/Disposal Nature\s*:\s*([A-Z\s]+?)(?:\s+Court\s*:|$)/i);
  const disposalNature = (disposalMatch?.[1] || '').trim();

  const judgeMatch = plain.match(/Judge\s*:\s*([^]+?)(?:\s+JUDICATURE\s+FOR\s+RAJASTHAN|\s+CNR\s*:|$)/i);
  const judgeNames = judgeMatch?.[1]
    ? judgeMatch[1]
        .split(',')
        .map((j) => j.trim())
        .filter((j) => j.length > 2 && j.length < 80)
    : [];

  const titleMatch = plain.match(/^(.+?)\s+Judge\s*:/i);
  const rawTitle = (titleMatch?.[1] || '').trim();

  const detailedCaseMatch = plain.match(
    /((?:S\.B\.|D\.B\.)\s+[^\n]+?\s+No\.?\s*[\d/]+\d{4})/i
  );
  const shortCaseMatch = rawTitle.match(/^([A-Z.()]+\/\d+\/\d{4})\s+of\s+(.+)$/i);
  const caseNumber = (detailedCaseMatch?.[1] || shortCaseMatch?.[1] || cnr).trim();

  let petitioner: string | undefined;
  let respondent: string | undefined;
  const partySource = shortCaseMatch?.[2] || rawTitle;
  const vsParts = partySource.split(/\s+(?:Vs\.?|versus)\s+/i);
  if (vsParts.length >= 2) {
    petitioner = vsParts[0].trim();
    respondent = vsParts.slice(1).join(' Vs ').trim();
  }

  const title = rawTitle.length > 5
    ? `${rawTitle} - Rajasthan High Court (${bench}) - ${judgmentDate}`
    : `${caseNumber} - Rajasthan High Court (${bench}) - ${judgmentDate}`;

  // Use official CNR-backed citation identifier (unique & non-empty)
  const citation = `${cnr} (${caseNumber})`;

  return {
    s3MetadataKey: metaKey,
    s3PdfKey,
    s3PdfUrl: `${DATTAM_HC_S3_ORIGIN}/${s3PdfKey}`,
    s3MetadataUrl: `${DATTAM_HC_S3_ORIGIN}/${metaKey}`,
    year,
    bench,
    benchSlug,
    courtCode,
    cnr,
    caseNumber,
    title,
    petitioner,
    respondent,
    judgeNames,
    judgmentDate,
    disposalNature,
    citation
  };
}

export async function listDattamHcMetadataKeys(params: {
  year: DattamPilotYear;
  bench: HighCourtBench;
  continuationToken?: string;
  maxKeys?: number;
}): Promise<{ keys: string[]; nextContinuationToken: string | null }> {
  const { slug } = DATTAM_RJ_BENCHES[params.bench];
  const prefix = `metadata/json/year=${params.year}/court=${DATTAM_RJ_COURT_ID}/bench=${slug}/`;
  const url = new URL(`${DATTAM_HC_S3_ORIGIN}/`);
  url.searchParams.set('list-type', '2');
  url.searchParams.set('prefix', prefix);
  url.searchParams.set('max-keys', String(params.maxKeys || 40));
  if (params.continuationToken) {
    url.searchParams.set('continuation-token', params.continuationToken);
  }

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(20000) });
  if (!res.ok) {
    throw new Error(`Dattam S3 ListObjectsV2 failed (HTTP ${res.status})`);
  }
  const xml = await res.text();
  const keys = [...xml.matchAll(/<Key>([^<]+\.json)<\/Key>/g)].map((m) => m[1]);
  const nextTokenMatch = xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/);
  return {
    keys,
    nextContinuationToken: nextTokenMatch ? nextTokenMatch[1].replace(/&amp;/g, '&') : null
  };
}

export async function fetchDattamHcJson(metaKey: string): Promise<Record<string, any>> {
  const res = await fetch(`${DATTAM_HC_S3_ORIGIN}/${metaKey}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch S3 metadata ${metaKey} (HTTP ${res.status})`);
  }
  return res.json();
}

export async function downloadDattamHcPdf(s3PdfKey: string): Promise<Buffer> {
  const res = await fetch(`${DATTAM_HC_S3_ORIGIN}/${s3PdfKey}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch S3 PDF ${s3PdfKey} (HTTP ${res.status})`);
  }
  const raw = Buffer.from(await res.arrayBuffer());
  const idx = raw.subarray(0, 1024).indexOf('%PDF-');
  if (idx < 0) {
    throw new Error(`S3 object ${s3PdfKey} is not a valid %PDF- binary`);
  }
  return idx === 0 ? raw : raw.subarray(idx);
}
