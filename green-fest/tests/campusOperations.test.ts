import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeterministicDailyTaskId,
  buildRoundChecklistItems,
  buildZoneBuildingHierarchySummary,
  computeAttendanceSubmissionStatus,
  computeWindowCleanerState,
  isAssignmentActiveOnDate,
  isCleaningTaskOverdue,
  isGenuineActiveCleaner,
  isIssueReportOverdue,
  isLegacyOrDemoVolunteer,
  isMaintenanceTaskOverdue,
  resolveAssignedCleanersForIssue,
  scheduleToTaskCategory,
} from '../src/utils/campusOps';
import { CleanerAssignment, UserRoleDoc } from '../src/types/models';

test('configured cleaning rounds enforce floor sweeping only when the schedule enables it', () => {
  const morning = { round_type: 'morning' as const, start_time: '07:00', includes_floor_sweeping: true, checklist_templates: ['Sweep floors', 'Check common areas'], checklist_templates_bn: [] };
  const midday = { round_type: 'midday' as const, start_time: '12:00', includes_floor_sweeping: false, checklist_templates: ['Collect waste', 'Sweep floor only if specifically assigned'], checklist_templates_bn: [] };
  const afternoon = { round_type: 'afternoon' as const, start_time: '16:00', includes_floor_sweeping: false, checklist_templates: ['Inspect bins'], checklist_templates_bn: [] };
  assert.equal(morning.start_time, '07:00');
  assert.equal(morning.includes_floor_sweeping, true);

  assert.equal(midday.start_time, '12:00');
  assert.equal(midday.includes_floor_sweeping, false);

  assert.equal(afternoon.start_time, '16:00');
  assert.equal(afternoon.includes_floor_sweeping, false);

  assert.equal(scheduleToTaskCategory('morning'), 'morning_cleaning');
  assert.equal(scheduleToTaskCategory('midday'), 'midday_cleaning');
  assert.equal(scheduleToTaskCategory('afternoon'), 'afternoon_cleaning');

  const sampleBins = [
    {
      id: 'bin_ab-gf-b01',
      bin_code: 'AB-GF-B01',
      location_description: 'Lobby',
      status: 'active' as const,
      active: true,
    },
    {
      id: 'bin_ab-gf-b02',
      bin_code: 'AB-GF-B02',
      location_description: 'Inactive bin',
      status: 'inactive' as const,
      active: false,
    },
  ];

  const morningChecklist = buildRoundChecklistItems(morning, sampleBins);
  assert.ok(morningChecklist.some((item) => /\bsweep/i.test(item.label)));
  assert.equal(morningChecklist.some((item) => item.bin_id === 'bin_ab-gf-b01'), true);
  assert.equal(morningChecklist.some((item) => item.bin_id === 'bin_ab-gf-b02'), false);

  const middayChecklist = buildRoundChecklistItems(midday, sampleBins);
  assert.equal(middayChecklist.some((item) => /\bsweep/i.test(item.label)), false);

  const afternoonChecklist = buildRoundChecklistItems(afternoon, sampleBins);
  assert.equal(afternoonChecklist.some((item) => /\bsweep/i.test(item.label)), false);
});

test('buildDeterministicDailyTaskId generates stable idempotent IDs per date, schedule, scope, and cleaner', () => {
  const id1 = buildDeterministicDailyTaskId('2027-02-15', 'sched_morning_0700', 'slot:ab_gf_f1', 'uid_cleaner_a');
  const id2 = buildDeterministicDailyTaskId('2027-02-15', 'sched_morning_0700', 'slot:ab_gf_f1', 'uid_cleaner_a');
  const id3 = buildDeterministicDailyTaskId('2027-02-15', 'sched_midday_1200', 'slot:ab_gf_f1', 'uid_cleaner_a');

  assert.equal(id1, id2);
  assert.notEqual(id1, id3);
  assert.ok(id1.length <= 128);
  assert.match(id1, /^[a-zA-Z0-9_-]+$/);
});

