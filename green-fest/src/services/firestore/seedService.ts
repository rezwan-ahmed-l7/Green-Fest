import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  calculateContributionPoints,
  DEFAULT_POINTS_PER_KG,
  DEMO_DATASET_ID,
  DEMO_SEED_VERSION,
  REWARD_IMAGES,
  WASTE_CATEGORIES,
} from '../../constants/points';
import { WasteCategory } from '../../types/models';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/client';
import { recordAuditLog } from './baseService';

export interface SeedReport {
  datasetId: string;
  seedVersion: number;
  created: number;
  skipped: number;
  failed: number;
  details: string[];
}

interface WriteTask {
  col: string;
  id: string;
  data: Record<string, unknown>;
}

const FICTIONAL_PARTICIPANTS = [
  { name: 'Arafat Hossain', dept: 'CSE' },
  { name: 'Nusrat Jahan', dept: 'CSE' },
  { name: 'Tahmidul Islam', dept: 'EEE' },
  { name: 'Sadia Afrin', dept: 'CSE' },
  { name: 'Mehedi Hasan', dept: 'ME' },
  { name: 'Farhana Yasmin', dept: 'IPE' },
  { name: 'Rakibul Alam', dept: 'CE' },
  { name: 'Tasnim Tabassum', dept: 'CSE' },
  { name: 'Naimur Rahman', dept: 'EEE' },
  { name: 'Maliha Chowdhury', dept: 'BBA' },
  { name: 'Shafiqul Islam', dept: 'CSE' },
  { name: 'Zarin Tasnim', dept: 'English' },
  { name: 'Ashraful Karim', dept: 'CSE' },
  { name: 'Raisa Sultana', dept: 'EEE' },
  { name: 'Tanvir Ahmed', dept: 'ME' },
  { name: 'Sumaiya Akter', dept: 'CSE' },
  { name: 'Mahmudul Hasan', dept: 'IPE' },
  { name: 'Lamia Rahman', dept: 'CSE' },
  { name: 'Fahim Faisal', dept: 'EEE' },
  { name: 'Nabila Nawar', dept: 'CSE' },
  { name: 'Irfan Chowdhury', dept: 'CE' },
  { name: 'Tanjina Islam', dept: 'CSE' },
  { name: 'Sabbir Hossain', dept: 'ME' },
  { name: 'Anika Tabassum', dept: 'EEE' },
  { name: 'Hasibur Rahman', dept: 'CSE' },
  { name: 'Jannatul Ferdous', dept: 'BBA' },
  { name: 'Rashedul Bari', dept: 'CSE' },
  { name: 'Mim Akter', dept: 'IPE' },
  { name: 'Kazi Omar Faruk', dept: 'CSE' },
  { name: 'Samira Haque', dept: 'EEE' },
  { name: 'Shakil Mahmud', dept: 'ME' },
  { name: 'Fariha Zaman', dept: 'CSE' },
  { name: 'Nafis Iqbal', dept: 'CSE' },
  { name: 'Tania Sultana', dept: 'English' },
  { name: 'Imran Kabir', dept: 'CSE' },
];

const FICTIONAL_VOLUNTEERS = [
  { name: 'Tariqul Islam', stationIdx: 0, zone: 'North Gate' },
  { name: 'Nadia Karim', stationIdx: 1, zone: 'Academic Block' },
  { name: 'Sajidul Haque', stationIdx: 2, zone: 'CSE Wing' },
  { name: 'Bushra Rahman', stationIdx: 3, zone: 'Cafeteria' },
  { name: 'Kamrul Hasan', stationIdx: 4, zone: 'Library Plaza' },
  { name: 'Sharmeen Akter', stationIdx: 5, zone: 'Common Room' },
  { name: 'Yasin Arafat', stationIdx: 6, zone: 'Admin Wing' },
  { name: 'Humayra Kabir', stationIdx: 7, zone: 'Sports Ground' },
  { name: 'Rifat Chowdhury', stationIdx: 2, zone: 'CSE Wing' },
  { name: 'Farzana Islam', stationIdx: 1, zone: 'Academic Block' },
];

