import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { generateSafeDocId, sanitizeMultilineText, sanitizeText } from '../../schemas/validation';
import {
  BinCompartment,
  BinCompartmentMode,
  CampusArea,
  CampusBuilding,
  CampusFloor,
  CampusSystemSettings,
  CampusWasteCategory,
  CampusZone,
  Dustbin,
  DustbinStatus,
  WasteCategoryCode,
} from '../../types/models';
import {
  BAUST_INITIAL_AREAS,
  BAUST_INITIAL_BUILDINGS,
  BAUST_INITIAL_DUSTBINS,
  BAUST_INITIAL_FLOORS,
  BAUST_INITIAL_SCHEDULES,
  BAUST_INITIAL_WASTE_CATEGORIES,
  BAUST_INITIAL_ZONES,
  BAUST_PROPOSED_ASSIGNMENT_SLOTS,
  formatLocalDateYmd,
} from '../../utils/campusOps';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/client';
import { assertCurrentUserIsAdmin, recordAuditLog } from './baseService';

// ---------------------------------------------------------------------------
// Real-time Subscriptions (Public non-PII campus hierarchy & settings)
// ---------------------------------------------------------------------------
export function subscribeCampusZones(onData: (items: CampusZone[]) => void): Unsubscribe {
  const path = 'zones';
  const q = query(collection(db, path), orderBy('zone_code', 'asc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CampusZone)),
    (err) => {
      console.warn('Zones listener note:', err.message);
      onData([]);
    }
  );
}

export function subscribeCampusBuildings(onData: (items: CampusBuilding[]) => void): Unsubscribe {
  const path = 'buildings';
  const q = query(collection(db, path), orderBy('building_code', 'asc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CampusBuilding)),
    (err) => {
      console.warn('Buildings listener note:', err.message);
      onData([]);
    }
  );
}

export function subscribeCampusFloors(onData: (items: CampusFloor[]) => void): Unsubscribe {
  const path = 'floors';
  const q = query(collection(db, path), orderBy('floor_number', 'asc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CampusFloor)),
    (err) => {
      console.warn('Floors listener note:', err.message);
      onData([]);
    }
  );
}

export function subscribeCampusAreas(onData: (items: CampusArea[]) => void): Unsubscribe {
  const path = 'areas';
  const q = query(collection(db, path), orderBy('area_code', 'asc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CampusArea)),
    (err) => {
      console.warn('Areas listener note:', err.message);
      onData([]);
    }
  );
}

export function subscribeDustbins(onData: (items: Dustbin[]) => void): Unsubscribe {
  const path = 'dustbins';
  const q = query(collection(db, path), orderBy('bin_code', 'asc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Dustbin)),
    (err) => {
      console.warn('Dustbins listener note:', err.message);
      onData([]);
    }
  );
}

export function subscribeCampusWasteCategories(
  onData: (items: CampusWasteCategory[]) => void
): Unsubscribe {
  const path = 'wasteCategories';
  const q = query(collection(db, path), orderBy('sort_order', 'asc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CampusWasteCategory)),
    (err) => {
      console.warn('Waste categories listener note:', err.message);
      onData([]);
    }
  );
}

export function subscribeCampusSystemSettings(
  onData: (settings: CampusSystemSettings | null) => void
): Unsubscribe {
  const ref = doc(db, 'systemSettings', 'campus');
  return onSnapshot(
    ref,
    (snap) => onData(snap.exists() ? ({ id: snap.id, ...snap.data() } as CampusSystemSettings) : null),
    (err) => {
      console.warn('System settings listener note:', err.message);
      onData(null);
    }
  );
}

// ---------------------------------------------------------------------------
// Idempotent BAUST Campus Initialization
// ---------------------------------------------------------------------------
export interface BaustInitResult {
  createdCounts: {
    zones: number;
    buildings: number;
    floors: number;
    areas: number;
    dustbins: number;
    wasteCategories: number;
    schedules: number;
    assignmentSlots: number;
    systemSettings: number;
  };
  skippedCounts: {
    zones: number;
    buildings: number;
    floors: number;
    areas: number;
    dustbins: number;
    wasteCategories: number;
    schedules: number;
    assignmentSlots: number;
    systemSettings: number;
  };
  totalCreated: number;
  totalSkipped: number;
}

export async function initializeBaustCampusConfig(): Promise<BaustInitResult> {
  const actor = auth.currentUser;
  if (!actor || !actor.emailVerified) {
    throw new Error('Verified Admin authentication required.');
  }
  await assertCurrentUserIsAdmin();
  throw new Error(
    'Automatic campus initialization is disabled to protect the seven existing BAUST zones. Audit and use the live named Firestore database; never generate fallback zones or replace campus hierarchy.'
  );
}

export async function saveCampusZone(input: {
  id?: string;
  zone_code: string;
  name: string;
  name_bn?: string;
  description: string;
  description_bn?: string;
  has_floors: boolean;
  latitude?: number | null;
  longitude?: number | null;
  is_approximate_coords?: boolean;
  proposed_cleaner_slots?: number;
  active: boolean;
}): Promise<string> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Authentication required.');
  await assertCurrentUserIsAdmin();

  const id = input.id || generateSafeDocId('zone');
  const ref = doc(db, 'zones', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        zone_code: sanitizeText(input.zone_code, 24),
        name: sanitizeText(input.name, 120),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 140) } : {}),
        description: sanitizeMultilineText(input.description, 400),
        ...(input.description_bn ? { description_bn: sanitizeMultilineText(input.description_bn, 440) } : {}),
        has_floors: input.has_floors,
        latitude: typeof input.latitude === 'number' ? Number(input.latitude.toFixed(6)) : null,
        longitude: typeof input.longitude === 'number' ? Number(input.longitude.toFixed(6)) : null,
        is_approximate_coords: input.is_approximate_coords ?? true,
        ...(typeof input.proposed_cleaner_slots === 'number'
          ? { proposed_cleaner_slots: Math.max(0, Math.round(input.proposed_cleaner_slots)) }
          : {}),
        active: input.active,
        updated_by: actor.uid,
        updated_at: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        zone_code: sanitizeText(input.zone_code, 24),
        name: sanitizeText(input.name, 120),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 140) } : {}),
        description: sanitizeMultilineText(input.description, 400),
        ...(input.description_bn ? { description_bn: sanitizeMultilineText(input.description_bn, 440) } : {}),
        has_floors: input.has_floors,
        latitude: typeof input.latitude === 'number' ? Number(input.latitude.toFixed(6)) : null,
        longitude: typeof input.longitude === 'number' ? Number(input.longitude.toFixed(6)) : null,
        is_approximate_coords: input.is_approximate_coords ?? true,
        proposed_cleaner_slots: Math.max(0, Math.round(input.proposed_cleaner_slots ?? 1)),
        assigned_cleaner_uids: [],
        active: input.active,
        created_by: actor.uid,
        updated_by: actor.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    await recordAuditLog({
      action: input.id ? 'ZONE_UPDATED' : 'ZONE_CREATED',
      entityType: 'zone',
      entityId: id,
      description: `${input.id ? 'Updated' : 'Created'} campus zone ${input.zone_code}: ${input.name}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `zones/${id}`);
  }
}

export async function saveCampusBuilding(input: {
  id?: string;
  building_code: string;
  name: string;
  name_bn?: string;
  zone_id: string;
  floor_count: number;
  description?: string;
  latitude?: number | null;
  longitude?: number | null;
  is_approximate_coords?: boolean;
  active: boolean;
}): Promise<string> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Authentication required.');
  await assertCurrentUserIsAdmin();

  const id = input.id || generateSafeDocId('bldg');
  const ref = doc(db, 'buildings', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        building_code: sanitizeText(input.building_code, 32),
        name: sanitizeText(input.name, 120),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 140) } : {}),
        zone_id: input.zone_id,
        floor_count: Math.max(0, Math.min(40, Math.round(input.floor_count))),
        ...(input.description ? { description: sanitizeMultilineText(input.description, 400) } : {}),
        latitude: typeof input.latitude === 'number' ? Number(input.latitude.toFixed(6)) : null,
        longitude: typeof input.longitude === 'number' ? Number(input.longitude.toFixed(6)) : null,
        is_approximate_coords: input.is_approximate_coords ?? true,
        active: input.active,
        updated_by: actor.uid,
        updated_at: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        building_code: sanitizeText(input.building_code, 32),
        name: sanitizeText(input.name, 120),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 140) } : {}),
        zone_id: input.zone_id,
        floor_count: Math.max(0, Math.min(40, Math.round(input.floor_count))),
        ...(input.description ? { description: sanitizeMultilineText(input.description, 400) } : {}),
        latitude: typeof input.latitude === 'number' ? Number(input.latitude.toFixed(6)) : null,
        longitude: typeof input.longitude === 'number' ? Number(input.longitude.toFixed(6)) : null,
        is_approximate_coords: input.is_approximate_coords ?? true,
        active: input.active,
        created_by: actor.uid,
        updated_by: actor.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    await recordAuditLog({
      action: input.id ? 'BUILDING_UPDATED' : 'BUILDING_CREATED',
      entityType: 'building',
      entityId: id,
      description: `${input.id ? 'Updated' : 'Created'} building ${input.building_code}: ${input.name}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `buildings/${id}`);
  }
}

