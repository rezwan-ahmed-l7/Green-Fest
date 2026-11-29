import {
  collection, deleteField, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, where,
  setDoc, updateDoc, writeBatch, Unsubscribe,
} from 'firebase/firestore';
import { generateSafeDocId, sanitizeMultilineText, sanitizeText } from '../../schemas/validation';
import { CleanerApplication, CleanerApplicationStatus, UserRoleDoc } from '../../types/models';
import { auth, db } from '../firebase/client';
import { assertCurrentUserIsAdmin, recordAuditLog } from './baseService';

export function subscribeCleanerApplications(onData: (items: CleanerApplication[]) => void): Unsubscribe {
  const q = query(collection(db, 'cleanerApplications'), orderBy('created_at', 'desc'));
  return onSnapshot(q, snap => onData(snap.docs.map(d => ({ id: d.id, ...d.data() }) as CleanerApplication)),
    err => { console.warn('Cleaner applications listener:', err.message); onData([]); });
}

export function subscribeMyCleanerApplication(uid: string, onData: (item: CleanerApplication | null) => void): Unsubscribe {
  return onSnapshot(doc(db, 'cleanerApplications', uid), snap =>
    onData(snap.exists() ? ({ id: snap.id, ...snap.data() } as CleanerApplication) : null),
    err => { console.warn('My cleaner application listener:', err.message); onData(null); });
}

