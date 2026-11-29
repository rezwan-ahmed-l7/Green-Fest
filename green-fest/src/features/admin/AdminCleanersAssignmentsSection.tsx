import React, { useMemo, useState } from 'react';
import { ShieldAlert, UserCheck, Users } from 'lucide-react';
import { useThemeLanguage } from '../../context/ThemeLanguageContext';
import { formatFriendlyFirestoreError } from '../../services/firebase/client';
import {
  deactivateCleanerAssignment,
  upsertCleanerAssignment,
} from '../../services/firestore/assignmentsService';
import { reviewCleanerApplication } from '../../services/firestore/cleanerApplicationsService';
import {
  approveAndAssignVolunteer,
  queryVolunteerPlaceholderAudit,
  updateVolunteerDisplayName,
  VolunteerNameAuditSummary,
  VolunteerNameUpdateVerification,
} from '../../services/firestore/operationsService';
import {
  AssignmentType,
  CampusArea,
  CampusAttendanceRecord,
  CampusBuilding,
  CampusFloor,
  CampusZone,
  CleanerAssignment,
  CleanerApplication,
  CleaningTask,
  UserRoleDoc,
  VolunteerProfile,
  VolunteerStatus,
} from '../../types/models';
import {
  formatLocalDateYmd,
  isGenuineActiveCleaner,
  isLegacyOrDemoVolunteer,
} from '../../utils/campusOps';
import { cleanDisplayText } from '../../utils/display';
import { EmptyState, StatusLabel } from '../../components/common/DataStates';

interface AdminCleanersAssignmentsSectionProps {
  activeTab: 'cleaners' | 'assignments';
  volunteers: VolunteerProfile[];
  cleanerApplications: CleanerApplication[];
  roleDocs: UserRoleDoc[];
  assignments: CleanerAssignment[];
  tasks?: CleaningTask[];
  attendanceRecords?: CampusAttendanceRecord[];
  zones: CampusZone[];
  buildings: CampusBuilding[];
  floors: CampusFloor[];
  areas: CampusArea[];
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export const AdminCleanersAssignmentsSection: React.FC<AdminCleanersAssignmentsSectionProps> = ({
  activeTab,
  volunteers,
  cleanerApplications,
  roleDocs,
  assignments,
  tasks = [],
  attendanceRecords = [],
  zones,
  buildings,
  floors,
  areas,
  onSuccess,
  onError,
}) => {
  const { language } = useThemeLanguage();
  const tr = (en: string, bn: string) => (language === 'bn' ? bn : en);

  const [busy, setBusy] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'all' | VolunteerStatus>('all');
  const [cleanerSearch, setCleanerSearch] = useState('');
  const [finalZoneByApplication, setFinalZoneByApplication] = useState<Record<string, string>>({});
  const [finalBuildingByApplication, setFinalBuildingByApplication] = useState<Record<string, string>>({});
  const [finalFloorByApplication, setFinalFloorByApplication] = useState<Record<string, string>>({});
  const [finalAreaIdsByApplication, setFinalAreaIdsByApplication] = useState<Record<string, string[]>>({});
  const [rejectionReasonByApplication, setRejectionReasonByApplication] = useState<Record<string, string>>({});

  // Review modal (onboarding approval / suspension)
  const [reviewVol, setReviewVol] = useState<VolunteerProfile | null>(null);
  const [revDisplayName, setRevDisplayName] = useState('');
  const [revPhone, setRevPhone] = useState('');
  const [revDepartment, setRevDepartment] = useState('');
  const [revAvailability, setRevAvailability] = useState('');
  const [revStatus, setRevStatus] = useState<VolunteerStatus>('approved');
  const [revZones, setRevZones] = useState<string[]>([]);
  const [revReason, setRevReason] = useState('');
  const [showLegacyRecords, setShowLegacyRecords] = useState(false);
  const [inspectCleaner, setInspectCleaner] = useState<VolunteerProfile | null>(null);

  // Placeholder review modal (preserved feature)
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupScanning, setCleanupScanning] = useState(false);
  const [cleanupExecuting, setCleanupExecuting] = useState(false);
  const [cleanupConfirmStep, setCleanupConfirmStep] = useState(false);
  const [cleanupError, setCleanupError] = useState<string | null>(null);
  const [cleanupAudit, setCleanupAudit] = useState<VolunteerNameAuditSummary | null>(null);
  const [selectedCleanupIds, setSelectedCleanupIds] = useState<string[]>([]);
  const [cleanupReport, setCleanupReport] = useState<{
    successful: VolunteerNameUpdateVerification[];
    skipped: Array<{ volunteerDocId: string; uid: string; currentName: string; reason: string }>;
    failed: Array<{ volunteerDocId: string; uid: string; currentName: string; error: string }>;
  } | null>(null);

  // Cleaner Assignment Form
  const [editAssignId, setEditAssignId] = useState<string | undefined>(undefined);
  const [slotLabel, setSlotLabel] = useState('');
  const [assignCleanerUid, setAssignCleanerUid] = useState('');
  const [assignZoneId, setAssignZoneId] = useState('');
  const [assignBuildingId, setAssignBuildingId] = useState('');
  const [assignFloorIds, setAssignFloorIds] = useState<string[]>([]);
  const [assignAreaIds, setAssignAreaIds] = useState<string[]>([]);
  const [assignType, setAssignType] = useState<AssignmentType>('primary_zone');
  const [assignVerificationDuty, setAssignVerificationDuty] = useState(false);
  const [assignActive, setAssignActive] = useState(true);
  const [assignStartDate, setAssignStartDate] = useState(formatLocalDateYmd());
  const [assignEndDate, setAssignEndDate] = useState('');
  const [assignNotes, setAssignNotes] = useState('');

  const roleMap = useMemo(() => new Map(roleDocs.map((r) => [r.uid, r])), [roleDocs]);
  const zoneMap = useMemo(() => new Map(zones.map((z) => [z.id, z])), [zones]);
  const floorMap = useMemo(() => new Map(floors.map((f) => [f.id, f])), [floors]);

  const approvedCleaners = useMemo(
    () =>
      volunteers.filter((v) =>
        isGenuineActiveCleaner(v, roleMap.size > 0 ? roleMap : undefined)
      ),
    [volunteers, roleMap]
  );