const DEMO_STATIONS = [
  {
    id: 'st_main_gate',
    name: 'Main Gate Collection Point',
    code: 'ST-01',
    location_name: 'BAUST Main Entrance Plaza',
    latitude: 25.7758,
    longitude: 88.8924,
    categories: ['Plastic', 'Paper', 'Metal', 'Glass'] as WasteCategory[],
    status: 'open' as const,
  },
  {
    id: 'st_academic',
    name: 'Academic Building Station',
    code: 'ST-02',
    location_name: 'Central Academic Ground Floor',
    latitude: 25.7747,
    longitude: 88.8936,
    categories: ['Paper', 'Plastic', 'E-waste'] as WasteCategory[],
    status: 'open' as const,
  },
  {
    id: 'st_cse',
    name: 'CSE Department Station',
    code: 'ST-03',
    location_name: 'CSE Innovation & Lab Corridor',
    latitude: 25.7749,
    longitude: 88.8942,
    categories: ['E-waste', 'Paper', 'Plastic', 'Metal'] as WasteCategory[],
    status: 'open' as const,
  },
  {
    id: 'st_cafeteria',
    name: 'Cafeteria Recycling Station',
    code: 'ST-04',
    location_name: 'Central Dining & Canteen Deck',
    latitude: 25.7739,
    longitude: 88.8931,
    categories: ['Organic', 'Plastic', 'Metal', 'Glass'] as WasteCategory[],
    status: 'busy' as const,
  },
  {
    id: 'st_library',
    name: 'Library Collection Point',
    code: 'ST-05',
    location_name: 'BAUST Central Library Foyer',
    latitude: 25.7744,
    longitude: 88.8928,
    categories: ['Paper', 'Plastic', 'Other'] as WasteCategory[],
    status: 'open' as const,
  },
  {
    id: 'st_common_room',
    name: 'Student Common Room',
    code: 'ST-06',
    location_name: 'Student Activity Center',
    latitude: 25.7736,
    longitude: 88.8939,
    categories: ['Plastic', 'Paper', 'Metal', 'Other'] as WasteCategory[],
    status: 'open' as const,
  },
  {
    id: 'st_admin',
    name: 'Administrative Building Station',
    code: 'ST-07',
    location_name: 'Registrar & Admin Wing',
    latitude: 25.7751,
    longitude: 88.8932,
    categories: ['Paper', 'E-waste', 'Plastic'] as WasteCategory[],
    status: 'open' as const,
  },
  {
    id: 'st_sports',
    name: 'Sports Ground Collection Point',
    code: 'ST-08',
    location_name: 'Campus Field Pavilion',
    latitude: 25.7731,
    longitude: 88.8946,
    categories: ['Plastic', 'Organic', 'Metal', 'Glass'] as WasteCategory[],
    status: 'maintenance' as const,
  },
];

function daysAgoTimestamp(daysAgo: number, hour = 11): Timestamp {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 15, 0, 0);
  return Timestamp.fromDate(d);
}