test('resolveAssignedCleanersForIssue routes Academic Building floor pairs accurately and flags unassigned zones for Admin', () => {
  const baseTs = {} as CleanerAssignment['created_at'];
  const assignments: CleanerAssignment[] = [
    {
      id: 'asgn_a',
      cleaner_uid: 'cleaner_a',
      cleaner_name_snapshot: 'Cleaner A',
      zone_id: 'zone_ab',
      building_id: 'bldg_academic',
      floor_ids: ['floor_ab_gf', 'floor_ab_f1'],
      area_ids: ['area_ab_gf', 'area_ab_f1'],
      assignment_type: 'floor_assignment',
      collection_verification_duty: false,
      active: true,
      start_date: '2027-02-01',
      created_by: 'admin_1',
      updated_by: 'admin_1',
      created_at: baseTs,
      updated_at: baseTs,
    },
    {
      id: 'asgn_b',
      cleaner_uid: 'cleaner_b',
      cleaner_name_snapshot: 'Cleaner B',
      zone_id: 'zone_ab',
      building_id: 'bldg_academic',
      floor_ids: ['floor_ab_f2', 'floor_ab_f3'],
      area_ids: ['area_ab_f2', 'area_ab_f3'],
      assignment_type: 'floor_assignment',
      collection_verification_duty: false,
      active: true,
      start_date: '2027-02-01',
      created_by: 'admin_1',
      updated_by: 'admin_1',
      created_at: baseTs,
      updated_at: baseTs,
    },
    {
      id: 'asgn_verify_only',
      cleaner_uid: 'cleaner_verifier',
      cleaner_name_snapshot: 'Verifier',
      zone_id: 'zone_ab',
      building_id: 'bldg_academic',
      floor_ids: ['floor_ab_gf'],
      area_ids: [],
      assignment_type: 'collection_verification_duty',
      collection_verification_duty: true,
      active: true,
      start_date: '2027-02-01',
      created_by: 'admin_1',
      updated_by: 'admin_1',
      created_at: baseTs,
      updated_at: baseTs,
    },
    {
      id: 'asgn_temp_canteen',
      cleaner_uid: 'cleaner_temp',
      cleaner_name_snapshot: 'Temp Relief',
      zone_id: 'zone_can',
      building_id: 'bldg_canteen',
      floor_ids: [],
      area_ids: ['area_can_main'],
      assignment_type: 'temporary_duty',
      start_date: '2027-02-10',
      end_date: '2027-02-12',
      collection_verification_duty: false,
      active: true,
      created_by: 'admin_1',
      updated_by: 'admin_1',
      created_at: baseTs,
      updated_at: baseTs,
    },
  ];

  const gfRoute = resolveAssignedCleanersForIssue({
    zoneId: 'zone_ab',
    floorId: 'floor_ab_gf',
    assignments,
    dateStr: '2027-02-11',
  });
  assert.deepEqual(gfRoute.assignedCleanerUids, ['cleaner_a']);
  assert.equal(gfRoute.unassignedForAdmin, false);

  const f3Route = resolveAssignedCleanersForIssue({
    zoneId: 'zone_ab',
    floorId: 'floor_ab_f3',
    assignments,
    dateStr: '2027-02-11',
  });
  assert.deepEqual(f3Route.assignedCleanerUids, ['cleaner_b']);
  assert.equal(f3Route.unassignedForAdmin, false);

  const f5Unassigned = resolveAssignedCleanersForIssue({
    zoneId: 'zone_ab',
    floorId: 'floor_ab_f5',
    assignments,
    dateStr: '2027-02-11',
  });
  assert.deepEqual(f5Unassigned.assignedCleanerUids, []);
  assert.equal(f5Unassigned.unassignedForAdmin, true);

  // Temporary duty active within window routes, outside window does not
  const canActive = resolveAssignedCleanersForIssue({
    zoneId: 'zone_can',
    areaId: 'area_can_main',
    assignments,
    dateStr: '2027-02-11',
  });
  assert.deepEqual(canActive.assignedCleanerUids, ['cleaner_temp']);
  assert.equal(isAssignmentActiveOnDate(assignments[3], '2027-02-15'), false);
});

test('Attendance window status evaluation handles before_open, present, late, closed, absent, and manual corrections', () => {
  const openWin = {
    date: '2027-02-15',
    opening_time: '07:00',
    late_threshold: '07:15',
    closing_time: '07:45',
    status: 'open' as const,
  };

  assert.equal(
    computeAttendanceSubmissionStatus(openWin, new Date(2027, 1, 15, 6, 50, 0)),
    'before_open'
  );
  assert.equal(
    computeAttendanceSubmissionStatus(openWin, new Date(2027, 1, 15, 7, 10, 0)),
    'present'
  );
  assert.equal(
    computeAttendanceSubmissionStatus(openWin, new Date(2027, 1, 15, 7, 25, 0)),
    'late'
  );
  assert.equal(
    computeAttendanceSubmissionStatus(openWin, new Date(2027, 1, 15, 7, 50, 0)),
    'closed'
  );
  assert.equal(
    computeAttendanceSubmissionStatus({ ...openWin, status: 'closed' }, new Date(2027, 1, 15, 7, 10, 0)),
    'closed'
  );

  // Cleaner state roll-call evaluation
  assert.equal(computeWindowCleanerState(openWin, null, new Date(2027, 1, 15, 7, 10, 0)), 'pending');
  assert.equal(
    computeWindowCleanerState({ ...openWin, status: 'closed' }, null, new Date(2027, 1, 15, 8, 0, 0)),
    'absent'
  );
  assert.equal(
    computeWindowCleanerState({ ...openWin, status: 'closed' }, { status: 'excused' }, new Date(2027, 1, 15, 8, 0, 0)),
    'excused'
  );
});

