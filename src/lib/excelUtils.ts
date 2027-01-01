import * as XLSX from 'xlsx';
import type { ClassRecord, Gender, StudentRecord, StudentStatus } from '../types';

export interface ParsedStudentRow {
  rowNumber: number;
  registrationNo: string;
  studentName: string;
  fatherName: string;
  classNameInput: string;
  classId: string;
  section: string;
  gender: Gender | string;
  admissionNo: string;
  statusInput?: string;
  status?: StudentStatus;
  willCreateClass?: boolean;
  errors: string[];
}

const VALID_STUDENT_STATUSES: StudentStatus[] = [
  'active',
  'inactive',
  'graduated',
  'archived',
  'transferred',
];

export function downloadStudentImportTemplate(): void {
  const rows = [
    {
      'Registration No': 'NSSE-2026-001',
      'Student Name': 'Ayesha Bibi',
      'Father Name': 'Muhammad Akram',
      Class: 'Class 9',
      Section: 'A',
      Gender: 'Female',
      'Admission No': 'ADM-1001',
    },
    {
      'Registration No': 'NSSE-2026-002',
      'Student Name': 'Fatima Zahra',
      'Father Name': 'Abdul Rashid',
      Class: 'Class 10',
      Section: 'B',
      Gender: 'Female',
      'Admission No': 'ADM-1002',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 18 },
    { wch: 24 },
    { wch: 24 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 16 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Students');
  XLSX.writeFile(wb, 'student_import_template.xlsx');
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getField(row: Record<string, any>, aliases: string[]): string {
  for (const [k, v] of Object.entries(row)) {
    const nk = normalizeHeader(k);
    if (aliases.includes(nk)) {
      return String(v ?? '').trim();
    }
  }
  return '';
}

function normalizeGender(val: string): Gender | null {
  const g = val.trim().toLowerCase();
  if (g === 'f' || g === 'female' || g === 'girl') return 'Female';
  if (g === 'm' || g === 'male' || g === 'boy') return 'Male';
  if (g === 'other') return 'Other';
  return null;
}

function normalizeStatus(val: string): StudentStatus | null {
  const s = val.trim().toLowerCase();
  if (!s) return 'active';
  if (VALID_STUDENT_STATUSES.includes(s as StudentStatus)) {
    return s as StudentStatus;
  }
  if (s === 'yes' || s === 'true' || s === '1') return 'active';
  if (s === 'no' || s === 'false' || s === '0' || s === 'pending') return 'inactive';
  return null;
}

function fmtErr(rowNumber: number, column: string, message: string): string {
  return `Row ${rowNumber} · Column "${column}": ${message}`;
}

export function validateParsedStudentRows(
  rows: ParsedStudentRow[],
  existingStudents: StudentRecord[],
  classes: ClassRecord[]
): ParsedStudentRow[] {
  const existingReg = new Set(existingStudents.map((s) => s.registrationNo.trim().toLowerCase()));
  const existingAdm = new Set(existingStudents.map((s) => s.admissionNo.trim().toLowerCase()));
  const seenReg = new Map<string, number>();
  const seenAdm = new Map<string, number>();

  for (const r of rows) {
    const reg = r.registrationNo.trim().toLowerCase();
    const adm = r.admissionNo.trim().toLowerCase();
    if (reg) seenReg.set(reg, (seenReg.get(reg) || 0) + 1);
    if (adm) seenAdm.set(adm, (seenAdm.get(adm) || 0) + 1);
  }

  return rows.map((r) => {
    const errors: string[] = [];
    const rowNo = r.rowNumber;
    const reg = r.registrationNo.trim();
    const name = r.studentName.trim();
    const father = r.fatherName.trim();
    const classInput = r.classNameInput.trim();
    const sec = r.section.trim();
    const adm = r.admissionNo.trim();
    const gNorm = normalizeGender(String(r.gender ?? ''));
    const rawStatus = (r.statusInput ?? r.status ?? '').trim();
    const sNorm = normalizeStatus(rawStatus);

    if (!reg) {
      errors.push(fmtErr(rowNo, 'Registration No', 'required and cannot be blank (e.g. NSSE-2026-001).'));
    } else if (reg.length > 50) {
      errors.push(fmtErr(rowNo, 'Registration No', `"${reg}" exceeds 50-character limit.`));
    }

    if (!name) {
      errors.push(fmtErr(rowNo, 'Student Name', 'required and cannot be blank.'));
    } else if (name.length > 120) {
      errors.push(fmtErr(rowNo, 'Student Name', 'exceeds 120-character limit.'));
    }

    if (!father) {
      errors.push(fmtErr(rowNo, 'Father Name', 'required and cannot be blank.'));
    } else if (father.length > 120) {
      errors.push(fmtErr(rowNo, 'Father Name', 'exceeds 120-character limit.'));
    }

    if (!classInput) {
      errors.push(fmtErr(rowNo, 'Class', 'required and cannot be blank (e.g. Class 9, Eight, Prep, ECE).'));
    } else if (classInput.length > 80) {
      errors.push(fmtErr(rowNo, 'Class', `"${classInput}" exceeds 80-character limit.`));
    }

    if (!sec) {
      errors.push(fmtErr(rowNo, 'Section', 'required and cannot be blank (e.g. A, Alpha, Prime).'));
    } else if (sec.length > 40) {
      errors.push(fmtErr(rowNo, 'Section', `"${sec}" exceeds 40-character limit.`));
    }

    if (!adm) {
      errors.push(fmtErr(rowNo, 'Admission No', 'required and cannot be blank (e.g. ADM-1001).'));
    } else if (adm.length > 50) {
      errors.push(fmtErr(rowNo, 'Admission No', `"${adm}" exceeds 50-character limit.`));
    }

    if (!gNorm) {
      errors.push(
        fmtErr(
          rowNo,
          'Gender',
          `invalid value "${String(r.gender ?? '').trim() || '(blank)'}" (expected Male, Female, or Other).`
        )
      );
    }

    if (!sNorm) {
      errors.push(
        fmtErr(
          rowNo,
          'Status',
          `invalid value "${rawStatus}" (expected active, inactive, graduated, transferred, or archived).`
        )
      );
    }

    if (reg && existingReg.has(reg.toLowerCase())) {
      errors.push(fmtErr(rowNo, 'Registration No', `"${reg}" already exists in existing student records.`));
    }
    if (adm && existingAdm.has(adm.toLowerCase())) {
      errors.push(fmtErr(rowNo, 'Admission No', `"${adm}" already exists in existing student records.`));
    }
    if (reg && (seenReg.get(reg.toLowerCase()) || 0) > 1) {
      errors.push(fmtErr(rowNo, 'Registration No', `duplicate "${reg}" found within the uploaded file.`));
    }
    if (adm && (seenAdm.get(adm.toLowerCase()) || 0) > 1) {
      errors.push(fmtErr(rowNo, 'Admission No', `duplicate "${adm}" found within the uploaded file.`));
    }

    // Match against ALL existing classes regardless of isActive status
    const matchedClass = classInput
      ? classes.find(
          (c) =>
            c.name.trim().toLowerCase() === classInput.toLowerCase() ||
            c.code.trim().toLowerCase() === classInput.toLowerCase()
        )
      : undefined;

    return {
      ...r,
      classNameInput: classInput,
      classId: matchedClass ? matchedClass.id : '',
      willCreateClass: Boolean(classInput && !matchedClass),
      gender: gNorm || r.gender,
      statusInput: rawStatus,
      status: sNorm || 'active',
      errors,
    };
  });
}

export async function parseStudentSpreadsheet(
  file: File,
  existingStudents: StudentRecord[],
  classes: ClassRecord[]
): Promise<ParsedStudentRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[sheetName], {
    defval: '',
  });

  const parsed: ParsedStudentRow[] = rawRows.map((row, idx) => {
    const classNameInput = getField(row, ['class', 'classname', 'grade']);
    const matchedClass = classNameInput
      ? classes.find(
          (c) =>
            c.name.trim().toLowerCase() === classNameInput.toLowerCase() ||
            c.code.trim().toLowerCase() === classNameInput.toLowerCase()
        )
      : undefined;
    const statusInput = getField(row, ['status', 'studentstatus', 'active', 'isactive']);
    return {
      rowNumber: idx + 2,
      registrationNo: getField(row, ['registrationno', 'regno', 'registration', 'regnumber', 'registrationnumber']),
      studentName: getField(row, ['studentname', 'name', 'fullname', 'student']),
      fatherName: getField(row, ['fathername', 'father', 'guardian', 'guardianname']),
      classNameInput,
      classId: matchedClass?.id || '',
      section: getField(row, ['section', 'sec']),
      gender: getField(row, ['gender', 'sex']),
      admissionNo: getField(row, ['admissionno', 'admno', 'admissionnumber', 'admission']),
      statusInput,
      status: normalizeStatus(statusInput) || 'active',
      willCreateClass: Boolean(classNameInput && !matchedClass),
      errors: [],
    };
  });

  return validateParsedStudentRows(parsed, existingStudents, classes);
}

export function downloadStudentImportErrors(invalidRows: ParsedStudentRow[]): void {
  const rows = invalidRows.map((r) => ({
    Row: r.rowNumber,
    'Registration No': r.registrationNo,
    'Student Name': r.studentName,
    'Father Name': r.fatherName,
    Class: r.classNameInput,
    Section: r.section,
    Gender: r.gender,
    'Admission No': r.admissionNo,
    Errors: r.errors.join('; '),
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Import Errors');
  XLSX.writeFile(wb, 'student_import_errors.xlsx');
}

export function exportRowsToExcel(
  rows: Record<string, string | number | boolean>[],
  filename: string,
  sheetName = 'Report'
): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 30));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportRowsToCsv(
  rows: Record<string, string | number | boolean>[],
  filename: string
): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
