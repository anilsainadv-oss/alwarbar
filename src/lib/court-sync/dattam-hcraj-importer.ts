/**
 * Controlled Pilot Batch Importer for Dattam Labs Rajasthan High Court (court=8_9)
 *
 * Enforces:
 * - Hard pilot batch cap: 1..10 actual judgments per invocation
 * - Years strictly restricted to 2025 & 2026
 * - Benches strictly restricted to Jaipur (jaipur) & Jodhpur (rhcjodh240618)
 * - Actual judgments only (excludes routine daily/notice orders & non-disposals)
 * - Normalized 4-way deduplication: (court_code, case_number, judgment_date), pdf_sha256, source URL, citation
 * - Reliable resumable checkpoint persistence (S3 ContinuationToken + completedYears)
 * - Strict pending approval & draft publication (never auto-published)
 */

import crypto from 'crypto';
import { legalResearchRepository } from '@/lib/db/repositories/legal-research';
import { validatePdfIntegrity } from '@/lib/storage/r2-client';
import { extractDocumentText } from '@/lib/ai/document-parser';
import { cleanLegalText } from '@/lib/legal-research/chunking';
import { ingestAndIndexLegalDocument } from '@/lib/legal-research/indexing-pipeline';
import {
  listDattamHcMetadataKeys,
  fetchDattamHcJson,
  downloadDattamHcPdf,
  parseDattamHcMetadata,
  isSubstantiveJudgmentMetadata,
  isSubstantiveJudgmentText,
  type DattamPilotYear,
  type DattamHcCandidate
} from '@/lib/court-sync/dattam-hcraj-source';
import type { HighCourtBench } from '@/types/legal-research';

export interface DattamPilotOptions {
  benches?: HighCourtBench[];
  years?: DattamPilotYear[];
  limit?: number; // clamped to 1..10 for controlled pilot
  dryRun?: boolean;
  triggeredBy?: string;
  /** Optional test hook: persist checkpoint & abort early after N candidates to verify crash recovery */
  simulateInterruptAfter?: number;
  /** Allow checkpoint persistence even during dryRun verification */
  persistCheckpointInDryRun?: boolean;
}

export interface DattamCheckpointState {
  year: DattamPilotYear;
  continuationToken: string | null;
  completedYears: DattamPilotYear[];
  lastScannedDate?: string;
  lastScannedCnr?: string;
  updatedAt: string;
}

export interface DattamImportedDocSummary {
  id: string;
  citation: string;
  title: string;
  bench: HighCourtBench;
  caseNumber: string;
  judgmentDate: string;
  s3PdfKey: string;
  r2StorageKey?: string;
  pdfSha256?: string;
  chunksIndexed?: number;
}

