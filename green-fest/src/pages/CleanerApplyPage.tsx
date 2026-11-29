import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Leaf, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useThemeLanguage } from '../context/ThemeLanguageContext';
import { formatFriendlyFirestoreError } from '../services/firebase/client';
import { loginWithGoogle } from '../services/auth/authService';
import { submitCleanerApplication, subscribeMyCleanerApplication } from '../services/firestore/cleanerApplicationsService';
import { CleanerApplication } from '../types/models';
import { InlineFeedback } from '../components/common/DataStates';
import { cleanDisplayText } from '../utils/display';

interface CleanerApplyPageProps { onBackHome: () => void; onEnterPortal: () => void; }

const WORK_TYPES = [
  ['floor_sweeping', 'Floor sweeping', 'মেঝে ঝাড়ু দেওয়া'],
  ['dustbin_collection', 'Dustbin cleaning & collection', 'ডাস্টবিন পরিষ্কার ও বর্জ্য সংগ্রহ'],
  ['outdoor_cleaning', 'Outdoor / walkway cleaning', 'বাইরের এলাকা / হাঁটার পথ পরিষ্কার'],
  ['garden_maintenance', 'Garden maintenance', 'বাগান পরিচর্যা'],
  ['lawn_maintenance', 'Lawn maintenance', 'লন পরিচর্যা'],
  ['tree_trimming', 'Tree trimming assistance', 'গাছ ছাঁটাইয়ে সহায়তা'],
  ['maintenance_support', 'General maintenance support', 'সাধারণ রক্ষণাবেক্ষণ'],
] as const;

