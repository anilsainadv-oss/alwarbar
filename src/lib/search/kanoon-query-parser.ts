export interface ParsedKanoonQuery {
  raw: string;
  cleanText: string;
  phrases: string[];
  mustTerms: string[];
  orTerms: string[];
  excludeTerms: string[];
  courtFilter?: 'Supreme Court' | 'High Court';
  benchFilter?: 'Jaipur' | 'Jodhpur';
  yearFilter?: string;
  fromDate?: string;
  toDate?: string;
  authorFilter?: string;
  isCitation: boolean;
  citationNorm?: string;
  detectedSection?: string;
}

/**
 * Indian Kanoon-style query parser.
 * Supports:
 *  - "exact phrase"
 *  - term1 AND term2, term1 OR term2, -exclude
 *  - court:sc | court:supreme | court:hc | court:rajasthan | doctypes:supremecourt
 *  - bench:jaipur | bench:jodhpur
 *  - year:2025 | year:2026
 *  - author:"judge name" | judge:sharma
 *  - Auto-detects citations (e.g. "2025 INSC 1025", "RJHC0100...")
 *  - Auto-detects statutory sections (e.g. "Order 39 Rule 1", "Section 138")
 */
export function parseKanoonQuery(input: string): ParsedKanoonQuery {
  const raw = (input || '').trim();
  let working = raw;

  const phrases: string[] = [];
  const mustTerms: string[] = [];
  const orTerms: string[] = [];
  const excludeTerms: string[] = [];

  let courtFilter: 'Supreme Court' | 'High Court' | undefined;
  let benchFilter: 'Jaipur' | 'Jodhpur' | undefined;
  let yearFilter: string | undefined;
  let fromDate: string | undefined;
  let toDate: string | undefined;
  let authorFilter: string | undefined;

  // Extract structured operators: key:"value" or key:value
  working = working.replace(/\b(court|doctypes?|bench|year|fromdate|todate|author|judge):(?:"([^"]+)"|(\S+))/gi, (_, key, qVal, uVal) => {
    const k = String(key).toLowerCase();
    const v = String(qVal || uVal || '').trim().toLowerCase();
    if (k === 'court' || k === 'doctype' || k === 'doctypes') {
      if (/sc|supreme|insc/.test(v)) courtFilter = 'Supreme Court';
      else if (/hc|high|raj|hcraj|jaipur|jodhpur/.test(v)) courtFilter = 'High Court';
    } else if (k === 'bench') {
      if (/jaipur|jai/.test(v)) benchFilter = 'Jaipur';
      else if (/jodhpur|jodh/.test(v)) benchFilter = 'Jodhpur';
    } else if (k === 'year' && /^\d{4}$/.test(v)) {
      yearFilter = v;
    } else if (k === 'fromdate' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      fromDate = v;
    } else if (k === 'todate' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      toDate = v;
    } else if (k === 'author' || k === 'judge') {
      authorFilter = v;
    }
    return ' ';
  });

  // Extract "exact phrases"
  working = working.replace(/"([^"]+)"/g, (_, p) => {
    const cleanP = String(p).trim();
    if (cleanP.length > 0) phrases.push(cleanP);
    return ' ';
  });

  // Split remaining tokens respecting AND / OR / -exclude
  const tokens = working.split(/\s+/).filter(Boolean);
  let nextIsOr = false;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const upper = tok.toUpperCase();
    if (upper === 'AND') {
      nextIsOr = false;
      continue;
    }
    if (upper === 'OR') {
      nextIsOr = true;
      continue;
    }
    if (tok.startsWith('-') && tok.length > 2) {
      excludeTerms.push(tok.slice(1).toLowerCase());
      nextIsOr = false;
      continue;
    }
    const cleanTok = tok.replace(/[(),;]+/g, '').trim();
    if (cleanTok.length < 2) continue;
    if (nextIsOr) {
      orTerms.push(cleanTok);
      nextIsOr = false;
    } else {
      mustTerms.push(cleanTok);
    }
  }

  // Detect citation
  const isCitation =
    /\b\d{4}\s+INSC\s+\d+\b/i.test(raw) ||
    /\bRJHC\d{6,}\b/i.test(raw) ||
    /\b\[\d{4}\]\s*\d+\s*S\.?C\.?R\.?\s*\d+/i.test(raw) ||
    /\bAIR\s+\d{4}\s+SC\s+\d+\b/i.test(raw);
  const citationNorm = isCitation ? raw.replace(/\s+/g, ' ').trim() : undefined;

  // Detect statutory section reference
  const secMatch =
    raw.match(/\bOrder\s+[IVXLC\d]+(?:\s+Rule\s+\d+[A-Z]?)?/i) ||
    raw.match(/\b(?:Section|Sec\.?|S\.)\s*\d+[A-Z]{0,3}\b/i);
  const detectedSection = secMatch ? secMatch[0].trim() : undefined;

  const cleanText = [...phrases, ...mustTerms, ...orTerms].join(' ').trim();

  return {
    raw,
    cleanText,
    phrases,
    mustTerms,
    orTerms,
    excludeTerms,
    courtFilter,
    benchFilter,
    yearFilter,
    fromDate,
    toDate,
    authorFilter,
    isCitation,
    citationNorm,
    detectedSection
  };
}

/**
 * Extract a short readable snippet centered around the first matching term.
 */
export function buildSnippet(text: string | null | undefined, terms: string[], maxLen = 260): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const lower = clean.toLowerCase();
  let bestIdx = -1;
  for (const t of terms) {
    const idx = lower.indexOf(t.toLowerCase());
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) bestIdx = idx;
  }
  if (bestIdx === -1) return clean.slice(0, maxLen) + '...';
  const start = Math.max(0, bestIdx - 80);
  const end = Math.min(clean.length, start + maxLen);
  return `${start > 0 ? '...' : ''}${clean.slice(start, end)}${end < clean.length ? '...' : ''}`;
}
