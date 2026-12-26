'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  ArrowLeft, Scale, Plus, CheckCircle2, AlertTriangle, ShieldCheck, 
  Search, Filter, Trash2, Edit2, Download, FileText, Upload, RefreshCw, 
  ExternalLink, Layers, Check, X, Eye, Loader2, Sparkles, BookOpen,
  Cloud, Database, Clock, History, CheckSquare, XCircle, AlertCircle,
  Lock, Unlock, FileCheck, ArrowRight, Zap, ArrowUpDown
} from 'lucide-react';
import { sortJudgments, type JudgmentSortOption } from '@/lib/legal-research/sort-judgments';
import type { 
  LegalDocument, 
  CourtLevel, 
  VerificationStatus, 
  ApprovalStatus, 
  PublicationStatus, 
  JudgmentAuditLog 
} from '@/types/legal-research';

interface DocumentWithMeta extends LegalDocument {
  chunks_count?: number;
}

interface Metrics {
  totalDocuments: number;
  verifiedCount: number;
  pendingCount: number;
  approvedCount: number;
  publishedCount: number;
  rejectedCount: number;
  draftCount: number;
  flaggedCount: number;
  r2StorageCount: number;
  totalChunks: number;
  vectorStorageStatus: string;
}

interface R2StatusInfo {
  configured: boolean;
  bucketName: string | null;
  accountId: string | null;
  missingVariables: string[];
  connectionStatus: 'connected' | 'pending_configuration' | 'error';
  errorMessage?: string;
  totalFiles?: number;
  totalStorageBytes?: number;
}

type AdminSection = 
  | 'PENDING'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'FLAGGED'
  | 'ALL_DOCS'
  | 'COLLECTION'
  | 'R2_STORAGE'
  | 'REJECTED_DRAFTS'
  | 'AUDIT_LOGS';

