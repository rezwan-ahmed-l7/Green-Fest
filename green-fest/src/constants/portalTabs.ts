export const ADMIN_UNIFIED_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'zones_buildings', label: 'Zones & Buildings' },
  { id: 'floors_areas', label: 'Floors & Areas' },
  { id: 'dustbins', label: 'Dustbins' },
  { id: 'cleaners', label: 'Cleaners' },
  { id: 'assignments', label: 'Assignments' },
  { id: 'schedules', label: 'Schedules' },
  { id: 'tasks', label: 'Cleaning Tasks' },
  { id: 'attendance', label: 'Attendance Windows' },
  { id: 'issues', label: 'Issue Reports' },
  { id: 'maintenance', label: 'Maintenance & Grounds' },
  { id: 'waste_collection', label: 'Waste Collection Logs' },
  { id: 'collection_point', label: 'Collection Point Transfers' },
  { id: 'analytics', label: 'Reports & Analytics' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'audit_logs', label: 'Audit Logs' },
  { id: 'settings', label: 'System Settings' },
] as const;

export const CLEANER_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'tasks', label: 'Cleaning Tasks' },
  { id: 'zones', label: 'My Zones & Floors' },
  { id: 'issues', label: 'Assigned Issues' },
  { id: 'maintenance', label: 'Maintenance Tasks' },
  { id: 'collection', label: 'Waste Collection' },
  { id: 'notices', label: 'Notices & Alerts' },
  { id: 'history', label: 'Work History' },
] as const;

export const PARTICIPANT_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'report_issue', label: 'Report Issue' },
  { id: 'track_reports', label: 'My Reports' },
  { id: 'campus_zones', label: 'Campus Zones & Map' },
  { id: 'waste_guide', label: 'Segregation & Rounds' },
  { id: 'announcements', label: 'Notices & Alerts' },
  { id: 'profile', label: 'Profile & Volunteer Application' },
] as const;
