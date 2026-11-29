import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getIssueTypeLabel } from '../constants/i18n';
import { useAuth } from '../context/AuthContext';
import { useThemeLanguage } from '../context/ThemeLanguageContext';
import { formatFriendlyFirestoreError } from '../services/firebase/client';
import { submitIssueReport } from '../services/firestore/issuesService';
import { IssueReportType } from '../types/models';
import { cleanDisplayText } from '../utils/display';
import { InlineFeedback } from '../components/common/DataStates';
import { PublicLayout, PublicNavTarget } from '../components/layout/PublicLayout';

interface PublicIssueReportPageProps {
  onNavigateRoute: (route: PublicNavTarget) => void;
  onNavigateAuth: (mode: 'login' | 'register') => void;
  onNavigateVolunteerApply: () => void;
  onEnterPortal: () => void;
}

type ReporterType = 'student' | 'teacher' | 'staff';
const ISSUE_TYPES: IssueReportType[] = [
  'overflowing_bin', 'litter', 'damaged_bin', 'missing_bin',
  'cleanliness_issue', 'spill', 'garden_lawn_issue', 'other',
];

export const PublicIssueReportPage: React.FC<PublicIssueReportPageProps> = ({
  onNavigateRoute, onNavigateAuth, onNavigateVolunteerApply, onEnterPortal,
}) => {
  const { user, profile, campusZones, campusBuildings, campusFloors, campusAreas, dustbins } = useAuth();
  const { language, t } = useThemeLanguage();
  const tr = (en: string, bn: string) => language === 'bn' ? bn : en;

  const [reporterName, setReporterName] = useState(profile?.full_name || user?.displayName || '');
  const [reporterId, setReporterId] = useState(profile?.student_id || '');
  const [reporterType, setReporterType] = useState<ReporterType>('student');
  const [reporterContact, setReporterContact] = useState(profile?.phone || user?.email || '');
  const [zoneId, setZoneId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [binId, setBinId] = useState('');
  const [issueType, setIssueType] = useState<IssueReportType>('overflowing_bin');
  const [description, setDescription] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const selectedZone = campusZones.find(z => z.id === zoneId) || null;
  const buildings = useMemo(() => campusBuildings.filter(b => b.active && b.zone_id === zoneId), [campusBuildings, zoneId]);
  const floors = useMemo(() => campusFloors.filter(f => f.active && Boolean(buildingId) && f.zone_id === zoneId && f.building_id === buildingId), [campusFloors, zoneId, buildingId]);
  const areas = useMemo(() => campusAreas.filter(a => a.active && a.zone_id === zoneId && (buildingId ? (!a.building_id || a.building_id === buildingId) : !a.building_id) && (!floorId || !a.floor_id || a.floor_id === floorId)), [campusAreas, zoneId, buildingId, floorId]);
  const bins = useMemo(() => dustbins.filter(b => b.active && b.zone_id === zoneId && (buildingId ? b.building_id === buildingId : !b.building_id) && (!floorId || b.floor_id === floorId) && (!areaId || b.area_id === areaId)), [dustbins, zoneId, buildingId, floorId, areaId]);

  const resetLocation = () => { setBuildingId(''); setFloorId(''); setAreaId(''); setBinId(''); };
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(null); setSubmittedId(null);
    if (honeypot.trim()) return;
    if (!reporterName.trim() || reporterName.trim().length < 2 || !reporterId.trim() || reporterId.trim().length < 2 || reporterContact.trim().length < 6) {
      setError(tr('Enter your name, institutional ID and a valid contact number or email.', 'নাম, প্রাতিষ্ঠানিক আইডি এবং সঠিক যোগাযোগ নম্বর বা ইমেইল দিন।')); return;
    }
    if (!zoneId) { setError(tr('Select a campus zone.', 'ক্যাম্পাস জোন নির্বাচন করুন।')); return; }
    if (description.trim().length > 0 && description.trim().length < 5) { setError(tr('If you add a description, use at least 5 characters.', 'বিবরণ দিলে কমপক্ষে ৫ অক্ষর লিখুন।')); return; }
    setBusy(true);
    try {
      const id = await submitIssueReport({
        zone_id: zoneId, zone_name: selectedZone?.name || zoneId,
        building_id: buildingId || null, floor_id: floorId || null,
        area_id: areaId || null, bin_id: binId || null,
        bin_code: dustbins.find(b => b.id === binId)?.bin_code || null,
        issue_type: issueType, description,
        reporter_name: reporterName.trim(), reporter_id: reporterId.trim(),
        reporter_type: reporterType, reporter_contact: reporterContact.trim(),
        is_anonymous: false, zones: campusZones, floors: campusFloors, areas: campusAreas,
      });
      setSubmittedId(id); setDescription(''); setBinId('');
    } catch (err) { setError(formatFriendlyFirestoreError(err, language)); }
    finally { setBusy(false); }
  };

  return (
    <PublicLayout activeRoute="report_issue" onNavigateRoute={onNavigateRoute} onNavigateAuth={onNavigateAuth} onNavigateVolunteerApply={onNavigateVolunteerApply} onEnterPortal={onEnterPortal}>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="neo-surface rounded-3xl p-6 sm:p-8 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">{t('baustSystemEyebrow')}</p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t('issueReportTitle')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{tr('Submit a campus cleanliness report without creating an account. Your contact details are visible only to authorized administrators.', 'অ্যাকাউন্ট ছাড়াই ক্যাম্পাস পরিচ্ছন্নতার সমস্যা জানান। আপনার যোগাযোগের তথ্য শুধু অনুমোদিত প্রশাসক দেখতে পারবেন।')}</p>
        </div>
        <form onSubmit={handleSubmit} className="neo-card rounded-2xl p-6 space-y-5">
          <InlineFeedback type="error" message={error} onDismiss={() => setError(null)} />
          {submittedId && <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-sm text-emerald-900 dark:text-emerald-200 flex gap-2"><CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /><div><b>{tr('Report submitted successfully.', 'রিপোর্ট সফলভাবে জমা হয়েছে।')}</b><div className="font-mono text-xs mt-1">Report ID: {submittedId}</div></div></div>}
          <section className="space-y-3">
            <h2 className="text-sm font-bold">{tr('Reporter information', 'রিপোর্টকারীর তথ্য')}</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-xs space-y-1">{tr('Full name', 'পূর্ণ নাম')} *<input required minLength={2} maxLength={100} value={reporterName} onChange={e=>setReporterName(e.target.value)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
              <label className="text-xs space-y-1">{tr('Student / Staff ID', 'শিক্ষার্থী / স্টাফ আইডি')} *<input required minLength={2} maxLength={40} value={reporterId} onChange={e=>setReporterId(e.target.value)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
              <label className="text-xs space-y-1">{tr('Your category', 'পরিচয়')} *<select value={reporterType} onChange={e=>setReporterType(e.target.value as ReporterType)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm"><option value="student">{tr('Student', 'শিক্ষার্থী')}</option><option value="teacher">{tr('Teacher', 'শিক্ষক')}</option><option value="staff">{tr('Staff', 'কর্মকর্তা / কর্মচারী')}</option></select></label>
              <label className="text-xs space-y-1">{tr('Phone or email', 'ফোন বা ইমেইল')} *<input required minLength={6} maxLength={120} value={reporterContact} onChange={e=>setReporterContact(e.target.value)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
            </div>
          </section>
          <section className="space-y-3">
            <h2 className="text-sm font-bold">{tr('Exact campus location', 'সমস্যার সঠিক অবস্থান')}</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-xs space-y-1">{tr('Zone', 'জোন')} *<select required value={zoneId} onChange={e=>{setZoneId(e.target.value);resetLocation();}} className="w-full px-3 py-2 rounded-xl neo-inset text-sm"><option value="">{tr('Select zone', 'জোন নির্বাচন করুন')}</option>{campusZones.filter(z=>z.active).map(z=><option key={z.id} value={z.id}>{z.zone_code} — {cleanDisplayText(language==='bn' && z.name_bn ? z.name_bn : z.name)}</option>)}</select></label>
              <label className="text-xs space-y-1">{tr('Building', 'ভবন')}<select value={buildingId} onChange={e=>{setBuildingId(e.target.value);setFloorId('');setAreaId('');setBinId('');}} className="w-full px-3 py-2 rounded-xl neo-inset text-sm"><option value="">{tr('Open area / not specified', 'খোলা এলাকা / নির্দিষ্ট নয়')}</option>{buildings.map(b=><option key={b.id} value={b.id}>{b.building_code} — {cleanDisplayText(language==='bn' && b.name_bn ? b.name_bn : b.name)}</option>)}</select></label>
              <label className="text-xs space-y-1">{tr('Floor', 'তলা')}<select value={floorId} onChange={e=>{setFloorId(e.target.value);setAreaId('');setBinId('');}} disabled={!buildingId || !floors.length} className="w-full px-3 py-2 rounded-xl neo-inset text-sm"><option value="">{tr(buildingId ? 'Not applicable / unspecified' : 'Select a building first', buildingId ? 'প্রযোজ্য নয় / নির্দিষ্ট নয়' : 'আগে ভবন নির্বাচন করুন')}</option>{floors.map(f=><option key={f.id} value={f.id}>{f.floor_code} — {cleanDisplayText(language==='bn' && f.name_bn ? f.name_bn : f.name)}</option>)}</select></label>
              <label className="text-xs space-y-1">{tr('Area', 'এলাকা')}<select value={areaId} onChange={e=>{setAreaId(e.target.value);setBinId('');}} disabled={!areas.length} className="w-full px-3 py-2 rounded-xl neo-inset text-sm"><option value="">{tr('General area / unspecified', 'সাধারণ এলাকা / নির্দিষ্ট নয়')}</option>{areas.map(a=><option key={a.id} value={a.id}>{a.area_code} — {cleanDisplayText(language==='bn' && a.name_bn ? a.name_bn : a.name)}</option>)}</select></label>
              <label className="text-xs space-y-1 sm:col-span-2">{tr('Dustbin (optional)', 'ডাস্টবিন (ঐচ্ছিক)')}<select value={binId} onChange={e=>setBinId(e.target.value)} disabled={!bins.length} className="w-full px-3 py-2 rounded-xl neo-inset text-sm"><option value="">{tr('No specific dustbin / not applicable', 'নির্দিষ্ট ডাস্টবিন নেই / প্রযোজ্য নয়')}</option>{bins.map(b=><option key={b.id} value={b.id}>{b.bin_code} — {cleanDisplayText(b.location_description)}</option>)}</select></label>
            </div>
            {campusZones.length===0 && <p className="text-xs text-amber-700">{tr('Campus location directory is unavailable. Please try again later; no fallback zones will be invented.', 'ক্যাম্পাসের অবস্থান তালিকা পাওয়া যাচ্ছে না। পরে চেষ্টা করুন; কোনো কৃত্রিম জোন দেখানো হবে না।')}</p>}
          </section>
          <section className="space-y-3">
            <h2 className="text-sm font-bold">{tr('Issue details', 'সমস্যার বিবরণ')}</h2>
            <label className="text-xs space-y-1">{tr('Issue type', 'সমস্যার ধরন')} *<select required value={issueType} onChange={e=>setIssueType(e.target.value as IssueReportType)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm">{ISSUE_TYPES.map(it=><option key={it} value={it}>{getIssueTypeLabel(language,it)}</option>)}</select></label>
            <label className="text-xs space-y-1">{tr('Description (optional)', 'বিস্তারিত (ঐচ্ছিক)')}<textarea maxLength={600} rows={4} value={description} onChange={e=>setDescription(e.target.value)} placeholder={tr('Describe what happened and any nearby landmark.', 'কী সমস্যা হয়েছে এবং কাছাকাছি কোনো পরিচিত স্থান থাকলে লিখুন।')} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
          </section>
          <label aria-hidden="true" className="hidden">Website<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={e=>setHoneypot(e.target.value)} /></label>
          <div className="flex flex-wrap justify-between items-center gap-3 border-t border-emerald-900/10 pt-4">
            <p className="text-[11px] text-slate-500">{tr('Reports are reviewed by the campus operations team.', 'রিপোর্ট ক্যাম্পাস অপারেশনস টিম যাচাই করবে।')}</p>
            <button type="submit" disabled={busy || !campusZones.length} className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-emerald-800 text-white hover:bg-emerald-900 disabled:opacity-50"><AlertTriangle className="w-4 h-4" />{busy ? t('processing') : t('submitIssueBtn')}</button>
          </div>
        </form>
      </div>
    </PublicLayout>
  );
};