  const filteredVolunteers = useMemo(() => {
    const q = cleanerSearch.trim().toLowerCase();
    return volunteers
      .filter((v) => !v.is_deleted)
      .filter((v) => (filterStatus === 'all' ? true : v.volunteer_status === filterStatus))
      .filter((v) => {
        if (!q) return true;
        return (
          cleanDisplayText(v.display_name).toLowerCase().includes(q) ||
          (v.email || '').toLowerCase().includes(q) ||
          (v.department || '').toLowerCase().includes(q)
        );
      });
  }, [volunteers, filterStatus, cleanerSearch]);

  const genuineCleanersList = useMemo(
    () =>
      filteredVolunteers.filter(
        (v) => !isLegacyOrDemoVolunteer(v, roleMap.size > 0 ? roleMap : undefined)
      ),
    [filteredVolunteers, roleMap]
  );

  const legacyVolunteersList = useMemo(
    () =>
      filteredVolunteers.filter((v) =>
        isLegacyOrDemoVolunteer(v, roleMap.size > 0 ? roleMap : undefined)
      ),
    [filteredVolunteers, roleMap]
  );

  const openCleanerModal = (vol: VolunteerProfile) => {
    setReviewVol(vol);
    setRevDisplayName(vol.display_name || '');
    setRevPhone(vol.phone || '');
    setRevDepartment(vol.department || '');
    setRevAvailability(vol.availability || '');
    setRevStatus(vol.volunteer_status || 'approved');
    setRevZones(vol.assigned_zones || []);
    setRevReason(vol.rejection_reason || '');
  };

