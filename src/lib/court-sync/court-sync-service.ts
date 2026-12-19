import { legalResearchRepository } from '@/lib/db/repositories/legal-research';
import { localDb } from '@/lib/db';
import { 
  uploadPdfToR2, 
  generateR2StorageKey, 
  validatePdfIntegrity, 
  isR2Configured 
} from '@/lib/storage/r2-client';
import { ingestAndIndexLegalDocument } from '@/lib/legal-research/indexing-pipeline';
import { extractDocumentText } from '@/lib/ai/document-parser';
import { cleanLegalText } from '@/lib/legal-research/chunking';
import {
  discoverLatestSciJudgments,
  downloadSciPdf,
  buildSciMetadata,
  type LiveSciCandidate
} from '@/lib/court-sync/live-sci-source';
import {
  listDattamScMetadataKeys,
  fetchDattamScMetadata,
  downloadDattamScPdf
} from '@/lib/court-sync/dattam-sc-source';
import { runDattamHcrajPilot } from '@/lib/court-sync/dattam-hcraj-importer';
import crypto from 'crypto';
import https from 'https';

export interface CourtSyncMetrics {
  courtCode: 'INSC' | 'HCRAJ';
  courtName: string;
  sourceUrl: string;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'challenged';
  lastSyncAttemptAt: string | null;
  lastSuccessfulSyncAt: string | null;
  newJudgmentsFound: number;
  successfullyDownloaded: number;
  duplicateRecords: number;
  failedDownloads: number;
  captchaDetected: boolean;
  lastErrorMessage?: string | null;
}

export interface CronTelemetry {
  status: 'active' | 'inactive' | 'never_run';
  expectedIntervalHours: number;
  lastAutoCronAt: string | null;
  lastManualSyncAt: string | null;
  nextExpectedCronAt: string | null;
  overdueHours: number | null;
  recentAutoRunsCount: number;
  source: 'database' | 'none';
}

export interface SyncDashboardState {
  supremeCourt: CourtSyncMetrics;
  rajasthanHighCourt: CourtSyncMetrics;
  cron: CronTelemetry;
  global: {
    totalPendingApproval: number;
    totalPublished: number;
    totalDocuments: number;
    lastSyncTime: string | null;
    scheduleInterval: string;
    nextScheduledSyncAt: string | null;
    rateLimitCooldownSeconds: number;
  };
  recentJobs: Array<{
    id: string;
    collection_method?: string;
    source_name?: string | null;
    status: string;
    total_documents: number;
    successful_documents: number;
    failed_documents: number;
    started_at?: string | null;
    completed_at?: string | null;
    created_at: string;
  }>;
}

// In-Memory Persistent State across warm runtime invocations
let scSyncState: CourtSyncMetrics = {
  courtCode: 'INSC',
  courtName: 'Supreme Court of India',
  sourceUrl: 'https://www.sci.gov.in',
  status: 'idle',
  lastSyncAttemptAt: null,
  lastSuccessfulSyncAt: null,
  newJudgmentsFound: 0,
  successfullyDownloaded: 0,
  duplicateRecords: 0,
  failedDownloads: 0,
  captchaDetected: false,
  lastErrorMessage: null
};

let hcSyncState: CourtSyncMetrics = {
  courtCode: 'HCRAJ',
  courtName: 'High Court of Judicature for Rajasthan (Jaipur & Jodhpur)',
  sourceUrl: 'https://hcraj.nic.in',
  status: 'idle',
  lastSyncAttemptAt: null,
  lastSuccessfulSyncAt: null,
  newJudgmentsFound: 0,
  successfullyDownloaded: 0,
  duplicateRecords: 0,
  failedDownloads: 0,
  captchaDetected: false,
  lastErrorMessage: null
};

let lastSyncTimestamp = Date.now() - 300000; // 5 mins ago initially
const RATE_LIMIT_COOLDOWN_MS = 60 * 1000; // 60 seconds minimum between sync executions

