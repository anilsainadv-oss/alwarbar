import { NextResponse } from 'next/server';
import { getCurrentUser, assertPublicAdmin } from '@/lib/auth/guards';
import { legalResearchRepository } from '@/lib/db/repositories/legal-research';
import { supabaseAdmin, supabase, isSupabaseConfigured } from '@/lib/db/supabase';
import { localDb } from '@/lib/db';
import { z } from 'zod';
import type { VerificationStatus, CourtLevel } from '@/types/legal-research';

const updateDocumentSchema = z.object({
  id: z.string().min(1, 'Document ID is required'),
  title: z.string().min(3).optional(),
  case_number: z.string().optional(),
  citation: z.string().min(3).optional(),
  court_name: z.string().min(2).optional(),
  court_level: z.enum(['Supreme Court', 'High Court', 'District Court', 'Tribunal']).optional(),
  bench: z.enum(['Jodhpur', 'Jaipur']).nullable().optional(),
  judgment_date: z.string().optional(),
  decision_type: z.string().optional(),
  case_type: z.string().optional(),
  judge_names: z.union([z.string(), z.array(z.string())]).optional(),
  parties: z.union([z.string(), z.array(z.string())]).optional(),
  legal_subjects: z.array(z.string()).optional(),
  legal_subject: z.string().optional(),
  statutes: z.union([z.string(), z.array(z.string())]).optional(),
  summary: z.string().optional(),
  source_type: z.enum(['manual', 'automatic', 'api']).optional(),
  publication_status: z.enum(['draft', 'published', 'archived']).optional(),
  verification_status: z.enum(['pending', 'verified', 'rejected', 'archived']).optional()
});

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    assertPublicAdmin(user);

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || undefined;
    const approvalStatus = searchParams.get('approval_status') || undefined;
    const publicationStatus = searchParams.get('publication_status') || undefined;
    const courtLevel = searchParams.get('court_level') || undefined;
    const courtCode = searchParams.get('court_code') || undefined;
    const flaggedOnly = searchParams.get('flagged') === 'true';
    const search = searchParams.get('search')?.toLowerCase().trim() || '';
    const yearFilter = searchParams.get('year') || '';
    const benchFilter = searchParams.get('bench') || '';
    const caseTypeFilter = searchParams.get('case_type')?.trim() || '';
    const sortParam = searchParams.get('sort') || 'newest_decision';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(200, Math.max(10, parseInt(searchParams.get('limit') || '100', 10) || 100));
    const offset = (page - 1) * limit;

    const sbClient = supabaseAdmin || supabase;
    if (isSupabaseConfigured && sbClient) {
      const LIGHT_COLS =
        'id, title, case_number, citation, court_name, court_level, court_code, bench, judgment_date, decision_type, judgment_type, case_type, judge_names, parties, legal_subjects, legal_subject, statutes, summary, summary_hi, language, r2_storage_key, pdf_sha256, ocr_status, approval_status, verification_status, publication_status, source_type, source_name, source_url, original_source_url, document_url, uploaded_by, verified_by, verified_at, approved_by, approved_at, rejected_by, rejected_at, rejection_reason, published_at, created_at, updated_at';

      let listQ = sbClient
        .from('legal_documents')
        .select(LIGHT_COLS, { count: 'exact' });

      if (status && status !== 'ALL') listQ = listQ.eq('verification_status', status);
      if (approvalStatus && approvalStatus !== 'ALL') listQ = listQ.eq('approval_status', approvalStatus);
      if (publicationStatus && publicationStatus !== 'ALL') listQ = listQ.eq('publication_status', publicationStatus);
      if (courtCode && courtCode !== 'ALL') listQ = listQ.eq('court_code', courtCode);
      if (courtLevel && courtLevel !== 'ALL') listQ = listQ.eq('court_level', courtLevel);
      if (yearFilter && yearFilter !== 'ALL' && /^\d{4}$/.test(yearFilter)) {
        listQ = listQ.gte('judgment_date', `${yearFilter}-01-01`).lte('judgment_date', `${yearFilter}-12-31`);
      }
      if (benchFilter && benchFilter !== 'ALL') {
        listQ = listQ.eq('bench', benchFilter);
      }
      if (caseTypeFilter && caseTypeFilter !== 'ALL') {
        const ct = caseTypeFilter.replace(/[%_,()]/g, ' ').trim();
        if (ct) {
          listQ = listQ.or(`case_number.ilike.%${ct}%,title.ilike.%${ct}%`);
        }
      }
      if (flaggedOnly) listQ = listQ.or('approved_by.is.null,approved_at.is.null');
      if (search) {
        const escaped = search.replace(/[%_,()]/g, ' ').trim();
        if (escaped) {
          listQ = listQ.or(
            `title.ilike.%${escaped}%,citation.ilike.%${escaped}%,court_name.ilike.%${escaped}%,case_number.ilike.%${escaped}%,legal_subject.ilike.%${escaped}%,summary.ilike.%${escaped}%,full_text.ilike.%${escaped}%`
          );
        }
      }

      if (sortParam === 'oldest_decision') {
        listQ = listQ.order('judgment_date', { ascending: true, nullsFirst: false });
      } else if (sortParam === 'recently_added') {
        listQ = listQ.order('created_at', { ascending: false });
      } else if (sortParam === 'title_asc') {
        listQ = listQ.order('title', { ascending: true });
      } else if (sortParam === 'title_desc') {
        listQ = listQ.order('title', { ascending: false });
      } else if (sortParam === 'citation_asc') {
        listQ = listQ.order('citation', { ascending: true });
      } else {
        listQ = listQ.order('judgment_date', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false });
      }

      const [
        listRes,
        totalRes,
        verifiedRes,
        pendingRes,
        approvedRes,
        publishedRes,
        rejectedRes,
        draftRes,
        flaggedRes,
        r2Res,
        chunksRes
      ] = await Promise.all([
        listQ.range(offset, offset + limit - 1),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('verification_status', 'verified'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('approval_status', 'pending'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).or('approval_status.eq.approved,verification_status.eq.verified'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('publication_status', 'published').or('approval_status.eq.approved,verification_status.eq.verified'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).or('approval_status.eq.rejected,verification_status.eq.rejected'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).eq('publication_status', 'draft').neq('approval_status', 'pending'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).or('approved_by.is.null,approved_at.is.null'),
        sbClient.from('legal_documents').select('*', { count: 'exact', head: true }).not('r2_storage_key', 'is', null),
        sbClient.from('legal_document_chunks').select('*', { count: 'exact', head: true })
      ]);

      if (listRes.error) {
        throw new Error(`Supabase legal_documents query failed: ${listRes.error.message}`);
      }

      const rows = (listRes.data || []) as Array<Record<string, any>>;
      const docWithMeta = rows.map(d => ({
        ...d,
        is_flagged_for_review: !d.approved_by || !d.approved_at,
        chunks_count: 0
      }));

      const totalMatching = listRes.count ?? rows.length;
      const metrics = {
        totalDocuments: totalRes.count ?? 0,
        verifiedCount: verifiedRes.count ?? 0,
        pendingCount: pendingRes.count ?? 0,
        approvedCount: approvedRes.count ?? 0,
        publishedCount: publishedRes.count ?? 0,
        rejectedCount: rejectedRes.count ?? 0,
        draftCount: draftRes.count ?? 0,
        flaggedCount: flaggedRes.count ?? 0,
        r2StorageCount: r2Res.count ?? 0,
        totalChunks: chunksRes.count ?? 0,
        vectorStorageStatus: 'active_pgvector_hnsw'
      };

      return NextResponse.json({
        success: true,
        documents: docWithMeta,
        metrics,
        pagination: {
          page,
          limit,
          totalMatching,
          totalPages: Math.max(1, Math.ceil(totalMatching / limit))
        }
      });
    }

    // Local dev fallback only when Supabase is NOT configured
    const allTotalDocs = await legalResearchRepository.getDocuments({ includeFullText: false });
    let filtered = allTotalDocs;
    if (status && status !== 'ALL') filtered = filtered.filter(d => d.verification_status === status);
    if (approvalStatus && approvalStatus !== 'ALL') filtered = filtered.filter(d => d.approval_status === approvalStatus);
    if (publicationStatus && publicationStatus !== 'ALL') filtered = filtered.filter(d => d.publication_status === publicationStatus);
    if (courtCode && courtCode !== 'ALL') filtered = filtered.filter(d => d.court_code === courtCode);
    if (courtLevel && courtLevel !== 'ALL') filtered = filtered.filter(d => d.court_level === courtLevel);
    if (flaggedOnly) filtered = filtered.filter(d => !d.approved_by || !d.approved_at);
    if (search) {
      filtered = filtered.filter(d =>
        (d.title || '').toLowerCase().includes(search) ||
        (d.citation || '').toLowerCase().includes(search) ||
        (d.court_name || '').toLowerCase().includes(search) ||
        (d.case_number && d.case_number.toLowerCase().includes(search))
      );
    }
    const totalChunksCount = localDb.getLegalDocumentChunks().length;
    const paged = filtered.slice(offset, offset + limit);
    const docWithMeta = paged.map(d => ({
      ...d,
      is_flagged_for_review: !d.approved_by || !d.approved_at,
      chunks_count: 0
    }));
    const metrics = {
      totalDocuments: allTotalDocs.length,
      verifiedCount: allTotalDocs.filter(d => d.verification_status === 'verified').length,
      pendingCount: allTotalDocs.filter(d => (d.approval_status || d.verification_status) === 'pending').length,
      approvedCount: allTotalDocs.filter(d => d.approval_status === 'approved' || d.verification_status === 'verified').length,
      publishedCount: allTotalDocs.filter(d => d.publication_status === 'published' && (d.approval_status === 'approved' || d.verification_status === 'verified')).length,
      rejectedCount: allTotalDocs.filter(d => d.approval_status === 'rejected' || d.verification_status === 'rejected').length,
      draftCount: allTotalDocs.filter(d => d.approval_status === 'draft' || (d.publication_status === 'draft' && d.approval_status !== 'pending')).length,
      flaggedCount: allTotalDocs.filter(d => !d.approved_by || !d.approved_at).length,
      r2StorageCount: allTotalDocs.filter(d => Boolean(d.r2_storage_key)).length,
      totalChunks: totalChunksCount,
      vectorStorageStatus: 'active_pgvector_hnsw'
    };

    return NextResponse.json({
      success: true,
      documents: docWithMeta,
      metrics,
      pagination: {
        page,
        limit,
        totalMatching: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / limit))
      }
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unauthorized';
    const status = message.includes('Unauthorized') || message.includes('Forbidden') ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await getCurrentUser();
    assertPublicAdmin(user);

    const body = await req.json();

    // 1-Click Bulk Verification Gate
    if (body.action === 'verify_all') {
      const allDocs = await legalResearchRepository.getDocuments({});
      const pendingDocs = allDocs.filter(d => d.verification_status === 'pending');

      for (const doc of pendingDocs) {
        await legalResearchRepository.updateDocument(doc.id, {
          verification_status: 'verified',
          publication_status: 'published',
          verified_by: user.id,
          verified_at: new Date().toISOString()
        } as any);
      }

      localDb.createAuditLog({
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        action: 'VERIFY_ALL_LEGAL_DOCUMENTS',
        entity_type: 'legal_document',
        entity_id: 'bulk',
        details: { count: pendingDocs.length }
      });

      return NextResponse.json({
        success: true,
        verifiedCount: pendingDocs.length,
        message: `${pendingDocs.length} विधिक निर्णय सफलतापूर्वक सत्यापित एवं लाइव किए गए (Verified and published)`
      });
    }

    const parsed = updateDocumentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Invalid input data' },
        { status: 400 }
      );
    }

    const { id, ...updates } = parsed.data;
    if (updates.verification_status === 'verified') {
      (updates as any).verified_by = user.id;
      (updates as any).verified_at = new Date().toISOString();
    }
    if (updates.publication_status === 'published' && updates.verification_status && updates.verification_status !== 'verified') {
      return NextResponse.json(
        { error: "Publication status cannot be 'published' unless verification status is 'verified'." },
        { status: 400 }
      );
    }

    const updated = await legalResearchRepository.updateDocument(id, updates);
    if (!updated) {
      return NextResponse.json({ error: 'Legal document not found' }, { status: 404 });
    }

    localDb.createAuditLog({
      actor_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'UPDATE_LEGAL_DOCUMENT_METADATA',
      entity_type: 'legal_document',
      entity_id: id,
      details: {
        updates,
        citation: updated.citation
      }
    });

    return NextResponse.json({
      success: true,
      message: 'विधिक निर्णय विवरण सफलतापूर्वक अद्यतन किया गया (Metadata updated successfully)',
      document: updated
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Update failed';
    const status = message.includes('Unauthorized') || message.includes('Forbidden') ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    assertPublicAdmin(user);

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Document ID is required' }, { status: 400 });
    }

    const deleted = await legalResearchRepository.deleteDocument(id);
    if (!deleted) {
      return NextResponse.json({ error: 'Document not found or already deleted' }, { status: 404 });
    }

    localDb.createAuditLog({
      actor_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'DELETE_LEGAL_DOCUMENT',
      entity_type: 'legal_document',
      entity_id: id,
      details: {
        document_id: id
      }
    });

    return NextResponse.json({
      success: true,
      message: 'विधिक निर्णय एवं संबंधित वेक्टर चंक्स सफलतापूर्वक हटा दिए गए (Document deleted)'
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Delete failed';
    const status = message.includes('Unauthorized') || message.includes('Forbidden') ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
