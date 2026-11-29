import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { generateSafeDocId, isValidFirestoreId, sanitizeMultilineText, sanitizeText } from '../../schemas/validation';
import {
  CampusArea,
  CampusFloor,
  CampusZone,
  CleanerAssignment,
  DustbinStatus,
  IssueActionEvent,
  IssueReport,
  IssueReportStatus,
  IssueReportType,
  TaskPriority,
} from '../../types/models';
import { resolveAssignedCleanersForIssue } from '../../utils/campusOps';
import { timestampToMillis } from '../../utils/workflow';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/client';
import {
  assertCurrentUserIsAdmin,
  assertCurrentUserNotSuspended,
  recordAuditLog,
} from './baseService';
import {
  notifyAdminsOnIssueResolved,
  notifyOnIssueAdminAction,
  notifyOnIssueReported,
} from './notificationsService';

// ---------------------------------------------------------------------------
// Subscriptions (Scoped Privacy in Firestore Rules)
// ---------------------------------------------------------------------------
export function subscribeAllIssueReports(onData: (items: IssueReport[]) => void): Unsubscribe {
  const path = 'issueReports';
  const q = query(collection(db, path), orderBy('created_at', 'desc'), limit(250));
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as IssueReport)
          .filter((item) => !item.is_deleted)
      ),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeAssignedIssueReports(
  cleanerUid: string,
  onData: (items: IssueReport[]) => void
): Unsubscribe {
  const path = 'issueReports';
  const q = query(
    collection(db, path),
    where('assigned_cleaner_uids', 'array-contains', cleanerUid)
  );
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as IssueReport)
          .filter((item) => !item.is_deleted)
          .sort((a, b) => timestampToMillis(b.created_at) - timestampToMillis(a.created_at))
          .slice(0, 150)
      ),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeMyIssueReports(
  reporterUid: string,
  onData: (items: IssueReport[]) => void
): Unsubscribe {
  const path = 'issueReports';
  const q = query(collection(db, path), where('reporter_uid', '==', reporterUid));
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as IssueReport)
          .filter((item) => !item.is_deleted)
          .sort((a, b) => timestampToMillis(b.created_at) - timestampToMillis(a.created_at))
          .slice(0, 100)
      ),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