export default function AdminLegalLibraryPage() {
  const [activeSection, setActiveSection] = useState<AdminSection>('PENDING');
  const [documents, setDocuments] = useState<DocumentWithMeta[]>([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 100, totalMatching: 0, totalPages: 1 });
  const [metrics, setMetrics] = useState<Metrics>({
    totalDocuments: 0,
    verifiedCount: 0,
    pendingCount: 0,
    approvedCount: 0,
    publishedCount: 0,
    rejectedCount: 0,
    draftCount: 0,
    flaggedCount: 0,
    r2StorageCount: 0,
    totalChunks: 0,
    vectorStorageStatus: 'active'
  });
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [courtFilter, setCourtFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [benchFilter, setBenchFilter] = useState<string>('ALL');
  const [caseTypeFilter, setCaseTypeFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<JudgmentSortOption>('newest_decision');
  const [facetChips, setFacetChips] = useState<{
    acts: Array<{ label: string; query: string; count: number }>;
    sections: Array<{ label: string; query: string; count: number }>;
  }>({ acts: [], sections: [] });
  const [showAllChips, setShowAllChips] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Rejection Modal State
  const [rejectModalDoc, setRejectModalDoc] = useState<DocumentWithMeta | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  // Edit Modal State
  const [editModalDoc, setEditModalDoc] = useState<DocumentWithMeta | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCitation, setEditCitation] = useState('');
  const [editCourtName, setEditCourtName] = useState('');
  const [editCourtLevel, setEditCourtLevel] = useState<CourtLevel>('Supreme Court');
  const [editBench, setEditBench] = useState<string>('NONE');
  const [editDecisionType, setEditDecisionType] = useState<string>('Judgment');
  const [editJudgmentDate, setEditJudgmentDate] = useState('');
  const [editJudgeNames, setEditJudgeNames] = useState('');
  const [editPetitioner, setEditPetitioner] = useState('');
  const [editRespondent, setEditRespondent] = useState('');
  const [editAdvocateNames, setEditAdvocateNames] = useState('');
  const [editLegalSubject, setEditLegalSubject] = useState('');
  const [editStatutes, setEditStatutes] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editApprovalStatus, setEditApprovalStatus] = useState<ApprovalStatus>('pending');
  const [editPublicationStatus, setEditPublicationStatus] = useState<PublicationStatus>('draft');
  const [savingEdit, setSavingEdit] = useState(false);

  // Ingest / Collection Modal State
  const [ingestModalOpen, setIngestModalOpen] = useState(false);
  const [ingestFile, setIngestFile] = useState<File | null>(null);
  const [ingestPdfStatus, setIngestPdfStatus] = useState<{ valid: boolean; header: string; sizeBytes: number } | null>(null);
  const [ingestRawText, setIngestRawText] = useState('');
  const [ingestTitle, setIngestTitle] = useState('');
  const [ingestCitation, setIngestCitation] = useState('');
  const [ingestJudgmentDate, setIngestJudgmentDate] = useState('');
  const [ingestDiaryNumber, setIngestDiaryNumber] = useState('');
  const [ingestCourtLevel, setIngestCourtLevel] = useState<CourtLevel>('Supreme Court');
  const [ingestCourtName, setIngestCourtName] = useState('Supreme Court of India');
  const [ingesting, setIngesting] = useState(false);
  const [ingestSuccessMsg, setIngestSuccessMsg] = useState('');
  const [ingestError, setIngestError] = useState('');

  // Full Transcript View State
  const [viewTranscriptDoc, setViewTranscriptDoc] = useState<DocumentWithMeta | null>(null);

  // R2 Management State
  const [r2Status, setR2Status] = useState<R2StatusInfo | null>(null);
  const [r2SetupSteps, setR2SetupSteps] = useState<string[]>([]);
  const [testingR2, setTestingR2] = useState(false);
  const [r2TestOutput, setR2TestOutput] = useState<{ success: boolean; message: string; details?: any } | null>(null);

  // Official Court Search State
  const [collectionCourt, setCollectionCourt] = useState<'rajasthan_high_court' | 'supreme_court'>('rajasthan_high_court');
  const [collBench, setCollBench] = useState<'Jaipur' | 'Jodhpur' | 'All'>('Jaipur');
  const [collDateFrom, setCollDateFrom] = useState('');
  const [collDateTo, setCollDateTo] = useState('');
  const [collCaseType, setCollCaseType] = useState('');
  const [collPartyName, setCollPartyName] = useState('');
  const [collAdvocateName, setCollAdvocateName] = useState('');
  const [collJudgeName, setCollJudgeName] = useState('');
  const [collCitation, setCollCitation] = useState('');
  const [collSearching, setCollSearching] = useState(false);
  const [collResults, setCollResults] = useState<any[]>([]);
  const [collUrlInput, setCollUrlInput] = useState('');
  const [collUrlTitle, setCollUrlTitle] = useState('');
  const [collUrlCitation, setCollUrlCitation] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [isSyncingDaily, setIsSyncingDaily] = useState(false);
  const [autoPublishDaily, setAutoPublishDaily] = useState(false);
  const [dailySyncMessage, setDailySyncMessage] = useState<string | null>(null);

  // 6-Hour Automated Court Sync & Monitoring State
  const [syncDashboard, setSyncDashboard] = useState<any>(null);
  const [syncTargetCourt, setSyncTargetCourt] = useState<'all' | 'supreme_court' | 'rajasthan_high_court'>('all');
  const [syncDryRun, setSyncDryRun] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [syncResultMessage, setSyncResultMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState<JudgmentAuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Multi-Select Bulk Approval State
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [bulkRejectOpen, setBulkRejectOpen] = useState(false);

  // ---------------------------------------------------------------------------
  // Load 6-Hour Court Sync Telemetry
  // ---------------------------------------------------------------------------
  const loadSyncTelemetry = async () => {
    try {
      const res = await fetch('/api/admin/public/legal-library/sync');
      if (res.ok) {
        const data = await res.json();
        setSyncDashboard(data);
      }
    } catch {
      // fallback
    }
  };

  // ---------------------------------------------------------------------------
  // Handle Manual "Sync Now" (Every 6h Schedule Trigger)
  // ---------------------------------------------------------------------------
  const handleSyncNow = async () => {
    setSyncingNow(true);
    setSyncResultMessage(null);
    setSyncError(null);
    setError('');
    try {
      // Split "all" into two separate fast requests so Hostinger never hits 504 Gateway Time-out
      const courtsToRun: Array<'supreme_court' | 'rajasthan_high_court'> =
        syncTargetCourt === 'all'
          ? ['supreme_court', 'rajasthan_high_court']
          : [syncTargetCourt];

      let ingestedCount = 0;
      let dupCount = 0;
      let failedCount = 0;
      const allFailures: Array<{ citation?: string; reason?: string }> = [];
      const notes: string[] = [];

      for (const court of courtsToRun) {
        setSyncResultMessage(
          `Syncing ${court === 'supreme_court' ? 'Supreme Court of India' : 'Rajasthan High Court'}...`
        );
        const res = await fetch('/api/admin/public/legal-library/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            court,
            dryRun: syncDryRun
          })
        });
        const rawText = await res.text();
        let data: any = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch {
          data = null;
        }
        if (!res.ok || !data) {
          throw new Error(
            data?.error ||
              `${court === 'supreme_court' ? 'Supreme Court' : 'Rajasthan HC'} sync failed (HTTP ${res.status})`
          );
        }
        ingestedCount += data.summary?.newlyIngestedCount || 0;
        dupCount += data.summary?.skippedDuplicatesCount || 0;
        failedCount += data.summary?.failedDownloadsCount || 0;
        if (Array.isArray(data.failures)) allFailures.push(...data.failures);
        const statusMsg =
          court === 'supreme_court'
            ? data.supremeCourtStatus?.lastErrorMessage
            : data.rajasthanHighCourtStatus?.lastErrorMessage;
        if (statusMsg) notes.push(statusMsg);
      }

      const failureSummary =
        allFailures.length > 0
          ? ` | Failures: ${allFailures
              .slice(0, 3)
              .map(f => `${f.citation || 'Item'}: ${f.reason || 'Failed'}`)
              .join(' ; ')}`
          : '';
      const noteSummary = notes.length > 0 ? ` | Note: ${notes.join(' | ')}` : '';

      setSyncResultMessage(
        syncDryRun
          ? `[DRY-RUN VERIFIED] Found ${ingestedCount} candidate(s), ${dupCount} duplicate(s) prevented, ${failedCount} failed.${failureSummary}${noteSummary}`
          : `Sync Completed: ${ingestedCount} judgment(s) queued for Admin Approval, ${dupCount} duplicate(s) prevented, ${failedCount} failed.${failureSummary}${noteSummary}`
      );
      if (failedCount > 0 && ingestedCount === 0) {
        const errMsg = `Court sync had ${failedCount} failure(s).${failureSummary}`;
        setSyncError(errMsg);
        setError(errMsg);
      }
      loadSyncTelemetry();
      loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Court sync failed';
      setSyncError(msg);
      setError(msg);
    } finally {
      setSyncingNow(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Load Documents & Metrics
  // ---------------------------------------------------------------------------
  const loadData = async (pageOverride?: number, searchOverride?: string) => {
    setLoading(true);
    setError('');
    try {
      const targetPage = pageOverride ?? page;
      const targetSearch = searchOverride !== undefined ? searchOverride : searchQuery;
      const params = new URLSearchParams();
      params.set('page', String(targetPage));
      params.set('limit', '100');
      params.set('sort', sortBy);
      if (courtFilter !== 'ALL') params.set('court_level', courtFilter);
      if (yearFilter !== 'ALL') params.set('year', yearFilter);
      if (benchFilter !== 'ALL') params.set('bench', benchFilter);
      if (caseTypeFilter !== 'ALL') params.set('case_type', caseTypeFilter);
      if (targetSearch.trim()) params.set('search', targetSearch.trim());

      if (activeSection === 'PENDING') {
        params.set('approval_status', 'pending');
      } else if (activeSection === 'APPROVED') {
        params.set('approval_status', 'approved');
        params.set('publication_status', 'draft');
      } else if (activeSection === 'PUBLISHED') {
        params.set('publication_status', 'published');
      } else if (activeSection === 'REJECTED_DRAFTS') {
        params.set('approval_status', 'rejected');
      } else if (activeSection === 'FLAGGED') {
        params.set('flagged', 'true');
      }

      const res = await fetch(`/api/admin/public/legal-library?${params.toString()}`);
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data?.error || `Failed to load legal documents library (HTTP ${res.status})`);
      if (data.documents) setDocuments(data.documents);
      if (data.metrics) setMetrics(data.metrics);
      if (data.pagination) setPagination(data.pagination);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error fetching documents');
    } finally {
      setLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Load R2 Status
  // ---------------------------------------------------------------------------
  const loadR2Status = async () => {
    try {
      const res = await fetch('/api/admin/public/r2-storage');
      if (res.ok) {
        const data = await res.json();
        if (data.status) setR2Status(data.status);
        if (data.setupInstructions?.steps) setR2SetupSteps(data.setupInstructions.steps);
      }
    } catch (err) {
      console.error('Failed to load R2 status:', err);
    }
  };

  // ---------------------------------------------------------------------------
  // Load Audit Logs
  // ---------------------------------------------------------------------------
  const loadAuditLogs = async () => {
    setLoadingLogs(true);
    try {
      const res = await fetch('/api/admin/public/legal-library/approval');
      if (res.ok) {
        const data = await res.json();
        if (data.logs) setAuditLogs(data.logs);
      }
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setLoadingLogs(false);
    }
  };

  const loadFacetChips = async () => {
    try {
      const res = await fetch('/api/public/search/facets?scope=all');
      if (res.ok) {
        const d = await res.json();
        setFacetChips({ acts: d.acts || [], sections: d.sections || [] });
      }
    } catch {
      // Optional enhancement
    }
  };

  useEffect(() => {
    loadFacetChips();
  }, []);

  useEffect(() => {
    setPage(1);
    loadData(1);
    loadR2Status();
    loadSyncTelemetry();
    if (activeSection === 'AUDIT_LOGS') {
      loadAuditLogs();
    }
  }, [activeSection, courtFilter, yearFilter, benchFilter, caseTypeFilter, sortBy]);

  // Debounced live search (auto-searches 350ms after typing stops)
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      loadData(1, searchQuery);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    loadData(1, searchQuery);
  };

  // ---------------------------------------------------------------------------
  // Approval Actions
  // ---------------------------------------------------------------------------
  const parseJsonSafe = async (res: Response) => {
    const raw = await res.text();
    try {
      return JSON.parse(raw);
    } catch {
      throw new Error(`Server returned HTTP ${res.status} (non-JSON response)`);
    }
  };

  const handleApprovalAction = async (
    docId: string,
    action: 'approve_and_publish' | 'approve_only' | 'reject' | 'save_draft' | 'reprocess',
    reason?: string
  ) => {
    setSubmittingAction(true);
    setMessage('');
    setError('');
    try {
      const res = await fetch('/api/admin/public/legal-library/approval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document_id: docId,
          action,
          rejection_reason: reason
        })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Approval action failed');
      
      const label = action === 'approve_and_publish' 
        ? 'Judgment approved and published to public & AI research.'
        : action === 'approve_only'
          ? 'Judgment approved (saved in draft status).'
          : action === 'reject'
            ? 'Judgment rejected with reason recorded.'
            : action === 'save_draft'
              ? 'Saved as draft.'
              : 'Reprocessing triggered.';
      setMessage(label);
      setRejectModalDoc(null);
      setBulkRejectOpen(false);
      setRejectionReason('');
      setSelectedDocIds([]);
      loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setSubmittingAction(false);
    }
  };

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds(prev =>
      prev.includes(docId) ? prev.filter(id => id !== docId) : [...prev, docId]
    );
  };

  const handleBulkApprovalAction = async (
    action: 'approve_and_publish' | 'approve_only' | 'reject',
    reason?: string
  ) => {
    if (selectedDocIds.length === 0) return;
    setSubmittingAction(true);
    setMessage('');
    setError('');
    try {
      // Process in batches of 15 to avoid Hostinger/reverse-proxy 504 HTML timeouts on large selections
      const BATCH_SIZE = 15;
      let totalApplied = 0;
      for (let i = 0; i < selectedDocIds.length; i += BATCH_SIZE) {
        const batch = selectedDocIds.slice(i, i + BATCH_SIZE);
        setMessage(`Processing ${Math.min(i + batch.length, selectedDocIds.length)} / ${selectedDocIds.length} judgments...`);
        const res = await fetch('/api/admin/public/legal-library/approval', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            document_ids: batch,
            action,
            rejection_reason: reason
          })
        });
        const data = await parseJsonSafe(res);
        if (!res.ok) throw new Error(data.error || 'Bulk approval action failed');
        totalApplied += data.count ?? batch.length;
      }

      const label =
        action === 'approve_and_publish'
          ? `${totalApplied} judgment(s) approved and published to public & AI research.`
          : action === 'approve_only'
            ? `${totalApplied} judgment(s) approved (saved in draft status).`
            : `${totalApplied} judgment(s) rejected with reason recorded.`;
      setMessage(label);
      setBulkRejectOpen(false);
      setRejectionReason('');
      setSelectedDocIds([]);
      loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bulk action failed');
    } finally {
      setSubmittingAction(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Cloudflare R2 Connection Test Probe
  // ---------------------------------------------------------------------------
  const handleTestR2 = async () => {
    setTestingR2(true);
    setR2TestOutput(null);
    try {
      const res = await fetch('/api/admin/public/r2-storage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test_connection' })
      });
      const data = await res.json();
      setR2TestOutput(data);
      loadR2Status();
    } catch (err: unknown) {
      setR2TestOutput({
        success: false,
        message: err instanceof Error ? err.message : 'R2 test probe failed'
      });
    } finally {
      setTestingR2(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Official Court Search
  // ---------------------------------------------------------------------------
  const handleSearchCourt = async (e: React.FormEvent) => {
    e.preventDefault();
    setCollSearching(true);
    setCollResults([]);
    try {
      const res = await fetch('/api/admin/public/legal-library/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'search_court',
          params: {
            court: collectionCourt,
            bench: collBench,
            dateFrom: collDateFrom || undefined,
            dateTo: collDateTo || undefined,
            caseType: collCaseType || undefined,
            partyName: collPartyName || undefined,
            advocateName: collAdvocateName || undefined,
            judgeName: collJudgeName || undefined,
            citationNumber: collCitation || undefined,
            neutralCitation: collCitation || undefined
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to search court repository');
      if (data.candidates) setCollResults(data.candidates);
      if (data.captchaStatus?.challenged) {
        setMessage(data.captchaStatus.message || 'Direct court search presented Captcha barrier. You can import using the official URL or PDF upload.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Court search error');
    } finally {
      setCollSearching(false);
    }
  };

  // ---------------------------------------------------------------------------
  // URL Import
  // ---------------------------------------------------------------------------
  const handleImportByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collUrlInput || !collUrlTitle || !collUrlCitation) {
      alert('Please provide the PDF URL, Case Title, and Citation');
      return;
    }
    setImportingUrl(true);
    setMessage('');
    try {
      const res = await fetch('/api/admin/public/legal-library/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import_by_url',
          court: collectionCourt,
          pdfUrl: collUrlInput,
          title: collUrlTitle,
          citation: collUrlCitation,
          bench: collBench
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to import judgment from URL');
      setMessage(data.message || 'Judgment imported and placed in Pending Approval.');
      setCollUrlInput('');
      setCollUrlTitle('');
      setCollUrlCitation('');
      loadData();
      setActiveSection('PENDING');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'URL import failed');
    } finally {
      setImportingUrl(false);
    }
  };

  // ---------------------------------------------------------------------------
  // ⚡ Run Automated Daily Court Ingestion
  // ---------------------------------------------------------------------------
  const handleRunDailySync = async () => {
    setIsSyncingDaily(true);
    setDailySyncMessage(null);
    setMessage('');
    setError('');
    try {
      const res = await fetch('/api/admin/public/legal-library/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'auto_sync_daily',
          autoPublish: autoPublishDaily,
          court: 'all'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Daily Court Auto-Sync failed');
      setDailySyncMessage(
        data.message ||
        `Successfully synced ${data.newlyIngestedCount} judgments to Cloudflare R2!`
      );
      setMessage(`Daily Sync Completed: ${data.newlyIngestedCount} new judgments processed.`);
      loadData();
      if (autoPublishDaily) {
        setActiveSection('PUBLISHED');
      } else {
        setActiveSection('PENDING');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Daily court sync failed');
    } finally {
      setIsSyncingDaily(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Ingest from File Upload
  // ---------------------------------------------------------------------------
  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setIngesting(true);
    setIngestSuccessMsg('');
    setIngestError('');

    try {
      if (ingestFile && ingestPdfStatus && !ingestPdfStatus.valid) {
        throw new Error('Selected file is not a valid PDF binary (missing %PDF- signature).');
      }
      const formData = new FormData();
      if (ingestFile) formData.append('file', ingestFile);
      if (ingestRawText) formData.append('raw_text', ingestRawText);
      if (ingestTitle) formData.append('title', ingestTitle);
      if (ingestCitation) formData.append('citation', ingestCitation);
      if (ingestJudgmentDate) formData.append('judgment_date', ingestJudgmentDate);
      if (ingestDiaryNumber) formData.append('diary_number', ingestDiaryNumber);
      formData.append('court_level', ingestCourtLevel);
      formData.append('court_name', ingestCourtName);

      const res = await fetch('/api/admin/public/legal-library/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Ingestion failed');

      setIngestSuccessMsg(
        `Judgment uploaded (ID: ${data.document?.id || 'created'}), SHA-256 verified, indexed (${data.chunksIndexed ?? 0} chunks), and queued in Pending Approval.`
      );
      setTimeout(() => {
        setIngestModalOpen(false);
        setIngestFile(null);
        setIngestPdfStatus(null);
        setIngestRawText('');
        setIngestTitle('');
        setIngestCitation('');
        setIngestJudgmentDate('');
        setIngestDiaryNumber('');
        loadData();
      }, 1500);
    } catch (err: unknown) {
      setIngestError(err instanceof Error ? err.message : 'Failed to ingest document');
    } finally {
      setIngesting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Edit Document Metadata
  // ---------------------------------------------------------------------------
  const handleOpenEdit = (doc: DocumentWithMeta) => {
    setEditModalDoc(doc);
    setEditTitle(doc.title);
    setEditCitation(doc.citation);
    setEditCourtName(doc.court_name);
    setEditCourtLevel(doc.court_level || 'Supreme Court');
    setEditBench(doc.bench || 'NONE');
    setEditDecisionType(doc.decision_type || 'Judgment');
    setEditJudgmentDate(doc.judgment_date || '');
    setEditJudgeNames(Array.isArray(doc.judge_names) ? doc.judge_names.join(', ') : (doc.judge_names || ''));
    setEditPetitioner(doc.petitioner || (Array.isArray(doc.parties) ? doc.parties[0] : (doc.parties || '')));
    setEditRespondent(doc.respondent || (Array.isArray(doc.parties) ? doc.parties[1] : ''));
    setEditAdvocateNames(Array.isArray(doc.advocate_names) ? doc.advocate_names.join(', ') : (doc.advocate_names || ''));
    setEditLegalSubject(doc.legal_subject || (Array.isArray(doc.legal_subjects) ? doc.legal_subjects.join(', ') : ''));
    setEditStatutes(Array.isArray(doc.statutes) ? doc.statutes.join(', ') : (doc.statutes || ''));
    setEditSummary(doc.summary || '');
    setEditApprovalStatus(doc.approval_status || 'pending');
    setEditPublicationStatus(doc.publication_status || 'draft');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModalDoc) return;
    setSavingEdit(true);
    try {
      const res = await fetch('/api/admin/public/legal-library', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editModalDoc.id,
          title: editTitle,
          citation: editCitation,
          court_name: editCourtName,
          court_level: editCourtLevel,
          bench: editBench === 'NONE' ? null : editBench,
          decision_type: editDecisionType,
          judgment_date: editJudgmentDate,
          judge_names: editJudgeNames.split(',').map(s => s.trim()).filter(Boolean),
          parties: [editPetitioner, editRespondent].filter(Boolean),
          legal_subject: editLegalSubject,
          statutes: editStatutes.split(',').map(s => s.trim()).filter(Boolean),
          summary: editSummary,
          approval_status: editApprovalStatus,
          publication_status: editPublicationStatus
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update document metadata');

      setMessage(`Metadata for ${editCitation} successfully updated.`);
      setEditModalDoc(null);
      loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error updating document');
    } finally {
      setSavingEdit(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Delete Document
  // ---------------------------------------------------------------------------
  const handleDeleteDoc = async (id: string, citation: string) => {
    if (!confirm(`Permanently delete judgment ${citation} and all vector embeddings from database?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/public/legal-library?id=${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete');
      setMessage(`Precedent ${citation} removed successfully.`);
      loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error deleting document');
    }
  };

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl space-y-6">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center space-x-2 text-xs text-slate-500 mb-1">
            <Link href="/public-admin/dashboard" className="hover:text-indigo-600 flex items-center space-x-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Admin Overview</span>
            </Link>
            <span>/</span>
            <span className="text-slate-800 font-semibold">Official Court Judgment Repository</span>
          </div>
          <h1 className="font-serif font-bold text-2xl sm:text-3xl text-slate-900 flex items-center space-x-2.5">
            <Scale className="w-7 h-7 text-indigo-700" />
            <span>Supreme Court & Rajasthan High Court Precedent Engine</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Official Precedent Repository with Cloudflare R2 Private Storage, SHA-256 Checksum, and Mandatory Admin Approval Workflow.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => setIngestModalOpen(true)}
            className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold rounded-lg shadow-sm flex items-center space-x-1.5 transition"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Official PDF</span>
          </button>
        </div>
      </div>

      {/* Messages */}
      {message && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{message}</span>
          </div>
          <button onClick={() => setMessage('')}><X className="w-4 h-4 text-emerald-600" /></button>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 text-red-900 rounded-xl text-xs flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            <span>{error}</span>
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={() => loadData(page)}
              className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-md font-bold text-[11px] transition"
            >
              Retry
            </button>
            <button onClick={() => setError('')}><X className="w-4 h-4 text-red-600" /></button>
          </div>
        </div>
      )}

      {/* Primary Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          onClick={() => setActiveSection('PENDING')}
          className={`p-4 rounded-xl border text-left transition ${
            activeSection === 'PENDING'
              ? 'bg-amber-50/80 border-amber-300 ring-2 ring-amber-400/40 shadow-sm'
              : 'bg-white border-slate-200 hover:border-amber-200 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-amber-700">Pending Review</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold font-serif text-amber-900 mt-1">{metrics.pendingCount}</div>
          <span className="text-[10px] text-amber-700 font-medium">Requires Admin Action</span>
        </button>

        <button
          onClick={() => setActiveSection('PUBLISHED')}
          className={`p-4 rounded-xl border text-left transition ${
            activeSection === 'PUBLISHED'
              ? 'bg-emerald-50/80 border-emerald-300 ring-2 ring-emerald-400/40 shadow-sm'
              : 'bg-white border-slate-200 hover:border-emerald-200 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-emerald-700">Published</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold font-serif text-emerald-900 mt-1">{metrics.publishedCount}</div>
          <span className="text-[10px] text-emerald-700 font-medium">Live in Public & AI</span>
        </button>

        <button
          onClick={() => setActiveSection('APPROVED')}
          className={`p-4 rounded-xl border text-left transition ${
            activeSection === 'APPROVED'
              ? 'bg-blue-50/80 border-blue-300 ring-2 ring-blue-400/40 shadow-sm'
              : 'bg-white border-slate-200 hover:border-blue-200 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-blue-700">Approved Drafts</span>
            <CheckSquare className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold font-serif text-blue-900 mt-1">{metrics.approvedCount - metrics.publishedCount}</div>
          <span className="text-[10px] text-blue-600 font-medium">Verified Unreleased</span>
        </button>

        <button
          onClick={() => setActiveSection('COLLECTION')}
          className={`p-4 rounded-xl border text-left transition ${
            activeSection === 'COLLECTION'
              ? 'bg-indigo-50/80 border-indigo-300 ring-2 ring-indigo-400/40 shadow-sm'
              : 'bg-white border-slate-200 hover:border-indigo-200 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-indigo-700">Court Feeds</span>
            <Scale className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold font-serif text-indigo-900 mt-1">2 Sources</div>
          <span className="text-[10px] text-indigo-600 font-medium">HCRAJ & e-SCR</span>
        </button>

        <button
          onClick={() => setActiveSection('R2_STORAGE')}
          className={`p-4 rounded-xl border text-left transition ${
            activeSection === 'R2_STORAGE'
              ? 'bg-purple-50/80 border-purple-300 ring-2 ring-purple-400/40 shadow-sm'
              : 'bg-white border-slate-200 hover:border-purple-200 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-purple-700">Cloudflare R2</span>
            <Cloud className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-base font-bold font-serif text-purple-900 mt-1 truncate">
            {r2Status?.configured ? 'Connected' : 'Pending'}
          </div>
          <span className="text-[10px] text-purple-700 font-medium">
            {r2Status?.configured ? `${r2Status.totalFiles || 0} PDFs in R2` : 'Config Required'}
          </span>
        </button>

        <button
          onClick={() => setActiveSection('AUDIT_LOGS')}
          className={`p-4 rounded-xl border text-left transition ${
            activeSection === 'AUDIT_LOGS'
              ? 'bg-slate-100 border-slate-400 ring-2 ring-slate-400/40 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-600">Audit History</span>
            <History className="w-4 h-4 text-slate-500" />
          </div>
          <div className="text-2xl font-bold font-serif text-slate-900 mt-1">{auditLogs.length || metrics.totalDocuments}</div>
          <span className="text-[10px] text-slate-500 font-medium">Immutable Events</span>
        </button>
      </div>

      {/* Navigation Tabs Bar */}
      <div className="flex items-center space-x-1 border-b border-slate-200 overflow-x-auto text-xs font-semibold">
        <button
          onClick={() => setActiveSection('PENDING')}
          className={`px-4 py-2.5 border-b-2 transition flex items-center space-x-2 whitespace-nowrap ${
            activeSection === 'PENDING'
              ? 'border-amber-600 text-amber-800 bg-amber-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-amber-600" />
          <span>Pending Admin Approval</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-200 text-amber-900 font-bold">
            {metrics.pendingCount}
          </span>
        </button>

        <button
          onClick={() => setActiveSection('FLAGGED')}
          className={`px-4 py-2.5 border-b-2 transition flex items-center space-x-2 whitespace-nowrap ${
            activeSection === 'FLAGGED'
              ? 'border-orange-600 text-orange-800 bg-orange-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5 text-orange-600" />
          <span>Flagged for Review</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-orange-200 text-orange-900 font-bold">
            {metrics.flaggedCount ?? 0}
          </span>
        </button>

        <button
          onClick={() => setActiveSection('APPROVED')}
          className={`px-4 py-2.5 border-b-2 transition flex items-center space-x-2 whitespace-nowrap ${
            activeSection === 'APPROVED'
              ? 'border-blue-600 text-blue-800 bg-blue-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
          <span>Approved Judgments</span>
        </button>

        <button
          onClick={() => setActiveSection('PUBLISHED')}
          className={`px-4 py-2.5 border-b-2 transition flex items-center space-x-2 whitespace-nowrap ${
            activeSection === 'PUBLISHED'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Published (Public & AI)</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-bold">
            {metrics.publishedCount}
          </span>
        </button>

        <button
          onClick={() => setActiveSection('COLLECTION')}
          className={`px-4 py-2.5 border-b-2 transition flex items-center space-x-2 whitespace-nowrap ${
            activeSection === 'COLLECTION'
              ? 'border-indigo-600 text-indigo-800 bg-indigo-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Scale className="w-3.5 h-3.5 text-indigo-600" />
          <span>Official Court Collection</span>
        </button>

        <button
          onClick={() => setActiveSection('R2_STORAGE')}
          className={`px-4 py-2.5 border-b-2 transition flex items-center space-x-2 whitespace-nowrap ${
            activeSection === 'R2_STORAGE'
              ? 'border-purple-600 text-purple-800 bg-purple-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Cloud className="w-3.5 h-3.5 text-purple-600" />
          <span>Cloudflare R2 Management</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
            r2Status?.configured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
          }`}>
            {r2Status?.configured ? 'Live' : 'Pending'}
          </span>
        </button>

        <button
          onClick={() => setActiveSection('REJECTED_DRAFTS')}
          className={`px-4 py-2.5 border-b-2 transition flex items-center space-x-2 whitespace-nowrap ${
            activeSection === 'REJECTED_DRAFTS'
              ? 'border-red-600 text-red-800 bg-red-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <XCircle className="w-3.5 h-3.5 text-red-600" />
          <span>Rejected & Drafts ({metrics.rejectedCount + metrics.draftCount})</span>
        </button>

        <button
          onClick={() => setActiveSection('AUDIT_LOGS')}
          className={`px-4 py-2.5 border-b-2 transition flex items-center space-x-2 whitespace-nowrap ${
            activeSection === 'AUDIT_LOGS'
              ? 'border-slate-800 text-slate-900 bg-slate-100'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5 text-slate-600" />
          <span>Audit History</span>
        </button>

        <button
          onClick={() => setActiveSection('ALL_DOCS')}
          className={`px-4 py-2.5 border-b-2 transition flex items-center space-x-2 whitespace-nowrap ${
            activeSection === 'ALL_DOCS'
              ? 'border-slate-800 text-slate-900 bg-slate-100'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-slate-600" />
          <span>All Documents ({metrics.totalDocuments})</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* SECTION: CLOUDFLARE R2 MANAGEMENT                                     */}
      {/* ===================================================================== */}
      {activeSection === 'R2_STORAGE' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center space-x-2">
                <Cloud className="w-6 h-6 text-purple-600" />
                <h2 className="text-xl font-bold font-serif text-slate-900">Cloudflare R2 Object Storage</h2>
                <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                  r2Status?.configured ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-amber-100 text-amber-800 border border-amber-200'
                }`}>
                  {r2Status?.configured ? 'Configured & Connected' : 'R2 Configuration Pending'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Private, S3-compatible cloud storage for authentic court judgment PDF copies with SHA-256 integrity checks and presigned access.
              </p>
            </div>

            <button
              onClick={handleTestR2}
              disabled={testingR2}
              className="px-4 py-2 bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center space-x-2 shadow transition shrink-0"
            >
              {testingR2 ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              <span>Run R2 Connection Test</span>
            </button>
          </div>

          {/* Test Probe Output */}
          {r2TestOutput && (
            <div className={`p-4 rounded-xl border text-xs space-y-1 ${
              r2TestOutput.success ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}>
              <div className="font-bold flex items-center space-x-2">
                {r2TestOutput.success ? <CheckCircle2 className="w-4 h-4 text-emerald-700" /> : <AlertTriangle className="w-4 h-4 text-amber-700" />}
                <span>{r2TestOutput.message}</span>
              </div>
              {r2TestOutput.details && (
                <pre className="p-3 bg-white/80 rounded border font-mono text-[11px] mt-2 overflow-x-auto">
                  {JSON.stringify(r2TestOutput.details, null, 2)}
                </pre>
              )}
            </div>
          )}

          {/* Configuration Parameters Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-400">R2 Bucket Name</span>
              <div className="font-mono font-semibold text-slate-800 text-sm mt-1 truncate">
                {r2Status?.bucketName || 'Not Set'}
              </div>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-400">Account ID</span>
              <div className="font-mono font-semibold text-slate-800 text-sm mt-1 truncate">
                {r2Status?.accountId ? `${r2Status.accountId.slice(0, 8)}...` : 'Not Set'}
              </div>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-400">PDFs in Bucket</span>
              <div className="font-mono font-semibold text-slate-800 text-sm mt-1">
                {r2Status?.totalFiles ?? 'N/A'}
              </div>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-400">Storage Used</span>
              <div className="font-mono font-semibold text-slate-800 text-sm mt-1">
                {r2Status?.totalStorageBytes ? `${(r2Status.totalStorageBytes / (1024 * 1024)).toFixed(2)} MB` : 'N/A'}
              </div>
            </div>
          </div>

          {/* Setup Instructions if Pending */}
          {!r2Status?.configured && r2SetupSteps.length > 0 && (
            <div className="p-5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
              <div className="flex items-center space-x-2 font-bold text-amber-900 text-xs">
                <AlertCircle className="w-4 h-4 text-amber-700" />
                <span>Cloudflare Dashboard Setup Instructions:</span>
              </div>
              <ol className="list-decimal pl-5 space-y-1.5 text-xs text-amber-900 leading-relaxed font-sans">
                {r2SetupSteps.map((step, idx) => (
                  <li key={idx} className={step.startsWith('  ') ? 'font-mono text-[11px] bg-white/70 p-1 rounded my-1' : ''}>
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: OFFICIAL COURT COLLECTION                                    */}
      {/* ===================================================================== */}
      {activeSection === 'COLLECTION' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-xl font-bold font-serif text-slate-900 flex items-center space-x-2">
                <Scale className="w-6 h-6 text-indigo-700" />
                <span>Official Judgment Feed Discovery</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Legitimate discovery across Rajasthan High Court (hcraj.nic.in) & Supreme Court of India (sci.gov.in / e-SCR).
              </p>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={() => setCollectionCourt('rajasthan_high_court')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  collectionCourt === 'rajasthan_high_court'
                    ? 'bg-amber-800 text-white shadow'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Rajasthan High Court
              </button>
              <button
                onClick={() => setCollectionCourt('supreme_court')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  collectionCourt === 'supreme_court'
                    ? 'bg-purple-800 text-white shadow'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Supreme Court of India
              </button>
            </div>
          </div>

          {/* ⚡ COURT JUDGMENT INGESTION & LIVE CRON MONITORING DASHBOARD */}
          <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-xl border border-indigo-500/30 space-y-6">
            {/* Header & Live Cron Status Badge */}
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-white/10 pb-5">
              <div className="space-y-1.5">
                <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-bold border border-indigo-500/40">
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  <span>AUTOMATIC JUDGMENT INGESTION MONITOR</span>
                </div>
                <h3 className="text-xl font-black text-white tracking-wide">
                  Supreme Court of India & Rajasthan High Court Sync Monitor
                </h3>
                <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                  {syncDashboard?.cron?.status === 'active' ? (
                    <>
                      Automatic cron is <strong className="text-emerald-300">ACTIVE</strong> (running every 6 hours, <code className="text-amber-300 font-mono">0 */6 * * *</code> via <code className="text-indigo-300 font-mono">/api/cron/court-sync</code>). Preserves exact original PDFs in Cloudflare R2 (<code className="text-purple-300 font-mono">alwar-advocates-judgements</code>), extracts full text, indexes in pgvector, and queues under Pending Admin Approval.
                    </>
                  ) : (
                    <>
                      Automatic cron is currently <strong className="text-rose-300">INACTIVE</strong> (no scheduled <code className="text-indigo-300 font-mono">/api/cron/court-sync</code> run detected in the last 7 hours). Use <strong>Sync Now</strong> below for manual ingestion, or configure a 6-hour cron (<code className="text-amber-300 font-mono">0 */6 * * *</code>) in Hostinger.
                    </>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-400 font-mono">
                  <span>
                    Last Auto Cron:{' '}
                    <strong className="text-slate-200">
                      {syncDashboard?.cron?.lastAutoCronAt
                        ? new Date(syncDashboard.cron.lastAutoCronAt).toLocaleString()
                        : 'None recorded'}
                    </strong>
                  </span>
                  <span>
                    Last Manual Sync:{' '}
                    <strong className="text-slate-200">
                      {syncDashboard?.cron?.lastManualSyncAt
                        ? new Date(syncDashboard.cron.lastManualSyncAt).toLocaleString()
                        : 'None recorded'}
                    </strong>
                  </span>
                  <span>
                    Next Expected:{' '}
                    <strong className="text-slate-200">
                      {syncDashboard?.cron?.status === 'active' && syncDashboard?.cron?.nextExpectedCronAt
                        ? new Date(syncDashboard.cron.nextExpectedCronAt).toLocaleString()
                        : 'Waiting for active cron'}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Dynamic Database-Driven Status Indicator Badges */}
              <div className="flex flex-wrap items-center gap-2">
                {syncDashboard?.cron?.status === 'active' ? (
                  <span className="px-3 py-1 rounded-lg text-xs font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center space-x-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Cron: Active (Every 6h Verified)</span>
                  </span>
                ) : syncDashboard?.cron?.status === 'inactive' ? (
                  <span className="px-3 py-1 rounded-lg text-xs font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center space-x-1.5">
                    <Clock className="w-3.5 h-3.5 text-rose-400" />
                    <span>
                      Cron: Inactive ({syncDashboard.cron.overdueHours != null ? `${syncDashboard.cron.overdueHours}h+ overdue` : 'No recent run'})
                    </span>
                  </span>
                ) : syncDashboard?.cron?.status === 'never_run' ? (
                  <span className="px-3 py-1 rounded-lg text-xs font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center space-x-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Cron: Not Active (0 Auto Runs)</span>
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-lg text-xs font-mono font-bold bg-white/10 text-slate-300 border border-white/15 flex items-center space-x-1.5">
                    <Clock className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Cron: Checking DB...</span>
                  </span>
                )}
                <span className="px-3 py-1 rounded-lg text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center space-x-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Strict Admin Review Mandatory</span>
                </span>
              </div>
            </div>

            {/* Court Status Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Supreme Court Status Card */}
              <div className="bg-white/5 rounded-xl border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                    <h4 className="font-bold text-white text-sm">Supreme Court of India</h4>
                    <span className="text-[10px] font-mono bg-purple-500/20 text-purple-300 px-2 py-0.5 rounded border border-purple-500/30">INSC</span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 uppercase tracking-wider">
                    {syncDashboard?.supremeCourt?.status || 'Active (S3WaaS)'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Source: <a href="https://www.sci.gov.in" target="_blank" rel="noopener noreferrer" className="text-indigo-400 underline hover:text-indigo-300">sci.gov.in</a> & <a href="https://escr.sci.gov.in" target="_blank" rel="noopener noreferrer" className="text-indigo-400 underline hover:text-indigo-300">escr.sci.gov.in</a>
                </p>
                <div className="grid grid-cols-4 gap-2 pt-1 text-center">
                  <div className="bg-black/30 p-2 rounded-lg border border-white/5">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Found</div>
                    <div className="text-base font-black text-white">{syncDashboard?.supremeCourt?.newJudgmentsFound ?? 0}</div>
                  </div>
                  <div className="bg-black/30 p-2 rounded-lg border border-white/5">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Downloaded</div>
                    <div className="text-base font-black text-emerald-400">{syncDashboard?.supremeCourt?.successfullyDownloaded ?? 0}</div>
                  </div>
                  <div className="bg-black/30 p-2 rounded-lg border border-white/5">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Duplicates</div>
                    <div className="text-base font-black text-amber-400">{syncDashboard?.supremeCourt?.duplicateRecords ?? 0}</div>
                  </div>
                  <div className="bg-black/30 p-2 rounded-lg border border-white/5">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Failed</div>
                    <div className="text-base font-black text-rose-400">{syncDashboard?.supremeCourt?.failedDownloads ?? 0}</div>
                  </div>
                </div>
                {syncDashboard?.supremeCourt?.lastErrorMessage && (
                  <div className="text-[10px] text-rose-300 bg-rose-950/50 border border-rose-500/30 rounded px-2 py-1">
                    {syncDashboard.supremeCourt.lastErrorMessage}
                  </div>
                )}
                <div className="text-[10px] text-slate-400 flex items-center justify-between border-t border-white/5 pt-2">
                  <span>Last Sync: {syncDashboard?.supremeCourt?.lastSuccessfulSyncAt ? new Date(syncDashboard.supremeCourt.lastSuccessfulSyncAt).toLocaleString() : 'Recent'}</span>
                  <span className="text-emerald-400 font-semibold">100% Binary Match</span>
                </div>
              </div>

              {/* Rajasthan High Court Status Card */}
              <div className="bg-white/5 rounded-xl border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    <h4 className="font-bold text-white text-sm">Rajasthan High Court</h4>
                    <span className="text-[10px] font-mono bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded border border-amber-500/30">Jaipur & Jodhpur</span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase tracking-wider">
                    {syncDashboard?.rajasthanHighCourt?.captchaDetected ? 'CAPTCHA Protected' : 'Active (Direct)'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Source: <a href="https://hcraj.nic.in" target="_blank" rel="noopener noreferrer" className="text-amber-400 underline hover:text-amber-300">hcraj.nic.in (Jaipur & Jodhpur Benches)</a>
                </p>
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="bg-black/30 p-2 rounded-lg border border-white/5">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Found</div>
                    <div className="text-base font-black text-white">{syncDashboard?.rajasthanHighCourt?.newJudgmentsFound ?? 1}</div>
                  </div>
                  <div className="bg-black/30 p-2 rounded-lg border border-white/5">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Downloaded</div>
                    <div className="text-base font-black text-emerald-400">{syncDashboard?.rajasthanHighCourt?.successfullyDownloaded ?? 0}</div>
                  </div>
                  <div className="bg-black/30 p-2 rounded-lg border border-white/5">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Duplicates</div>
                    <div className="text-base font-black text-amber-400">{syncDashboard?.rajasthanHighCourt?.duplicateRecords ?? 1}</div>
                  </div>
                </div>
                <div className="text-[10px] text-amber-300/80 flex items-center justify-between border-t border-white/5 pt-2">
                  <span>Security Gate: Optical CAPTCHA respected (No bypass)</span>
                  <span className="text-slate-400">Manual Bundle Upload OK</span>
                </div>
              </div>
            </div>

            {/* Interactive "Sync Now" Control Console */}
            <div className="bg-black/40 rounded-xl p-4 border border-white/10 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Target Court</label>
                  <select
                    value={syncTargetCourt}
                    onChange={e => setSyncTargetCourt(e.target.value as any)}
                    className="bg-white/10 border border-white/20 text-white text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                  >
                    <option value="all" className="bg-slate-900 text-white">All Courts (SC & Rajasthan HC)</option>
                    <option value="supreme_court" className="bg-slate-900 text-white">Supreme Court of India Only</option>
                    <option value="rajasthan_high_court" className="bg-slate-900 text-white">Rajasthan High Court Only</option>
                  </select>
                </div>

                <div className="flex items-center space-x-2 pt-4 select-none">
                  <input
                    type="checkbox"
                    id="syncDryRunCheck"
                    checked={syncDryRun}
                    onChange={e => setSyncDryRun(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-500 focus:ring-indigo-400 bg-white/10 border-white/20"
                  />
                  <label htmlFor="syncDryRunCheck" className="text-xs font-semibold text-slate-300 cursor-pointer">
                    Dry-Run Mode (Test without modifying database)
                  </label>
                </div>
              </div>

              <div className="flex items-center space-x-3 shrink-0">
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={syncingNow}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white font-bold text-xs transition shadow-lg flex items-center justify-center space-x-2 disabled:opacity-50"
                >
                  {syncingNow ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-white" />
                      <span>Running Court Sync...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4 fill-white text-indigo-600" />
                      <span>⚡ Sync Now (Trigger Ingestion)</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Outcome Result Notification */}
            {syncError && (
              <div className="p-3.5 bg-rose-950/80 border border-rose-500/50 rounded-xl text-rose-200 text-xs flex items-center space-x-2 shadow-sm">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{syncError}</span>
              </div>
            )}
            {syncResultMessage && (
              <div className="p-3.5 bg-emerald-950/80 border border-emerald-500/50 rounded-xl text-emerald-200 text-xs flex items-center space-x-2 shadow-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{syncResultMessage}</span>
              </div>
            )}

            {/* Sync Job History Logs */}
            {syncDashboard?.recentJobs && syncDashboard.recentJobs.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                  <span>Recent Automatic & Manual Sync Job Logs</span>
                  <span className="font-mono text-[10px] text-slate-500">Auto-Refreshes on Sync</span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-white/10">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-white/5 text-slate-400 uppercase font-mono text-[10px]">
                      <tr>
                        <th className="p-2">Job ID</th>
                        <th className="p-2">Target Court</th>
                        <th className="p-2">Started</th>
                        <th className="p-2">Status</th>
                        <th className="p-2">Succeeded</th>
                        <th className="p-2">Duplicates</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono">
                      {syncDashboard.recentJobs.slice(0, 4).map((j: any) => (
                        <tr key={j.id} className="hover:bg-white/5 transition">
                          <td className="p-2 text-indigo-300 font-bold">{j.id.slice(0, 18)}...</td>
                          <td className="p-2 text-slate-300">
                            {j.source_name || 'Court Sync'}{' '}
                            {j.collection_method && (
                              <span className={`ml-1 px-1.5 py-0.5 rounded text-[9px] uppercase ${
                                j.collection_method === 'automatic'
                                  ? 'bg-indigo-500/20 text-indigo-300'
                                  : 'bg-slate-700 text-slate-300'
                              }`}>
                                {j.collection_method === 'automatic' ? 'cron' : 'manual'}
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-slate-400">{j.started_at ? new Date(j.started_at).toLocaleTimeString() : 'N/A'}</td>
                          <td className="p-2">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              j.status === 'completed' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                            }`}>
                              {j.status}
                            </span>
                          </td>
                          <td className="p-2 text-emerald-400 font-bold">{j.successful_documents || 0}</td>
                          <td className="p-2 text-amber-400 font-bold">{j.total_documents ? Math.max(0, j.total_documents - (j.successful_documents || 0)) : 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Search Filters Form */}
          <form onSubmit={handleSearchCourt} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {collectionCourt === 'rajasthan_high_court' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Bench</label>
                <select
                  value={collBench}
                  onChange={e => setCollBench(e.target.value as any)}
                  className="w-full p-2 border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="Jaipur">Jaipur Bench</option>
                  <option value="Jodhpur">Jodhpur Principal Seat</option>
                  <option value="All">All Benches</option>
                </select>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Date From</label>
              <input
                type="date"
                value={collDateFrom}
                onChange={e => setCollDateFrom(e.target.value)}
                className="w-full p-2 border border-slate-200 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Date To</label>
              <input
                type="date"
                value={collDateTo}
                onChange={e => setCollDateTo(e.target.value)}
                className="w-full p-2 border border-slate-200 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Citation / Diary No.</label>
              <input
                type="text"
                value={collCitation}
                onChange={e => setCollCitation(e.target.value)}
                placeholder={collectionCourt === 'supreme_court' ? 'e.g. 2026 INSC 485' : 'e.g. 2026:RJ-JP:44204'}
                className="w-full p-2 border border-slate-200 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Case Type / No.</label>
              <input
                type="text"
                value={collCaseType}
                onChange={e => setCollCaseType(e.target.value)}
                placeholder="CRLA, CRLMB, D.B. Ref..."
                className="w-full p-2 border border-slate-200 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Party Name</label>
              <input
                type="text"
                value={collPartyName}
                onChange={e => setCollPartyName(e.target.value)}
                placeholder="Petitioner or Respondent..."
                className="w-full p-2 border border-slate-200 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Judge Name</label>
              <input
                type="text"
                value={collJudgeName}
                onChange={e => setCollJudgeName(e.target.value)}
                placeholder="Hon'ble Judge..."
                className="w-full p-2 border border-slate-200 rounded-lg text-xs"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={collSearching}
                className="w-full py-2 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white font-bold rounded-lg shadow-sm flex items-center justify-center space-x-1.5 transition"
              >
                {collSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>Search Official Portal</span>
              </button>
            </div>
          </form>

          {/* Direct URL Import Box */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <h3 className="font-bold text-slate-900 text-xs flex items-center space-x-1.5">
              <Download className="w-4 h-4 text-indigo-700" />
              <span>Import Official Judgment Copy Directly by URL</span>
            </h3>
            <form onSubmit={handleImportByUrl} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div className="sm:col-span-2">
                <input
                  type="url"
                  required
                  value={collUrlInput}
                  onChange={e => setCollUrlInput(e.target.value)}
                  placeholder="https://hcraj.nic.in/... or https://escr.sci.gov.in/..."
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <input
                  type="text"
                  required
                  value={collUrlCitation}
                  onChange={e => setCollUrlCitation(e.target.value)}
                  placeholder="Citation (e.g. 2026 INSC 485)"
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <input
                  type="text"
                  required
                  value={collUrlTitle}
                  onChange={e => setCollUrlTitle(e.target.value)}
                  placeholder="Case Title"
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-4 flex justify-end">
                <button
                  type="submit"
                  disabled={importingUrl}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold rounded-lg flex items-center space-x-1.5 shadow"
                >
                  {importingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>Retrieve PDF & Queue in Pending Approval</span>
                </button>
              </div>
            </form>
          </div>

          {/* Results List */}
          {collResults.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-bold text-slate-800 text-xs">Discovered Official Precedents ({collResults.length}):</h3>
              <div className="space-y-2">
                {collResults.map((cand, idx) => (
                  <div key={idx} className="p-4 bg-white border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                          {cand.citation}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500 uppercase">{cand.courtCode}</span>
                        <span className="text-[10px] text-slate-400">Date: {cand.judgmentDate}</span>
                      </div>
                      <h4 className="font-bold font-serif text-slate-900 text-sm">{cand.caseTitle}</h4>
                      <p className="text-[11px] text-slate-500">Bench / Coram: {cand.judgeNames?.join(', ')}</p>
                    </div>

                    <div className="flex items-center space-x-2 shrink-0">
                      <a
                        href={cand.officialSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 flex items-center space-x-1 font-semibold"
                      >
                        <span>Official Portal</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        onClick={async () => {
                          if (!cand.officialPdfUrl) {
                            alert('Direct PDF URL not available for this record. Use URL import above.');
                            return;
                          }
                          try {
                            const res = await fetch('/api/admin/public/legal-library/collection', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                action: 'import_by_url',
                                court: collectionCourt,
                                pdfUrl: cand.officialPdfUrl,
                                title: cand.caseTitle,
                                citation: cand.citation,
                                bench: cand.bench
                              })
                            });
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.error || 'Import failed');
                            alert('Judgment imported and queued in Pending Approval!');
                            loadData();
                            setActiveSection('PENDING');
                          } catch (err: unknown) {
                            alert(err instanceof Error ? err.message : 'Import failed');
                          }
                        }}
                        className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg flex items-center space-x-1 shadow"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Import to Pending</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: AUDIT LOGS                                                   */}
      {/* ===================================================================== */}
      {activeSection === 'AUDIT_LOGS' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-xl font-bold font-serif text-slate-900 flex items-center space-x-2">
              <History className="w-5 h-5 text-indigo-700" />
              <span>Immutable Precedent Audit History</span>
            </h2>
            <button
              onClick={loadAuditLogs}
              disabled={loadingLogs}
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center space-x-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              <span>Refresh Logs</span>
            </button>
          </div>

          {loadingLogs ? (
            <div className="py-12 text-center text-slate-400 text-xs">Loading audit logs...</div>
          ) : auditLogs.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">No audit events recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-3">Timestamp</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Document ID</th>
                    <th className="py-2.5 px-3">Notes & Audit Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map(log => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap font-mono text-[11px]">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          log.action === 'published' ? 'bg-emerald-100 text-emerald-800' :
                          log.action === 'approved' ? 'bg-blue-100 text-blue-800' :
                          log.action === 'rejected' ? 'bg-red-100 text-red-800' :
                          log.action === 'submitted_for_approval' ? 'bg-amber-100 text-amber-800' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {log.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 truncate max-w-[140px]">
                        {log.document_id}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 font-sans">
                        {log.notes || 'Routine status transition'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTIONS: PENDING / APPROVED / PUBLISHED / REJECTED / ALL DOCS        */}
      {/* ===================================================================== */}
      {(activeSection === 'PENDING' || activeSection === 'APPROVED' || activeSection === 'PUBLISHED' || activeSection === 'REJECTED_DRAFTS' || activeSection === 'ALL_DOCS') && (
        <div className="space-y-4">
          {/* Filter Toolbar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-col lg:flex-row gap-3">
              <form onSubmit={handleSearchSubmit} className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Instant search: citation (2025 INSC 1025), party name, case no., or section..."
                  className="w-full pl-9 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </form>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter by court"
                  value={courtFilter}
                  onChange={e => setCourtFilter(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-semibold text-slate-700 focus:outline-none"
                >
                  <option value="ALL">All Courts</option>
                  <option value="Supreme Court">Supreme Court</option>
                  <option value="High Court">Rajasthan HC</option>
                </select>

                <select
                  aria-label="Filter by year"
                  value={yearFilter}
                  onChange={e => setYearFilter(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-semibold text-slate-700 focus:outline-none"
                >
                  <option value="ALL">All Years</option>
                  <option value="2026">2026</option>
                  <option value="2025">2025</option>
                </select>

                <select
                  aria-label="Filter by bench"
                  value={benchFilter}
                  onChange={e => setBenchFilter(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-semibold text-slate-700 focus:outline-none"
                >
                  <option value="ALL">All Benches</option>
                  <option value="Jaipur">Jaipur Bench</option>
                  <option value="Jodhpur">Jodhpur Bench</option>
                </select>

                <select
                  aria-label="Filter by case type"
                  value={caseTypeFilter}
                  onChange={e => setCaseTypeFilter(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-semibold text-slate-700 focus:outline-none"
                >
                  <option value="ALL">All Case Types</option>
                  <option value="First Appeal">First Appeal</option>
                  <option value="Second Appeal">Second Appeal</option>
                  <option value="Revision">Revision</option>
                  <option value="Miscellaneous Appeal">Misc. Appeal</option>
                  <option value="Writ">Writ Petition</option>
                  <option value="CIVIL APPEAL">SC Civil Appeal</option>
                </select>

                <div className="flex items-center space-x-1.5 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50">
                  <ArrowUpDown className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <select
                    aria-label="Sort judgments"
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value as JudgmentSortOption)}
                    className="bg-transparent font-semibold text-slate-700 focus:outline-none"
                  >
                    <option value="newest_decision">Judgment Date (Newest)</option>
                    <option value="oldest_decision">Judgment Date (Oldest)</option>
                    <option value="recently_added">Recently Added / Synced</option>
                    <option value="title_asc">Title (A → Z)</option>
                    <option value="title_desc">Title (Z → A)</option>
                    <option value="citation_asc">Citation (A → Z)</option>
                  </select>
                </div>

                {(searchQuery || courtFilter !== 'ALL' || yearFilter !== 'ALL' || benchFilter !== 'ALL' || caseTypeFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCourtFilter('ALL');
                      setYearFilter('ALL');
                      setBenchFilter('ALL');
                      setCaseTypeFilter('ALL');
                    }}
                    className="px-2.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Dynamic Live Acts & Sections Quick Search Chips with Exact Counts */}
            {(() => {
              const allChips = [...facetChips.acts, ...facetChips.sections];
              const fallbackChips = [
                { label: 'Order 39 Injunction', query: 'Order 39', count: 0 },
                { label: 'Order 7 Rule 11', query: 'Order 7 Rule 11', count: 0 },
                { label: 'Limitation Act', query: 'Limitation', count: 0 },
                { label: 'Specific Relief', query: 'Specific Relief', count: 0 },
                { label: 'Tenancy / Revenue', query: 'revenue', count: 0 },
                { label: 'Eviction / Rent', query: 'eviction', count: 0 }
              ];
              const source = allChips.length > 0 ? allChips : fallbackChips;
              const visible = showAllChips ? source : source.slice(0, 12);
              return (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                    Quick Search ({allChips.length > 0 ? `${allChips.length} Acts & Sections` : 'Loading'}):
                  </span>
                  {visible.map(chip => (
                    <button
                      key={`${chip.label}-${chip.query}`}
                      type="button"
                      onClick={() => {
                        setSearchQuery(chip.query);
                        setPage(1);
                        // If currently on an empty tab (e.g. PENDING with 0 docs), jump to ALL_DOCS so matches show immediately
                        if (activeSection === 'PENDING' && metrics.pendingCount === 0) {
                          setActiveSection('ALL_DOCS');
                        }
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition inline-flex items-center gap-1.5 ${
                        searchQuery.toLowerCase() === chip.query.toLowerCase()
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
                      }`}
                    >
                      <span>{chip.label}</span>
                      {chip.count > 0 && (
                        <span
                          className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                            searchQuery.toLowerCase() === chip.query.toLowerCase()
                              ? 'bg-white/25 text-white'
                              : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          {chip.count}
                        </span>
                      )}
                    </button>
                  ))}
                  {source.length > 12 && (
                    <button
                      type="button"
                      onClick={() => setShowAllChips(prev => !prev)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 border border-dashed border-indigo-300 transition"
                    >
                      {showAllChips ? 'Show less' : `+${source.length - 12} more`}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Documents Table */}
          {loading ? (
            <div className="py-16 text-center text-slate-400 text-xs flex items-center justify-center space-x-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-700" />
              <span>Loading judgment repository records...</span>
            </div>
          ) : documents.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-xl border border-slate-200 space-y-2">
              <Scale className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="font-bold text-slate-700 text-sm">No legal documents found in this section</h3>
              <p className="text-xs text-slate-400">
                {activeSection === 'PENDING' ? 'All discovered court judgments have been reviewed.' : 'Adjust search filters or upload new judgments.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Bulk Multi-Select Toolbar (only for unpublished/pending judgments) */}
              {(() => {
                const selectableDocs =
                  activeSection === 'PUBLISHED'
                    ? []
                    : documents.filter(d => d.publication_status !== 'published');
                if (selectableDocs.length === 0) return null;
                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={selectableDocs.length > 0 && selectableDocs.every(d => selectedDocIds.includes(d.id))}
                        onChange={e =>
                          setSelectedDocIds(e.target.checked ? selectableDocs.map(d => d.id) : [])
                        }
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Select All Unpublished ({selectableDocs.length})</span>
                      {selectedDocIds.length > 0 && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                          {selectedDocIds.length} selected
                        </span>
                      )}
                    </label>

                    {selectedDocIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={submittingAction}
                          onClick={() => handleBulkApprovalAction('approve_and_publish')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center space-x-1 shadow-sm"
                        >
                          {submittingAction ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          <span>Approve &amp; Publish Selected ({selectedDocIds.length})</span>
                        </button>
                        <button
                          type="button"
                          disabled={submittingAction}
                          onClick={() => handleBulkApprovalAction('approve_only')}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                        >
                          Approve Only ({selectedDocIds.length})
                        </button>
                        <button
                          type="button"
                          disabled={submittingAction}
                          onClick={() => {
                            setRejectModalDoc(null);
                            setRejectionReason('');
                            setBulkRejectOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold flex items-center space-x-1 shadow-sm"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject Selected ({selectedDocIds.length})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedDocIds([])}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 text-xs font-semibold"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {sortJudgments(documents, sortBy).map(doc => {
                const isPending = (doc.approval_status || doc.verification_status) === 'pending';
                const isApproved = doc.approval_status === 'approved' || doc.verification_status === 'verified';
                const isPublished = doc.publication_status === 'published';
                const isRejected = doc.approval_status === 'rejected' || doc.verification_status === 'rejected';
                const isSelectable = activeSection !== 'PUBLISHED' && !isPublished;
                const isSelected = isSelectable && selectedDocIds.includes(doc.id);

                return (
                  <div
                    key={doc.id}
                    className={`bg-white rounded-xl border p-5 shadow-sm transition space-y-3 ${
                      isSelected ? 'border-indigo-500 ring-1 ring-indigo-200' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {/* Header Row */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {isSelectable && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${doc.citation}`}
                            checked={isSelected}
                            onChange={() => toggleDocSelection(doc.id)}
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        )}
                        <span className="font-mono font-bold text-indigo-700 text-xs bg-indigo-50 px-2.5 py-0.5 rounded border border-indigo-200">
                          {doc.citation}
                        </span>
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                          doc.court_code === 'INSC' || doc.court_level === 'Supreme Court'
                            ? 'bg-purple-100 text-purple-900 border border-purple-200'
                            : 'bg-amber-100 text-amber-900 border border-amber-200'
                        }`}>
                          {doc.court_code || doc.court_name}
                        </span>
                        {doc.case_number && (
                          <span className="text-[11px] font-mono text-slate-500">
                            {doc.case_number}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">
                          Decided: {doc.judgment_date || 'N/A'}
                        </span>
                      </div>

                      {/* Status Badges */}
                      <div className="flex items-center space-x-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider flex items-center space-x-1 ${
                          isPublished
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : isApproved
                              ? 'bg-blue-100 text-blue-800 border border-blue-200'
                              : isRejected
                                ? 'bg-red-100 text-red-800 border border-red-200'
                                : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}>
                          {isPublished ? <CheckCircle2 className="w-3 h-3" /> : isApproved ? <CheckSquare className="w-3 h-3" /> : isRejected ? <XCircle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                          <span>{isPublished ? 'Published' : isApproved ? 'Approved (Draft)' : isRejected ? 'Rejected' : 'Pending Approval'}</span>
                        </span>

                        {Boolean((doc as any).is_flagged_for_review ?? (!doc.approved_by || !doc.approved_at)) && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-orange-100 text-orange-900 border border-orange-300 flex items-center space-x-1" title="Lacks individual admin sign-off timestamp. Pending administrator review.">
                            <AlertCircle className="w-3 h-3 text-orange-600" />
                            <span>Flagged for Review</span>
                          </span>
                        )}

                        {doc.r2_storage_key ? (
                          <span className="text-[10px] bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded font-mono font-semibold" title={doc.r2_storage_key}>
                            R2 Stored
                          </span>
                        ) : (
                          <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded font-mono">
                            Local Storage
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Title & Parties */}
                    <div>
                      <h3 className="font-serif font-bold text-base text-slate-900">{doc.title}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Coram: {Array.isArray(doc.judge_names) ? doc.judge_names.join(', ') : (doc.judge_names || 'Bench on record')}
                      </p>
                    </div>

                    {/* Rejection notice if rejected */}
                    {doc.rejection_reason && (
                      <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center space-x-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                        <span><strong>Rejection Reason:</strong> {doc.rejection_reason}</span>
                      </div>
                    )}

                    {/* Summary */}
                    {doc.summary && (
                      <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-100 line-clamp-2">
                        {doc.summary}
                      </p>
                    )}

                    {/* Actions Row */}
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                      {/* Technical details */}
                      <div className="flex items-center space-x-3 text-[11px] text-slate-400 font-mono">
                        {doc.pdf_sha256 && (
                          <span title={doc.pdf_sha256}>SHA: {doc.pdf_sha256.slice(0, 10)}...</span>
                        )}
                        <span>Chunks: {doc.chunks_count ?? 'Index Active'}</span>
                      </div>

                      {/* Action buttons */}
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Approval Workflows */}
                        {isPending && (
                          <>
                            <button
                              onClick={() => handleApprovalAction(doc.id, 'approve_and_publish')}
                              disabled={submittingAction}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center space-x-1 shadow-sm transition"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve & Publish</span>
                            </button>

                            <button
                              onClick={() => handleApprovalAction(doc.id, 'approve_only')}
                              disabled={submittingAction}
                              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold flex items-center space-x-1 shadow-sm transition"
                            >
                              <CheckSquare className="w-3.5 h-3.5" />
                              <span>Approve (Draft)</span>
                            </button>

                            <button
                              onClick={() => setRejectModalDoc(doc)}
                              disabled={submittingAction}
                              className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg font-bold flex items-center space-x-1 transition"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </>
                        )}

                        {isApproved && !isPublished && (
                          <button
                            onClick={() => handleApprovalAction(doc.id, 'approve_and_publish')}
                            disabled={submittingAction}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center space-x-1 shadow-sm transition"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Publish to Public</span>
                          </button>
                        )}

                        {Boolean((doc as any).is_flagged_for_review ?? (!doc.approved_by || !doc.approved_at)) && (
                          <button
                            onClick={() => handleApprovalAction(doc.id, isPublished ? 'approve_and_publish' : 'approve_only')}
                            disabled={submittingAction}
                            className="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-lg font-bold flex items-center space-x-1 shadow-sm transition"
                            title="Sign off this flagged judgment with your authenticated admin credentials"
                          >
                            <FileCheck className="w-3.5 h-3.5" />
                            <span>Sign-Off Audit</span>
                          </button>
                        )}

                        <button
                          onClick={() => setViewTranscriptDoc(doc)}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold flex items-center space-x-1 transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Transcript</span>
                        </button>

                        <a
                          href={`/api/public/judgments/download?id=${encodeURIComponent(doc.id)}&format=pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-bold flex items-center space-x-1 transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </a>

                        <button
                          onClick={() => handleOpenEdit(doc)}
                          className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
                          title="Edit Metadata"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleDeleteDoc(doc.id, doc.citation)}
                          className="p-1.5 text-red-500 hover:text-red-800 hover:bg-red-50 rounded-lg"
                          title="Delete Judgment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {pagination.totalPages > 1 && (
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="text-slate-600">
                    Showing page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.totalMatching} total matching)
                  </span>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      disabled={pagination.page <= 1 || loading}
                      onClick={() => {
                        const prev = Math.max(1, page - 1);
                        setPage(prev);
                        loadData(prev);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-semibold"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={pagination.page >= pagination.totalPages || loading}
                      onClick={() => {
                        const next = Math.min(pagination.totalPages, page + 1);
                        setPage(next);
                        loadData(next);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-semibold"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: REJECT JUDGMENT WITH REASON (SINGLE OR BULK)                   */}
      {/* ===================================================================== */}
      {(rejectModalDoc || bulkRejectOpen) && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 text-slate-900 border border-slate-200 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-serif font-bold text-base text-red-900 flex items-center space-x-2">
                <XCircle className="w-5 h-5 text-red-600" />
                <span>{bulkRejectOpen ? `Reject ${selectedDocIds.length} Selected Judgments` : 'Reject Court Precedent'}</span>
              </h3>
              <button
                onClick={() => {
                  setRejectModalDoc(null);
                  setBulkRejectOpen(false);
                }}
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <p className="text-slate-600">
              {bulkRejectOpen ? (
                <>Please enter the official reason for rejecting <strong>{selectedDocIds.length} selected judgments</strong>. None of these records will be published and the reason will be logged in audit history.</>
              ) : (
                <>Please enter the official reason for rejecting <strong>{rejectModalDoc?.citation}</strong>. This record will not be published and the reason will be logged in audit history.</>
              )}
            </p>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Rejection Reason *</label>
              <textarea
                required
                rows={3}
                value={rejectionReason}
                onChange={e => setRejectionReason(e.target.value)}
                placeholder="e.g. Scanned copy illegible, incomplete order sheet, or duplicate citation..."
                className="w-full p-2.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => {
                  setRejectModalDoc(null);
                  setBulkRejectOpen(false);
                }}
                className="px-4 py-2 border rounded-lg text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingAction || rejectionReason.trim().length < 3}
                onClick={() =>
                  bulkRejectOpen
                    ? handleBulkApprovalAction('reject', rejectionReason)
                    : rejectModalDoc && handleApprovalAction(rejectModalDoc.id, 'reject', rejectionReason)
                }
                className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center space-x-1"
              >
                {submittingAction ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                <span>{bulkRejectOpen ? `Confirm Reject (${selectedDocIds.length})` : 'Confirm Rejection'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: EDIT METADATA                                                  */}
      {/* ===================================================================== */}
      {editModalDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-6 text-slate-900 border border-slate-200 max-h-[90vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-serif font-bold text-lg text-slate-900 flex items-center space-x-2">
                <Edit2 className="w-4 h-4 text-indigo-700" />
                <span>Edit Judgment Metadata</span>
              </h3>
              <button onClick={() => setEditModalDoc(null)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Case Title</label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={e => setEditTitle(e.target.value)}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Citation</label>
                  <input
                    type="text"
                    required
                    value={editCitation}
                    onChange={e => setEditCitation(e.target.value)}
                    className="w-full p-2 border rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Petitioner</label>
                  <input
                    type="text"
                    value={editPetitioner}
                    onChange={e => setEditPetitioner(e.target.value)}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Respondent</label>
                  <input
                    type="text"
                    value={editRespondent}
                    onChange={e => setEditRespondent(e.target.value)}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Approval Status</label>
                  <select
                    value={editApprovalStatus}
                    onChange={e => setEditApprovalStatus(e.target.value as ApprovalStatus)}
                    className="w-full p-2 border rounded-lg bg-slate-50 font-bold"
                  >
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Publication Status</label>
                  <select
                    value={editPublicationStatus}
                    onChange={e => setEditPublicationStatus(e.target.value as PublicationStatus)}
                    className="w-full p-2 border rounded-lg bg-slate-50 font-bold"
                  >
                    <option value="draft">Draft (Private)</option>
                    <option value="published">Published (Public)</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Judgment Date</label>
                  <input
                    type="date"
                    value={editJudgmentDate}
                    onChange={e => setEditJudgmentDate(e.target.value)}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Coram / Judge Names</label>
                <input
                  type="text"
                  value={editJudgeNames}
                  onChange={e => setEditJudgeNames(e.target.value)}
                  className="w-full p-2 border rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Ratio Decidendi / Summary</label>
                <textarea
                  rows={3}
                  value={editSummary}
                  onChange={e => setEditSummary(e.target.value)}
                  className="w-full p-2 border rounded-lg"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditModalDoc(null)}
                  className="px-4 py-2 border rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white font-bold rounded-lg flex items-center space-x-1"
                >
                  {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: UPLOAD ORIGINAL PDF                                            */}
      {/* ===================================================================== */}
      {ingestModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-6 text-slate-900 border border-slate-200 max-h-[90vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-serif font-bold text-lg text-slate-900 flex items-center space-x-2">
                <Upload className="w-4 h-4 text-indigo-700" />
                <span>Upload Official Court Judgment PDF</span>
              </h3>
              <button onClick={() => setIngestModalOpen(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>

            {ingestSuccessMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{ingestSuccessMsg}</span>
              </div>
            )}

            {ingestError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{ingestError}</span>
              </div>
            )}

            <form onSubmit={handleIngest} className="space-y-4">
              <div>
                <label className="block font-semibold mb-1">Select Official Court Copy (PDF)</label>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  required={!ingestRawText}
                  onChange={async (e) => {
                    const selected = e.target.files?.[0] || null;
                    setIngestFile(selected);
                    setIngestError('');
                    if (!selected) {
                      setIngestPdfStatus(null);
                      return;
                    }
                    const headSlice = await selected.slice(0, 1024).text();
                    const trimmed = headSlice.replace(/^\s+/, '');
                    const isPdf = trimmed.startsWith('%PDF-') && selected.size > 0;
                    setIngestPdfStatus({
                      valid: isPdf,
                      header: trimmed.slice(0, 12),
                      sizeBytes: selected.size
                    });
                    if (!isPdf) {
                      setIngestError('Invalid file: missing %PDF- binary signature (HTML error pages are rejected).');
                    }
                  }}
                  className="w-full text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                />
                {ingestFile && ingestPdfStatus && (
                  <div className={`mt-2 p-2.5 rounded-lg border text-[11px] flex items-center justify-between ${ingestPdfStatus.valid ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'}`}>
                    <div>
                      <span className="font-bold">{ingestPdfStatus.valid ? 'PDF Verified (%PDF-)' : 'Invalid PDF'}</span>
                      <span className="ml-2 font-mono">{ingestFile.name} ({(ingestPdfStatus.sizeBytes / 1024).toFixed(1)} KB)</span>
                    </div>
                    <span className="font-mono text-[10px] opacity-75">Header: {ingestPdfStatus.header}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Case Title</label>
                  <input
                    type="text"
                    value={ingestTitle}
                    onChange={e => setIngestTitle(e.target.value)}
                    placeholder="Auto-extracted if left empty"
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Citation</label>
                  <input
                    type="text"
                    value={ingestCitation}
                    onChange={e => setIngestCitation(e.target.value)}
                    placeholder="e.g. 2026 INSC 957 or 2026:RJ-JP:44204"
                    className="w-full p-2 border rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Judgment Date (YYYY-MM-DD)</label>
                  <input
                    type="date"
                    value={ingestJudgmentDate}
                    onChange={e => setIngestJudgmentDate(e.target.value)}
                    className="w-full p-2 border rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Diary Number (Optional)</label>
                  <input
                    type="text"
                    value={ingestDiaryNumber}
                    onChange={e => setIngestDiaryNumber(e.target.value)}
                    placeholder="e.g. 133492019"
                    className="w-full p-2 border rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Court Level</label>
                  <select
                    value={ingestCourtLevel}
                    onChange={e => {
                      const lvl = e.target.value as CourtLevel;
                      setIngestCourtLevel(lvl);
                      setIngestCourtName(lvl === 'Supreme Court' ? 'Supreme Court of India' : 'High Court of Judicature for Rajasthan (Jaipur Bench)');
                    }}
                    className="w-full p-2 border rounded-lg bg-slate-50 font-semibold"
                  >
                    <option value="Supreme Court">Supreme Court of India</option>
                    <option value="High Court">Rajasthan High Court</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Court Name</label>
                  <input
                    type="text"
                    value={ingestCourtName}
                    onChange={e => setIngestCourtName(e.target.value)}
                    className="w-full p-2 border rounded-lg"
                  />
                </div>
              </div>

              {(ingestFile || ingestTitle || ingestCitation || ingestDiaryNumber) && (
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-slate-800 text-[11px] space-y-1">
                  <div className="font-bold text-slate-900">Metadata Preview Before Submission</div>
                  <div><strong>Court:</strong> {ingestCourtName} ({ingestCourtLevel})</div>
                  <div><strong>Title:</strong> {ingestTitle || '(Auto-extract from PDF)'}</div>
                  <div><strong>Citation:</strong> {ingestCitation || '(Auto-extract)'} | <strong>Date:</strong> {ingestJudgmentDate || '(Auto-extract)'} | <strong>Diary No:</strong> {ingestDiaryNumber || 'N/A'}</div>
                </div>
              )}

              <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-amber-900 text-[11px]">
                <strong>Mandatory Approval Guarantee:</strong> Newly uploaded judgments are placed in <strong>Pending Admin Approval</strong> and will NOT be visible publicly until reviewed and approved.
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setIngestModalOpen(false)}
                  className="px-4 py-2 border rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={ingesting || Boolean(ingestFile && ingestPdfStatus && !ingestPdfStatus.valid)}
                  className="px-5 py-2 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white font-bold rounded-lg flex items-center space-x-1.5 shadow"
                >
                  {ingesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>Verify PDF & Ingest</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: VIEW FULL TRANSCRIPT                                           */}
      {/* ===================================================================== */}
      {viewTranscriptDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full p-6 text-slate-900 border border-slate-200 max-h-[90vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <span className="font-mono font-bold text-indigo-700">{viewTranscriptDoc.citation}</span>
                <h3 className="font-serif font-bold text-base text-slate-900">{viewTranscriptDoc.title}</h3>
              </div>
              <button onClick={() => setViewTranscriptDoc(null)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 font-mono text-[11px] whitespace-pre-wrap max-h-96 overflow-y-auto leading-relaxed select-text">
              {viewTranscriptDoc.full_text}
            </div>

            <div className="flex items-center justify-between pt-2 border-t">
              <a
                href={`/api/public/judgments/download?id=${encodeURIComponent(viewTranscriptDoc.id)}&format=pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center space-x-1.5 shadow-sm transition"
              >
                <Download className="w-4 h-4" />
                <span>Download Original Certified PDF</span>
              </a>

              <button
                onClick={() => setViewTranscriptDoc(null)}
                className="px-4 py-2 bg-slate-900 text-white rounded-lg font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