  const handleSaveCleanerReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewVol) return;
    setBusy(true);
    try {
      const rDoc = roleMap.get(reviewVol.uid);
      await approveAndAssignVolunteer({
        volunteerDocId: reviewVol.id,
        uid: reviewVol.uid,
        display_name: revDisplayName.trim(),
        phone: revPhone.trim(),
        department: revDepartment.trim(),
        availability: revAvailability.trim(),
        volunteer_status: revStatus,
        assigned_station_ids: reviewVol.assigned_station_ids || [],
        assigned_zones: revZones,
        currentRoles: rDoc?.roles || [],
        rejection_reason: revReason.trim() || undefined,
      });
      const isCleanerRecord = Boolean(rDoc?.roles.includes('cleaner'));
      onSuccess(
        tr(
          isCleanerRecord
            ? `Updated Cleaner roster record for ${cleanDisplayText(revDisplayName || reviewVol.display_name)}.`
            : `Updated Volunteer record for ${cleanDisplayText(revDisplayName || reviewVol.display_name)}.`,
          isCleanerRecord
            ? `${cleanDisplayText(revDisplayName || reviewVol.display_name)}-এর ক্লিনার রোস্টার হালনাগাদ হয়েছে।`
            : `${cleanDisplayText(revDisplayName || reviewVol.display_name)}-এর স্বেচ্ছাসেবক রেকর্ড হালনাগাদ হয়েছে।`
        )
      );
      setReviewVol(null);
    } catch (err) {
      onError(formatFriendlyFirestoreError(err, language));
    } finally {
      setBusy(false);
    }
  };

  const handleCleanerApplicationDecision = async (application: CleanerApplication, decision: 'approved' | 'rejected') => {
    setBusy(true);
    try {
      await reviewCleanerApplication({
        applicationId: application.id,
        decision,
        assignedZoneId: finalZoneByApplication[application.id] || undefined,
        assignedBuildingId: finalBuildingByApplication[application.id] || undefined,
        assignedFloorIds: finalFloorByApplication[application.id] ? [finalFloorByApplication[application.id]] : [],
        assignedAreaIds: finalAreaIdsByApplication[application.id] || [],
        rejectionReason: rejectionReasonByApplication[application.id] || '',
      });
      onSuccess(decision === 'approved'
        ? tr(`Approved Cleaner application for ${application.full_name} and created the initial assignment.`, `${application.full_name}-এর আবেদন অনুমোদন ও প্রাথমিক দায়িত্ব নির্ধারণ করা হয়েছে।`)
        : tr(`Rejected Cleaner application for ${application.full_name}.`, `${application.full_name}-এর আবেদন বাতিল করা হয়েছে।`));
    } catch (err) {
      onError(formatFriendlyFirestoreError(err, language));
    } finally {
      setBusy(false);
    }
  };

  const handleOpenPlaceholderAudit = async () => {
    setCleanupModalOpen(true);
    setCleanupScanning(true);
    setCleanupConfirmStep(false);
    setCleanupReport(null);
    setCleanupError(null);
    try {
      const summary = await queryVolunteerPlaceholderAudit();
      setCleanupAudit(summary);
      setSelectedCleanupIds(
        summary.affected.filter((r) => r.status === 'safe_to_update').map((r) => r.volunteerDocId)
      );
    } catch (err) {
      setCleanupError(formatFriendlyFirestoreError(err, language));
    } finally {
      setCleanupScanning(false);
    }
  };

  const handleExecuteSelectedCleanup = async () => {
    if (!cleanupAudit) return;
    setCleanupExecuting(true);
    const successful: VolunteerNameUpdateVerification[] = [];
    const skipped: Array<{ volunteerDocId: string; uid: string; currentName: string; reason: string }> = [];
    const failed: Array<{ volunteerDocId: string; uid: string; currentName: string; error: string }> = [];

    for (const rec of cleanupAudit.affected) {
      if (!selectedCleanupIds.includes(rec.volunteerDocId)) continue;
      if (rec.status !== 'safe_to_update' || !rec.proposedName || !rec.uid) {
        skipped.push({
          volunteerDocId: rec.volunteerDocId,
          uid: rec.uid,
          currentName: rec.volunteerDisplayName,
          reason: rec.reason,
        });
        continue;
      }
      try {
        const verified = await updateVolunteerDisplayName({
          volunteerDocId: rec.volunteerDocId,
          uid: rec.uid,
          displayName: rec.proposedName,
        });
        successful.push(verified);
      } catch (err) {
        failed.push({
          volunteerDocId: rec.volunteerDocId,
          uid: rec.uid,
          currentName: rec.volunteerDisplayName,
          error: formatFriendlyFirestoreError(err, language),
        });
      }
    }

    setCleanupReport({ successful, skipped, failed });
    setCleanupConfirmStep(false);
    setCleanupExecuting(false);
  };

  const effectiveZoneId = assignZoneId || zones[0]?.id || '';
  const scopedFloors = useMemo(
    () => floors.filter((f) => f.zone_id === effectiveZoneId && f.active),
    [floors, effectiveZoneId]
  );
  const scopedAreas = useMemo(
    () => areas.filter((a) => a.zone_id === effectiveZoneId && a.active),
    [areas, effectiveZoneId]
  );

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveZoneId) {
      onError(tr('Select a zone.', 'একটি জোন নির্বাচন করুন।'));
      return;
    }
    setBusy(true);
    try {
      const selectedCleaner = approvedCleaners.find((c) => c.uid === assignCleanerUid);
      await upsertCleanerAssignment({
        id: editAssignId,
        slot_label: slotLabel || undefined,
        cleaner_uid: assignCleanerUid || null,
        cleaner_name_snapshot: selectedCleaner ? cleanDisplayText(selectedCleaner.display_name) : undefined,
        zone_id: effectiveZoneId,
        building_id: assignBuildingId || null,
        floor_ids: assignFloorIds,
        area_ids: assignAreaIds,
        assignment_type: assignType,
        collection_verification_duty: assignVerificationDuty,
        active: assignActive,
        start_date: assignStartDate,
        end_date: assignEndDate || null,
        notes: assignNotes || undefined,
      });
      onSuccess(tr('Cleaner assignment saved & zone routing synced.', 'ক্লিনার দায়িত্ব সংরক্ষিত হয়েছে।'));
      setEditAssignId(undefined);
      setSlotLabel('');
      setAssignNotes('');
    } catch (err) {
      onError(formatFriendlyFirestoreError(err, language));
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivateAssignment = async (id: string) => {
    setBusy(true);
    try {
      await deactivateCleanerAssignment(id, 'Deactivated from Admin Assignments Console');
      onSuccess(tr('Assignment deactivated.', 'দায়িত্ব নিষ্ক্রিয় করা হয়েছে।'));
    } catch (err) {
      onError(formatFriendlyFirestoreError(err, language));
    } finally {
      setBusy(false);
    }
  };

  const cleanerWorkload = useMemo(() => {
    const map = new Map<string, number>();
    assignments
      .filter((a) => a.active && a.cleaner_uid)
      .forEach((a) => map.set(a.cleaner_uid!, (map.get(a.cleaner_uid!) || 0) + 1));
    return map;
  }, [assignments]);

  return (
    <div className="space-y-6">
      {activeTab === 'cleaners' && (
        <>
          <div className="neo-surface rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-700" />
                {tr('Cleaners Roster & Onboarding Queue', 'ক্লিনার তালিকা ও আবেদন যাচাই')}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(
                  'Approve cleaner applicants, suspend/reactivate accounts, or inspect legacy placeholder names.',
                  'নতুন ক্লিনার আবেদন অনুমোদন করুন, অ্যাকাউন্ট স্থগিত/পুনর্বহাল করুন বা প্লেসহোল্ডার নাম যাচাই করুন।'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleOpenPlaceholderAudit()}
              className="px-4 py-2 text-xs font-semibold rounded-xl neo-btn-secondary min-h-[44px]"
            >
              Review Placeholder Names
            </button>
          </div>

          <div className="neo-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold">{tr('Separate Cleaner Applications', 'আলাদা ক্লিনার আবেদন')}</h4>
                <p className="text-xs text-slate-500">{tr('These applications are independent from Volunteer registration. Applicants receive no Cleaner role until approval.', 'এই আবেদন Volunteer নিবন্ধন থেকে আলাদা। অনুমোদনের আগে আবেদনকারী Cleaner role পাবে না।')}</p>
              </div>
              <span className="text-xs font-semibold rounded-lg px-2 py-1 bg-amber-100 text-amber-900">{cleanerApplications.filter(a => a.status === 'pending').length} {tr('pending', 'অপেক্ষমাণ')}</span>
            </div>
            {cleanerApplications.filter(a => a.status === 'pending').length === 0 ? (
              <p className="text-xs text-slate-500">{tr('No pending Cleaner applications.', 'কোনো অপেক্ষমাণ ক্লিনার আবেদন নেই।')}</p>
            ) : cleanerApplications.filter(a => a.status === 'pending').map(application => (
              <div key={application.id} className="rounded-xl border border-emerald-900/10 dark:border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <div><p className="text-sm font-bold">{cleanDisplayText(application.full_name)}</p><p className="text-xs text-slate-500">{application.applicant_email} · {application.applicant_type.toUpperCase()} · ID: {application.institutional_id}</p></div>
                  <StatusLabel status="pending" />
                </div>
                <div className="grid sm:grid-cols-2 gap-2 text-xs">
                  <p><b>{tr('Contact:', 'যোগাযোগ:')}</b> {application.phone}</p>
                  <p><b>{tr('Availability:', 'সময়:')}</b> {application.availability}</p>
                  <p><b>{tr('Preferred zone:', 'পছন্দের জোন:')}</b> {zoneMap.get(application.preferred_zone_id)?.name || application.preferred_zone_id}</p>
                  <p><b>{tr('Preferred building:', 'পছন্দের ভবন:')}</b> {buildings.find(b => b.id === application.preferred_building_id)?.name || tr('No preference', 'পছন্দ নেই')}</p>
                  <p className="sm:col-span-2"><b>{tr('Preferred work:', 'পছন্দের কাজ:')}</b> {application.preferred_work_types.join(', ')}</p>
                  {application.experience && <p className="sm:col-span-2"><b>{tr('Experience:', 'অভিজ্ঞতা:')}</b> {application.experience}</p>}
                  {application.additional_details && <p className="sm:col-span-2"><b>{tr('Additional details:', 'অতিরিক্ত তথ্য:')}</b> {application.additional_details}</p>}
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  <label className="text-xs space-y-1">{tr('Final Admin-assigned zone', 'অ্যাডমিনের চূড়ান্ত জোন')} *<select value={finalZoneByApplication[application.id] || ''} onChange={e=>{const next=e.target.value;setFinalZoneByApplication(old=>({...old,[application.id]:next}));setFinalBuildingByApplication(old=>({...old,[application.id]:''}));setFinalFloorByApplication(old=>({...old,[application.id]:''}));setFinalAreaIdsByApplication(old=>({...old,[application.id]:[]}));}} className="w-full px-3 py-2 rounded-xl neo-inset text-xs"><option value="">{tr('Select final zone', 'চূড়ান্ত জোন নির্বাচন করুন')}</option>{zones.filter(z=>z.active).map(z=><option key={z.id} value={z.id}>{z.zone_code} — {cleanDisplayText(z.name)}</option>)}</select></label>
                  <label className="text-xs space-y-1">{tr('Final building (optional)', 'চূড়ান্ত ভবন (ঐচ্ছিক)')}<select value={finalBuildingByApplication[application.id] || ''} onChange={e=>{setFinalBuildingByApplication(old=>({...old,[application.id]:e.target.value}));setFinalFloorByApplication(old=>({...old,[application.id]:''}));setFinalAreaIdsByApplication(old=>({...old,[application.id]:[]}));}} className="w-full px-3 py-2 rounded-xl neo-inset text-xs"><option value="">{tr('Zone-wide / open area', 'পুরো জোন / খোলা এলাকা')}</option>{buildings.filter(b=>b.active && b.zone_id===(finalZoneByApplication[application.id] || '')).map(b=><option key={b.id} value={b.id}>{b.building_code} — {cleanDisplayText(b.name)}</option>)}</select></label>
                  <label className="text-xs space-y-1">{tr('Final floor (optional)', 'চূড়ান্ত তলা (ঐচ্ছিক)')}<select value={finalFloorByApplication[application.id] || ''} onChange={e=>setFinalFloorByApplication(old=>({...old,[application.id]:e.target.value}))} className="w-full px-3 py-2 rounded-xl neo-inset text-xs"><option value="">{tr('All floors / not applicable', 'সব তলা / প্রযোজ্য নয়')}</option>{floors.filter(f=>f.active && f.zone_id===(finalZoneByApplication[application.id] || '') && (!(finalBuildingByApplication[application.id]) || f.building_id===finalBuildingByApplication[application.id])).map(f=><option key={f.id} value={f.id}>{f.floor_code} — {cleanDisplayText(f.name)}</option>)}</select></label>
                  <label className="text-xs space-y-1">{tr('Rejection reason (required to reject)', 'বাতিলের কারণ (Reject করতে আবশ্যক)')}<input value={rejectionReasonByApplication[application.id] || ''} onChange={e=>setRejectionReasonByApplication(old=>({...old,[application.id]:e.target.value}))} maxLength={300} className="w-full px-3 py-2 rounded-xl neo-inset text-xs" /></label>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-semibold">{tr('Final areas (optional)', 'চূড়ান্ত এলাকা (ঐচ্ছিক)')}</p>
                  <div className="grid sm:grid-cols-2 gap-2 max-h-28 overflow-y-auto rounded-xl neo-inset p-3">
                    {areas.filter(a=>a.active && a.zone_id===(finalZoneByApplication[application.id] || '') && (!(finalBuildingByApplication[application.id]) || !a.building_id || a.building_id===finalBuildingByApplication[application.id]) && (!(finalFloorByApplication[application.id]) || !a.floor_id || a.floor_id===finalFloorByApplication[application.id])).map(a=><label key={a.id} className="flex gap-2 items-center text-xs"><input type="checkbox" checked={(finalAreaIdsByApplication[application.id] || []).includes(a.id)} onChange={e=>setFinalAreaIdsByApplication(old=>({...old,[application.id]:e.target.checked?[...(old[application.id]||[]),a.id]:(old[application.id]||[]).filter(id=>id!==a.id)}))} />{a.area_code} — {cleanDisplayText(a.name)}</label>)}
                    {areas.filter(a=>a.active && a.zone_id===(finalZoneByApplication[application.id] || '')).length===0 && <p className="text-xs text-slate-500">{tr('No configured areas for this zone.', 'এই জোনে কোনো এলাকা কনফিগার করা নেই।')}</p>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy || !finalZoneByApplication[application.id] || !zones.some(z=>z.id===finalZoneByApplication[application.id] && z.active)} onClick={()=>void handleCleanerApplicationDecision(application,'approved')} className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50">{tr('Approve & assign', 'অনুমোদন ও দায়িত্ব দিন')}</button>
                  <button type="button" disabled={busy || (rejectionReasonByApplication[application.id] || '').trim().length<3} onClick={()=>void handleCleanerApplicationDecision(application,'rejected')} className="px-4 py-2 rounded-xl border border-rose-300 text-rose-700 dark:text-rose-300 text-xs font-semibold disabled:opacity-50">{tr('Reject application', 'আবেদন বাতিল')}</button>
                </div>
              </div>
            ))}
          </div>

          <div className="neo-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap gap-2 items-center justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'pending', 'approved', 'rejected', 'suspended'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilterStatus(st)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-xl ${
                      filterStatus === st
                        ? 'bg-emerald-800 text-white'
                        : 'neo-btn-secondary'
                    }`}
                  >
                    {st === 'all' ? tr('All', 'সকল') : st}
                  </button>
                ))}
              </div>
              <input
                value={cleanerSearch}
                onChange={(e) => setCleanerSearch(e.target.value)}
                placeholder={tr('Search cleaner name, email, department...', 'নাম বা ইমেইল খুঁজুন...')}
                className="px-3 py-2 text-xs rounded-xl neo-inset w-full sm:w-64"
              />
            </div>

            {genuineCleanersList.length === 0 ? (
              <EmptyState
                title={tr('No cleaner records match filter', 'কোনো ক্লিনার রেকর্ড নেই')}
                description={tr('New cleaner onboarding applications appear here in real time.', 'নতুন ক্লিনার আবেদন এখানে দেখা যাবে।')}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-emerald-900/10 dark:border-white/10 text-left text-slate-500">
                      <th className="py-2 pr-3">{tr('Name', 'নাম')}</th>
                      <th className="py-2 pr-3">{tr('Email / Dept', 'ইমেইল / বিভাগ')}</th>
                      <th className="py-2 pr-3">{tr('Preferred / Assigned Zones', 'জোন')}</th>
                      <th className="py-2 pr-3">{tr('Status', 'অবস্থা')}</th>
                      <th className="py-2">{tr('Action', 'অ্যাকশন')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-900/5 dark:divide-white/5">
                    {genuineCleanersList.map((v) => (
                      <tr key={v.id}>
                        <td className="py-2.5 pr-3 font-semibold">{cleanDisplayText(v.display_name)}</td>
                        <td className="py-2.5 pr-3">
                          <div>{v.email}</div>
                          <div className="text-[11px] text-slate-500">{v.department}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">
                          {(v.assigned_zones || []).length > 0
                            ? v.assigned_zones.join(', ')
                            : tr('Unassigned', 'অনির্ধারিত')}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusLabel status={v.volunteer_status} />
                        </td>
                        <td className="py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => openCleanerModal(v)}
                              className="px-3 py-1.5 text-xs font-semibold rounded-xl neo-btn-secondary"
                            >
                              {v.volunteer_status === 'pending'
                                ? tr('Review Application', 'আবেদন যাচাই')
                                : tr('Manage', 'পরিচালনা')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setInspectCleaner(v)}
                              className="px-2.5 py-1.5 text-xs font-semibold rounded-xl text-emerald-800 dark:text-emerald-300 hover:underline"
                            >
                              {tr('Inspect', 'বিস্তারিত')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {legacyVolunteersList.length > 0 && (
            <div className="neo-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
                    {tr('Legacy Volunteer Records', 'পুরনো স্বেচ্ছাসেবক রেকর্ড')} ({legacyVolunteersList.length})
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {tr(
                      'Excluded from active Cleaner operational dropdowns and rosters unless explicitly granted the Cleaner role.',
                      'ক্লিনার ভূমিকা না থাকায় এগুলো সক্রিয় ক্লিনার তালিকা থেকে আলাদা রাখা হয়েছে।'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLegacyRecords((prev) => !prev)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-xl neo-btn-secondary"
                >
                  {showLegacyRecords ? tr('Hide', 'লুকান') : tr('Show', 'দেখুন')}
                </button>
              </div>
              {showLegacyRecords && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-emerald-900/10 dark:border-white/10 text-left text-slate-500">
                        <th className="py-2 pr-3">{tr('Name', 'নাম')}</th>
                        <th className="py-2 pr-3">{tr('Email / Roles', 'ইমেইল / ভূমিকা')}</th>
                        <th className="py-2 pr-3">{tr('Status', 'অবস্থা')}</th>
                        <th className="py-2">{tr('Action', 'অ্যাকশন')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-900/5 dark:divide-white/5">
                      {legacyVolunteersList.map((v) => {
                        const rDoc = roleMap.get(v.uid);
                        return (
                          <tr key={v.id}>
                            <td className="py-2 pr-3 font-medium">
                              {cleanDisplayText(v.display_name)}
                            </td>
                            <td className="py-2 pr-3">
                              <div>{v.email}</div>
                              <div className="text-[11px] font-mono text-slate-500">
                                roles: {rDoc?.roles?.join(', ') || 'none'}
                              </div>
                            </td>
                            <td className="py-2 pr-3">
                              <StatusLabel status={v.volunteer_status} />
                            </td>
                            <td className="py-2">
                              <button
                                type="button"
                                onClick={() => openCleanerModal(v)}
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg neo-btn-secondary"
                              >
                                {tr('Manage', 'পরিচালনা')}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {activeTab === 'assignments' && (
        <div className="space-y-6">
          {/* Assignment coverage is generated from the seven live campus zones, never from hard-coded seed slots. */}
          <div className="neo-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-700" />
              {tr('Live Zone Assignment Coverage', 'বিদ্যমান জোনভিত্তিক দায়িত্ব')}
            </h3>
            <p className="text-xs text-slate-500">
              {tr('Each card represents an existing campus zone from Firestore. Preferences and suggested slots never replace the live campus hierarchy.', 'প্রতিটি কার্ড Firestore-এর বিদ্যমান ক্যাম্পাস জোন থেকে তৈরি। কোনো অনুমানভিত্তিক স্লট বিদ্যমান জোন পরিবর্তন করবে না।')}
            </p>
            {zones.length === 0 ? (
              <EmptyState title={tr('No campus zones available', 'কোনো ক্যাম্পাস জোন পাওয়া যায়নি')} description={tr('Verify the named Firestore database and its existing seven-zone hierarchy.', 'Named Firestore database ও বিদ্যমান সাতটি জোন যাচাই করুন।')} />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {zones.filter(z => z.active).map(zone => {
                  const zoneAssignments = assignments.filter(a => a.zone_id === zone.id);
                  const match = zoneAssignments.find(a => a.active && a.cleaner_uid) || zoneAssignments[0];
                  const unassigned = !zoneAssignments.some(a => a.active && a.cleaner_uid);
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => {
                        setEditAssignId(match?.id);
                        setSlotLabel(match?.slot_label || `${zone.zone_code} — Primary Cleaning`);
                        setAssignCleanerUid(match?.cleaner_uid || '');
                        setAssignZoneId(zone.id);
                        setAssignBuildingId(match?.building_id || '');
                        setAssignFloorIds(match?.floor_ids || []);
                        setAssignAreaIds(match?.area_ids || []);
                        setAssignType(match?.assignment_type || 'primary_zone');
                        setAssignVerificationDuty(Boolean(match?.collection_verification_duty));
                        setAssignActive(match ? match.active : true);
                        setAssignStartDate(match?.start_date || formatLocalDateYmd());
                        setAssignEndDate(match?.end_date || '');
                        setAssignNotes(match?.notes || '');
                      }}
                      className={`text-left rounded-xl p-3 border transition-colors ${unassigned ? 'border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20' : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20'}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[11px] font-bold">{zone.zone_code} — {cleanDisplayText(zone.name)}</span>
                        {unassigned && <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                      </div>
                      <p className="mt-1 font-semibold">{zoneAssignments.filter(a => a.active && a.cleaner_uid).map(a => a.cleaner_name_snapshot || approvedCleaners.find(c => c.uid === a.cleaner_uid)?.display_name || a.cleaner_uid).join(', ') || tr('No active Cleaner assigned', 'কোনো সক্রিয় ক্লিনার নির্ধারিত নেই')}</p>
                      <p className="text-[11px] text-slate-500">{zoneAssignments.filter(a => a.active).length} {tr('active assignments', 'সক্রিয় দায়িত্ব')}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Assignment Editor Form */}
          <form onSubmit={handleSaveAssignment} className="neo-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editAssignId ? tr('Edit Cleaner Assignment', 'দায়িত্ব সম্পাদনা') : tr('Create / Update Cleaner Assignment', 'নতুন ক্লিনার দায়িত্ব নির্ধারণ')}
              </h3>
              {editAssignId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditAssignId(undefined);
                    setSlotLabel('');
                    setAssignFloorIds([]);
                    setAssignAreaIds([]);
                  }}
                  className="text-xs text-slate-500 hover:underline"
                >
                  {tr('New Custom Assignment', 'নতুন তৈরি করুন')}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={slotLabel}
                onChange={(e) => setSlotLabel(e.target.value)}
                placeholder="Slot Label (e.g., AB GF+F1)"
                className="px-3 py-2 text-xs rounded-xl neo-inset"
              />
              <select
                value={assignCleanerUid}
                onChange={(e) => setAssignCleanerUid(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl neo-inset"
              >
                <option value="">{tr('Unassigned (Placeholder Slot)', 'অনির্ধারিত স্লট')}</option>
                {approvedCleaners.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {cleanDisplayText(c.display_name)} ({cleanerWorkload.get(c.uid) || 0} active)
                  </option>
                ))}
              </select>
              <select
                value={assignType}
                onChange={(e) => setAssignType(e.target.value as AssignmentType)}
                className="px-3 py-2 text-xs rounded-xl neo-inset"
              >
                <option value="primary_zone">{tr('Primary Zone Cleaner', 'মূল জোন ক্লিনার')}</option>
                <option value="floor_assignment">{tr('Floor Assignment (AB)', 'তলাভিত্তিক দায়িত্ব')}</option>
                <option value="temporary_duty">{tr('Temporary / Substitution Duty', 'সাময়িক/বদলি দায়িত্ব')}</option>
                <option value="collection_verification_duty">{tr('Collection Verification Duty', 'সংগ্রহ যাচাই দায়িত্ব')}</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={effectiveZoneId}
                onChange={(e) => {
                  setAssignZoneId(e.target.value);
                  setAssignFloorIds([]);
                  setAssignAreaIds([]);
                }}
                className="px-3 py-2 text-xs rounded-xl neo-inset"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.zone_code} — {z.name}
                  </option>
                ))}
              </select>
              <select
                value={assignBuildingId}
                onChange={(e) => setAssignBuildingId(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl neo-inset"
              >
                <option value="">{tr('All / No Specific Building', 'নির্দিষ্ট ভবন নেই')}</option>
                {buildings
                  .filter((b) => b.zone_id === effectiveZoneId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.building_code} — {b.name}
                    </option>
                  ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={assignStartDate}
                  onChange={(e) => setAssignStartDate(e.target.value)}
                  className="px-3 py-2 text-xs rounded-xl neo-inset"
                />
                <input
                  type="date"
                  value={assignEndDate}
                  onChange={(e) => setAssignEndDate(e.target.value)}
                  placeholder="Optional End"
                  className="px-3 py-2 text-xs rounded-xl neo-inset"
                />
              </div>
            </div>

            {scopedFloors.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium">{tr('Assigned Floors', 'নির্ধারিত তলাসমূহ')}</p>
                <div className="flex flex-wrap gap-2">
                  {scopedFloors.map((fl) => (
                    <label
                      key={fl.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg neo-inset text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={assignFloorIds.includes(fl.id)}
                        onChange={(e) =>
                          setAssignFloorIds((prev) =>
                            e.target.checked ? [...prev, fl.id] : prev.filter((x) => x !== fl.id)
                          )
                        }
                      />
                      {fl.floor_code}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {scopedAreas.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium">{tr('Assigned Sub-Areas', 'নির্ধারিত উপ-এলাকাসমূহ')}</p>
                <div className="flex flex-wrap gap-2">
                  {scopedAreas.map((ar) => (
                    <label
                      key={ar.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg neo-inset text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={assignAreaIds.includes(ar.id)}
                        onChange={(e) =>
                          setAssignAreaIds((prev) =>
                            e.target.checked ? [...prev, ar.id] : prev.filter((x) => x !== ar.id)
                          )
                        }
                      />
                      {ar.area_code} — {ar.name}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-5 text-xs">
              <label className="flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-300">
                <input
                  type="checkbox"
                  checked={assignVerificationDuty}
                  onChange={(e) => setAssignVerificationDuty(e.target.checked)}
                />
                {tr('Collection Verification Duty (may verify other cleaners’ Stage 1 waste logs)', 'বর্জ্য সংগ্রহ যাচাই দায়িত্ব')}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={assignActive}
                  onChange={(e) => setAssignActive(e.target.checked)}
                />
                {tr('Active Assignment', 'সক্রিয় দায়িত্ব')}
              </label>
            </div>

            <input
              value={assignNotes}
              onChange={(e) => setAssignNotes(e.target.value)}
              placeholder={tr('Assignment notes (optional)', 'মন্তব্য (ঐচ্ছিক)')}
              className="w-full px-3 py-2 text-xs rounded-xl neo-inset"
            />

            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-800 text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              {tr('Save Assignment', 'দায়িত্ব সংরক্ষণ করুন')}
            </button>
          </form>

          {/* Active & Historical Assignments Table */}
          <div className="neo-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold">
              {tr('All Cleaner Assignments', 'সকল ক্লিনার দায়িত্ব')} ({assignments.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-emerald-900/10 dark:border-white/10 text-left text-slate-500">
                    <th className="py-2 pr-3">{tr('Slot / Cleaner', 'স্লট / ক্লিনার')}</th>
                    <th className="py-2 pr-3">{tr('Zone / Floors', 'জোন / তলা')}</th>
                    <th className="py-2 pr-3">{tr('Duty Type', 'ধরন')}</th>
                    <th className="py-2 pr-3">{tr('Status', 'অবস্থা')}</th>
                    <th className="py-2">{tr('Action', 'অ্যাকশন')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-900/5 dark:divide-white/5">
                  {assignments.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold">
                          {a.cleaner_name_snapshot || tr('Unassigned Slot', 'অনির্ধারিত')}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">{a.slot_label || a.id}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div>{zoneMap.get(a.zone_id)?.name || a.zone_id}</div>
                        {a.floor_ids.length > 0 && (
                          <div className="font-mono text-[11px] text-slate-500">
                            Floors: {a.floor_ids.map((fid) => floorMap.get(fid)?.floor_code || fid).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="capitalize">{a.assignment_type.replace(/_/g, ' ')}</span>
                        {a.collection_verification_duty && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold">
                            Verifier
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <StatusLabel status={a.active ? 'active' : 'inactive'} />
                      </td>
                      <td className="py-2.5">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditAssignId(a.id);
                              setSlotLabel(a.slot_label || '');
                              setAssignCleanerUid(a.cleaner_uid || '');
                              setAssignZoneId(a.zone_id);
                              setAssignBuildingId(a.building_id || '');
                              setAssignFloorIds(a.floor_ids || []);
                              setAssignAreaIds(a.area_ids || []);
                              setAssignType(a.assignment_type);
                              setAssignVerificationDuty(a.collection_verification_duty);
                              setAssignActive(a.active);
                              setAssignStartDate(a.start_date);
                              setAssignEndDate(a.end_date || '');
                              setAssignNotes(a.notes || '');
                            }}
                            className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                          >
                            {tr('Edit', 'সম্পাদনা')}
                          </button>
                          {a.active && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeactivateAssignment(a.id)}
                              className="text-rose-700 dark:text-rose-400 font-semibold hover:underline"
                            >
                              {tr('Deactivate', 'নিষ্ক্রিয়')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Cleaner Approval / Management Modal */}
      {reviewVol && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveCleanerReview} className="w-full max-w-md max-h-[90vh] overflow-y-auto neo-surface rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold">
              {roleMap.get(reviewVol.uid)?.roles.includes('cleaner') ? tr('Cleaner Roster Management', 'ক্লিনার রোস্টার ব্যবস্থাপনা') : tr('Volunteer Record Review', 'স্বেচ্ছাসেবক রেকর্ড পর্যালোচনা')}
            </h3>
            <p className="text-xs text-slate-500">{reviewVol.email}</p>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('Display Name', 'প্রদর্শিত নাম')}</label>
              <input
                required
                value={revDisplayName}
                onChange={(e) => setRevDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl neo-inset"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">{tr('Phone', 'ফোন')}</label>
                <input
                  value={revPhone}
                  onChange={(e) => setRevPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl neo-inset"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{tr('Department / Unit', 'বিভাগ / ইউনিট')}</label>
                <input
                  value={revDepartment}
                  onChange={(e) => setRevDepartment(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl neo-inset"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('Shift Availability', 'শিফট প্রাপ্যতা')}</label>
              <input
                value={revAvailability}
                onChange={(e) => setRevAvailability(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl neo-inset"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('Account Operational Status', 'অবস্থা')}</label>
              <select
                value={revStatus}
                onChange={(e) => setRevStatus(e.target.value as VolunteerStatus)}
                className="w-full px-3 py-2 text-sm rounded-xl neo-inset"
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved (Grants Cleaner Role)</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{tr('Assigned Zones', 'নির্ধারিত জোন')}</label>
              <div className="flex flex-wrap gap-2">
                {zones.map((z) => (
                  <label key={z.id} className="inline-flex items-center gap-1.5 text-xs neo-inset px-2 py-1 rounded-lg">
                    <input
                      type="checkbox"
                      checked={revZones.includes(z.id)}
                      onChange={(e) =>
                        setRevZones((prev) =>
                          e.target.checked ? [...prev, z.id] : prev.filter((x) => x !== z.id)
                        )
                      }
                    />
                    {z.zone_code}
                  </label>
                ))}
              </div>
            </div>
            {(revStatus === 'rejected' || revStatus === 'suspended') && (
              <div>
                <label className="block text-xs font-medium mb-1">{tr('Reason / Feedback', 'কারণ / মন্তব্য')}</label>
                <textarea
                  rows={2}
                  required
                  value={revReason}
                  onChange={(e) => setRevReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl neo-inset"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewVol(null)}
                className="px-4 py-2 text-xs font-semibold rounded-xl neo-btn-secondary"
              >
                {tr('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-800 text-white"
              >
                {tr('Save Decision', 'সংরক্ষণ করুন')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cleaner Detail Inspection Modal */}
      {inspectCleaner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto neo-surface rounded-2xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold">{cleanDisplayText(inspectCleaner.display_name)}</h3>
                <p className="text-slate-500">
                  {inspectCleaner.email} · {inspectCleaner.department || 'BAUST'} · {inspectCleaner.phone || tr('No phone', 'ফোন নেই')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectCleaner(null)}
                className="px-3 py-1.5 rounded-xl neo-btn-secondary font-semibold"
              >
                {tr('Close', 'বন্ধ করুন')}
              </button>
            </div>

            <div className="neo-inset rounded-xl p-3 space-y-1">
              <p>
                <strong>{tr('Role Doc Roles:', 'রোল ডক ভূমিকা:')}</strong>{' '}
                <span className="font-mono">{roleMap.get(inspectCleaner.uid)?.roles?.join(', ') || 'none'}</span>
              </p>
              <p>
                <strong>{tr('Availability:', 'প্রাপ্যতা:')}</strong> {inspectCleaner.availability || '—'}
              </p>
              {inspectCleaner.motivation && (
                <p>
                  <strong>{tr('Motivation:', 'আবেদন বিবরণ:')}</strong> {inspectCleaner.motivation}
                </p>
              )}
            </div>

            {(() => {
              const cleanerAssigns = assignments.filter((a) => a.cleaner_uid === inspectCleaner.uid);
              const cleanerTasks = tasks.filter((tk) => tk.assigned_cleaner_uid === inspectCleaner.uid);
              const cleanerAtt = attendanceRecords.filter((r) => r.cleaner_uid === inspectCleaner.uid);
              return (
                <div className="space-y-4">
                  <div>
                    <h4 className="font-bold mb-1.5">
                      {tr('Zone & Floor Assignments', 'জোন ও তলা দায়িত্ব')} ({cleanerAssigns.length})
                    </h4>
                    {cleanerAssigns.length === 0 ? (
                      <p className="text-slate-500">{tr('No cleaner assignments linked.', 'কোনো দায়িত্ব নির্ধারিত নেই।')}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {cleanerAssigns.map((a) => (
                          <div key={a.id} className="neo-inset rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                            <span>
                              {a.slot_label || a.id} · {zoneMap.get(a.zone_id)?.name || a.zone_id}
                              {a.floor_ids.length > 0
                                ? ` (${a.floor_ids.map((fid) => floorMap.get(fid)?.floor_code || fid).join(', ')})`
                                : ''}
                            </span>
                            <StatusLabel status={a.active ? 'active' : 'inactive'} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="font-bold mb-1.5">
                      {tr('Recent Cleaning Tasks', 'সাম্প্রতিক পরিচ্ছন্নতা কাজ')} ({cleanerTasks.length})
                    </h4>
                    {cleanerTasks.length === 0 ? (
                      <p className="text-slate-500">{tr('No cleaning tasks assigned yet.', 'এখনো কোনো পরিচ্ছন্নতা কাজ নেই।')}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {cleanerTasks.slice(0, 6).map((tk) => (
                          <div key={tk.id} className="neo-inset rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                            <span>
                              {tk.task_date} · {cleanDisplayText(tk.title)}
                            </span>
                            <StatusLabel status={tk.status} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="font-bold mb-1.5">
                      {tr('Recent Attendance Records', 'সাম্প্রতিক উপস্থিতি রেকর্ড')} ({cleanerAtt.length})
                    </h4>
                    {cleanerAtt.length === 0 ? (
                      <p className="text-slate-500">{tr('No attendance records found.', 'উপস্থিতি রেকর্ড পাওয়া যায়নি।')}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {cleanerAtt.slice(0, 6).map((r) => (
                          <div key={r.id} className="neo-inset rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                            <span>
                              {r.date} ({r.shift})
                            </span>
                            <StatusLabel status={r.status} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Preserved Placeholder Name Audit & Cleanup Modal */}
      {cleanupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto neo-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold">
                  {tr('Batch Review & Clean Placeholder Names', 'প্লেসহোল্ডার নাম পর্যালোচনা ও পরিষ্কার করুন')}
                </h3>
                <p className="text-xs text-slate-500">
                  {tr(
                    'Inspects volunteers, users, and publicLeaderboard to safely replace placeholder names with verified user names.',
                    'স্বেচ্ছাসেবক/ক্লিনার ডকুমেন্টের প্লেসহোল্ডার নামগুলো প্রকৃত প্রোফাইল নামের সাথে নিরাপদে মিলিয়ে আপডেট করে।'
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={cleanupExecuting}
                onClick={() => setCleanupModalOpen(false)}
                className="px-3 py-1.5 text-xs rounded-xl neo-btn-secondary"
              >
                {tr('Close', 'বন্ধ করুন')}
              </button>
            </div>

            {cleanupError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
                {cleanupError}
              </div>
            )}

            {cleanupScanning && !cleanupAudit && (
              <p className="text-sm text-slate-500 py-6 text-center">{tr('Scanning Firestore records...', 'রেকর্ড পরীক্ষা করা হচ্ছে...')}</p>
            )}

            {cleanupAudit && (
              <>
                {cleanupAudit.affected.length === 0 ? (
                  <EmptyState
                    title={tr('No Placeholder Names Found', 'কোনো প্লেসহোল্ডার নাম পাওয়া যায়নি')}
                    description={tr('All inspected volunteer/cleaner documents have clean display names.', 'সকল রেকর্ডে বৈধ নাম রয়েছে।')}
                  />
                ) : cleanupReport ? (
                  <div className="space-y-3 text-xs">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Successful: {cleanupReport.successful.length} · Skipped: {cleanupReport.skipped.length} · Failed: {cleanupReport.failed.length}
                    </p>
                  </div>
                ) : cleanupConfirmStep ? (
                  <div className="space-y-3 text-xs">
                    <p className="font-semibold">
                      Confirm live update for {selectedCleanupIds.length} record(s)?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setCleanupConfirmStep(false)}
                        className="px-3 py-1.5 rounded-xl neo-btn-secondary"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        disabled={cleanupExecuting}
                        onClick={() => void handleExecuteSelectedCleanup()}
                        className="px-3 py-1.5 rounded-xl bg-emerald-800 text-white"
                      >
                        {cleanupExecuting ? 'Executing...' : 'Confirm & Execute'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-xs">
                      <span>{selectedCleanupIds.length} selected</span>
                      <button
                        type="button"
                        disabled={selectedCleanupIds.length === 0}
                        onClick={() => setCleanupConfirmStep(true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white disabled:opacity-40"
                      >
                        Review & Confirm Updates
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b text-left text-slate-500">
                            <th className="py-2 pr-2">Select</th>
                            <th className="py-2 pr-2">Doc ID</th>
                            <th className="py-2 pr-2">Current Name</th>
                            <th className="py-2 pr-2">Proposed Name</th>
                            <th className="py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {cleanupAudit.affected.map((rec) => {
                            const isSafe = rec.status === 'safe_to_update';
                            return (
                              <tr key={rec.volunteerDocId}>
                                <td className="py-2 pr-2">
                                  <input
                                    type="checkbox"
                                    disabled={!isSafe}
                                    checked={selectedCleanupIds.includes(rec.volunteerDocId)}
                                    onChange={(e) =>
                                      setSelectedCleanupIds((prev) =>
                                        e.target.checked
                                          ? [...prev, rec.volunteerDocId]
                                          : prev.filter((id) => id !== rec.volunteerDocId)
                                      )
                                    }
                                  />
                                </td>
                                <td className="py-2 pr-2 font-mono">{rec.volunteerDocId}</td>
                                <td className="py-2 pr-2 text-rose-600">{rec.volunteerDisplayName}</td>
                                <td className="py-2 pr-2 text-emerald-700 font-semibold">{rec.proposedName || '—'}</td>
                                <td className="py-2">{isSafe ? 'Safe to Update' : 'Manual Review Required'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