export const CleanerApplyPage: React.FC<CleanerApplyPageProps> = ({ onBackHome, onEnterPortal }) => {
  const { user, profile, campusZones, campusBuildings, campusAreas } = useAuth();
  const { language } = useThemeLanguage();
  const tr = (en: string, bn: string) => language === 'bn' ? bn : en;
  const [application, setApplication] = useState<CleanerApplication | null>(null);
  const [loadingApplication, setLoadingApplication] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fullName, setFullName] = useState(profile?.full_name || user?.displayName || '');
  const [applicantType, setApplicantType] = useState<'student' | 'staff'>('student');
  const [institutionalId, setInstitutionalId] = useState(profile?.student_id || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [availability, setAvailability] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [areaIds, setAreaIds] = useState<string[]>([]);
  const [workTypes, setWorkTypes] = useState<string[]>([]);
  const [experience, setExperience] = useState('');
  const [details, setDetails] = useState('');

  useEffect(() => {
    if (!user) { setApplication(null); return; }
    setLoadingApplication(true);
    return subscribeMyCleanerApplication(user.uid, item => {
      setApplication(item);
      setLoadingApplication(false);
      if (item?.status === 'rejected') {
        setFullName(item.full_name); setApplicantType(item.applicant_type);
        setInstitutionalId(item.institutional_id); setPhone(item.phone);
        setAvailability(item.availability); setZoneId(item.preferred_zone_id);
        setBuildingId(item.preferred_building_id || '');
        setAreaIds(item.preferred_area_ids || []); setWorkTypes(item.preferred_work_types || []);
        setExperience(item.experience || ''); setDetails(item.additional_details || '');
      }
    });
  }, [user]);

  useEffect(() => {
    if (profile) {
      setFullName(v => v || profile.full_name);
      setInstitutionalId(v => v || profile.student_id || '');
      setPhone(v => v || profile.phone || '');
    }
  }, [profile]);

  const buildings = useMemo(() => campusBuildings.filter(b => b.active && b.zone_id === zoneId), [campusBuildings, zoneId]);
  const areas = useMemo(() => campusAreas.filter(a => a.active && a.zone_id === zoneId && (!buildingId || !a.building_id || a.building_id === buildingId)), [campusAreas, zoneId, buildingId]);
  const locked = application?.status === 'pending' || application?.status === 'approved';

  const toggleWorkType = (value: string) => setWorkTypes(old => old.includes(value) ? old.filter(v => v !== value) : [...old, value]);
  const toggleArea = (value: string) => setAreaIds(old => old.includes(value) ? old.filter(v => v !== value) : [...old, value]);

  const handleGoogle = async () => {
    setBusy(true); setError(null);
    try {
      await loginWithGoogle({
        fullName: fullName.trim() || undefined,
        universityId: 'baust',
        department: applicantType === 'student' ? 'CSE' : 'BAUST Staff',
        studentId: applicantType === 'student' ? institutionalId.trim() || undefined : undefined,
        phone: phone.trim() || undefined,
        assignParticipantRole: false,
      });
    } catch (err) { setError(formatFriendlyFirestoreError(err, language)); }
    finally { setBusy(false); }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(null); setSuccess(null);
    if (!user) { setError(tr('Continue with Google before submitting.', 'জমা দেওয়ার আগে Google দিয়ে প্রবেশ করুন।')); return; }
    setBusy(true);
    try {
      await submitCleanerApplication({
        full_name: fullName, applicant_type: applicantType, institutional_id: institutionalId,
        phone, availability, preferred_zone_id: zoneId, preferred_building_id: buildingId || undefined,
        preferred_area_ids: areaIds, preferred_work_types: workTypes, experience, additional_details: details,
      });
      setSuccess(tr('Your Cleaner application has been submitted for Admin review.', 'তোমার ক্লিনার আবেদন অ্যাডমিনের যাচাইয়ের জন্য জমা হয়েছে।'));
    } catch (err) { setError(formatFriendlyFirestoreError(err, language)); }
    finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen px-4 py-8 text-slate-900 dark:text-slate-100">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <button type="button" onClick={onBackHome} className="inline-flex items-center gap-2 font-bold"><span className="w-8 h-8 rounded-xl bg-emerald-800 text-white inline-flex items-center justify-center"><Leaf className="w-4 h-4" /></span>GreenFest</button>
          <button type="button" onClick={onBackHome} className="inline-flex items-center gap-2 text-sm neo-btn-secondary px-3 py-2 rounded-xl"><ArrowLeft className="w-4 h-4" />{tr('Back home', 'হোমে ফিরুন')}</button>
        </div>
        <div className="neo-surface rounded-3xl p-6 sm:p-8 space-y-2">
          <p className="text-xs uppercase tracking-wider text-emerald-700 font-semibold">BAUST Campus Operations</p>
          <h1 className="text-2xl font-bold">{tr('Cleaner Registration', 'ক্লিনার নিবন্ধন')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">{tr('Submit a separate application to join the campus cleaning team. Your preferred areas are requests only; Admin decides the final assignment.', 'ক্যাম্পাস পরিচ্ছন্নতা দলে যোগ দিতে আলাদা আবেদন করো। তোমার পছন্দের এলাকা শুধু অনুরোধ—চূড়ান্ত দায়িত্ব অ্যাডমিন নির্ধারণ করবে।')}</p>
        </div>
        <InlineFeedback type="error" message={error} onDismiss={() => setError(null)} />
        <InlineFeedback type="success" message={success} onDismiss={() => setSuccess(null)} />
        {application && (application.status === 'pending' || application.status === 'approved') && (
          <div className="neo-card rounded-2xl p-5 flex gap-3">
            {application.status === 'pending' ? <Clock className="w-5 h-5 text-amber-600" /> : <ShieldCheck className="w-5 h-5 text-emerald-700" />}
            <div className="flex-1"><b>{application.status === 'pending' ? tr('Application pending review', 'আবেদন যাচাইয়ের অপেক্ষায়') : tr('Application approved', 'আবেদন অনুমোদিত')}</b><p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{application.status === 'pending' ? tr('You cannot access Cleaner operations until an Admin approves your application.', 'অ্যাডমিন অনুমোদন না দেওয়া পর্যন্ত ক্লিনার অপারেশন ব্যবহার করা যাবে না।') : tr('Your Cleaner access has been approved. Open your Cleaner portal to continue.', 'তোমার ক্লিনার অ্যাক্সেস অনুমোদিত হয়েছে। ক্লিনার পোর্টালে প্রবেশ করো।')}</p>{application.status === 'approved' && user && <button type="button" onClick={onEnterPortal} className="mt-3 px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold">{tr('Open Cleaner Portal', 'ক্লিনার পোর্টাল খুলুন')}</button>}</div>
          </div>
        )}
        {!user && <div className="neo-card rounded-2xl p-5 space-y-3"><p className="text-sm">{tr('Sign in securely with your Google account. This does not automatically grant Participant or Cleaner access.', 'Google account দিয়ে নিরাপদে প্রবেশ করো। এতে স্বয়ংক্রিয়ভাবে Participant বা Cleaner role দেওয়া হবে না।')}</p><button type="button" disabled={busy} onClick={() => void handleGoogle()} className="w-full py-3 rounded-xl bg-emerald-800 text-white font-semibold disabled:opacity-50">{busy ? tr('Please wait…', 'অপেক্ষা করো…') : tr('Continue with Google', 'Google দিয়ে চালিয়ে যাও')}</button></div>}
        {user && !locked && !loadingApplication && (
          <form onSubmit={handleSubmit} className="neo-card rounded-2xl p-6 space-y-5">
            {application?.status === 'rejected' && <p className="text-xs text-rose-700">{tr('Previous application rejected:', 'আগের আবেদন বাতিল হয়েছিল:')} {application.rejection_reason || tr('No reason supplied.', 'কারণ উল্লেখ করা হয়নি।')} {tr('You may update and resubmit.', 'তথ্য সংশোধন করে আবার জমা দিতে পারো।')}</p>}
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-xs space-y-1">{tr('Full name', 'পূর্ণ নাম')} *<input required minLength={2} maxLength={100} value={fullName} onChange={e=>setFullName(e.target.value)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
              <label className="text-xs space-y-1">{tr('Applicant type', 'আবেদনকারীর ধরন')} *<select value={applicantType} onChange={e=>setApplicantType(e.target.value as 'student'|'staff')} className="w-full px-3 py-2 rounded-xl neo-inset text-sm"><option value="student">{tr('Student', 'শিক্ষার্থী')}</option><option value="staff">{tr('Staff', 'কর্মকর্তা / কর্মচারী')}</option></select></label>
              <label className="text-xs space-y-1">{tr('Student / Staff ID', 'শিক্ষার্থী / স্টাফ আইডি')} *<input required minLength={2} maxLength={40} value={institutionalId} onChange={e=>setInstitutionalId(e.target.value)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
              <label className="text-xs space-y-1">{tr('Contact number', 'যোগাযোগ নম্বর')} *<input required minLength={6} maxLength={32} value={phone} onChange={e=>setPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
              <label className="text-xs space-y-1 sm:col-span-2">{tr('Availability / preferred shifts', 'কাজের সময় / শিফট')} *<input required maxLength={160} value={availability} onChange={e=>setAvailability(e.target.value)} placeholder={tr('e.g. Morning, 7:00 AM–12:00 PM', 'যেমন: সকাল ৭টা–দুপুর ১২টা')} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-xs space-y-1">{tr('Preferred zone', 'পছন্দের জোন')} *<select required value={zoneId} onChange={e=>{setZoneId(e.target.value);setBuildingId('');setAreaIds([]);}} className="w-full px-3 py-2 rounded-xl neo-inset text-sm"><option value="">{tr('Select existing zone', 'বিদ্যমান জোন নির্বাচন করো')}</option>{campusZones.filter(z=>z.active).map(z=><option key={z.id} value={z.id}>{z.zone_code} — {cleanDisplayText(z.name)}</option>)}</select></label>
              <label className="text-xs space-y-1">{tr('Preferred building', 'পছন্দের ভবন')}<select value={buildingId} onChange={e=>{setBuildingId(e.target.value);setAreaIds([]);}} className="w-full px-3 py-2 rounded-xl neo-inset text-sm"><option value="">{tr('No preference / open area', 'পছন্দ নেই / খোলা এলাকা')}</option>{buildings.map(b=><option key={b.id} value={b.id}>{b.building_code} — {cleanDisplayText(b.name)}</option>)}</select></label>
            </div>
            <div className="space-y-2"><p className="text-xs font-semibold">{tr('Preferred areas (optional)', 'পছন্দের এলাকা (ঐচ্ছিক)')}</p><div className="grid sm:grid-cols-2 gap-2">{areas.map(a=><label key={a.id} className="flex gap-2 items-center text-xs"><input type="checkbox" checked={areaIds.includes(a.id)} onChange={()=>toggleArea(a.id)} />{a.area_code} — {cleanDisplayText(a.name)}</label>)}</div></div>
            <div className="space-y-2"><p className="text-xs font-semibold">{tr('Preferred cleaning work', 'পছন্দের পরিচ্ছন্নতার কাজ')} *</p><div className="grid sm:grid-cols-2 gap-2">{WORK_TYPES.map(([id,en,bn])=><label key={id} className="flex gap-2 items-center text-xs"><input type="checkbox" checked={workTypes.includes(id)} onChange={()=>toggleWorkType(id)} />{tr(en,bn)}</label>)}</div></div>
            <label className="block text-xs space-y-1">{tr('Previous experience (optional)', 'পূর্ব অভিজ্ঞতা (ঐচ্ছিক)')}<textarea maxLength={500} rows={3} value={experience} onChange={e=>setExperience(e.target.value)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
            <label className="block text-xs space-y-1">{tr('Additional details', 'অতিরিক্ত তথ্য')}<textarea maxLength={500} rows={3} value={details} onChange={e=>setDetails(e.target.value)} className="w-full px-3 py-2 rounded-xl neo-inset text-sm" /></label>
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">{tr('Submitting this form creates only a pending application. It does not create a Cleaner role, schedule, attendance permission, or final location assignment.', 'এই ফর্ম জমা দিলে শুধু Pending আবেদন তৈরি হবে। Cleaner role, schedule, attendance permission বা চূড়ান্ত দায়িত্ব তৈরি হবে না।')}</div>
            <button type="submit" disabled={busy || !campusZones.length || workTypes.length===0} className="w-full py-3 rounded-xl bg-emerald-800 text-white font-semibold disabled:opacity-50">{busy ? tr('Submitting…', 'জমা হচ্ছে…') : tr('Submit Cleaner Application', 'ক্লিনার আবেদন জমা দিন')}</button>
          </form>
        )}
        {user && loadingApplication && <div className="neo-card rounded-2xl p-5 text-sm">{tr('Loading your application…', 'তোমার আবেদন লোড হচ্ছে…')}</div>}
      </div>
    </div>
  );
};
