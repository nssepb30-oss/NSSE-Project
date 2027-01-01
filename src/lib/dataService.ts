import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ADMIN_EMAIL_ALLOWLIST,
  DEFAULT_SETTINGS,
  MAX_MEDIA_BYTES,
  normalizeSchoolName,
  sanitizeId,
} from './constants';
import { hashPasswordOnServer } from './authApi';
import { clearMediaCache, setMediaCacheEntry } from '../components/MediaImage';
import { compressImageFile, saveCampusBannerPreview } from './imageUtils';
import type {
  Announcement,
  AuditLog,
  ClassRecord,
  DiaryEntry,
  ErpUser,
  Examination,
  MarkRecord,
  MediaAsset,
  MediaOwnerType,
  PasswordResetRequest,
  ResultRemark,
  SchoolSettings,
  StaffAttendance,
  StaffRecord,
  StudentAttendance,
  StudentRecord,
  SubjectRecord,
  TimetableSlot,
} from '../types';

// Strip document id and undefined values before writing so strict hasOnly() rules never fail
export function stripForFirestore<T extends Record<string, any>>(data: T): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === 'id' || value === undefined) continue;
    out[key] = value;
  }
  return out;
}

export async function logAudit(params: {
  action: string;
  module: string;
  severity?: 'info' | 'warning' | 'error';
  actorName: string;
  actorRole: string;
  details: string;
}): Promise<void> {
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const payload: Omit<AuditLog, 'id'> = {
    action: params.action.slice(0, 100),
    module: params.module.slice(0, 80),
    severity: params.severity || 'info',
    actorName: (params.actorName || 'System').slice(0, 120),
    actorRole: (params.actorRole || 'system').slice(0, 40),
    details: (params.details || '-').slice(0, 1000),
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'audit_logs', logId), payload);
  } catch (err) {
    // Non-blocking audit log write
    console.warn('Audit log write skipped:', err);
  }
}

export async function saveMediaAsset(params: {
  assetId?: string;
  ownerType: MediaOwnerType;
  ownerId: string;
  file: File;
  maxWidth?: number;
  maxHeight?: number;
}): Promise<{ assetId: string; dataUrl: string }> {
  const compressed = await compressImageFile(params.file, {
    maxWidth: params.maxWidth ?? (params.ownerType === 'campus_banner' ? 1200 : 600),
    maxHeight: params.maxHeight ?? (params.ownerType === 'campus_banner' ? 675 : 600),
    maxBytes: MAX_MEDIA_BYTES,
    quality: params.ownerType === 'campus_banner' ? 0.8 : 0.82,
  });

  const assetId = sanitizeId(
    params.assetId ||
      (params.ownerType === 'campus_banner'
        ? `banner_${Date.now()}`
        : `${params.ownerType}_${params.ownerId}_${Date.now()}`)
  );

  const payload: Omit<MediaAsset, 'id'> = {
    ownerType: params.ownerType,
    ownerId: sanitizeId(params.ownerId),
    mimeType: compressed.mimeType,
    dataUrl: compressed.dataUrl,
    sizeBytes: compressed.sizeBytes,
    updatedAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'media_assets', assetId), payload);
    setMediaCacheEntry(assetId, compressed.dataUrl);
    return { assetId, dataUrl: compressed.dataUrl };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `media_assets/${assetId}`);
  }
}

export async function fetchSchoolSettings(): Promise<SchoolSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'school'));
    if (snap.exists()) {
      const data = snap.data() as SchoolSettings;
      return {
        ...DEFAULT_SETTINGS,
        ...data,
        id: snap.id,
        schoolName: normalizeSchoolName(data.schoolName),
      };
    }
    return { ...DEFAULT_SETTINGS };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'settings/school');
  }
}