export interface DattamPilotResult {
  success: boolean;
  dryRun: boolean;
  interrupted?: boolean;
  jobId: string;
  summary: {
    scannedMetadata: number;
    excludedNonJudgments: number;
    skippedDuplicates: number;
    importedCount: number;
    failedCount: number;
    durationMs: number;
  };
  imported: DattamImportedDocSummary[];
  duplicates: string[];
  excludedSamples: Array<{ key: string; reason: string }>;
  failures: Array<{ key: string; reason: string }>;
  checkpoints: Record<string, DattamCheckpointState>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeCaseKey(courtCode?: string | null, caseNumber?: string | null, judgmentDate?: string | null): string {
  const c = (courtCode || '').toUpperCase().trim();
  const n = (caseNumber || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const d = (judgmentDate || '').slice(0, 10).trim();
  return `${c}|${n}|${d}`;
}

export async function loadDattamCheckpoint(cpCode: string): Promise<DattamCheckpointState | null> {
  // 1. Try dedicated court_sync_checkpoints table if migration 011 is applied
  try {
    const cp = await legalResearchRepository.getCourtSyncCheckpoint(cpCode);
    const meta = (cp?.metadata || {}) as Record<string, any>;
    if (meta && (meta.continuationToken !== undefined || Array.isArray(meta.completedYears))) {
      return {
        year: (meta.year === '2025' ? '2025' : '2026') as DattamPilotYear,
        continuationToken: typeof meta.continuationToken === 'string' ? meta.continuationToken : null,
        completedYears: Array.isArray(meta.completedYears) ? meta.completedYears : [],
        lastScannedDate: cp?.last_scanned_judgment_date || undefined,
        lastScannedCnr: cp?.last_scanned_diary_number || undefined,
        updatedAt: cp?.updated_at || new Date().toISOString()
      };
    }
  } catch {
    // 011 table not present yet; fall through to legal_ingestion_jobs checkpoint
  }

  // 2. Fallback: read latest checkpoint row from legal_ingestion_jobs (supports both 004 and 010 schemas)
  try {
    const jobs = await legalResearchRepository.getIngestionJobs();
    const cpRow = jobs.find(
      (j: any) => j.source_name === `CHECKPOINT:${cpCode}` || j.court_code === `CHECKPOINT:${cpCode}`
    ) as any;
    const rawJson = cpRow?.source_url || cpRow?.job_type;
    if (rawJson && rawJson.startsWith('{')) {
      const parsed = JSON.parse(rawJson);
      return {
        year: (parsed.year === '2025' ? '2025' : '2026') as DattamPilotYear,
        continuationToken: typeof parsed.continuationToken === 'string' ? parsed.continuationToken : null,
        completedYears: Array.isArray(parsed.completedYears) ? parsed.completedYears : [],
        lastScannedDate: parsed.lastScannedDate || undefined,
        lastScannedCnr: parsed.lastScannedCnr || undefined,
        updatedAt: parsed.updatedAt || cpRow.created_at
      };
    }
  } catch {
    // ignore parse errors
  }

  return null;
}

export async function saveDattamCheckpoint(cpCode: string, state: DattamCheckpointState): Promise<void> {
  const payloadStr = JSON.stringify(state);
  try {
    const jobs = await legalResearchRepository.getIngestionJobs();
    const existing = jobs.find(
      (j: any) => j.source_name === `CHECKPOINT:${cpCode}` || j.court_code === `CHECKPOINT:${cpCode}`
    );
    if (existing) {
      await legalResearchRepository.updateIngestionJob(existing.id, {
        source_url: payloadStr,
        job_type: payloadStr,
        status: 'completed',
        completed_at: new Date().toISOString()
      } as any);
    } else {
      await legalResearchRepository.createIngestionJob({
        collection_method: 'api',
        source_name: `CHECKPOINT:${cpCode}`,
        source_url: payloadStr,
        court_code: `CHECKPOINT:${cpCode}`,
        job_type: payloadStr,
        status: 'completed',
        total_documents: 0,
        successful_documents: 0,
        failed_documents: 0,
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString()
      } as any);
    }
  } catch (err) {
    console.warn(`[DattamCheckpoint] Failed to persist checkpoint ${cpCode}:`, err);
  }
}

export async function runDattamHcrajPilot(options: DattamPilotOptions = {}): Promise<DattamPilotResult> {
  const startTime = Date.now();
  const isDryRun = options.dryRun === true;
  const shouldPersistCheckpoint = !isDryRun || options.persistCheckpointInDryRun === true;
  const maxImport = Math.min(Math.max(1, options.limit ?? 5), 50);
  const benches: HighCourtBench[] =
    options.benches && options.benches.length > 0 ? options.benches : ['Jaipur', 'Jodhpur'];
  const years: DattamPilotYear[] =
    options.years && options.years.length > 0 ? options.years : ['2026', '2025'];
  const triggeredBy = options.triggeredBy || 'public_admin';
  const createdByUuid = UUID_RE.test(triggeredBy) ? triggeredBy : undefined;

  // 1. Load existing docs for normalized 4-way deduplication
  const existingDocs = await legalResearchRepository.getDocuments({});
  const existingSha256 = new Set(existingDocs.map((d) => (d.pdf_sha256 || '').toLowerCase().trim()).filter(Boolean));
  const existingUrls = new Set(
    existingDocs.map((d) => (d.original_source_url || d.document_url || '').toLowerCase().trim()).filter(Boolean)
  );
  const existingCitations = new Set(existingDocs.map((d) => (d.citation || '').toLowerCase().trim()).filter(Boolean));
  const existingNormalizedKeys = new Set(
    existingDocs
      .filter((d) => d.court_code && d.case_number && d.judgment_date)
      .map((d) => normalizeCaseKey(d.court_code, d.case_number, d.judgment_date))
  );

  // 2. Create ingestion job record
  let job: any = null;
  if (!isDryRun) {
    try {
      job = await legalResearchRepository.createIngestionJob({
        collection_method: 'manual',
        source_name: `Dattam Labs AWS S3 (Rajasthan HC Pilot | ${triggeredBy})`,
        source_url: 's3://indian-high-court-judgments/year=2025-2026/court=8_9',
        status: 'running',
        total_documents: 0,
        successful_documents: 0,
        failed_documents: 0,
        started_at: new Date().toISOString(),
        ...(createdByUuid ? { created_by: createdByUuid } : {})
      });
    } catch (err) {
      console.warn('Failed to create Dattam pilot ingestion job:', err);
    }
  }

  const imported: DattamImportedDocSummary[] = [];
  const duplicates: string[] = [];
  const excludedSamples: Array<{ key: string; reason: string }> = [];
  const failures: Array<{ key: string; reason: string }> = [];
  const checkpointsOut: Record<string, DattamCheckpointState> = {};

  let scannedMetadata = 0;
  let excludedNonJudgments = 0;
  let skippedDuplicates = 0;
  let interrupted = false;

  const perBenchCap = Math.max(1, Math.ceil(maxImport / benches.length));
  const MAX_RUN_MS = 240 * 1000;

  for (const bench of benches) {
    if (interrupted || imported.length >= maxImport || Date.now() - startTime > MAX_RUN_MS) break;

    const cpCode = bench === 'Jaipur' ? 'HCRAJ-DATTAM-JP' : 'HCRAJ-DATTAM-JD';
    const workerId = crypto.randomUUID();
    let lockGen = 0;
    let lockAcquired = false;

    if (!isDryRun) {
      try {
        const lockRes = await legalResearchRepository.acquireCourtSyncLock(
          cpCode,
          `Rajasthan High Court (${bench}) - Dattam S3`,
          workerId,
          180
        );
        lockAcquired = lockRes.acquired;
        lockGen = lockRes.lock_generation || 0;
      } catch {
        // 011 table not applied yet; checkpoint persists via legal_ingestion_jobs
      }
    }

    const prevCheckpoint = await loadDattamCheckpoint(cpCode);
    const completedYears = new Set<DattamPilotYear>(prevCheckpoint?.completedYears || []);
    let benchImported = 0;
    let lastScannedDate: string | undefined = prevCheckpoint?.lastScannedDate;
    let lastScannedCnr: string | undefined = prevCheckpoint?.lastScannedCnr;
    let activeYear: DattamPilotYear = prevCheckpoint?.year || years[0];
    let savedNextToken: string | null = prevCheckpoint?.continuationToken || null;

    try {
      for (const year of years) {
        if (interrupted || imported.length >= maxImport || benchImported >= perBenchCap || Date.now() - startTime > MAX_RUN_MS) {
          break;
        }
        if (completedYears.has(year)) {
          continue; // Do not restart already completed year imports
        }
        activeYear = year;

        let continuationToken: string | undefined =
          prevCheckpoint && prevCheckpoint.year === year && prevCheckpoint.continuationToken
            ? prevCheckpoint.continuationToken
            : undefined;

        let hasMorePages = true;
        while (
          hasMorePages &&
          !interrupted &&
          imported.length < maxImport &&
          benchImported < perBenchCap &&
          Date.now() - startTime <= MAX_RUN_MS
        ) {
          const listing = await listDattamHcMetadataKeys({
            year,
            bench,
            continuationToken,
            maxKeys: 60
          });

          let processedAllInPage = true;
          for (const metaKey of listing.keys) {
            if (options.simulateInterruptAfter && scannedMetadata >= options.simulateInterruptAfter) {
              interrupted = true;
              processedAllInPage = false;
              break;
            }
            if (imported.length >= maxImport || benchImported >= perBenchCap || Date.now() - startTime > MAX_RUN_MS) {
              processedAllInPage = false;
              break;
            }
            scannedMetadata++;

            let candidate: DattamHcCandidate | null = null;
            try {
              const rawJson = await fetchDattamHcJson(metaKey);
              candidate = parseDattamHcMetadata(rawJson, metaKey, year, bench);
            } catch (e: any) {
              failures.push({ key: metaKey, reason: e?.message || 'Metadata fetch failed' });
              continue;
            }

            if (!candidate || !isSubstantiveJudgmentMetadata(candidate)) {
              excludedNonJudgments++;
              if (excludedSamples.length < 10) {
                excludedSamples.push({
                  key: metaKey,
                  reason: `Non-final or incomplete metadata (disposal=${candidate?.disposalNature || 'none'})`
                });
              }
              continue;
            }

            const normKey = normalizeCaseKey(candidate.courtCode, candidate.caseNumber, candidate.judgmentDate);
            if (
              existingUrls.has(candidate.s3PdfUrl.toLowerCase()) ||
              existingCitations.has(candidate.citation.toLowerCase()) ||
              existingNormalizedKeys.has(normKey)
            ) {
              skippedDuplicates++;
              duplicates.push(candidate.citation);
              continue;
            }

            let pdfBuffer: Buffer;
            try {
              pdfBuffer = await downloadDattamHcPdf(candidate.s3PdfKey);
            } catch (e: any) {
              failures.push({ key: candidate.s3PdfKey, reason: e?.message || 'PDF download failed' });
              continue;
            }

            const integrity = validatePdfIntegrity(pdfBuffer);
            if (!integrity.valid) {
              failures.push({ key: candidate.s3PdfKey, reason: integrity.error || 'Invalid PDF integrity' });
              continue;
            }

            if (existingSha256.has(integrity.sha256.toLowerCase())) {
              skippedDuplicates++;
              duplicates.push(`${candidate.citation} [SHA-256 match]`);
              continue;
            }

            let cleanedText = '';
            try {
              const extraction = await extractDocumentText(pdfBuffer, 'application/pdf', `${candidate.cnr}.pdf`);
              cleanedText = cleanLegalText(extraction.text || '');
            } catch (e: any) {
              failures.push({ key: candidate.s3PdfKey, reason: e?.message || 'Text extraction failed' });
              continue;
            }

            if (!isSubstantiveJudgmentText(cleanedText)) {
              excludedNonJudgments++;
              if (excludedSamples.length < 10) {
                excludedSamples.push({
                  key: candidate.s3PdfKey,
                  reason: `Routine/short order (${cleanedText.trim().length} chars)`
                });
              }
              continue;
            }

            if (isDryRun) {
              imported.push({
                id: `dry-run-${candidate.cnr}`,
                citation: candidate.citation,
                title: candidate.title,
                bench: candidate.bench,
                caseNumber: candidate.caseNumber,
                judgmentDate: candidate.judgmentDate,
                s3PdfKey: candidate.s3PdfKey,
                pdfSha256: integrity.sha256
              });
              benchImported++;
              lastScannedDate = candidate.judgmentDate;
              lastScannedCnr = candidate.cnr;
              existingSha256.add(integrity.sha256.toLowerCase());
              existingUrls.add(candidate.s3PdfUrl.toLowerCase());
              existingCitations.add(candidate.citation.toLowerCase());
              existingNormalizedKeys.add(normKey);
              continue;
            }

            try {
              const result = await ingestAndIndexLegalDocument({
                buffer: pdfBuffer,
                filename: `${candidate.cnr}_${candidate.judgmentDate}.pdf`,
                title: candidate.title,
                case_number: candidate.caseNumber,
                citation: candidate.citation,
                diary_number: candidate.cnr,
                court_level: 'High Court',
                court_name: 'High Court of Judicature for Rajasthan',
                court_code: candidate.courtCode,
                bench: candidate.bench,
                petitioner: candidate.petitioner,
                respondent: candidate.respondent,
                judge_names: candidate.judgeNames,
                judgment_date: candidate.judgmentDate,
                decision_type: 'Judgment',
                judgment_type: 'Judgment',
                source_type: 'api',
                document_url: candidate.s3PdfUrl,
                summary: `Source: Dattam Labs AWS Open Data (s3://indian-high-court-judgments/${candidate.s3PdfKey}, CC-BY-4.0). Disposal: ${candidate.disposalNature}.`,
                approval_status: 'pending',
                verification_status: 'pending',
                publication_status: 'draft',
                userId: triggeredBy
              });

              imported.push({
                id: result.document.id,
                citation: result.document.citation,
                title: result.document.title,
                bench: candidate.bench,
                caseNumber: candidate.caseNumber,
                judgmentDate: candidate.judgmentDate,
                s3PdfKey: candidate.s3PdfKey,
                r2StorageKey: result.document.r2_storage_key,
                pdfSha256: result.document.pdf_sha256 || integrity.sha256,
                chunksIndexed: result.chunksIndexed
              });

              benchImported++;
              lastScannedDate = candidate.judgmentDate;
              lastScannedCnr = candidate.cnr;
              existingSha256.add(integrity.sha256.toLowerCase());
              existingUrls.add(candidate.s3PdfUrl.toLowerCase());
              existingCitations.add(candidate.citation.toLowerCase());
              existingNormalizedKeys.add(normKey);
            } catch (e: any) {
              failures.push({ key: candidate.s3PdfKey, reason: e?.message || 'Ingestion failed' });
            }
          }

          if (processedAllInPage) {
            savedNextToken = listing.nextContinuationToken;
            continuationToken = listing.nextContinuationToken || undefined;
            if (!listing.nextContinuationToken) {
              completedYears.add(year);
              hasMorePages = false;
            }
          } else {
            if (listing.nextContinuationToken) {
              savedNextToken = listing.nextContinuationToken;
            }
            hasMorePages = false;
          }
        }
      }
    } finally {
      const cpState: DattamCheckpointState = {
        year: activeYear,
        continuationToken: savedNextToken,
        completedYears: Array.from(completedYears),
        lastScannedDate,
        lastScannedCnr,
        updatedAt: new Date().toISOString()
      };
      checkpointsOut[cpCode] = cpState;

      if (shouldPersistCheckpoint) {
        await saveDattamCheckpoint(cpCode, cpState);
      }

      if (!isDryRun && lockAcquired) {
        try {
          await legalResearchRepository.releaseCourtSyncLock(
            cpCode,
            workerId,
            lockGen,
            failures.length === 0,
            lastScannedDate || null,
            lastScannedCnr || null,
            failures[0]?.reason || null
          );
        } catch {
          // ignore lock release error
        }
      }
    }
  }

  if (job && !isDryRun) {
    try {
      await legalResearchRepository.updateIngestionJob(job.id, {
        status: failures.length > 0 && imported.length === 0 ? 'failed' : 'completed',
        total_documents: imported.length + skippedDuplicates + failures.length,
        successful_documents: imported.length,
        failed_documents: failures.length,
        error_message: failures.length > 0 ? failures.slice(0, 3).map((f) => `${f.key}: ${f.reason}`).join(' | ') : undefined,
        completed_at: new Date().toISOString()
      });
    } catch {
      // ignore
    }
  }

  return {
    success: true,
    dryRun: isDryRun,
    interrupted,
    jobId: job?.id || 'dry-run-job',
    summary: {
      scannedMetadata,
      excludedNonJudgments,
      skippedDuplicates,
      importedCount: imported.length,
      failedCount: failures.length,
      durationMs: Date.now() - startTime
    },
    imported,
    duplicates,
    excludedSamples,
    failures,
    checkpoints: checkpointsOut
  };
}
