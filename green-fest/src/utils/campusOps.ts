import {
  AttendanceWindow,
  BinCompartmentMode,
  CampusArea,
  CampusAttendanceRecord,
  CampusAttendanceStatus,
  CampusBuilding,
  CampusFloor,
  CampusWasteCategory,
  CampusZone,
  CleanerAssignment,
  CleaningSchedule,
  CleaningTask,
  CleaningTaskCategory,
  Dustbin,
  IssueReport,
  MaintenanceTask,
  ScheduleRoundType,
  TaskChecklistItem,
  UserRoleDoc,
  VolunteerProfile,
  WasteCategoryCode,
} from '../types/models';

export const BAUST_CAMPUS_CENTER: [number, number] = [25.7631, 88.9175];

// Campus hierarchy is read from the named Firestore database at runtime.
// Do not add hard-coded zone/building/floor/bin seed records here.

export function formatLocalDateYmd(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatLocalTimeHm(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function isAssignmentActiveOnDate(
  assignment: Pick<CleanerAssignment, 'active' | 'start_date' | 'end_date' | 'cleaner_uid'>,
  dateStr: string
): boolean {
  if (!assignment.active || !assignment.cleaner_uid) return false;
  if (assignment.start_date && dateStr < assignment.start_date) return false;
  if (assignment.end_date && dateStr > assignment.end_date) return false;
  return true;
}

export function isLegacyOrDemoVolunteer(
  v: Pick<
    VolunteerProfile,
    'id' | 'uid' | 'is_deleted' | 'is_demo_seed' | 'assigned_station_ids' | 'assigned_zones'
  >,
  roleDocsMap?: Map<string, Pick<UserRoleDoc, 'roles'>>
): boolean {
  if (v.is_deleted || v.is_demo_seed) return true;
  if (v.id.startsWith('demo_') || v.uid.startsWith('demo_')) return true;
  const roleDoc = roleDocsMap?.get(v.uid);
  if (roleDoc) {
    return !roleDoc.roles.includes('cleaner');
  }
  return v.assigned_station_ids.length > 0 && (v.assigned_zones?.length ?? 0) === 0;
}

export function isGenuineActiveCleaner(
  v: Pick<
    VolunteerProfile,
    | 'id'
    | 'uid'
    | 'volunteer_status'
    | 'is_deleted'
    | 'is_demo_seed'
    | 'assigned_station_ids'
    | 'assigned_zones'
  >,
  roleDocsMap?: Map<string, Pick<UserRoleDoc, 'roles'>>
): boolean {
  if (v.is_deleted || v.is_demo_seed) return false;
  if (v.id.startsWith('demo_') || v.uid.startsWith('demo_')) return false;
  if (v.volunteer_status !== 'approved') return false;
  const roleDoc = roleDocsMap?.get(v.uid);
  if (roleDoc) {
    return roleDoc.roles.includes('cleaner');
  }
  return !(v.assigned_station_ids.length > 0 && (v.assigned_zones?.length ?? 0) === 0);
}

/**
 * Pure data-driven issue routing resolver.
 * Uses real cleanerAssignments records (or non-PII floor/area/zone routing arrays as fallback)
 * to determine responsible cleaner UIDs without hardcoding Academic Building floors in UI.
 */
export function resolveAssignedCleanersForIssue(input: {
  zoneId: string;
  floorId?: string | null;
  areaId?: string | null;
  assignments: CleanerAssignment[];
  floors?: CampusFloor[];
  areas?: CampusArea[];
  zones?: CampusZone[];
  dateStr?: string;
}): {
  assignedCleanerUids: string[];
  unassignedForAdmin: boolean;
} {
  const dateStr = input.dateStr || formatLocalDateYmd();
  const activeAssignments = input.assignments.filter(
    (a) =>
      isAssignmentActiveOnDate(a, dateStr) &&
      a.assignment_type !== 'collection_verification_duty' &&
      a.zone_id === input.zoneId
  );

  const matched = new Set<string>();

  if (input.floorId) {
    for (const a of activeAssignments) {
      if (a.floor_ids.includes(input.floorId) && a.cleaner_uid) {
        matched.add(a.cleaner_uid);
      }
    }
    if (matched.size === 0 && input.floors) {
      const floor = input.floors.find((f) => f.id === input.floorId);
      floor?.assigned_cleaner_uids?.forEach((uid) => {
        if (uid) matched.add(uid);
      });
    }
  } else if (input.areaId) {
    for (const a of activeAssignments) {
      if (
        (a.area_ids.includes(input.areaId) || a.assignment_type === 'primary_zone') &&
        a.cleaner_uid
      ) {
        matched.add(a.cleaner_uid);
      }
    }
    if (matched.size === 0 && input.areas) {
      const area = input.areas.find((ar) => ar.id === input.areaId);
      area?.assigned_cleaner_uids?.forEach((uid) => {
        if (uid) matched.add(uid);
      });
    }
  }

  if (matched.size === 0 && !input.floorId) {
    for (const a of activeAssignments) {
      if (a.cleaner_uid) matched.add(a.cleaner_uid);
    }
    if (matched.size === 0 && input.zones) {
      const zone = input.zones.find((z) => z.id === input.zoneId);
      zone?.assigned_cleaner_uids?.forEach((uid) => {
        if (uid) matched.add(uid);
      });
    }
  }

  // Also include temporary_duty cleaners covering this zone on this date
  for (const a of activeAssignments) {
    if (a.assignment_type === 'temporary_duty' && a.cleaner_uid) {
      if (!input.floorId || a.floor_ids.length === 0 || a.floor_ids.includes(input.floorId)) {
        matched.add(a.cleaner_uid);
      }
    }
  }

  const assignedCleanerUids = Array.from(matched);
  return {
    assignedCleanerUids,
    unassignedForAdmin: assignedCleanerUids.length === 0,
  };
}

export function buildDeterministicDailyTaskId(
  dateStr: string,
  scheduleId: string,
  scopeKey: string,
  cleanerUid: string
): string {
  const safe = (v: string) => v.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `task_${safe(dateStr)}_${safe(scheduleId)}_${safe(scopeKey)}_${safe(cleanerUid)}`.slice(
    0,
    128
  );
}

export function scheduleToTaskCategory(roundType: ScheduleRoundType): CleaningTaskCategory {
  if (roundType === 'morning') return 'morning_cleaning';
  if (roundType === 'midday') return 'midday_cleaning';
  if (roundType === 'afternoon') return 'afternoon_cleaning';
  return 'other';
}

export function buildRoundChecklistItems(
  schedule: Pick<
    CleaningSchedule,
    'round_type' | 'includes_floor_sweeping' | 'checklist_templates' | 'checklist_templates_bn'
  >,
  bins: Array<Pick<Dustbin, 'id' | 'bin_code' | 'location_description' | 'status' | 'active'>>
): TaskChecklistItem[] {
  const items: TaskChecklistItem[] = [];
  const templates = schedule.checklist_templates || [];
  const templatesBn = schedule.checklist_templates_bn || [];

  templates.forEach((label, idx) => {
    // Safety guard: non-morning default rounds must never automatically include routine floor sweeping
    const isSweepingTemplate = /\bsweep/i.test(label);
    if (!schedule.includes_floor_sweeping && isSweepingTemplate) {
      return;
    }
    items.push({
      id: `step_${idx + 1}`,
      label,
      label_bn: templatesBn[idx] || label,
      completed: false,
    });
  });

  const activeBins = bins.filter((b) => b.active && b.status !== 'inactive');
  activeBins.forEach((b) => {
    items.push({
      id: `bin_${b.id}`,
      label: `Inspect & empty bin ${b.bin_code} (${b.location_description})`,
      label_bn: `ডাস্টবিন ${b.bin_code} পরীক্ষা ও খালি করা (${b.location_description})`,
      bin_id: b.id,
      bin_code: b.bin_code,
      completed: false,
    });
  });

  return items;
}

export function parseDateTimeLocal(dateStr: string, timeHm: string): number {
  const mDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const mTime = /^(\d{2}):(\d{2})$/.exec(timeHm.trim());
  if (!mDate || !mTime) return 0;
  return new Date(
    Number(mDate[1]),
    Number(mDate[2]) - 1,
    Number(mDate[3]),
    Number(mTime[1]),
    Number(mTime[2]),
    0,
    0
  ).getTime();
}

export function computeAttendanceSubmissionStatus(
  window: Pick<AttendanceWindow, 'date' | 'opening_time' | 'closing_time' | 'late_threshold' | 'status'>,
  nowDate: Date = new Date()
): 'before_open' | 'present' | 'late' | 'closed' {
  if (window.status === 'closed') return 'closed';
  if (window.status === 'scheduled') return 'before_open';

  const nowMs = nowDate.getTime();
  const openMs = parseDateTimeLocal(window.date, window.opening_time);
  const closeMs = parseDateTimeLocal(window.date, window.closing_time);
  const lateMs = parseDateTimeLocal(window.date, window.late_threshold);

  if (openMs && nowMs < openMs) return 'before_open';
  if (closeMs && nowMs > closeMs) return 'closed';
  if (lateMs && nowMs > lateMs) return 'late';
  return 'present';
}

export function computeWindowCleanerState(
  window: Pick<AttendanceWindow, 'date' | 'opening_time' | 'closing_time' | 'late_threshold' | 'status'>,
  existingRecord?: Pick<CampusAttendanceRecord, 'status'> | null,
  nowDate: Date = new Date()
): CampusAttendanceStatus {
  if (existingRecord) return existingRecord.status;
  if (window.status === 'closed') return 'absent';
  const closeMs = parseDateTimeLocal(window.date, window.closing_time);
  if (closeMs && nowDate.getTime() > closeMs && window.status !== 'open') {
    return 'absent';
  }
  return 'pending';
}

export function isCleaningTaskOverdue(
  task: Pick<CleaningTask, 'task_date' | 'due_time' | 'status'>,
  nowMs: number = Date.now()
): boolean {
  if (
    task.status === 'completed' ||
    task.status === 'verified' ||
    task.status === 'cancelled'
  ) {
    return false;
  }
  const dueMs = parseDateTimeLocal(task.task_date, task.due_time || '23:59');
  return dueMs > 0 && nowMs > dueMs;
}

export function isIssueReportOverdue(
  report: Pick<IssueReport, 'due_date' | 'status' | 'is_deleted'>,
  nowDate: Date = new Date()
): boolean {
  if (report.is_deleted || !report.due_date) return false;
  if (report.status === 'resolved' || report.status === 'verified' || report.status === 'closed') {
    return false;
  }
  const today = formatLocalDateYmd(nowDate);
  return report.due_date < today;
}

export function isMaintenanceTaskOverdue(
  task: Pick<MaintenanceTask, 'due_date' | 'status'>,
  nowDate: Date = new Date()
): boolean {
  if (
    task.status === 'completed' ||
    task.status === 'verified' ||
    task.status === 'cancelled'
  ) {
    return false;
  }
  const today = formatLocalDateYmd(nowDate);
  return Boolean(task.due_date && task.due_date < today);
}

export function buildZoneBuildingHierarchySummary(input: {
  zones: CampusZone[];
  buildings: CampusBuilding[];
  floors: CampusFloor[];
  bins: Dustbin[];
}) {
  return input.zones.map((z) => {
    const zBuildings = input.buildings.filter((b) => b.zone_id === z.id);
    const zFloors = input.floors
      .filter((f) => f.zone_id === z.id)
      .sort((a, b) => a.floor_number - b.floor_number);
    const zBins = input.bins.filter((bin) => bin.zone_id === z.id);
    return {
      zone: z,
      buildings: zBuildings,
      floors: zFloors,
      bins: zBins,
      activeBinsCount: zBins.filter((b) => b.active && b.status === 'active').length,
    };
  });
}