export async function initializeCorePlatformDefaults(): Promise<void> {
  const sysRef = doc(db, 'system', 'config');
  const statsRef = doc(db, 'publicStats', 'global');
  const baustRef = doc(db, 'universities', 'baust');

  try {
    const [sysSnap, statsSnap, baustSnap] = await Promise.all([
      getDoc(sysRef),
      getDoc(statsRef),
      getDoc(baustRef),
    ]);

    const batch = writeBatch(db);
    let hasWrites = false;

    if (!sysSnap.exists()) {
      batch.set(sysRef, {
        active_dataset: 'none',
        seed_version: 0,
        demo_seeded: false,
        platform_status: 'operational',
        points_per_kg: DEFAULT_POINTS_PER_KG,
        rounding_mode: 'round',
        updated_at: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (!statsSnap.exists()) {
      batch.set(statsRef, {
        total_participants: 0,
        total_volunteers: 0,
        total_verified_weight: 0,
        total_contributions: 0,
        total_points_awarded: 0,
        total_recycled_weight: 0,
        total_stations: 0,
        demo_participants: 0,
        demo_volunteers: 0,
        demo_verified_weight: 0,
        demo_contributions: 0,
        demo_points_awarded: 0,
        demo_recycled_weight: 0,
        updated_at: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (!baustSnap.exists()) {
      batch.set(baustRef, {
        name: 'Bangladesh Army University of Science and Technology (BAUST)',
        short_name: 'BAUST',
        location: 'Saidpur Cantonment, Nilphamari',
        campus: 'Saidpur Main Campus',
        is_active: true,
        is_demo_seed: false,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'system/config');
  }
}

export async function seedDemoDataset(
  onProgress?: (label: string, current: number, total: number) => void
): Promise<SeedReport> {
  void onProgress;
  throw new Error(
    'Legacy festival demo seeding is disabled. It creates fictional stations and Volunteer records that do not match the BAUST campus Cleaner data model. Use the AI Studio Firebase handoff audit before creating any campus demo data.'
  );
}

const PROTECTED_OWNER_EMAILS = new Set([
  'rezwanahmedtorabee.s7@gmail.com',
  'www.golamfarooktorabee369@gmail.com',
]);

/**
 * Protect the two real project owners from demo cleanup, even if a legacy record
 * was accidentally tagged with demo provenance. Match stable identity fields,
 * never display names.
 */
function isProtectedOwnerRecord(
  documentId: string,
  data: Record<string, unknown>,
  protectedOwnerUids: Set<string>
): boolean {
  const ownerEmails = new Set([...PROTECTED_OWNER_EMAILS]);
  const scalarIdentityFields = ['uid', 'user_id', 'applicant_uid', 'cleaner_uid', 'volunteer_uid'];
  if (scalarIdentityFields.some((field) => {
    if (typeof data[field] !== 'string') return false;
    const value = String(data[field]);
    return ownerEmails.has(value.toLowerCase()) || protectedOwnerUids.has(value);
  })) {
    return true;
  }

  const email = typeof data.email === 'string' ? data.email.toLowerCase() : '';
  if (ownerEmails.has(email)) return true;
  if (ownerEmails.has(documentId.toLowerCase()) || protectedOwnerUids.has(documentId)) return true;

  const identityArrays = ['member_uids', 'volunteer_uids', 'cleaner_uids', 'participant_uids'];
  return identityArrays.some((field) =>
    Array.isArray(data[field]) && data[field].some((value) =>
      typeof value === 'string' && (ownerEmails.has(value.toLowerCase()) || protectedOwnerUids.has(value))
    )
  );
}

export async function clearDemoDatasetOnly(
  onProgress?: (label: string, current: number, total: number) => void
): Promise<{ deleted: number; failed: number }> {
  const actor = auth.currentUser;
  if (!actor || !actor.emailVerified) {
    throw new Error('Verified Admin authentication is required for cleanup.');
  }

  let deleted = 0;
  let failed = 0;

  // Resolve protected owner UIDs from their private user profiles before touching
  // operational records, so linked shifts/attendance/assignments are protected too.
  const protectedOwnerUids = new Set<string>();
  const ownerProfiles = await getDocs(
    query(collection(db, 'users'), where('email', 'in', [...PROTECTED_OWNER_EMAILS]))
  );
  for (const profile of ownerProfiles.docs) {
    protectedOwnerUids.add(profile.id);
    const profileUid = profile.data().uid;
    if (typeof profileUid === 'string' && profileUid) protectedOwnerUids.add(profileUid);
  }

  for (let i = 0; i < DEMO_COLLECTIONS.length; i++) {
    const colName = DEMO_COLLECTIONS[i];
    onProgress?.(`Cleaning demo records from ${colName}`, i, DEMO_COLLECTIONS.length);

    try {
      const snap = await getDocs(
        query(
          collection(db, colName),
          where('is_demo_seed', '==', true),
          where('dataset_id', '==', DEMO_DATASET_ID)
        )
      );
      const targetDocs = snap.docs.filter((d) => {
        const data = d.data();
        return (
          data.is_demo_seed === true &&
          data.dataset_id === DEMO_DATASET_ID &&
          !isProtectedOwnerRecord(d.id, data as Record<string, unknown>, protectedOwnerUids)
        );
      });
      if (targetDocs.length === 0) continue;

      for (let start = 0; start < targetDocs.length; start += 350) {
        const chunk = targetDocs.slice(start, start + 350);
        const batch = writeBatch(db);
        for (const d of chunk) {
          batch.delete(d.ref);
        }
        await batch.commit();
        deleted += chunk.length;
      }
    } catch (err) {
      failed += 1;
      console.error(`Failed cleaning ${colName}:`, err);
    }
  }

  // Reset only demo_* metrics in publicStats while preserving real metrics
  const statsRef = doc(db, 'publicStats', 'global');
  const statsSnap = await getDoc(statsRef);
  const prev = statsSnap.exists() ? statsSnap.data() : {};
  const sysRef = doc(db, 'system', 'config');
  const sysSnap = await getDoc(sysRef);
  const prevSys = sysSnap.exists() ? sysSnap.data() : {};

  const realStationsSnap = await getDocs(
    query(collection(db, 'stations'), where('is_deleted', '==', false))
  );

  const batch = writeBatch(db);
  batch.set(statsRef, {
    total_participants: prev.total_participants || 0,
    total_volunteers: prev.total_volunteers || 0,
    total_verified_weight: prev.total_verified_weight || 0,
    total_contributions: prev.total_contributions || 0,
    total_points_awarded: prev.total_points_awarded || 0,
    total_recycled_weight: prev.total_recycled_weight || 0,
    total_stations: realStationsSnap.size,
    demo_participants: 0,
    demo_volunteers: 0,
    demo_verified_weight: 0,
    demo_contributions: 0,
    demo_points_awarded: 0,
    demo_recycled_weight: 0,
    updated_at: serverTimestamp(),
  });
  batch.set(sysRef, {
    active_dataset: 'none',
    seed_version: 0,
    demo_seeded: false,
    platform_status: prevSys.platform_status || 'operational',
    points_per_kg: prevSys.points_per_kg || DEFAULT_POINTS_PER_KG,
    rounding_mode: prevSys.rounding_mode || 'round',
    updated_at: serverTimestamp(),
  });
  await batch.commit();

  await recordAuditLog({
    action: 'DEMO_DATASET_CLEARED',
    entityType: 'system',
    entityId: DEMO_DATASET_ID,
    description: `Safely removed ${deleted} demo-only records; preserved all real campus records`,
    metadata: { deleted, failed },
  });

  onProgress?.('Cleanup completed', DEMO_COLLECTIONS.length, DEMO_COLLECTIONS.length);
  return { deleted, failed };
}
