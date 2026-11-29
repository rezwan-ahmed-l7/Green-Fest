import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { DEFAULT_POINTS_PER_KG } from '../../constants/points';
import { db, handleFirestoreError, OperationType } from '../firebase/client';

export interface SeedReport {
  datasetId: string;
  seedVersion: number;
  created: number;
  skipped: number;
  failed: number;
  details: string[];
}

/**
 * Creates only missing legacy platform defaults. Existing documents are never
 * overwritten. Campus zone/building/floor/area/dustbin data is not touched.
 */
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

    if (hasWrites) await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'system/config');
  }
}

/**
 * The former CSE-fest seed generated fictional stations and Volunteer records,
 * conflicting with the BAUST campus Cleaner model and existing campus hierarchy.
 * Keep this exported API fail-closed until the live database has been audited
 * and a reviewed, zone-aware Cleaner dataset is implemented.
 */
export async function seedDemoDataset(
  onProgress?: (label: string, current: number, total: number) => void
): Promise<SeedReport> {
  void onProgress;
  throw new Error(
    'Legacy festival demo seeding is disabled. Complete the AI Studio Firebase audit before creating campus demo data.'
  );
}

/**
 * The old generic cleanup deleted every matching demo-tagged document across
 * unrelated collections and reset legacy global metrics. It is intentionally
 * fail-closed; use the reviewed per-record cleanup plan in AI Studio instead.
 */
export async function clearDemoDatasetOnly(
  onProgress?: (label: string, current: number, total: number) => void
): Promise<{ deleted: number; failed: number }> {
  void onProgress;
  throw new Error(
    'Generic demo cleanup is disabled to protect real users and campus operations. Audit exact record IDs and linked references before any deletion.'
  );
}
