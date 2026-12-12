/**
 * Dattam Labs AWS Open Data Connector — Supreme Court of India (INSC / e-SCR)
 * Bucket: s3://indian-supreme-court-judgments (ap-south-1, anonymous public HTTPS read, CC-BY-4.0)
 *
 * Provides CAPTCHA-free, scraper-resilient catch-up & archive ingestion
 * alongside live sci.gov.in discovery.
 */

export const DATTAM_SC_BUCKET = 'indian-supreme-court-judgments';
export const DATTAM_SC_REGION = 'ap-south-1';
export const DATTAM_SC_S3_ORIGIN = `https://${DATTAM_SC_BUCKET}.s3.${DATTAM_SC_REGION}.amazonaws.com`;

export interface DattamScCandidate {
  s3MetadataKey: string;
  s3PdfKey: string;
  s3PdfUrl: string;
  year: string;
  pathId: string;
  cnr?: string;
  caseNumber: string;
  title: string;
  judgeNames: string[];
  judgmentDate: string; // YYYY-MM-DD
  disposalNature: string;
  citation: string;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&#038;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ndash;|&mdash;/g, '-')
    .replace(/&dagger;/g, '')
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

export async function listDattamScMetadataKeys(options: {
  year?: string;
  maxKeys?: number;
} = {}): Promise<string[]> {
  const year = options.year || String(new Date().getFullYear());
  const maxKeys = Math.min(Math.max(options.maxKeys || 200, 1), 1000);
  const prefix = `metadata/json/year=${year}/`;
  const url = `${DATTAM_SC_S3_ORIGIN}/?list-type=2&prefix=${encodeURIComponent(prefix)}&max-keys=${maxKeys}`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'AlwarAdvocatesPortal/2.0 (Legal-Library-Sync)' },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    throw new Error(`Dattam SC S3 list failed (HTTP ${res.status})`);
  }
  const xml = await res.text();
  const keys = Array.from(xml.matchAll(/<Key>([^<]+\.json)<\/Key>/g)).map(m => m[1]);
  // Return newest keys first (higher volume/page numbers appear last lexicographically)
  return keys.reverse();
}

export function parseDattamScMetadata(
  rawJson: Record<string, any>,
  metaKey: string,
  year: string
): DattamScCandidate | null {
  const pathId = String(rawJson.path || '').trim() || (metaKey.split('/').pop() || '').replace(/\.json$/i, '');
  if (!pathId) return null;

  const rawHtml = String(rawJson.raw_html || '');
  const plain = decodeEntities(rawHtml);

  const cnrMatch = rawHtml.match(/id=['"]cnr['"][^>]*value=['"]?([A-Z0-9]+)/i);
  const cnr = cnrMatch?.[1]?.toUpperCase();

  const scrMatch = plain.match(/\[(\d{4})\]\s*\d+\s*S\.C\.R\.\s*\d+/i);
  const inscMatch = (String(rawJson.nc_display || '') + ' ' + plain).match(/\b(\d{4}\s+INSC\s+\d+)\b/i);

  const decisionMatch = plain.match(/Decision Date\s*:\s*(\d{2}-\d{2}-\d{4})/i);
  const judgmentDate = normalizeDdMmYyyy(decisionMatch?.[1]) || `${year}-01-01`;

  const caseNoMatch = plain.match(/Case No\s*:\s*([^|]+?)(?:\s*\||\s*Disposal Nature|$)/i);
  const caseNumber = (caseNoMatch?.[1] || pathId).trim();

  const disposalMatch = plain.match(/Disposal Nature\s*:\s*([^|]+?)(?:\s*\||\s*Bench|$)/i);
  const disposalNature = (disposalMatch?.[1] || '').trim();

  const coramMatch = plain.match(/Coram\s*:\s*([^]+?)(?:\s*Issue for Consideration|\s*Headnotes|\s*Decision Date|$)/i);
  const judgeNames = coramMatch?.[1]
    ? coramMatch[1]
        .replace(/\*+/g, '')
        .split(',')
        .map(j => j.trim())
        .filter(j => j.length > 2 && j.length < 80)
    : [];

  const titleMatch = plain.match(/^(.+?)(?:\s*-\s*\[\d{4}\]\s*\d+\s*S\.C\.R\.|\s*Coram\s*:)/i);
  const baseTitle = (titleMatch?.[1] || caseNumber).trim();

  const citation = inscMatch?.[1] || scrMatch?.[0] || cnr || `SCR-${pathId}`;
  const title = `${baseTitle} (${caseNumber})`;
  const s3PdfKey = `data/pdf/year=${year}/english/${pathId}_EN.pdf`;

  return {
    s3MetadataKey: metaKey,
    s3PdfKey,
    s3PdfUrl: `${DATTAM_SC_S3_ORIGIN}/${s3PdfKey}`,
    year,
    pathId,
    cnr,
    caseNumber,
    title,
    judgeNames,
    judgmentDate,
    disposalNature,
    citation
  };
}

export async function fetchDattamScMetadata(metaKey: string, year: string): Promise<DattamScCandidate | null> {
  const res = await fetch(`${DATTAM_SC_S3_ORIGIN}/${metaKey}`, {
    headers: { 'User-Agent': 'AlwarAdvocatesPortal/2.0 (Legal-Library-Sync)' },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) return null;
  const json = await res.json();
  return parseDattamScMetadata(json, metaKey, year);
}

export async function downloadDattamScPdf(s3PdfKey: string): Promise<Buffer> {
  const res = await fetch(`${DATTAM_SC_S3_ORIGIN}/${s3PdfKey}`, {
    headers: { 'User-Agent': 'AlwarAdvocatesPortal/2.0 (Legal-Library-Sync)' },
    signal: AbortSignal.timeout(25000)
  });
  if (!res.ok) {
    throw new Error(`Dattam SC PDF download failed (HTTP ${res.status})`);
  }
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}