export async function saveSchoolSettings(
  settings: SchoolSettings,
  actorName: string,
  actorRole: string
): Promise<SchoolSettings> {
  const payload = stripForFirestore({
    ...settings,
    schoolName: normalizeSchoolName(settings.schoolName),
    updatedAt: new Date().toISOString(),
    updatedBy: actorName.slice(0, 120),
  });
  try {
    await setDoc(doc(db, 'settings', 'school'), payload);
    await logAudit({
      action: 'Updated School Settings',
      module: 'Settings',
      actorName,
      actorRole,
      details: `Updated settings for ${payload.schoolName}`,
    });
    return { ...settings, ...payload } as SchoolSettings;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/school');
  }
}

export async function uploadCampusBanner(
  file: File,
  currentSettings: SchoolSettings,
  actorName: string,
  actorRole: string
): Promise<{ settings: SchoolSettings; assetId: string; dataUrl: string }> {
  const { assetId, dataUrl } = await saveMediaAsset({
    ownerType: 'campus_banner',
    ownerId: 'school',
    file,
    maxWidth: 1200,
    maxHeight: 675,
  });
  const nextSettings = await saveSchoolSettings(
    { ...currentSettings, campusBannerAssetId: assetId },
    actorName,
    actorRole
  );
  saveCampusBannerPreview(dataUrl);
  return { settings: nextSettings, assetId, dataUrl };
}

export async function resetCampusBanner(
  currentSettings: SchoolSettings,
  actorName: string,
  actorRole: string
): Promise<SchoolSettings> {
  const oldAssetId = currentSettings.campusBannerAssetId;
  const nextSettings = await saveSchoolSettings(
    { ...currentSettings, campusBannerAssetId: '' },
    actorName,
    actorRole
  );
  if (oldAssetId) {
    clearMediaCache(oldAssetId);
  }
  saveCampusBannerPreview(null);
  return nextSettings;
}

export async function fetchCollection<T>(
  collectionName: string,
  maxDocs = 1000
): Promise<T[]> {
  try {
    const q = query(collection(db, collectionName), limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) } as T));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
  }
}