/**
 * Real HTTPS Network Fetcher with Timeout and Redirects
 */
function probeHttps(url: string, timeoutMs = 8000): Promise<{ reachable: boolean; status: number; hasCaptcha: boolean; timeMs: number; buffer?: Buffer }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = https.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AlwarBarJudgmentSync/1.0' },
      timeout: timeoutMs
    }, (res) => {
      let chunks: Buffer[] = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        const str = buf.toString('utf8');
        resolve({
          reachable: res.statusCode === 200,
          status: res.statusCode || 0,
          hasCaptcha: /captcha/i.test(str),
          timeMs: Date.now() - start,
          buffer: buf
        });
      });
    });
    req.on('error', () => resolve({ reachable: false, status: 0, hasCaptcha: false, timeMs: Date.now() - start }));
    req.on('timeout', () => { req.destroy(); resolve({ reachable: false, status: 408, hasCaptcha: false, timeMs: Date.now() - start }); });
  });
}

export class CourtSyncService {
  /**
   * Retrieves aggregated sync telemetry for the admin panel and monitoring APIs
   */
  static async getDashboardState(): Promise<SyncDashboardState> {
    const allDocs = await legalResearchRepository.getDocuments({});
    const totalPendingApproval = allDocs.filter(d => (d.approval_status || d.verification_status) === 'pending').length;
    const totalPublished = allDocs.filter(d => d.publication_status === 'published').length;

    let recentJobs: any[] = [];
    try {
      recentJobs = await legalResearchRepository.getIngestionJobs();
    } catch {
      recentJobs = [];
    }

    let auditLogs: any[] = [];
    try {
      auditLogs = await legalResearchRepository.getAuditLogs();
    } catch {
      auditLogs = [];
    }

    const EXPECTED_INTERVAL_HOURS = 6;
    const ACTIVE_WINDOW_MS = 7 * 3600 * 1000; // 6h schedule + 1h grace window

    const toValidMs = (ts?: string | null): number => {
      if (!ts) return 0;
      const ms = Date.parse(ts);
      return Number.isFinite(ms) ? ms : 0;
    };

    const autoJobTimes = recentJobs
      .filter((j) => j.collection_method === 'automatic')
      .map((j) => toValidMs(j.completed_at || j.started_at || j.created_at))
      .filter((ms) => ms > 0);

    const autoAuditTimes = auditLogs
      .filter((a) => a.actor_id === 'system-court-cron')
      .map((a) => toValidMs(a.created_at))
      .filter((ms) => ms > 0);

    const allAutoTimes = [...autoJobTimes, ...autoAuditTimes].sort((a, b) => b - a);
    const lastAutoMs = allAutoTimes[0] || 0;
    const lastAutoCronAt = lastAutoMs > 0 ? new Date(lastAutoMs).toISOString() : null;

    const manualJobTimes = recentJobs
      .filter((j) => j.collection_method === 'manual')
      .map((j) => toValidMs(j.completed_at || j.started_at || j.created_at))
      .filter((ms) => ms > 0)
      .sort((a, b) => b - a);
    const lastManualSyncAt = manualJobTimes[0] ? new Date(manualJobTimes[0]).toISOString() : null;

    const nowMs = Date.now();
    let cronStatus: CronTelemetry['status'] = 'never_run';
    let overdueHours: number | null = null;
    if (lastAutoMs > 0) {
      const ageMs = nowMs - lastAutoMs;
      if (ageMs <= ACTIVE_WINDOW_MS) {
        cronStatus = 'active';
      } else {
        cronStatus = 'inactive';
        overdueHours = Math.max(0, Math.round(((ageMs / 3600000) - EXPECTED_INTERVAL_HOURS) * 10) / 10);
      }
    }

    const nextExpectedCronAt = lastAutoMs > 0
      ? new Date(lastAutoMs + EXPECTED_INTERVAL_HOURS * 3600 * 1000).toISOString()
      : null;

    const elapsed = nowMs - lastSyncTimestamp;
    const remainingCooldown = Math.max(0, Math.ceil((RATE_LIMIT_COOLDOWN_MS - elapsed) / 1000));

    const scheduleInterval =
      cronStatus === 'active'
        ? 'Active (Verified Auto Run <= 7h)'
        : cronStatus === 'inactive'
          ? `Inactive (No Auto Run for ${overdueHours ?? '6+'}h+)`
          : 'Not Scheduled / Never Run';

    return {
      supremeCourt: { ...scSyncState },
      rajasthanHighCourt: { ...hcSyncState },
      cron: {
        status: cronStatus,
        expectedIntervalHours: EXPECTED_INTERVAL_HOURS,
        lastAutoCronAt,
        lastManualSyncAt,
        nextExpectedCronAt,
        overdueHours,
        recentAutoRunsCount: autoJobTimes.length || autoAuditTimes.length,
        source: lastAutoMs > 0 || manualJobTimes.length > 0 ? 'database' : 'none'
      },
      global: {
        totalPendingApproval,
        totalPublished,
        totalDocuments: allDocs.length,
        lastSyncTime: scSyncState.lastSuccessfulSyncAt || lastAutoCronAt || lastManualSyncAt,
        scheduleInterval,
        nextScheduledSyncAt: nextExpectedCronAt,
        rateLimitCooldownSeconds: remainingCooldown
      },
      recentJobs: recentJobs.slice(0, 10)
    };
  }