export async function saveCampusFloor(input: {
  id?: string;
  floor_code: string;
  floor_number: number;
  name: string;
  name_bn?: string;
  zone_id: string;
  building_id: string;
  active: boolean;
}): Promise<string> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Authentication required.');
  await assertCurrentUserIsAdmin();

  const id = input.id || generateSafeDocId('floor');
  const ref = doc(db, 'floors', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        floor_code: sanitizeText(input.floor_code, 24),
        floor_number: Math.max(-5, Math.min(50, Math.round(input.floor_number))),
        name: sanitizeText(input.name, 100),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 120) } : {}),
        zone_id: input.zone_id,
        building_id: input.building_id,
        active: input.active,
        updated_by: actor.uid,
        updated_at: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        floor_code: sanitizeText(input.floor_code, 24),
        floor_number: Math.max(-5, Math.min(50, Math.round(input.floor_number))),
        name: sanitizeText(input.name, 100),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 120) } : {}),
        zone_id: input.zone_id,
        building_id: input.building_id,
        assigned_cleaner_uids: [],
        active: input.active,
        created_by: actor.uid,
        updated_by: actor.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    await recordAuditLog({
      action: input.id ? 'FLOOR_UPDATED' : 'FLOOR_CREATED',
      entityType: 'floor',
      entityId: id,
      description: `${input.id ? 'Updated' : 'Created'} floor ${input.floor_code} (${input.name})`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `floors/${id}`);
  }
}