export async function fetchAuditLogs(maxDocs = 200): Promise<AuditLog[]> {
  try {
    const q = query(
      collection(db, 'audit_logs'),
      orderBy('createdAt', 'desc'),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
  } catch (err) {
    // Fallback without orderBy if index missing
    const all = await fetchCollection<AuditLog>('audit_logs', maxDocs);
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

export async function upsertDocument<T extends { id: string }>(
  collectionName: string,
  docData: T
): Promise<void> {
  const safeId = sanitizeId(docData.id);
  const payload = stripForFirestore(docData);
  try {
    await setDoc(doc(db, collectionName, safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${collectionName}/${safeId}`);
  }
}

export async function removeDocument(collectionName: string, id: string): Promise<void> {
  const safeId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, collectionName, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${collectionName}/${safeId}`);
  }
}

export async function batchUpsertDocuments<T extends { id: string }>(
  collectionName: string,
  items: T[]
): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const chunk = items.slice(i, i + CHUNK_SIZE);
    for (const item of chunk) {
      const safeId = sanitizeId(item.id);
      batch.set(doc(db, collectionName, safeId), stripForFirestore(item));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, collectionName);
    }
  }
}

export async function ensureInitialSetup(): Promise<SchoolSettings> {
  const currentUser = auth.currentUser;
  const email = currentUser?.email?.toLowerCase() || '';

  // Ensure admin UID grant exists if signed in with allowlisted email
  if (currentUser && ADMIN_EMAIL_ALLOWLIST.includes(email)) {
    try {
      const adminRef = doc(db, 'admins', currentUser.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: currentUser.uid,
          email: currentUser.email || email,
          createdAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      console.warn('Admin doc bootstrap check:', err);
    }
  }

  // Ensure singleton settings/school exists and has official name
  let settings: SchoolSettings = { ...DEFAULT_SETTINGS };
  try {
    const settingsSnap = await getDoc(doc(db, 'settings', 'school'));
    if (!settingsSnap.exists()) {
      const initialSettings = { ...DEFAULT_SETTINGS, updatedAt: new Date().toISOString(), updatedBy: 'Initial Setup' };
      await setDoc(doc(db, 'settings', 'school'), stripForFirestore(initialSettings));
      settings = initialSettings;
    } else {
      const data = settingsSnap.data() as SchoolSettings;
      const normalized = normalizeSchoolName(data.schoolName);
      settings = { ...DEFAULT_SETTINGS, ...data, schoolName: normalized };
      if (data.schoolName !== normalized) {
        await setDoc(
          doc(db, 'settings', 'school'),
          stripForFirestore({ ...settings, updatedAt: new Date().toISOString(), updatedBy: 'System' })
        );
      }
    }
  } catch (err) {
    console.warn('Settings bootstrap notice:', err);
  }

  // Ensure default admin portal account exists if no admin user exists yet
  try {
    const users = await fetchCollection<ErpUser>('erp_users', 100);
    const hasAdmin = users.some((u) => u.role === 'admin');
    if (!hasAdmin) {
      const { hash, salt } = await hashPasswordOnServer('admin');
      const now = new Date().toISOString();
      const defaultAdmin: ErpUser = {
        id: 'admin',
        username: 'admin',
        role: 'admin',
        displayName: 'Principal / Administrator',
        email: email || 'nssepb30@gmail.com',
        passwordHash: hash,
        passwordSalt: salt,
        mustChangePassword: true,
        isActive: true,
        firebaseUid: currentUser?.uid || '',
        createdAt: now,
        updatedAt: now,
      };
      await upsertDocument('erp_users', defaultAdmin);
      await logAudit({
        action: 'Initial Admin Bootstrap',
        module: 'Auth',
        severity: 'info',
        actorName: 'System',
        actorRole: 'system',
        details: 'Created default admin account (password change required on first login).',
      });
    }
  } catch (err) {
    console.warn('Initial admin check error:', err);
    throw err;
  }

  // Pre-warm active campus banner cache & localStorage preview for pre-login screen
  if (settings.campusBannerAssetId) {
    try {
      const bannerSnap = await getDoc(doc(db, 'media_assets', settings.campusBannerAssetId));
      if (bannerSnap.exists()) {
        const dataUrl = (bannerSnap.data() as { dataUrl?: string }).dataUrl;
        if (dataUrl) {
          setMediaCacheEntry(settings.campusBannerAssetId, dataUrl);
          saveCampusBannerPreview(dataUrl);
        }
      }
    } catch {
      // ignore if missing
    }
  }

  return settings;
}

export interface ErpDataSnapshot {
  settings: SchoolSettings;
  classes: ClassRecord[];
  subjects: SubjectRecord[];
  staff: StaffRecord[];
  students: StudentRecord[];
  studentAttendance: StudentAttendance[];
  staffAttendance: StaffAttendance[];
  examinations: Examination[];
  marks: MarkRecord[];
  resultRemarks: ResultRemark[];
  diaryEntries: DiaryEntry[];
  announcements: Announcement[];
  timetables: TimetableSlot[];
  users: ErpUser[];
  resetRequests: PasswordResetRequest[];
  auditLogs: AuditLog[];
}

export async function loadAllErpData(): Promise<ErpDataSnapshot> {
  const [
    settings,
    classes,
    subjects,
    staff,
    students,
    studentAttendance,
    staffAttendance,
    examinations,
    marks,
    resultRemarks,
    diaryEntries,
    announcements,
    timetables,
    users,
    resetRequests,
    auditLogs,
  ] = await Promise.all([
    fetchSchoolSettings(),
    fetchCollection<ClassRecord>('classes', 200),
    fetchCollection<SubjectRecord>('subjects', 300),
    fetchCollection<StaffRecord>('staff', 500),
    fetchCollection<StudentRecord>('students', 2000),
    fetchCollection<StudentAttendance>('student_attendance', 5000),
    fetchCollection<StaffAttendance>('staff_attendance', 3000),
    fetchCollection<Examination>('examinations', 200),
    fetchCollection<MarkRecord>('marks', 5000),
    fetchCollection<ResultRemark>('result_remarks', 2000),
    fetchCollection<DiaryEntry>('diary_entries', 1000),
    fetchCollection<Announcement>('announcements', 300),
    fetchCollection<TimetableSlot>('timetables', 1000),
    fetchCollection<ErpUser>('erp_users', 500),
    fetchCollection<PasswordResetRequest>('password_reset_requests', 200),
    fetchAuditLogs(200),
  ]);

  return {
    settings,
    classes: [...classes].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
    subjects: [...subjects].sort((a, b) => a.name.localeCompare(b.name)),
    staff: [...staff].sort((a, b) => a.employeeName.localeCompare(b.employeeName)),
    students: [...students].sort((a, b) => a.studentName.localeCompare(b.studentName)),
    studentAttendance,
    staffAttendance,
    examinations: [...examinations].sort((a, b) => (b.examDate || b.createdAt).localeCompare(a.examDate || a.createdAt)),
    marks,
    resultRemarks,
    diaryEntries: [...diaryEntries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    announcements: [...announcements].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    }),
    timetables: [...timetables].sort((a, b) => a.periodNumber - b.periodNumber),
    users: [...users].sort((a, b) => a.username.localeCompare(b.username)),
    resetRequests: [...resetRequests].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    auditLogs,
  };
}

export async function exportFullBackupJson(): Promise<string> {
  const [data, mediaAssets] = await Promise.all([
    loadAllErpData(),
    fetchCollection<MediaAsset & { id: string }>('media_assets', 1000),
  ]);
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    schoolName: data.settings.schoolName,
    settings: data.settings,
    collections: {
      classes: data.classes,
      subjects: data.subjects,
      staff: data.staff,
      students: data.students,
      student_attendance: data.studentAttendance,
      staff_attendance: data.staffAttendance,
      examinations: data.examinations,
      marks: data.marks,
      result_remarks: data.resultRemarks,
      diary_entries: data.diaryEntries,
      announcements: data.announcements,
      timetables: data.timetables,
      password_reset_requests: data.resetRequests,
    },
    mediaAssets,
  };
  return JSON.stringify(backup, null, 2);
}