// ---------------------------------------------------------------------------
// Submit Issue Report (Authenticated Participant/Cleaner/Admin OR Optional Anonymous)
// ---------------------------------------------------------------------------
export async function submitIssueReport(input: {
  zone_id: string;
  zone_name?: string;
  building_id?: string | null;
  floor_id?: string | null;
  area_id?: string | null;
  bin_id?: string | null;
  bin_code?: string | null;
  issue_type: IssueReportType;
  description: string;
  reporter_name?: string;
  reporter_id?: string;
  reporter_type?: 'student' | 'teacher' | 'staff';
  reporter_contact?: string;
  is_anonymous?: boolean;
  assignments?: CleanerAssignment[];
  floors?: CampusFloor[];
  areas?: CampusArea[];
  zones?: CampusZone[];
}): Promise<string> {
  const user = auth.currentUser;
  const selectedLocationIds = [input.zone_id, input.building_id, input.floor_id, input.area_id, input.bin_id].filter((value): value is string => Boolean(value));
  if (!isValidFirestoreId(input.zone_id) || selectedLocationIds.some(id => !isValidFirestoreId(id))) {
    throw new Error('Select valid campus location options from the directory.');
  }
  const submittedDescription = sanitizeMultilineText(input.description, 600);
  if (submittedDescription.length > 0 && submittedDescription.length < 5) {
    throw new Error('If supplied, the issue description must contain at least 5 characters.');
  }
  const cleanDescription = submittedDescription || 'No additional description provided.';

  const reportId = generateSafeDocId('iss');
  const nowIso = new Date().toISOString();

  if (!user) {
    // Public issue reports collect a named campus contact but do not require authentication.
    const reporterName = sanitizeText(input.reporter_name || '', 100);
    const reporterId = sanitizeText(input.reporter_id || '', 40);
    const reporterContact = sanitizeText(input.reporter_contact || '', 120);
    if (input.reporter_type !== 'student' && input.reporter_type !== 'teacher' && input.reporter_type !== 'staff') {
      throw new Error('Select Student, Teacher or Staff as the reporter category.');
    }
    if (reporterName.length < 2 || reporterId.length < 2 || reporterContact.length < 6) {
      throw new Error('Reporter name, institutional ID, category and a valid contact are required.');
    }
    try {
      await setDoc(doc(db, 'issueReports', reportId), {
        zone_id: input.zone_id,
        building_id: input.building_id || null,
        floor_id: input.floor_id || null,
        area_id: input.area_id || null,
        bin_id: input.bin_id || null,
        bin_code: input.bin_code ? sanitizeText(input.bin_code, 40) : null,
        issue_type: input.issue_type,
        description: cleanDescription,
        reporter_uid: null,
        reporter_name: reporterName,
        reporter_id: reporterId,
        reporter_type: input.reporter_type,
        reporter_contact: reporterContact,
        is_anonymous: false,
        priority: 'medium',
        status: 'open',
        assigned_cleaner_uids: [],
        unassigned_for_admin: true,
        action_history: [{
          action: 'reported_public',
          actor_uid: 'public',
          actor_name: reporterName,
          status_after: 'open',
          note: cleanDescription.slice(0, 140),
          timestamp_iso: nowIso,
        }],
        is_deleted: false,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      return reportId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `issueReports/${reportId}`);
    }
  }

  if (!user.emailVerified) {
    throw new Error('Please verify your email address before submitting an issue report.');
  }
  await assertCurrentUserNotSuspended();

  const routing = resolveAssignedCleanersForIssue({
    zoneId: input.zone_id,
    floorId: input.floor_id,
    areaId: input.area_id,
    assignments: input.assignments || [],
    floors: input.floors || [],
    areas: input.areas || [],
    zones: input.zones || [],
  });

  const reporterName = sanitizeText(input.reporter_name || user.displayName || 'Campus Member', 100);
  const initialStatus: IssueReportStatus =
    routing.assignedCleanerUids.length > 0 ? 'assigned' : 'open';

  const initialEvent: IssueActionEvent = {
    action: 'reported',
    actor_uid: user.uid,
    actor_name: reporterName,
    status_after: initialStatus,
    note: cleanDescription.slice(0, 140),
    timestamp_iso: nowIso,
  };

  try {
    await setDoc(doc(db, 'issueReports', reportId), {
      zone_id: input.zone_id,
      building_id: input.building_id || null,
      floor_id: input.floor_id || null,
      area_id: input.area_id || null,
      bin_id: input.bin_id || null,
      bin_code: input.bin_code ? sanitizeText(input.bin_code, 40) : null,
      issue_type: input.issue_type,
      description: cleanDescription,
      reporter_uid: user.uid,
      reporter_name: reporterName,
      reporter_id: input.reporter_id ? sanitizeText(input.reporter_id, 40) : null,
      ...(input.reporter_type ? { reporter_type: input.reporter_type } : {}),
      reporter_contact: input.reporter_contact ? sanitizeText(input.reporter_contact, 120) : null,
      is_anonymous: false,
      priority: 'medium',
      status: initialStatus,
      assigned_cleaner_uids: routing.assignedCleanerUids,
      unassigned_for_admin: routing.unassignedForAdmin,
      action_history: [initialEvent],
      is_deleted: false,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });

    await recordAuditLog({
      action: 'ISSUE_REPORTED',
      entityType: 'issueReport',
      entityId: reportId,
      relatedDocumentId: reportId,
      description: `${reporterName} reported ${input.issue_type} in ${input.zone_name || input.zone_id}`,
    });

    void notifyOnIssueReported({
      reportId,
      zoneId: input.zone_id,
      zoneName: input.zone_name || input.zone_id,
      issueTypeLabel: input.issue_type.replace(/_/g, ' '),
      assignedCleanerUids: routing.assignedCleanerUids,
      reporterName,
    });

    return reportId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `issueReports/${reportId}`);
  }
}

