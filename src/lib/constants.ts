import type { DayOfWeek, GradeCriterion, SchoolSettings } from '../types';

export const OFFICIAL_SCHOOL_NAME =
  'Nawaz Sharif School Of Eminence Pindi Bhattian Girls Campus';

export const LEGACY_PLACEHOLDER_NAMES = ['Apex Scholars Academy'];

export const DEFAULT_CAMPUS_BANNER_URL =
  '/src/assets/images/campus_banner_clean_1798798036105.jpg';

export const DEFAULT_SCHOOL_LOGO_URL =
  '/src/assets/images/school_crest_logo_1798797815361.jpg';

export const CAMPUS_BANNER_PREVIEW_KEY = 'nsse_campus_banner_preview';

export const ADMIN_EMAIL_ALLOWLIST = ['nssepb30@gmail.com', 'nssepb@gmail.com'];

export const MAX_MEDIA_BYTES = 540_000; // safely below 550,000 Firestore rule limit

export const DEFAULT_GRADES: GradeCriterion[] = [
  { grade: 'A+', minPercentage: 90, maxPercentage: 100, remarks: 'Outstanding' },
  { grade: 'A', minPercentage: 80, maxPercentage: 89.99, remarks: 'Excellent' },
  { grade: 'B', minPercentage: 70, maxPercentage: 79.99, remarks: 'Very Good' },
  { grade: 'C', minPercentage: 60, maxPercentage: 69.99, remarks: 'Good' },
  { grade: 'D', minPercentage: 50, maxPercentage: 59.99, remarks: 'Satisfactory' },
  { grade: 'E', minPercentage: 40, maxPercentage: 49.99, remarks: 'Needs Improvement' },
  { grade: 'F', minPercentage: 0, maxPercentage: 39.99, remarks: 'Fail' },
];

export const DEFAULT_SETTINGS: SchoolSettings = {
  schoolName: OFFICIAL_SCHOOL_NAME,
  address: 'Pindi Bhattian, District Hafizabad, Punjab, Pakistan',
  phone: '+92-547-531000',
  email: 'nssepb30@gmail.com',
  academicSession: '2026–2027',
  principalName: 'Principal',
  resultTemplate: 'classic',
  primaryColor: '#047857',
  showPosition: true,
  passingPercentage: 40,
  grades: DEFAULT_GRADES,
  schoolLogoAssetId: '',
  principalSignatureAssetId: '',
  campusBannerAssetId: '',
  updatedAt: new Date().toISOString(),
  updatedBy: 'System',
};

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function normalizeSchoolName(name?: string | null): string {
  const trimmed = (name || '').trim();
  if (!trimmed || LEGACY_PLACEHOLDER_NAMES.includes(trimmed)) {
    return OFFICIAL_SCHOOL_NAME;
  }
  return trimmed;
}

export function computeGrade(
  percentage: number,
  grades: GradeCriterion[] = DEFAULT_GRADES
): GradeCriterion {
  const sorted = [...grades].sort((a, b) => b.minPercentage - a.minPercentage);
  for (const g of sorted) {
    if (percentage >= g.minPercentage) return g;
  }
  return sorted[sorted.length - 1] || { grade: 'F', minPercentage: 0, maxPercentage: 39.99, remarks: 'Fail' };
}

export function sanitizeId(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 120) || `doc_${Date.now()}`;
}

export function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentMonthIso(): string {
  return getTodayIso().slice(0, 7);
}