export async function saveCampusArea(input: {
  id?: string;
  area_code: string;
  name: string;
  name_bn?: string;
  zone_id: string;
  building_id?: string | null;
  floor_id?: string | null;
  description: string;
  active: boolean;
}): Promise<string> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Authentication required.');
  await assertCurrentUserIsAdmin();

  const id = input.id || generateSafeDocId('area');
  const ref = doc(db, 'areas', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        area_code: sanitizeText(input.area_code, 32),
        name: sanitizeText(input.name, 120),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 140) } : {}),
        zone_id: input.zone_id,
        building_id: input.building_id || null,
        floor_id: input.floor_id || null,
        description: sanitizeMultilineText(input.description, 400),
        active: input.active,
        updated_by: actor.uid,
        updated_at: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        area_code: sanitizeText(input.area_code, 32),
        name: sanitizeText(input.name, 120),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 140) } : {}),
        zone_id: input.zone_id,
        building_id: input.building_id || null,
        floor_id: input.floor_id || null,
        description: sanitizeMultilineText(input.description, 400),
        assigned_cleaner_uids: [],
        active: input.active,
        created_by: actor.uid,
        updated_by: actor.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    await recordAuditLog({
      action: input.id ? 'AREA_UPDATED' : 'AREA_CREATED',
      entityType: 'area',
      entityId: id,
      description: `${input.id ? 'Updated' : 'Created'} area ${input.area_code}: ${input.name}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `areas/${id}`);
  }
}

export async function saveDustbin(input: {
  id?: string;
  bin_code: string;
  zone_id: string;
  building_id?: string | null;
  floor_id?: string | null;
  area_id?: string | null;
  location_description: string;
  location_description_bn?: string;
  compartment_mode: BinCompartmentMode;
  compartments?: BinCompartment[];
  status: DustbinStatus;
  active: boolean;
  notes?: string;
}): Promise<string> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Authentication required.');
  await assertCurrentUserIsAdmin();

  const id = input.id || generateSafeDocId('bin');
  const ref = doc(db, 'dustbins', id);
  const cleanNotes = input.notes ? sanitizeMultilineText(input.notes, 300) : '';
  try {
    if (input.id) {
      await updateDoc(ref, {
        bin_code: sanitizeText(input.bin_code, 40),
        zone_id: input.zone_id,
        building_id: input.building_id || null,
        floor_id: input.floor_id || null,
        area_id: input.area_id || null,
        location_description: sanitizeText(input.location_description, 200),
        ...(input.location_description_bn
          ? { location_description_bn: sanitizeText(input.location_description_bn, 220) }
          : {}),
        compartment_mode: input.compartment_mode,
        compartments: input.compartments || [],
        status: input.status,
        active: input.active,
        ...(cleanNotes ? { notes: cleanNotes } : {}),
        updated_by: actor.uid,
        updated_at: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        bin_code: sanitizeText(input.bin_code, 40),
        zone_id: input.zone_id,
        building_id: input.building_id || null,
        floor_id: input.floor_id || null,
        area_id: input.area_id || null,
        location_description: sanitizeText(input.location_description, 200),
        ...(input.location_description_bn
          ? { location_description_bn: sanitizeText(input.location_description_bn, 220) }
          : {}),
        compartment_mode: input.compartment_mode,
        compartments: input.compartments || [],
        status: input.status,
        active: input.active,
        ...(cleanNotes ? { notes: cleanNotes } : {}),
        created_by: actor.uid,
        updated_by: actor.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    await recordAuditLog({
      action: input.id ? 'DUSTBIN_UPDATED' : 'DUSTBIN_CREATED',
      entityType: 'dustbin',
      entityId: id,
      description: `${input.id ? 'Updated' : 'Created'} dustbin ${input.bin_code} (status=${input.status})`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `dustbins/${id}`);
  }
}

export async function updateDustbinStatus(
  binId: string,
  status: DustbinStatus,
  notes?: string
): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Authentication required.');
  await assertCurrentUserIsAdmin();

  try {
    await updateDoc(doc(db, 'dustbins', binId), {
      status,
      active: status !== 'inactive',
      ...(notes ? { notes: sanitizeMultilineText(notes, 300) } : {}),
      updated_by: actor.uid,
      updated_at: serverTimestamp(),
    });
    await recordAuditLog({
      action: 'DUSTBIN_STATUS_UPDATED',
      entityType: 'dustbin',
      entityId: binId,
      newValue: status,
      description: `Changed dustbin ${binId} status to ${status}${notes ? ` (${sanitizeText(notes, 160)})` : ''}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dustbins/${binId}`);
  }
}

export async function saveCampusWasteCategory(input: {
  id?: string;
  code: WasteCategoryCode;
  name: string;
  name_bn?: string;
  description: string;
  description_bn?: string;
  examples: string;
  examples_bn?: string;
  handling_note: string;
  handling_note_bn?: string;
  sort_order?: number;
  active: boolean;
}): Promise<string> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Authentication required.');
  await assertCurrentUserIsAdmin();

  const id = input.id || `cat_${input.code}`;
  const ref = doc(db, 'wasteCategories', id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        code: input.code,
        name: sanitizeText(input.name, 100),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 120) } : {}),
        description: sanitizeMultilineText(input.description, 400),
        ...(input.description_bn
          ? { description_bn: sanitizeMultilineText(input.description_bn, 440) }
          : {}),
        examples: sanitizeMultilineText(input.examples, 400),
        ...(input.examples_bn ? { examples_bn: sanitizeMultilineText(input.examples_bn, 440) } : {}),
        handling_note: sanitizeMultilineText(input.handling_note, 400),
        ...(input.handling_note_bn
          ? { handling_note_bn: sanitizeMultilineText(input.handling_note_bn, 440) }
          : {}),
        sort_order: input.sort_order ?? 1,
        active: input.active,
        updated_by: actor.uid,
        updated_at: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        code: input.code,
        name: sanitizeText(input.name, 100),
        ...(input.name_bn ? { name_bn: sanitizeText(input.name_bn, 120) } : {}),
        description: sanitizeMultilineText(input.description, 400),
        ...(input.description_bn
          ? { description_bn: sanitizeMultilineText(input.description_bn, 440) }
          : {}),
        examples: sanitizeMultilineText(input.examples, 400),
        ...(input.examples_bn ? { examples_bn: sanitizeMultilineText(input.examples_bn, 440) } : {}),
        handling_note: sanitizeMultilineText(input.handling_note, 400),
        ...(input.handling_note_bn
          ? { handling_note_bn: sanitizeMultilineText(input.handling_note_bn, 440) }
          : {}),
        sort_order: input.sort_order ?? 1,
        active: input.active,
        created_by: actor.uid,
        updated_by: actor.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    await recordAuditLog({
      action: 'WASTE_CATEGORY_SAVED',
      entityType: 'wasteCategory',
      entityId: id,
      description: `Saved waste category ${input.code}: ${input.name}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wasteCategories/${id}`);
  }
}

export async function saveCampusSystemSettings(input: {
  campus_name: string;
  default_collection_point: string;
  normal_tasks_require_verification: boolean;
  maintenance_tasks_require_verification: boolean;
  allow_anonymous_issue_reports: boolean;
}): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Authentication required.');
  await assertCurrentUserIsAdmin();

  const ref = doc(db, 'systemSettings', 'campus');
  try {
    const snap = await getDoc(ref);
    const existing = snap.exists() ? (snap.data() as CampusSystemSettings) : null;
    await setDoc(ref, {
      id: 'campus',
      campus_name: sanitizeText(input.campus_name, 140),
      default_collection_point: sanitizeText(input.default_collection_point, 140),
      normal_tasks_require_verification: input.normal_tasks_require_verification,
      maintenance_tasks_require_verification: input.maintenance_tasks_require_verification,
      allow_anonymous_issue_reports: input.allow_anonymous_issue_reports,
      campus_initialized: existing?.campus_initialized ?? true,
      ...(existing?.initialized_at ? { initialized_at: existing.initialized_at } : { initialized_at: serverTimestamp() }),
      updated_by: actor.uid,
      updated_at: serverTimestamp(),
    });
    await recordAuditLog({
      action: 'CAMPUS_SETTINGS_UPDATED',
      entityType: 'systemSettings',
      entityId: 'campus',
      description: `Updated BAUST campus settings (anonymous_reports=${input.allow_anonymous_issue_reports}, normal_verify=${input.normal_tasks_require_verification}, maint_verify=${input.maintenance_tasks_require_verification})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'systemSettings/campus');
  }
}