export async function submitCleanerApplication(input: {
  full_name: string;
  applicant_type: 'student' | 'staff';
  institutional_id: string;
  phone: string;
  availability: string;
  preferred_zone_id: string;
  preferred_building_id?: string;
  preferred_area_ids: string[];
  preferred_work_types: string[];
  experience: string;
  additional_details: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google before submitting a Cleaner application.');
  if (!user.emailVerified) throw new Error('A verified account is required to apply.');
  const fullName = sanitizeText(input.full_name, 100);
  const institutionalId = sanitizeText(input.institutional_id, 40);
  const phone = sanitizeText(input.phone, 32);
  const availability = sanitizeText(input.availability, 160);
  const experience = sanitizeMultilineText(input.experience, 500);
  const details = sanitizeMultilineText(input.additional_details, 500);
  if (fullName.length < 2 || institutionalId.length < 2 || phone.length < 6 || availability.length < 2 || !input.preferred_zone_id) {
    throw new Error('Complete all required fields before submitting.');
  }
  if (input.preferred_work_types.length === 0) throw new Error('Select at least one preferred cleaning work type.');
  const ref = doc(db, 'cleanerApplications', user.uid);
  const existing = await getDoc(ref);
  if (existing.exists() && (existing.data().status === 'pending' || existing.data().status === 'approved')) {
    throw new Error('An application is already pending or approved for this account.');
  }
  const payload = {
    applicant_uid: user.uid,
    applicant_email: user.email || '',
    full_name: fullName,
    applicant_type: input.applicant_type,
    institutional_id: institutionalId,
    phone,
    availability,
    preferred_zone_id: input.preferred_zone_id,
    preferred_building_id: input.preferred_building_id || null,
    preferred_area_ids: input.preferred_area_ids.slice(0, 20),
    preferred_work_types: input.preferred_work_types.slice(0, 10),
    experience,
    additional_details: details,
    status: 'pending' as const,
    is_demo_seed: false,
    updated_at: serverTimestamp(),
  };
  if (existing.exists()) {
    await updateDoc(ref, {
      ...payload,
      reviewed_by: deleteField(),
      reviewed_at: deleteField(),
      rejection_reason: deleteField(),
      assigned_zone_id: deleteField(),
      assignment_id: deleteField(),
    });
  } else {
    await setDoc(ref, { ...payload, created_at: serverTimestamp() });
  }
}

export async function reviewCleanerApplication(input: {
  applicationId: string;
  decision: Exclude<CleanerApplicationStatus, 'pending'>;
  assignedZoneId?: string;
  assignedBuildingId?: string;
  assignedFloorIds?: string[];
  assignedAreaIds?: string[];
  rejectionReason?: string;
}): Promise<void> {
  const actor = auth.currentUser;
  if (!actor || !actor.emailVerified) throw new Error('Verified Admin authentication is required.');
  await assertCurrentUserIsAdmin();
  const appRef = doc(db, 'cleanerApplications', input.applicationId);
  const appSnap = await getDoc(appRef);
  if (!appSnap.exists()) throw new Error('Cleaner application was not found.');
  const app = appSnap.data() as CleanerApplication;
  if (app.status !== 'pending') throw new Error('This application has already been reviewed.');
  const roleRef = doc(db, 'userRoles', app.applicant_uid);
  const volunteerProfileRef = doc(db, 'volunteers', app.applicant_uid);
  const [roleSnap, existingVolunteerProfile] = await Promise.all([
    getDoc(roleRef),
    getDoc(volunteerProfileRef),
  ]);
  const currentRole = roleSnap.exists() ? (roleSnap.data() as UserRoleDoc) : null;
  if (currentRole?.roles?.some(role => role === 'admin' || role === 'super_admin')) {
    throw new Error('Privileged accounts cannot be converted through Cleaner onboarding.');
  }
  if (currentRole?.roles?.some(role => role === 'volunteer' || role === 'waste_manager') || existingVolunteerProfile.exists()) {
    throw new Error('An existing Volunteer profile or role was found. Preserve it and complete a separate Admin-reviewed role migration before Cleaner approval.');
  }
  const batch = writeBatch(db);
  const now = serverTimestamp();
  if (input.decision === 'approved') {
    const zoneId = sanitizeText(input.assignedZoneId || '', 128);
    if (!zoneId) throw new Error('Select the final campus zone before approving.');
    const buildingId = sanitizeText(input.assignedBuildingId || '', 128);
    let floorIds = (input.assignedFloorIds || []).slice(0, 20);
    let areaIds = (input.assignedAreaIds || []).slice(0, 30);
    if (buildingId) {
      const buildingSnap = await getDoc(doc(db, 'buildings', buildingId));
      if (!buildingSnap.exists() || buildingSnap.data().zone_id !== zoneId) {
        throw new Error('The selected building does not belong to the final assigned Zone.');
      }
      if (floorIds.length === 0) {
        const floorSnap = await getDocs(query(collection(db, 'floors'), where('building_id', '==', buildingId)));
        floorIds = floorSnap.docs.filter(d => d.data().zone_id === zoneId).map(d => d.id).slice(0, 20);
      }
      if (areaIds.length === 0) {
        const areaSnap = await getDocs(query(collection(db, 'areas'), where('building_id', '==', buildingId)));
        areaIds = areaSnap.docs.filter(d => d.data().zone_id === zoneId).map(d => d.id).slice(0, 30);
      }
    }
    for (const floorId of floorIds) {
      const floorSnap = await getDoc(doc(db, 'floors', floorId));
      if (!floorSnap.exists() || floorSnap.data().zone_id !== zoneId ||
          (buildingId && floorSnap.data().building_id !== buildingId)) {
        throw new Error('A selected floor does not belong to the final assigned location.');
      }
    }
    for (const areaId of areaIds) {
      const areaSnap = await getDoc(doc(db, 'areas', areaId));
      if (!areaSnap.exists() || areaSnap.data().zone_id !== zoneId ||
          (buildingId && areaSnap.data().building_id && areaSnap.data().building_id !== buildingId) ||
          (floorIds.length > 0 && areaSnap.data().floor_id && !floorIds.includes(areaSnap.data().floor_id))) {
        throw new Error('A selected area does not belong to the final assigned location.');
      }
    }
    const assignmentId = generateSafeDocId('ca');
    // Preserve an existing Participant role, but never inherit Volunteer or
    // privileged roles through this onboarding path. New Cleaner applicants
    // receive only the Cleaner role.
    const approvedRoles = Array.from(new Set<UserRoleDoc['roles'][number]>([
      ...(currentRole?.roles || []),
      'cleaner',
    ]));
    batch.set(roleRef, {
      uid: app.applicant_uid,
      roles: approvedRoles,
      assigned_station_ids: currentRole?.assigned_station_ids || [],
      assigned_zones: [zoneId],
      assigned_by: actor.uid,
      updated_at: now,
    });
    batch.set(volunteerProfileRef, {
      uid: app.applicant_uid,
      display_name: app.full_name,
      email: app.applicant_email,
      university_id: 'baust',
      department: app.applicant_type === 'student' ? 'BAUST Student' : 'BAUST Staff',
      student_id: app.institutional_id,
      phone: app.phone,
      motivation: app.additional_details || app.experience || 'Cleaner application approved.',
      preferred_station_id: zoneId,
      assigned_station_ids: [],
      assigned_zones: [zoneId],
      volunteer_status: 'approved',
      availability: app.availability,
      reviewed_by: actor.uid,
      reviewed_at: now,
      is_deleted: false,
      is_demo_seed: false,
      created_at: now,
      updated_at: now,
    });
    batch.set(doc(db, 'cleanerAssignments', assignmentId), {
      cleaner_uid: app.applicant_uid,
      cleaner_name_snapshot: app.full_name,
      zone_id: zoneId,
      building_id: buildingId || null,
      floor_ids: floorIds,
      area_ids: areaIds,
      assignment_type: floorIds.length > 0 || areaIds.length > 0 ? 'floor_assignment' : 'primary_zone',
      collection_verification_duty: false,
      active: true,
      start_date: new Date().toISOString().slice(0, 10),
      notes: 'Initial assignment created during Cleaner application approval.',
      created_by: actor.uid,
      updated_by: actor.uid,
      created_at: now,
      updated_at: now,
    });
    batch.update(appRef, {
      status: 'approved', reviewed_by: actor.uid, reviewed_at: now,
      assigned_zone_id: zoneId, assignment_id: assignmentId, updated_at: now,
    });
  } else {
    const reason = sanitizeMultilineText(input.rejectionReason || '', 300);
    if (reason.length < 3) throw new Error('Provide a short reason for rejecting the application.');
    batch.update(appRef, {
      status: 'rejected', reviewed_by: actor.uid, reviewed_at: now,
      rejection_reason: reason, updated_at: now,
    });
  }
  await batch.commit();
  // The application decision and its role/profile/assignment writes are already
  // committed atomically. Audit logging is best-effort so a secondary log failure
  // cannot make the UI report a failed approval and encourage a duplicate retry.
  try {
    await recordAuditLog({
      action: input.decision === 'approved' ? 'CLEANER_APPLICATION_APPROVED' : 'CLEANER_APPLICATION_REJECTED',
      entityType: 'cleanerApplication',
      entityId: app.applicant_uid,
      relatedDocumentId: input.applicationId,
      description: input.decision === 'approved'
        ? `Approved Cleaner application for ${app.full_name}.`
        : `Rejected Cleaner application for ${app.full_name}.`,
    });
  } catch (auditError) {
    console.warn('Cleaner application decision saved, but its audit log could not be written:', auditError);
  }
}
