import { NextResponse } from 'next/server';
import { getCurrentUser, assertPublicAdmin } from '@/lib/auth/guards';
import { legalResearchRepository } from '@/lib/db/repositories/legal-research';
import { z } from 'zod';
import type { ApprovalStatus, PublicationStatus, VerificationStatus } from '@/types/legal-research';

export const dynamic = 'force-dynamic';

const approvalActionSchema = z
  .object({
    document_id: z.string().min(1).optional(),
    document_ids: z.array(z.string().min(1)).min(1).max(100).optional(),
    action: z.enum([
      'approve_and_publish',
      'approve_only',
      'reject',
      'save_draft',
      'reprocess'
    ]),
    rejection_reason: z.string().optional(),
    notes: z.string().optional(),
    metadata_updates: z.record(z.any()).optional()
  })
  .refine(data => Boolean(data.document_id || (data.document_ids && data.document_ids.length > 0)), {
    message: 'Document ID or document_ids array is required'
  });

type ApprovalAction = z.infer<typeof approvalActionSchema>['action'];

async function applyApprovalToDocument(
  documentId: string,
  action: ApprovalAction,
  user: { id: string; email: string; full_name?: string | null; role: string },
  now: string,
  rejectionReason?: string,
  notes?: string,
  metadataUpdates?: Record<string, any>
) {
  const doc = await legalResearchRepository.getDocumentById(documentId);
  if (!doc) {
    return { error: 'Legal document not found', status: 404 as const };
  }

  let updates: Partial<any> = {
    updated_at: now
  };

  if (metadataUpdates && Object.keys(metadataUpdates).length > 0) {
    updates = { ...updates, ...metadataUpdates };
  }

  let auditAction: string = action;
  let auditNotes = notes || '';

  switch (action) {
    case 'approve_and_publish':
      updates.approval_status = 'approved' as ApprovalStatus;
      updates.verification_status = 'verified' as VerificationStatus;
      updates.publication_status = 'published' as PublicationStatus;
      updates.approved_by = user.id;
      updates.approved_at = now;
      updates.published_at = now;
      updates.rejected_by = null;
      updates.rejected_at = null;
      updates.rejection_reason = null;
      auditAction = 'published';
      auditNotes = auditNotes || `Approved and published by Admin ${user.email}`;
      break;

    case 'approve_only':
      updates.approval_status = 'approved' as ApprovalStatus;
      updates.verification_status = 'verified' as VerificationStatus;
      updates.publication_status = 'draft' as PublicationStatus;
      updates.approved_by = user.id;
      updates.approved_at = now;
      updates.rejected_by = null;
      updates.rejected_at = null;
      updates.rejection_reason = null;
      auditAction = 'approved';
      auditNotes = auditNotes || `Approved without publishing by Admin ${user.email}`;
      break;

    case 'reject':
      updates.approval_status = 'rejected' as ApprovalStatus;
      updates.verification_status = 'rejected' as VerificationStatus;
      updates.publication_status = 'draft' as PublicationStatus;
      updates.rejected_by = user.id;
      updates.rejected_at = now;
      updates.rejection_reason = (rejectionReason || '').trim();
      auditAction = 'rejected';
      auditNotes = `Rejected: ${(rejectionReason || '').trim()}`;
      break;

    case 'save_draft':
      updates.approval_status = 'draft' as ApprovalStatus;
      updates.publication_status = 'draft' as PublicationStatus;
      auditAction = 'saved_draft';
      auditNotes = auditNotes || 'Saved as draft for further review';
      break;

    case 'reprocess':
      updates.approval_status = 'pending' as ApprovalStatus;
      updates.verification_status = 'pending' as VerificationStatus;
      updates.publication_status = 'draft' as PublicationStatus;
      updates.ocr_status = 'pending';
      auditAction = 'reprocessed';
      auditNotes = auditNotes || 'Triggered re-processing of PDF text extraction';
      break;
  }

  const updatedDoc = await legalResearchRepository.updateDocument(documentId, updates);

  await legalResearchRepository.recordAuditLog({
    document_id: documentId,
    action: auditAction as any,
    performed_by: user.id,
    actor_id: user.id,
    actor_name: user.full_name || user.email,
    actor_role: user.role,
    notes: auditNotes,
    details: {
      action,
      admin_id: user.id,
      admin_email: user.email,
      timestamp: now
    },
    metadata_snapshot: {
      citation: doc.citation,
      court: doc.court_name,
      action,
      previous_approval_status: doc.approval_status || 'pending',
      new_approval_status: updates.approval_status,
      new_publication_status: updates.publication_status,
      admin_identity: user.email,
      timestamp: now
    }
  });

  return { document: updatedDoc };
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    assertPublicAdmin(user);

    const body = await req.json();
    const parse = approvalActionSchema.safeParse(body);
    if (!parse.success) {
      return NextResponse.json(
        { error: parse.error.errors[0]?.message || 'Invalid request body' },
        { status: 400 }
      );
    }

    const { document_id, document_ids, action, rejection_reason, notes, metadata_updates } = parse.data;

    if (action === 'reject' && (!rejection_reason || rejection_reason.trim().length < 3)) {
      return NextResponse.json(
        { error: 'Rejection reason is required (minimum 3 characters).' },
        { status: 400 }
      );
    }

    const targetIds = Array.from(
      new Set(document_ids && document_ids.length > 0 ? document_ids : document_id ? [document_id] : [])
    );

    const now = new Date().toISOString();
    const updatedDocs: any[] = [];
    const failures: Array<{ id: string; error: string }> = [];

    for (const id of targetIds) {
      const result = await applyApprovalToDocument(
        id,
        action,
        user,
        now,
        rejection_reason,
        notes,
        metadata_updates
      );
      if ('error' in result) {
        failures.push({ id, error: result.error || 'Unknown error' });
      } else {
        updatedDocs.push(result.document);
      }
    }

    if (updatedDocs.length === 0 && targetIds.length === 1) {
      return NextResponse.json({ error: failures[0]?.error || 'Legal document not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: updatedDocs.length > 0,
      count: updatedDocs.length,
      failedCount: failures.length,
      document: updatedDocs[0] || null,
      documents: updatedDocs,
      failures,
      actionApplied: action,
      auditRecorded: true
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Action failed';
    if (message.includes('UNAUTHORIZED') || message.includes('Authentication required')) {
      return NextResponse.json({ error: message }, { status: 401 });
    }
    if (message.includes('FORBIDDEN') || message.includes('Requires Public Portal Administrator')) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    const statusCode = message.includes('Unauthorized') || message.includes('Forbidden') ? 403 : 500;
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    assertPublicAdmin(user);

    const { searchParams } = new URL(req.url);
    const documentId = searchParams.get('document_id') || undefined;

    const logs = await legalResearchRepository.getAuditLogs(documentId);

    return NextResponse.json({
      success: true,
      count: logs.length,
      logs
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unauthorized';
    if (message.includes('UNAUTHORIZED') || message.includes('Authentication required')) {
      return NextResponse.json({ error: message }, { status: 401 });
    }
    if (message.includes('FORBIDDEN') || message.includes('Requires Public Portal Administrator')) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 403 });
  }
}