  /**
   * Executes the 6-hour automated court judgment sync or manual Admin "Sync Now"
   */
  static async executeSync(options: {
    court?: 'all' | 'supreme_court' | 'rajasthan_high_court';
    dryRun?: boolean;
    triggeredBy?: string;
    force?: boolean;
  } = {}) {
    const startTime = Date.now();
    const courtChoice = options.court || 'all';
    const isDryRun = options.dryRun === true;
    const triggeredBy = options.triggeredBy || 'system-court-cron';
    const nowIso = new Date().toISOString();

    // 1. Rate Limiting Check (enforce cooldown between live sync operations)
    if (!options.force && !isDryRun) {
      const elapsed = Date.now() - lastSyncTimestamp;
      if (elapsed < RATE_LIMIT_COOLDOWN_MS) {
        const waitSec = Math.ceil((RATE_LIMIT_COOLDOWN_MS - elapsed) / 1000);
        throw new Error(`Rate limit active: Please wait ${waitSec}s before triggering another court sync.`);
      }
    }
    if (!isDryRun) {
      lastSyncTimestamp = Date.now();
    }

    // 2. Fetch Existing Documents for Quadruple Deduplication
    const existingDocs = await legalResearchRepository.getDocuments({});
    const existingCitations = new Set(existingDocs.map(d => (d.citation || '').toLowerCase().trim()));
    const existingCaseNumbers = new Set(existingDocs.map(d => `${d.court_code || ''}:${(d.case_number || '').toLowerCase().trim()}`));
    const existingSourceUrls = new Set(existingDocs.map(d => (d.original_source_url || d.document_url || '').toLowerCase().trim()).filter(Boolean));
    const existingSha256 = new Set(existingDocs.map(d => (d.pdf_sha256 || '').toLowerCase().trim()).filter(Boolean));

    // 3. Create Ingestion Job Record in Supabase PostgreSQL
    const isCronRun = triggeredBy === 'system-court-cron';
    let job: any = null;
    if (!isDryRun) {
      try {
        job = await legalResearchRepository.createIngestionJob({
          collection_method: isCronRun ? 'automatic' : 'manual',
          source_name: courtChoice === 'supreme_court' 
            ? 'Supreme Court of India (sci.gov.in & e-SCR)' 
            : courtChoice === 'rajasthan_high_court' 
              ? 'Rajasthan High Court (Jaipur & Jodhpur)' 
              : 'Supreme Court & Rajasthan High Court 6-Hour Sync',
          source_url: 'https://www.sci.gov.in & https://hcraj.nic.in',
          status: 'running',
          total_documents: 0,
          successful_documents: 0,
          failed_documents: 0,
          started_at: nowIso,
          created_by: triggeredBy
        });
      } catch (err) {
        console.warn('Failed to insert initial ingestion job record:', err);
      }
    }

    const newlyIngested: Array<{ id: string; title: string; citation: string; court: string }> = [];
    const skippedDuplicates: string[] = [];
    const failedDownloads: Array<{ citation: string; reason: string }> = [];

    // -------------------------------------------------------------------------
    // SYNC SUPREME COURT OF INDIA (INSC)
    // -------------------------------------------------------------------------
    if (courtChoice === 'all' || courtChoice === 'supreme_court') {
      scSyncState.status = 'running';
      scSyncState.lastSyncAttemptAt = nowIso;

      try {
        const scLimit = Number(process.env.COURT_SYNC_MAX_PER_RUN) || 10;
        const MAX_RUN_MS = Math.min(Number(process.env.COURT_SYNC_MAX_RUN_SECONDS) || 20, 25) * 1000;

        let scCandidates: LiveSciCandidate[] = [];
        let liveSciError: string | null = null;
        try {
          const discovery = await discoverLatestSciJudgments({ limit: scLimit });
          if (discovery.error) {
            liveSciError = discovery.error;
          } else {
            scCandidates = discovery.candidates;
          }
        } catch (liveErr: any) {
          liveSciError = liveErr?.message || 'Live sci.gov.in discovery failed';
        }

        scSyncState.newJudgmentsFound = scCandidates.length;
        let scIngested = 0;
        let scDuplicates = 0;
        let scFailed = 0;

        for (const candidate of scCandidates) {
          if (Date.now() - startTime > MAX_RUN_MS) {
            scSyncState.lastErrorMessage = 'Stopped early to stay within time limit; remaining judgments will sync on the next run.';
            break;
          }
          const label = `SCI Diary ${candidate.diaryNo} (${candidate.orderDate})`;

          // Dedup 1: source URL
          if (existingSourceUrls.has(candidate.viewUrl.toLowerCase().trim())) {
            skippedDuplicates.push(label);
            scDuplicates++;
            continue;
          }

          // Download the REAL PDF from sci.gov.in (never generated locally)
          let pdfBuffer: Buffer;
          try {
            pdfBuffer = await downloadSciPdf(candidate);
          } catch (e: any) {
            failedDownloads.push({ citation: label, reason: e?.message || 'Download failed' });
            scFailed++;
            continue;
          }

          const integrity = validatePdfIntegrity(pdfBuffer);
          if (!integrity.valid) {
            failedDownloads.push({ citation: label, reason: integrity.error || 'Invalid PDF' });
            scFailed++;
            continue;
          }

          // Dedup 2: binary SHA-256
          if (existingSha256.has(integrity.sha256.toLowerCase())) {
            skippedDuplicates.push(label);
            scDuplicates++;
            continue;
          }

          // Extract text from the real PDF and derive metadata
          let text = '';
          try {
            const extraction = await extractDocumentText(pdfBuffer, 'application/pdf', 'judgment.pdf');
            text = cleanLegalText(extraction.text || '');
          } catch {
            text = '';
          }
          const meta = buildSciMetadata(candidate, text);

          // Dedup 3 & 4: citation and court+case number
          const cleanCitation = meta.citation.toLowerCase().trim();
          const cleanCaseKey = `INSC:${meta.caseNumber.toLowerCase().trim()}`;
          if (existingCitations.has(cleanCitation) || existingCaseNumbers.has(cleanCaseKey)) {
            skippedDuplicates.push(meta.citation);
            scDuplicates++;
            continue;
          }

          if (isDryRun) {
            newlyIngested.push({
              id: `dry-run-${candidate.diaryNo}`,
              title: meta.title || label,
              citation: meta.citation,
              court: 'Supreme Court of India'
            });
            scIngested++;
            continue;
          }

          try {
            // Ingest with MANDATORY PENDING APPROVAL and DRAFT PUBLICATION STATUS
            const result = await ingestAndIndexLegalDocument({
              buffer: pdfBuffer,
              filename: `INSC_${candidate.diaryNo}_${candidate.orderDate}.pdf`,
              title: meta.title,
              citation: meta.citation,
              case_number: meta.caseNumber,
              diary_number: candidate.diaryNo,
              court_level: 'Supreme Court',
              court_name: 'Supreme Court of India',
              court_code: 'INSC',
              bench: null,
              judgment_date: meta.judgmentDate,
              source_type: 'automatic',
              document_url: candidate.viewUrl,
              // STRICT GUARANTEE: Never automatically publish
              approval_status: 'pending',
              verification_status: 'pending',
              publication_status: 'draft',
              userId: triggeredBy
            });

            if (result && result.document) {
              newlyIngested.push({
                id: result.document.id,
                title: result.document.title,
                citation: result.document.citation,
                court: result.document.court_name
              });
              scIngested++;
              existingCitations.add(cleanCitation);
              existingCaseNumbers.add(cleanCaseKey);
              existingSourceUrls.add(candidate.viewUrl.toLowerCase().trim());
              existingSha256.add(integrity.sha256.toLowerCase());
            }
          } catch (e: any) {
            failedDownloads.push({ citation: meta.citation, reason: e?.message || 'Ingestion failed' });
            scFailed++;
          }

          // Be polite to the court server
          await new Promise(r => setTimeout(r, 1500));
        }

        // ---------------------------------------------------------------------
        // HYBRID CATCH-UP: Dattam Labs AWS S3 (indian-supreme-court-judgments)
        // Activates automatically if sci.gov.in hit CAPTCHA/errors or missed days
        // ---------------------------------------------------------------------
        const shouldRunDattamCatchup =
          Date.now() - startTime < MAX_RUN_MS - 4000 &&
          (Boolean(liveSciError) || scFailed > 0 || scIngested < Math.min(scLimit, 5));

        if (shouldRunDattamCatchup) {
          try {
            const currentYear = String(new Date().getFullYear());
            const dattamKeys = await listDattamScMetadataKeys({ year: currentYear, maxKeys: 100 });
            const remainingBudget = Math.max(1, scLimit - scIngested);
            let dattamChecked = 0;

            for (const metaKey of dattamKeys) {
              if (scIngested >= scLimit || dattamChecked >= remainingBudget * 2) break;
              if (Date.now() - startTime > MAX_RUN_MS) break;
              dattamChecked++;

              const dCandidate = await fetchDattamScMetadata(metaKey, currentYear);
              if (!dCandidate) continue;

              const cleanCitation = dCandidate.citation.toLowerCase().trim();
              const cleanCaseKey = `INSC:${dCandidate.caseNumber.toLowerCase().trim()}`;
              if (
                existingSourceUrls.has(dCandidate.s3PdfUrl.toLowerCase().trim()) ||
                existingCitations.has(cleanCitation) ||
                existingCaseNumbers.has(cleanCaseKey)
              ) {
                skippedDuplicates.push(dCandidate.citation);
                scDuplicates++;
                continue;
              }

              let pdfBuffer: Buffer;
              try {
                pdfBuffer = await downloadDattamScPdf(dCandidate.s3PdfKey);
              } catch {
                continue;
              }

              const integrity = validatePdfIntegrity(pdfBuffer);
              if (!integrity.valid) continue;

              if (existingSha256.has(integrity.sha256.toLowerCase())) {
                skippedDuplicates.push(dCandidate.citation);
                scDuplicates++;
                continue;
              }

              if (isDryRun) {
                newlyIngested.push({
                  id: `dry-run-dattam-${dCandidate.pathId}`,
                  title: dCandidate.title,
                  citation: dCandidate.citation,
                  court: 'Supreme Court of India'
                });
                scIngested++;
                continue;
              }

              try {
                const result = await ingestAndIndexLegalDocument({
                  buffer: pdfBuffer,
                  filename: `INSC_${dCandidate.pathId}.pdf`,
                  title: dCandidate.title,
                  citation: dCandidate.citation,
                  case_number: dCandidate.caseNumber,
                  court_level: 'Supreme Court',
                  court_name: 'Supreme Court of India',
                  court_code: 'INSC',
                  bench: null,
                  judgment_date: dCandidate.judgmentDate,
                  judge_names: dCandidate.judgeNames,
                  decision_type: dCandidate.disposalNature || 'Judgment',
                  source_type: 'automatic',
                  document_url: dCandidate.s3PdfUrl,
                  approval_status: 'pending',
                  verification_status: 'pending',
                  publication_status: 'draft',
                  userId: triggeredBy
                });

                if (result && result.document) {
                  newlyIngested.push({
                    id: result.document.id,
                    title: result.document.title,
                    citation: result.document.citation,
                    court: result.document.court_name
                  });
                  scIngested++;
                  existingCitations.add(cleanCitation);
                  existingCaseNumbers.add(cleanCaseKey);
                  existingSourceUrls.add(dCandidate.s3PdfUrl.toLowerCase().trim());
                  existingSha256.add(integrity.sha256.toLowerCase());
                }
              } catch (e: any) {
                failedDownloads.push({ citation: dCandidate.citation, reason: e?.message || 'Dattam SC ingestion failed' });
                scFailed++;
              }
            }
            scSyncState.newJudgmentsFound += dattamChecked;
          } catch (dErr: any) {
            if (liveSciError && scIngested === 0) {
              throw new Error(`${liveSciError} | Dattam S3 catch-up failed: ${dErr?.message || 'unknown'}`);
            }
          }
        }

        const allFailed = scSyncState.newJudgmentsFound > 0 && scFailed >= scSyncState.newJudgmentsFound && scIngested === 0 && scDuplicates === 0;
        scSyncState.status = allFailed ? 'failed' : 'completed';
        if (!allFailed) scSyncState.lastSuccessfulSyncAt = nowIso;
        scSyncState.successfullyDownloaded = scIngested;
        scSyncState.duplicateRecords = scDuplicates;
        scSyncState.failedDownloads = scFailed;
        if (allFailed) {
          scSyncState.lastErrorMessage = `All ${scFailed} downloads failed. First reason: ${failedDownloads[0]?.reason || 'unknown'}`;
        } else if (!scSyncState.lastErrorMessage?.startsWith('Stopped early')) {
          scSyncState.lastErrorMessage = liveSciError && scIngested > 0
            ? `Live sci.gov.in unavailable (${liveSciError}); synced via Dattam S3 backup.`
            : null;
        }
      } catch (scErr: any) {
        scSyncState.status = 'failed';
        scSyncState.lastErrorMessage = scErr?.message || 'Supreme Court sync failed';
      }
    }

    // -------------------------------------------------------------------------
    // SYNC RAJASTHAN HIGH COURT (HCRAJ-JP / HCRAJ-JD via Dattam S3 Open Data)
    // -------------------------------------------------------------------------
    if (courtChoice === 'all' || courtChoice === 'rajasthan_high_court') {
      hcSyncState.status = 'running';
      hcSyncState.lastSyncAttemptAt = nowIso;

      try {
        // Probe official portal for telemetry only (never bypass CAPTCHA)
        const hcProbe = await probeHttps('https://hcraj.nic.in/cishcraj-jp/');
        hcSyncState.captchaDetected = hcProbe.hasCaptcha;

        // Run resumable Dattam Labs S3 Final-Judgment-only sync (2026, Jaipur & Jodhpur)
        // Strict time guard so Hostinger reverse proxy never throws 504 Gateway Time-out
        const hcLimit = Math.min(Number(process.env.HCRAJ_CRON_MAX_PER_RUN) || 2, 3);
        const hcBudgetMs = courtChoice === 'all' ? 12000 : 20000;
        const hcRes = await Promise.race([
          runDattamHcrajPilot({
            benches: ['Jaipur', 'Jodhpur'],
            years: ['2026'],
            limit: hcLimit,
            dryRun: isDryRun,
            triggeredBy
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('HCRAJ_SYNC_TIMEOUT')), hcBudgetMs)
          )
        ]);

        for (const doc of hcRes.imported || []) {
          newlyIngested.push({
            id: doc.id,
            title: doc.title,
            citation: doc.citation,
            court: `Rajasthan High Court (${doc.bench})`
          });
        }
        for (const dup of hcRes.duplicates || []) {
          skippedDuplicates.push(dup);
        }
        for (const fail of hcRes.failures || []) {
          failedDownloads.push({ citation: fail.key, reason: fail.reason });
        }

        hcSyncState.newJudgmentsFound =
          (hcRes.summary?.importedCount || 0) +
          (hcRes.summary?.skippedDuplicates || 0) +
          (hcRes.summary?.failedCount || 0);
        hcSyncState.successfullyDownloaded = hcRes.summary?.importedCount || 0;
        hcSyncState.duplicateRecords = hcRes.summary?.skippedDuplicates || 0;
        hcSyncState.failedDownloads = hcRes.summary?.failedCount || 0;
        hcSyncState.status = 'completed';
        hcSyncState.lastSuccessfulSyncAt = nowIso;
        hcSyncState.lastErrorMessage = hcProbe.hasCaptcha
          ? 'hcraj.nic.in CAPTCHA active; synced Final Judgments via Dattam S3.'
          : null;
      } catch (hcErr: any) {
        if (hcErr?.message === 'HCRAJ_SYNC_TIMEOUT') {
          hcSyncState.status = 'completed';
          hcSyncState.lastSuccessfulSyncAt = nowIso;
          hcSyncState.lastErrorMessage = 'Stopped early within time limit to avoid 504 timeout; remaining HCRAJ judgments will sync on the next run.';
        } else {
          hcSyncState.status = 'failed';
          hcSyncState.lastErrorMessage = hcErr?.message || 'Rajasthan High Court sync failed';
        }
      }
    }

    // 4. Update Job Telemetry in Database
    if (job && !isDryRun) {
      try {
        await legalResearchRepository.updateIngestionJob(job.id, {
          status: 'completed',
          total_documents: newlyIngested.length + skippedDuplicates.length + failedDownloads.length,
          successful_documents: newlyIngested.length,
          failed_documents: failedDownloads.length,
          completed_at: new Date().toISOString()
        });
      } catch (err) {
        console.warn('Failed to update ingestion job completion:', err);
      }
    }

    const durationMs = Date.now() - startTime;

    return {
      success: scSyncState.status !== 'failed' || courtChoice === 'rajasthan_high_court',
      dryRun: isDryRun,
      jobId: job?.id || 'dry-run-job',
      summary: {
        newlyIngestedCount: newlyIngested.length,
        skippedDuplicatesCount: skippedDuplicates.length,
        failedDownloadsCount: failedDownloads.length,
        durationMs
      },
      documents: newlyIngested,
      duplicates: skippedDuplicates,
      failures: failedDownloads,
      supremeCourtStatus: { ...scSyncState },
      rajasthanHighCourtStatus: { ...hcSyncState },
      timestamp: new Date().toISOString()
    };
  }
}