// ---------------------------------------------------------------------------
// Cleaner: Work On / Resolve Assigned Issue
// ---------------------------------------------------------------------------
export async function updateIssueByCleaner(params: {
  report: IssueReport;
  nextStatus: 'in_progress' | 'resolved';
  resolutionNotes?: string;
  cleanerName: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Verified Cleaner authentication required.');
  }
  await assertCurrentUserNotSuspended();

  const cleanNotes = params.resolutionNotes
    ? sanitizeMultilineText(params.resolutionNotes, 500)
    : '';
  if (params.nextStatus === 'resolved' && cleanNotes.length < 3) {
    throw new Error('Provide resolution notes (at least 3 characters) when resolving an issue.');
  }

  const prevHistory = Array.isArray(params.report.action_history)
    ? params.report.action_history
    : [];
  const nextEvent: IssueActionEvent = {
    action: params.nextStatus === 'resolved' ? 'cleaner_resolved' : 'cleaner_started',
    actor_uid: user.uid,
    actor_name: sanitizeText(params.cleanerName || user.displayName || 'Cleaner', 100),
    status_after: params.nextStatus,
    ...(cleanNotes ? { note: cleanNotes } : {}),
    timestamp_iso: new Date().toISOString(),
  };

  try {
    await updateDoc(doc(db, 'issueReports', params.report.id), {
      status: params.nextStatus,
      ...(cleanNotes ? { resolution_notes: cleanNotes } : {}),
      ...(params.nextStatus === 'resolved'
        ? { resolved_by: user.uid, resolved_at: serverTimestamp() }
        : {}),
      action_history: [...prevHistory.slice(-24), nextEvent],
      updated_at: serverTimestamp(),
    });

    if (params.nextStatus === 'resolved') {
      void notifyAdminsOnIssueResolved({
        reportId: params.report.id,
        zoneId: params.report.zone_id,
        cleanerName: params.cleanerName,
        notes: cleanNotes,
        actionNonce: String(Date.now()),
      });
    }

    await recordAuditLog({
      action:
        params.nextStatus === 'resolved' ? 'ISSUE_RESOLVED_BY_CLEANER' : 'ISSUE_IN_PROGRESS',
      entityType: 'issueReport',
      entityId: params.report.id,
      description: `Cleaner marked issue ${params.report.id} as ${params.nextStatus}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issueReports/${params.report.id}`);
  }
}

// ---------------------------------------------------------------------------
// Admin: Assign / Reassign / Verify / Close / Reopen Issue + Optional Bin Status Sync
// ---------------------------------------------------------------------------
export async function adminUpdateIssue(params: {
  report: IssueReport;
  status: IssueReportStatus;
  priority: TaskPriority;
  assigned_cleaner_uids: string[];
  due_date?: string | null;
  admin_notes?: string;
  syncDustbinStatus?: DustbinStatus;
}): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Authentication required.');
  await assertCurrentUserIsAdmin();

  const cleanAdminNotes = params.admin_notes
    ? sanitizeMultilineText(params.admin_notes, 500)
    : '';
  const prevHistory = Array.isArray(params.report.action_history)
    ? params.report.action_history
    : [];

  const actionEvent: IssueActionEvent = {
    action: `admin_${params.status}`,
    actor_uid: actor.uid,
    actor_name: sanitizeText(actor.displayName || 'Admin', 100),
    status_after: params.status,
    ...(cleanAdminNotes ? { note: cleanAdminNotes } : {}),
    timestamp_iso: new Date().toISOString(),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'issueReports', params.report.id), {
      status: params.status,
      priority: params.priority,
      assigned_cleaner_uids: params.assigned_cleaner_uids,
      unassigned_for_admin: params.assigned_cleaner_uids.length === 0,
      due_date: params.due_date || null,
      ...(cleanAdminNotes ? { admin_notes: cleanAdminNotes } : {}),
      ...(params.status === 'verified'
        ? { verified_by: actor.uid, verified_at: serverTimestamp() }
        : {}),
      action_history: [...prevHistory.slice(-24), actionEvent],
      updated_at: serverTimestamp(),
    });

    if (params.syncDustbinStatus && params.report.bin_id) {
      batch.update(doc(db, 'dustbins', params.report.bin_id), {
        status: params.syncDustbinStatus,
        active: params.syncDustbinStatus !== 'inactive',
        updated_by: actor.uid,
        updated_at: serverTimestamp(),
      });
    }
    await batch.commit();

    const notifyType =
      params.status === 'verified' || params.status === 'closed'
        ? 'issue_verified'
        : params.status === 'reopened'
        ? 'issue_reopened'
        : 'issue_assigned';

    void notifyOnIssueAdminAction({
      reportId: params.report.id,
      zoneId: params.report.zone_id,
      assignedCleanerUids: params.assigned_cleaner_uids,
      reporterUid: params.report.reporter_uid,
      type: notifyType,
      note: cleanAdminNotes || undefined,
      actorName: actor.displayName || 'Admin',
      actionNonce: String(Date.now()),
    });

    await recordAuditLog({
      action: `ISSUE_ADMIN_${params.status.toUpperCase()}`,
      entityType: 'issueReport',
      entityId: params.report.id,
      relatedDocumentId: params.report.id,
      oldValue: params.report.status,
      newValue: params.status,
      description: `Admin updated issue ${params.report.id} to ${params.status} (priority=${params.priority})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `issueReports/${params.report.id}`);
  }
}