export async function restoreFromBackupJson(
  rawJson: string,
  actorName: string,
  actorRole: string
): Promise<{ restoredCount: number }> {
  const parsed = JSON.parse(rawJson) as {
    settings?: SchoolSettings;
    collections?: Record<string, Array<{ id: string }>>;
    mediaAssets?: Array<MediaAsset & { id: string }>;
  };

  let restoredCount = 0;

  if (parsed.settings) {
    await saveSchoolSettings(parsed.settings, actorName, actorRole);
    restoredCount += 1;
  }

  const allowedCollections = [
    'classes',
    'subjects',
    'staff',
    'students',
    'student_attendance',
    'staff_attendance',
    'examinations',
    'marks',
    'result_remarks',
    'diary_entries',
    'announcements',
    'timetables',
    'password_reset_requests',
  ];

  if (parsed.collections) {
    for (const col of allowedCollections) {
      const rows = parsed.collections[col];
      if (Array.isArray(rows) && rows.length > 0) {
        await batchUpsertDocuments(col, rows);
        restoredCount += rows.length;
      }
    }
  }

  if (Array.isArray(parsed.mediaAssets) && parsed.mediaAssets.length > 0) {
    await batchUpsertDocuments('media_assets', parsed.mediaAssets);
    for (const asset of parsed.mediaAssets) {
      if (asset.id && asset.dataUrl) {
        setMediaCacheEntry(asset.id, asset.dataUrl);
      }
    }
    restoredCount += parsed.mediaAssets.length;
  }

  await logAudit({
    action: 'Restored Database Backup',
    module: 'Settings',
    severity: 'warning',
    actorName,
    actorRole,
    details: `Restored ${restoredCount} records from backup JSON (user accounts preserved).`,
  });

  return { restoredCount };
}