test('Overdue predicates and zone hierarchy summary evaluate accurately', () => {
  const pastDueTask = {
    task_date: '2027-02-10',
    due_time: '08:15',
    status: 'assigned' as const,
  };
  assert.equal(isCleaningTaskOverdue(pastDueTask, new Date(2027, 1, 10, 8, 30, 0).getTime()), true);
  assert.equal(
    isCleaningTaskOverdue({ ...pastDueTask, status: 'completed' }, new Date(2027, 1, 10, 8, 30, 0).getTime()),
    false
  );

  assert.equal(
    isIssueReportOverdue(
      { due_date: '2027-02-09', status: 'open', is_deleted: false },
      new Date(2027, 1, 10, 9, 0, 0)
    ),
    true
  );
  assert.equal(
    isIssueReportOverdue(
      { due_date: '2027-02-09', status: 'verified', is_deleted: false },
      new Date(2027, 1, 10, 9, 0, 0)
    ),
    false
  );

  assert.equal(
    isMaintenanceTaskOverdue(
      { due_date: '2027-02-09', status: 'in_progress' },
      new Date(2027, 1, 10, 9, 0, 0)
    ),
    true
  );

  const testZones = Array.from({ length: 7 }, (_, i) => ({
    id: `test_zone_${i + 1}`,
    zone_code: `TZ${i + 1}`,
    name: `Test Zone ${i + 1}`,
    active: true,
  })) as unknown as Parameters<typeof buildZoneBuildingHierarchySummary>[0]['zones'];
  const testBuildings = [{
    id: 'test_building_1',
    zone_id: 'test_zone_1',
    building_code: 'TB1',
    name: 'Test Building',
    active: true,
  }] as unknown as Parameters<typeof buildZoneBuildingHierarchySummary>[0]['buildings'];
  const testFloors = [{
    id: 'test_floor_1',
    zone_id: 'test_zone_1',
    floor_code: 'GF',
    floor_number: 0,
    active: true,
  }] as unknown as Parameters<typeof buildZoneBuildingHierarchySummary>[0]['floors'];
  const testBins = [{
    id: 'test_bin_1',
    zone_id: 'test_zone_1',
    status: 'active',
    active: true,
  }] as unknown as Parameters<typeof buildZoneBuildingHierarchySummary>[0]['bins'];
  const summary = buildZoneBuildingHierarchySummary({
    zones: testZones,
    buildings: testBuildings,
    floors: testFloors,
    bins: testBins,
  });
  assert.equal(summary.length, 7);
  const firstZoneSummary = summary.find((s) => s.zone.id === 'test_zone_1');
  assert.ok(firstZoneSummary);
  assert.equal(firstZoneSummary.floors.length, 1);
  assert.equal(firstZoneSummary.activeBinsCount, 1);
});

test('isGenuineActiveCleaner & isLegacyOrDemoVolunteer isolate real cleaners from legacy/demo volunteers and resolveAssignedCleanersForIssue supports area fallback', () => {
  const roleMap = new Map<string, Pick<UserRoleDoc, 'roles'>>([
    ['u_cleaner', { roles: ['cleaner'] }],
    ['u_legacy_vol', { roles: ['volunteer'] }],
    ['u_participant', { roles: ['participant'] }],
  ]);

  const realCleaner = {
    id: 'vol_u_cleaner',
    uid: 'u_cleaner',
    volunteer_status: 'approved' as const,
    is_deleted: false,
    is_demo_seed: false,
    assigned_station_ids: [],
    assigned_zones: ['zone_ab'],
  };
  const legacyVolunteer = {
    id: 'vol_u_legacy_vol',
    uid: 'u_legacy_vol',
    volunteer_status: 'approved' as const,
    is_deleted: false,
    is_demo_seed: false,
    assigned_station_ids: ['st_1'],
    assigned_zones: [],
  };
  const demoSeed = {
    id: 'demo_vol_1',
    uid: 'demo_vol_1',
    volunteer_status: 'approved' as const,
    is_deleted: false,
    is_demo_seed: true,
    assigned_station_ids: [],
    assigned_zones: ['zone_can'],
  };

  assert.equal(isGenuineActiveCleaner(realCleaner, roleMap), true);
  assert.equal(isLegacyOrDemoVolunteer(realCleaner, roleMap), false);

  assert.equal(isGenuineActiveCleaner(legacyVolunteer, roleMap), false);
  assert.equal(isLegacyOrDemoVolunteer(legacyVolunteer, roleMap), true);

  assert.equal(isGenuineActiveCleaner(demoSeed, roleMap), false);
  assert.equal(isLegacyOrDemoVolunteer(demoSeed, roleMap), true);

  const ts = {} as CleanerAssignment['created_at'];
  const areaRoute = resolveAssignedCleanersForIssue({
    zoneId: 'zone_can',
    areaId: 'area_can_main',
    assignments: [],
    areas: [
      {
        id: 'area_can_main',
        area_code: 'CAN-MAIN',
        name: 'Cafeteria Hall',
        zone_id: 'zone_can',
        description: 'BAUST Main Canteen',
        assigned_cleaner_uids: ['u_cleaner'],
        active: true,
        created_by: 'sys',
        updated_by: 'sys',
        created_at: ts,
        updated_at: ts,
      },
    ],
  });
  assert.deepEqual(areaRoute.assignedCleanerUids, ['u_cleaner']);
  assert.equal(areaRoute.unassignedForAdmin, false);
});
