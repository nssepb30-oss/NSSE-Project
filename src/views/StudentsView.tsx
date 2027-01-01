import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  Download,
  Camera,
  Eye,
  Pencil,
  Archive,
  Trash2,
  X,
  FileSpreadsheet,
  FileText,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  batchUpsertDocuments,
  logAudit,
  removeDocument,
  saveMediaAsset,
  upsertDocument,
} from '../lib/dataService';
import {
  downloadStudentImportErrors,
  downloadStudentImportTemplate,
  exportRowsToCsv,
  exportRowsToExcel,
  parseStudentSpreadsheet,
  validateParsedStudentRows,
  type ParsedStudentRow,
} from '../lib/excelUtils';
import { exportTableToPdf } from '../lib/pdfExport';
import { getTodayIso, sanitizeId } from '../lib/constants';
import type {
  ClassRecord,
  DiaryEntry,
  ErpUser,
  Examination,
  Gender,
  MarkRecord,
  SchoolSettings,
  StudentAttendance,
  StudentRecord,
  StudentStatus,
} from '../types';

interface StudentsViewProps {
  settings: SchoolSettings;
  currentUser: ErpUser;
  students: StudentRecord[];
  classes: ClassRecord[];
  studentAttendance: StudentAttendance[];
  examinations: Examination[];
  marks: MarkRecord[];
  diaryEntries: DiaryEntry[];
  allowedClassIds?: string[];
  onRefresh: () => Promise<void>;
  onOpenResultCard: (studentId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const EMPTY_FORM = {
  id: '',
  registrationNo: '',
  studentName: '',
  fatherName: '',
  classId: '',
  classNameInput: '',
  section: 'A',
  gender: 'Female' as Gender,
  admissionNo: '',
  dateOfBirth: '',
  admissionDate: getTodayIso(),
  bFormNumber: '',
  parentMobile: '',
  address: '',
  status: 'active' as StudentStatus,
  photoAssetId: '',
};

function buildClassCode(name: string): string {
  const clean = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return (clean || 'CLS').slice(0, 24);
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  settings,
  currentUser,
  students,
  classes,
  studentAttendance,
  examinations,
  marks,
  diaryEntries,
  allowedClassIds,
  onRefresh,
  onOpenResultCard,
  onNotify,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [search, setSearch] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [filterSection, setFilterSection] = useState('');
  const [filterGender, setFilterGender] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const [profileStudent, setProfileStudent] = useState<StudentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk Excel Import
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ParsedStudentRow[]>([]);
  const [importing, setImporting] = useState(false);

  // Quick photo upload per row
  const rowPhotoRef = useRef<HTMLInputElement>(null);
  const [photoTarget, setPhotoTarget] = useState<StudentRecord | null>(null);
  const [photoBusyId, setPhotoBusyId] = useState<string | null>(null);

  const visibleClasses = useMemo(
    () =>
      allowedClassIds && allowedClassIds.length > 0
        ? classes.filter((c) => allowedClassIds.includes(c.id))
        : classes,
    [classes, allowedClassIds]
  );

  const scopedStudents = useMemo(() => {
    if (allowedClassIds && allowedClassIds.length > 0) {
      return students.filter((s) => allowedClassIds.includes(s.classId));
    }
    return students;
  }, [students, allowedClassIds]);

  const sections = useMemo(() => {
    const s = new Set<string>();
    visibleClasses.forEach((c) => c.sections?.forEach((sec) => s.add(sec)));
    scopedStudents.forEach((st) => st.section && s.add(st.section));
    return Array.from(s).sort();
  }, [visibleClasses, scopedStudents]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedStudents.filter((st) => {
      if (filterClass && st.classId !== filterClass) return false;
      if (filterSection && st.section !== filterSection) return false;
      if (filterGender && st.gender !== filterGender) return false;
      if (filterStatus && st.status !== filterStatus) return false;
      if (q) {
        const hay = `${st.studentName} ${st.fatherName} ${st.registrationNo} ${st.admissionNo} ${st.parentMobile || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedStudents, search, filterClass, filterSection, filterGender, filterStatus]);

  const getClassName = (classId: string, fallback?: string) =>
    classes.find((c) => c.id === classId)?.name || fallback || '—';

  const openAdd = () => {
    const firstClass = visibleClasses[0];
    setForm({
      ...EMPTY_FORM,
      classId: firstClass?.id || '',
      classNameInput: firstClass?.name || '',
      section: firstClass?.sections?.[0] || 'A',
    });
    setFormOpen(true);
  };

  const openEdit = (st: StudentRecord) => {
    setForm({
      id: st.id,
      registrationNo: st.registrationNo,
      studentName: st.studentName,
      fatherName: st.fatherName,
      classId: st.classId,
      classNameInput: getClassName(st.classId, st.className) === '—' ? '' : getClassName(st.classId, st.className),
      section: st.section,
      gender: st.gender,
      admissionNo: st.admissionNo,
      dateOfBirth: st.dateOfBirth || '',
      admissionDate: st.admissionDate || '',
      bFormNumber: st.bFormNumber || '',
      parentMobile: st.parentMobile || '',
      address: st.address || '',
      status: st.status,
      photoAssetId: st.photoAssetId || '',
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const reg = form.registrationNo.trim();
    const studentName = form.studentName.trim();
    const fatherName = form.fatherName.trim();
    const classNameVal = form.classNameInput.trim();
    const sectionVal = form.section.trim();
    const adm = form.admissionNo.trim();

    const missingFields: string[] = [];
    if (!reg) missingFields.push('Registration No');
    if (!studentName) missingFields.push('Student Name');
    if (!fatherName) missingFields.push('Father Name');
    if (!classNameVal && !form.classId) missingFields.push('Class');
    if (!sectionVal) missingFields.push('Section');
    if (!adm) missingFields.push('Admission No');

    if (missingFields.length > 0) {
      onNotify('error', `Missing required column(s): ${missingFields.join(', ')}.`);
      return;
    }

    const dupReg = students.find(
      (s) => s.id !== form.id && s.registrationNo.trim().toLowerCase() === reg.toLowerCase()
    );
    if (dupReg) {
      onNotify('error', `Column "Registration No": "${reg}" already belongs to ${dupReg.studentName}.`);
      return;
    }
    const dupAdm = students.find(
      (s) => s.id !== form.id && s.admissionNo.trim().toLowerCase() === adm.toLowerCase()
    );
    if (dupAdm) {
      onNotify('error', `Column "Admission No": "${adm}" already belongs to ${dupAdm.studentName}.`);
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      // Match against all classes regardless of isActive; auto-create if new
      let resolvedClass = classes.find(
        (c) =>
          (form.classId && c.id === form.classId) ||
          (classNameVal &&
            (c.name.trim().toLowerCase() === classNameVal.toLowerCase() ||
              c.code.trim().toLowerCase() === classNameVal.toLowerCase()))
      );
      if (!resolvedClass && classNameVal) {
        const newClassId = sanitizeId(`cls_${classNameVal}_${Date.now()}`);
        resolvedClass = {
          id: newClassId,
          name: classNameVal.slice(0, 80),
          code: buildClassCode(classNameVal),
          order: Math.min(999, classes.length + 1),
          sections: [sectionVal.slice(0, 40)],
          subjects: [],
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };
        await upsertDocument('classes', resolvedClass);
      }

      const id = form.id || sanitizeId(`stu_${reg}_${Date.now()}`);
      const existing = students.find((s) => s.id === form.id);
      const record: StudentRecord = {
        id,
        registrationNo: reg,
        studentName,
        fatherName,
        classId: resolvedClass?.id || form.classId,
        className: resolvedClass?.name || classNameVal,
        section: sectionVal,
        gender: form.gender,
        admissionNo: adm,
        dateOfBirth: form.dateOfBirth,
        admissionDate: form.admissionDate,
        bFormNumber: form.bFormNumber.trim(),
        parentMobile: form.parentMobile.trim(),
        address: form.address.trim(),
        photoAssetId: form.photoAssetId,
        status: form.status || 'active',
        parentUserId: existing?.parentUserId || '',
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await upsertDocument('students', record);
      await logAudit({
        action: form.id ? 'Updated Student' : 'Registered Student',
        module: 'Students',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${record.studentName} (${record.registrationNo}) - ${record.className} ${record.section}`,
      });
      await onRefresh();
      setFormOpen(false);
      onNotify('success', `Student "${record.studentName}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save student.');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !photoTarget) return;
    setPhotoBusyId(photoTarget.id);
    try {
      const { assetId } = await saveMediaAsset({
        ownerType: 'student',
        ownerId: photoTarget.id,
        file,
        maxWidth: 480,
        maxHeight: 560,
      });
      const updated: StudentRecord = {
        ...photoTarget,
        photoAssetId: assetId,
        updatedAt: new Date().toISOString(),
      };
      await upsertDocument('students', updated);
      await onRefresh();
      if (profileStudent?.id === photoTarget.id) setProfileStudent(updated);
      onNotify('success', `Photograph updated for ${photoTarget.studentName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setPhotoBusyId(null);
      setPhotoTarget(null);
      if (rowPhotoRef.current) rowPhotoRef.current.value = '';
    }
  };

  const handleArchive = async (st: StudentRecord) => {
    try {
      await upsertDocument('students', {
        ...st,
        status: st.status === 'archived' ? 'active' : 'archived',
        updatedAt: new Date().toISOString(),
      });
      await logAudit({
        action: st.status === 'archived' ? 'Restored Student' : 'Archived Student',
        module: 'Students',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${st.studentName} (${st.registrationNo})`,
      });
      await onRefresh();
      onNotify('success', st.status === 'archived' ? 'Student restored.' : 'Student archived.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await removeDocument('students', deleteTarget.id);
      await logAudit({
        action: 'Deleted Student',
        module: 'Students',
        severity: 'warning',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `Deleted ${deleteTarget.studentName} (${deleteTarget.registrationNo})`,
      });
      await onRefresh();
      setDeleteTarget(null);
      if (profileStudent?.id === deleteTarget.id) setProfileStudent(null);
      onNotify('success', 'Student deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseStudentSpreadsheet(file, students, classes);
      setImportRows(parsed);
      setImportOpen(true);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to parse spreadsheet.');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const updateImportCell = (idx: number, field: keyof ParsedStudentRow, value: string) => {
    const next = importRows.map((r, i) => {
      if (i !== idx) return r;
      if (field === 'classNameInput') {
        return { ...r, classNameInput: value, classId: '' };
      }
      return { ...r, [field]: value };
    });
    setImportRows(validateParsedStudentRows(next, students, classes));
  };

  const handleCommitImport = async () => {
    const validRows = importRows.filter((r) => r.errors.length === 0);
    const invalidRows = importRows.filter((r) => r.errors.length > 0);
    if (validRows.length === 0) {
      onNotify('error', 'No valid rows to import. Review the row and column errors highlighted below.');
      return;
    }
    setImporting(true);
    try {
      const now = new Date().toISOString();

      // Auto-create any classes referenced in valid rows that don't exist yet (no active-class restriction)
      const createdClassMap = new Map<string, ClassRecord>();
      const sectionSets = new Map<string, Set<string>>();

      for (const r of validRows) {
        const clsName = r.classNameInput.trim();
        if (!clsName) continue;
        const key = clsName.toLowerCase();
        const existingCls = classes.find(
          (c) => c.id === r.classId || c.name.trim().toLowerCase() === key || c.code.trim().toLowerCase() === key
        );
        if (existingCls) continue;

        if (!sectionSets.has(key)) {
          sectionSets.set(key, new Set<string>());
        }
        const sec = r.section.trim();
        if (sec && sectionSets.get(key)!.size < 20) {
          sectionSets.get(key)!.add(sec.slice(0, 40));
        }

        if (!createdClassMap.has(key)) {
          const order = Math.min(999, classes.length + createdClassMap.size + 1);
          createdClassMap.set(key, {
            id: sanitizeId(`cls_${clsName}_${Date.now()}_${createdClassMap.size}`),
            name: clsName.slice(0, 80),
            code: buildClassCode(clsName),
            order,
            sections: [],
            subjects: [],
            isActive: true,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      const newClasses: ClassRecord[] = [];
      for (const [key, cls] of createdClassMap.entries()) {
        cls.sections = Array.from(sectionSets.get(key) || []).slice(0, 20);
        newClasses.push(cls);
      }

      if (newClasses.length > 0) {
        await batchUpsertDocuments('classes', newClasses);
      }

      const records: StudentRecord[] = validRows.map((r, idx) => {
        const clsName = r.classNameInput.trim();
        const key = clsName.toLowerCase();
        const matchedExisting = classes.find(
          (c) => c.id === r.classId || c.name.trim().toLowerCase() === key || c.code.trim().toLowerCase() === key
        );
        const createdCls = createdClassMap.get(key);
        const finalClassId = matchedExisting?.id || createdCls?.id || r.classId;
        const finalClassName = matchedExisting?.name || createdCls?.name || clsName;
        return {
          id: sanitizeId(`stu_${r.registrationNo}_${Date.now()}_${idx}`),
          registrationNo: r.registrationNo.trim(),
          studentName: r.studentName.trim(),
          fatherName: r.fatherName.trim(),
          classId: finalClassId,
          className: finalClassName,
          section: r.section.trim() || 'A',
          gender: r.gender as Gender,
          admissionNo: r.admissionNo.trim(),
          dateOfBirth: '',
          admissionDate: getTodayIso(),
          bFormNumber: '',
          parentMobile: '',
          address: '',
          photoAssetId: '',
          status: r.status || 'active',
          parentUserId: '',
          createdAt: now,
          updatedAt: now,
        };
      });

      await batchUpsertDocuments('students', records);
      await logAudit({
        action: 'Bulk Student Import',
        module: 'Students',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `Imported ${records.length} students (${newClasses.length} new classes created, ${invalidRows.length} rejected).`,
      });
      if (invalidRows.length > 0) {
        downloadStudentImportErrors(invalidRows);
      }
      await onRefresh();
      setImportOpen(false);
      setImportRows([]);
      onNotify(
        'success',
        `Imported ${records.length} students.${newClasses.length ? ` Created ${newClasses.length} new class${newClasses.length === 1 ? '' : 'es'}.` : ''}${invalidRows.length ? ` Exported ${invalidRows.length} rejected rows.` : ''}`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? `Import failed: ${err.message}`
          : 'Bulk import failed. Verify template columns and try again.'
      );
    } finally {
      setImporting(false);
    }
  };

  const buildExportRows = () =>
    filtered.map((s) => ({
      'Registration No': s.registrationNo,
      'Admission No': s.admissionNo,
      'Student Name': s.studentName,
      'Father Name': s.fatherName,
      Class: getClassName(s.classId, s.className),
      Section: s.section,
      Gender: s.gender,
      'Parent Mobile': s.parentMobile || '',
      Status: s.status,
    }));

  return (
    <div className="space-y-5 animate-fade-in">
      <input
        ref={rowPhotoRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png"
        onChange={handlePhotoSelect}
        className="hidden"
      />
      <input
        ref={importInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleImportFile}
        className="hidden"
      />

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Student Directory</h2>
          <p className="text-xs text-slate-500">
            {filtered.length} shown · {scopedStudents.length} total records
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={downloadStudentImportTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Sample Template
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-emerald-300 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Excel
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => exportRowsToExcel(buildExportRows(), 'students_list.xlsx', 'Students')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportRowsToCsv(buildExportRows(), 'students_list.csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportTableToPdf({
                title: `${settings.schoolName} — Student Directory`,
                subtitle: `Session ${settings.academicSession} · ${filtered.length} students`,
                headers: ['Reg No', 'Adm No', 'Student Name', 'Father Name', 'Class', 'Sec', 'Gender', 'Mobile', 'Status'],
                rows: filtered.map((s) => [
                  s.registrationNo,
                  s.admissionNo,
                  s.studentName,
                  s.fatherName,
                  getClassName(s.classId, s.className),
                  s.section,
                  s.gender,
                  s.parentMobile || '-',
                  s.status,
                ]),
                filename: 'students_directory.pdf',
                accentHex: settings.primaryColor,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600" />
            PDF
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Student
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, reg, adm..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>
        <select
          value={filterClass}
          onChange={(e) => setFilterClass(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Classes</option>
          {visibleClasses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={filterSection}
          onChange={(e) => setFilterSection(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Sections</option>
          {sections.map((sec) => (
            <option key={sec} value={sec}>
              Section {sec}
            </option>
          ))}
        </select>
        <select
          value={filterGender}
          onChange={(e) => setFilterGender(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Genders</option>
          <option value="Female">Female</option>
          <option value="Male">Male</option>
          <option value="Other">Other</option>
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="graduated">Graduated</option>
          <option value="transferred">Transferred</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {/* Students Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Reg / Adm No</th>
                <th className="py-3 px-4">Class / Section</th>
                <th className="py-3 px-4">Gender</th>
                <th className="py-3 px-4">Parent Mobile</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No students match the selected filters.
                  </td>
                </tr>
              ) : (
                filtered.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="relative w-9 h-10 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                          <MediaImage
                            assetId={st.photoAssetId}
                            alt={st.studentName}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{st.studentName}</p>
                          <p className="text-xs text-slate-500 truncate">D/O {st.fatherName}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 tabular-nums">
                      <div>{st.registrationNo}</div>
                      <div className="text-slate-400">{st.admissionNo}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {getClassName(st.classId, st.className)} - {st.section}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{st.gender}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {st.parentMobile || '—'}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`text-xs font-semibold capitalize ${
                          st.status === 'active'
                            ? 'text-emerald-700'
                            : st.status === 'archived'
                            ? 'text-slate-400'
                            : 'text-amber-700'
                        }`}
                      >
                        {st.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setProfileStudent(st)}
                          title="View Profile"
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-emerald-700 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPhotoTarget(st);
                            rowPhotoRef.current?.click();
                          }}
                          title="Upload Photo"
                          disabled={photoBusyId === st.id}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-emerald-700 cursor-pointer"
                        >
                          {photoBusyId === st.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Camera className="w-4 h-4" />
                          )}
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(st)}
                              title="Edit Student"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleArchive(st)}
                              title={st.status === 'archived' ? 'Restore' : 'Archive'}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-amber-700 cursor-pointer"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(st)}
                              title="Delete Student"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Student Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit Student Record' : 'Register New Student'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Registration No *
                </label>
                <input
                  required
                  value={form.registrationNo}
                  onChange={(e) => setForm({ ...form, registrationNo: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Admission No *
                </label>
                <input
                  required
                  value={form.admissionNo}
                  onChange={(e) => setForm({ ...form, admissionNo: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Student Name *
                </label>
                <input
                  required
                  value={form.studentName}
                  onChange={(e) => setForm({ ...form, studentName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Father Name *
                </label>
                <input
                  required
                  value={form.fatherName}
                  onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
                <input
                  required
                  list="student-class-options"
                  value={form.classNameInput}
                  onChange={(e) => {
                    const typed = e.target.value;
                    const cls = classes.find(
                      (c) =>
                        c.name.trim().toLowerCase() === typed.trim().toLowerCase() ||
                        c.code.trim().toLowerCase() === typed.trim().toLowerCase()
                    );
                    setForm({
                      ...form,
                      classId: cls?.id || '',
                      classNameInput: typed,
                      section: cls?.sections?.[0] || form.section || 'A',
                    });
                  }}
                  placeholder="Select or type class (e.g. Class 9, Eight, Prep)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                />
                <datalist id="student-class-options">
                  {classes.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Section *</label>
                <input
                  required
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Gender *</label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value as Gender })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="graduated">Graduated</option>
                  <option value="transferred">Transferred</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admission Date</label>
                <input
                  type="date"
                  value={form.admissionDate}
                  onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">B-Form Number</label>
                <input
                  value={form.bFormNumber}
                  onChange={(e) => setForm({ ...form, bFormNumber: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  placeholder="XXXXX-XXXXXXX-X"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Parent Mobile</label>
                <input
                  value={form.parentMobile}
                  onChange={(e) => setForm({ ...form, parentMobile: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  placeholder="03XX-XXXXXXX"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Register Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Excel Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-5xl w-full max-h-[90vh] flex flex-col p-6">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Bulk Excel Import Preview</h3>
                <p className="text-xs text-slate-500">
                  Columns A–G only (no photographs). Fix invalid rows inline or import valid rows directly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold mb-3">
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                {importRows.filter((r) => r.errors.length === 0).length} valid
              </span>
              <span className="inline-flex items-center gap-1 text-rose-600">
                <AlertCircle className="w-4 h-4" />
                {importRows.filter((r) => r.errors.length > 0).length} invalid
              </span>
            </div>
            <div className="overflow-auto flex-1 border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="p-2">Row</th>
                    <th className="p-2">Reg No</th>
                    <th className="p-2">Student Name</th>
                    <th className="p-2">Father Name</th>
                    <th className="p-2">Class</th>
                    <th className="p-2">Sec</th>
                    <th className="p-2">Gender</th>
                    <th className="p-2">Adm No</th>
                    <th className="p-2">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {importRows.map((row, idx) => (
                    <tr key={idx} className={row.errors.length ? 'bg-rose-50/50' : ''}>
                      <td className="p-2 font-mono">{row.rowNumber}</td>
                      <td className="p-1.5">
                        <input
                          value={row.registrationNo}
                          onChange={(e) => updateImportCell(idx, 'registrationNo', e.target.value)}
                          className="w-28 px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          value={row.studentName}
                          onChange={(e) => updateImportCell(idx, 'studentName', e.target.value)}
                          className="w-32 px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          value={row.fatherName}
                          onChange={(e) => updateImportCell(idx, 'fatherName', e.target.value)}
                          className="w-32 px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          value={row.classNameInput}
                          onChange={(e) => updateImportCell(idx, 'classNameInput', e.target.value)}
                          className="w-24 px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          value={row.section}
                          onChange={(e) => updateImportCell(idx, 'section', e.target.value)}
                          className="w-12 px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          value={String(row.gender)}
                          onChange={(e) => updateImportCell(idx, 'gender', e.target.value)}
                          className="w-20 px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          value={row.admissionNo}
                          onChange={(e) => updateImportCell(idx, 'admissionNo', e.target.value)}
                          className="w-24 px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="p-2 max-w-xs">
                        {row.errors.length === 0 ? (
                          <div className="space-y-0.5">
                            <span className="text-emerald-700 font-semibold">Valid</span>
                            {row.willCreateClass && row.classNameInput && (
                              <p className="text-[11px] text-slate-500">
                                New class &ldquo;{row.classNameInput}&rdquo; will be created
                              </p>
                            )}
                          </div>
                        ) : (
                          <ul className="space-y-0.5 text-rose-700">
                            {row.errors.map((errMsg, errIdx) => (
                              <li key={errIdx}>{errMsg}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-4">
              {importRows.some((r) => r.errors.length > 0) ? (
                <button
                  type="button"
                  onClick={() =>
                    downloadStudentImportErrors(importRows.filter((r) => r.errors.length > 0))
                  }
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 cursor-pointer"
                >
                  Download Rejected Rows
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importing || importRows.every((r) => r.errors.length > 0)}
                  onClick={handleCommitImport}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                >
                  {importing
                    ? 'Importing...'
                    : `Import ${importRows.filter((r) => r.errors.length === 0).length} Valid Students`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Individual Student Profile Modal */}
      {profileStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-20 h-24 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                  <MediaImage
                    assetId={profileStudent.photoAssetId}
                    alt={profileStudent.studentName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900">
                    {profileStudent.studentName}
                  </h3>
                  <p className="text-sm text-slate-600">
                    D/O {profileStudent.fatherName} ·{' '}
                    {getClassName(profileStudent.classId, profileStudent.className)} -{' '}
                    {profileStudent.section}
                  </p>
                  <p className="text-xs font-mono text-slate-500 mt-1">
                    Reg: {profileStudent.registrationNo} · Adm: {profileStudent.admissionNo} ·{' '}
                    <span className="capitalize">{profileStudent.status}</span>
                  </p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => onOpenResultCard(profileStudent.id)}
                      className="px-3 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                    >
                      Open Result Card
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoTarget(profileStudent);
                        rowPhotoRef.current?.click();
                      }}
                      className="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 cursor-pointer"
                    >
                      Update Photo
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileStudent(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-t border-slate-100 pt-4">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Personal Info</p>
                <p><span className="text-slate-500">Gender:</span> {profileStudent.gender}</p>
                <p><span className="text-slate-500">Date of Birth:</span> {profileStudent.dateOfBirth || '—'}</p>
                <p><span className="text-slate-500">B-Form:</span> {profileStudent.bFormNumber || '—'}</p>
                <p><span className="text-slate-500">Parent Mobile:</span> {profileStudent.parentMobile || '—'}</p>
                <p><span className="text-slate-500">Address:</span> {profileStudent.address || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Academic Info</p>
                <p><span className="text-slate-500">Admission Date:</span> {profileStudent.admissionDate || '—'}</p>
                <p>
                  <span className="text-slate-500">Attendance Records:</span>{' '}
                  {studentAttendance.filter((a) => a.studentId === profileStudent.id).length}
                </p>
                <p>
                  <span className="text-slate-500">Exam Marks Recorded:</span>{' '}
                  {marks.filter((m) => m.studentId === profileStudent.id).length}
                </p>
                <p>
                  <span className="text-slate-500">Class Diary Entries:</span>{' '}
                  {diaryEntries.filter((d) => d.classId === profileStudent.classId).length}
                </p>
              </div>
            </div>

            {/* Examination History */}
            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
                Examination History
              </p>
              {(() => {
                const examRows = examinations
                  .map((ex) => {
                    const m = marks.filter(
                      (x) => x.examId === ex.id && x.studentId === profileStudent.id
                    );
                    if (m.length === 0) return null;
                    const max = m.reduce((s, x) => s + x.maxMarks, 0);
                    const obt = m.reduce((s, x) => s + (x.isAbsent ? 0 : x.obtainedMarks), 0);
                    return { ex, obt, max, pct: max > 0 ? (obt / max) * 100 : 0 };
                  })
                  .filter(Boolean) as Array<{ ex: Examination; obt: number; max: number; pct: number }>;
                if (examRows.length === 0) {
                  return <p className="text-xs text-slate-500">No exam marks recorded yet.</p>;
                }
                return (
                  <div className="divide-y divide-slate-100 text-xs">
                    {examRows.map((item) => (
                      <div key={item.ex.id} className="py-2 flex items-center justify-between">
                        <span className="font-semibold text-slate-800">{item.ex.name}</span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {item.obt}/{item.max} ({item.pct.toFixed(1)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Student Record"
        description={`Are you sure you want to permanently delete "${deleteTarget?.studentName}" (${deleteTarget?.registrationNo})?`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
