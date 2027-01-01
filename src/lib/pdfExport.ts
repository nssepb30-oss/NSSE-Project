import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { computeGrade, DEFAULT_GRADES, DEFAULT_SCHOOL_LOGO_URL } from './constants';
import { getMediaCacheEntry } from '../components/MediaImage';
import type {
  Examination,
  MarkRecord,
  ResultTemplate,
  SchoolSettings,
  StudentAttendance,
  StudentRecord,
} from '../types';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [4, 120, 87];
}

async function loadImageAsDataUrl(urlOrData: string): Promise<string | null> {
  if (!urlOrData) return null;
  if (urlOrData.startsWith('data:image/')) return urlOrData;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = urlOrData;
  });
}

export interface ResultCardPdfData {
  student: StudentRecord;
  className: string;
  exam: Examination;
  marks: MarkRecord[];
  attendance: StudentAttendance[];
  teacherRemarks: string;
  inChargeName?: string;
  positionLabel?: string;
}

async function renderSingleResultCardPage(
  doc: jsPDF,
  data: ResultCardPdfData,
  settings: SchoolSettings,
  template: ResultTemplate,
  accentHex: string
) {
  const [r, g, b] = hexToRgb(accentHex);
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;

  // Frame styling by template
  if (template === 'classic') {
    doc.setDrawColor(r, g, b);
    doc.setLineWidth(1.2);
    doc.rect(margin - 3, margin - 3, pageW - (margin - 3) * 2, pageH - (margin - 3) * 2);
    doc.setLineWidth(0.35);
    doc.rect(margin - 1, margin - 1, pageW - (margin - 1) * 2, pageH - (margin - 1) * 2);
    doc.setFillColor(240, 253, 244);
    doc.rect(margin, margin, pageW - margin * 2, 34, 'F');
  } else if (template === 'modern') {
    doc.setFillColor(r, g, b);
    doc.rect(0, 0, pageW, 42, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.4);
    doc.rect(margin, 46, pageW - margin * 2, pageH - 58);
  } else {
    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.8);
    doc.rect(margin - 2, margin - 2, pageW - (margin - 2) * 2, pageH - (margin - 2) * 2);
    doc.setFillColor(r, g, b);
    doc.rect(margin - 2, margin - 2, pageW - (margin - 2) * 2, 4, 'F');
    doc.rect(margin - 2, pageH - margin - 2, pageW - (margin - 2) * 2, 4, 'F');
  }

  // Logo
  const logoSrc =
    (settings.schoolLogoAssetId && getMediaCacheEntry(settings.schoolLogoAssetId)) ||
    DEFAULT_SCHOOL_LOGO_URL;
  const logoData = await loadImageAsDataUrl(logoSrc);
  const headerY = template === 'modern' ? 8 : margin + 4;
  if (logoData) {
    doc.addImage(logoData, 'JPEG', margin + 4, headerY, 24, 24);
  }

  // School heading
  if (template === 'modern') {
    doc.setTextColor(255, 255, 255);
  } else {
    doc.setTextColor(15, 23, 42);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(settings.schoolName, pageW / 2 + 8, headerY + 8, { align: 'center', maxWidth: 138 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (template === 'modern') {
    doc.setTextColor(236, 253, 245);
  } else {
    doc.setTextColor(71, 85, 105);
  }
  doc.text(settings.address || '', pageW / 2 + 8, headerY + 17, { align: 'center', maxWidth: 138 });
  doc.text(
    `Phone: ${settings.phone || '-'}  |  Email: ${settings.email || '-'}  |  Session: ${settings.academicSession}`,
    pageW / 2 + 8,
    headerY + 23,
    { align: 'center', maxWidth: 138 }
  );

  // Exam title banner
  const bannerY = template === 'modern' ? 49 : margin + 37;
  doc.setFillColor(r, g, b);
  doc.rect(margin + 2, bannerY, pageW - (margin + 2) * 2, 9, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`${data.exam.name.toUpperCase()} — PROGRESS REPORT CARD`, pageW / 2, bannerY + 6.2, {
    align: 'center',
  });

  // Student info grid + photo frame
  const infoY = bannerY + 13;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(margin + 2, infoY, pageW - (margin + 2) * 2 - 30, 30, 'FD');

  // Photo box
  const photoX = pageW - margin - 26;
  doc.setFillColor(255, 255, 255);
  doc.rect(photoX, infoY, 24, 30, 'FD');
  const studentPhoto = data.student.photoAssetId
    ? getMediaCacheEntry(data.student.photoAssetId)
    : undefined;
  if (studentPhoto) {
    const pData = await loadImageAsDataUrl(studentPhoto);
    if (pData) doc.addImage(pData, 'JPEG', photoX + 1, infoY + 1, 22, 28);
  } else {
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('PHOTO', photoX + 12, infoY + 16, { align: 'center' });
  }

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  const col1X = margin + 5;
  const col2X = margin + 78;
  const drawField = (label: string, val: string, x: number, y: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(label, x, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(val || '-', x + 28, y, { maxWidth: 42 });
  };
  drawField('Student Name:', data.student.studentName, col1X, infoY + 7);
  drawField('Father Name:', data.student.fatherName, col1X, infoY + 14);
  drawField('Class / Sec:', `${data.className} - ${data.student.section}`, col1X, infoY + 21);
  drawField('Gender:', data.student.gender, col1X, infoY + 27);

  drawField('Reg. No:', data.student.registrationNo, col2X, infoY + 7);
  drawField('Adm. No:', data.student.admissionNo, col2X, infoY + 14);
  drawField('Exam Date:', data.exam.examDate || '-', col2X, infoY + 21);
  drawField('Session:', data.exam.session, col2X, infoY + 27);

  // Subject Marks Table
  let totalMax = 0;
  let totalObt = 0;
  let anyFail = false;

  const sortedMarks = [...data.marks].sort((a, b) => a.subject.localeCompare(b.subject));
  const tableBody = sortedMarks.map((m, idx) => {
    const max = m.maxMarks || data.exam.maxMarks || 100;
    const pass = m.passingMarks || data.exam.passingMarks || 40;
    const obt = m.isAbsent ? 0 : m.obtainedMarks;
    totalMax += max;
    totalObt += obt;
    const pct = max > 0 ? (obt / max) * 100 : 0;
    const gr = computeGrade(pct, settings.grades || DEFAULT_GRADES);
    const passed = !m.isAbsent && obt >= pass;
    if (!passed) anyFail = true;
    return [
      String(idx + 1),
      m.subject,
      String(max),
      String(pass),
      m.isAbsent ? 'AB' : String(obt),
      `${pct.toFixed(1)}%`,
      m.isAbsent ? 'AB' : gr.grade,
      passed ? 'Pass' : 'Fail',
    ];
  });

  const overallPct = totalMax > 0 ? (totalObt / totalMax) * 100 : 0;
  const overallGrade = computeGrade(overallPct, settings.grades || DEFAULT_GRADES);
  const overallPass =
    !anyFail && overallPct >= (settings.passingPercentage ?? 40) && sortedMarks.length > 0;

  autoTable(doc, {
    startY: infoY + 35,
    margin: { left: margin + 2, right: margin + 2 },
    head: [['#', 'Subject', 'Max', 'Passing', 'Obtained', '%', 'Grade', 'Status']],
    body: tableBody,
    foot: [
      [
        '',
        'TOTAL',
        String(totalMax),
        '-',
        String(totalObt),
        `${overallPct.toFixed(1)}%`,
        overallGrade.grade,
        sortedMarks.length ? (overallPass ? 'PASS' : 'FAIL') : 'N/A',
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8.5, halign: 'center' },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 8.5, halign: 'center' },
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'left' },
      2: { halign: 'center', cellWidth: 18 },
      3: { halign: 'center', cellWidth: 18 },
      4: { halign: 'center', cellWidth: 20 },
      5: { halign: 'center', cellWidth: 18 },
      6: { halign: 'center', cellWidth: 16 },
      7: { halign: 'center', cellWidth: 18 },
    },
  });

  const afterTableY = (doc as any).lastAutoTable?.finalY + 7 || infoY + 100;

  // KPI Summary Strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin + 2, afterTableY, pageW - (margin + 2) * 2, 18, 'FD');

  const kpis = [
    { label: 'TOTAL MARKS', value: `${totalObt} / ${totalMax}` },
    { label: 'PERCENTAGE', value: `${overallPct.toFixed(2)}%` },
    { label: 'FINAL GRADE', value: overallGrade.grade },
    { label: 'RESULT', value: sortedMarks.length ? (overallPass ? 'PASS' : 'FAIL') : 'N/A' },
  ];
  if (settings.showPosition && data.positionLabel) {
    kpis.push({ label: 'POSITION', value: data.positionLabel });
  }
  const slotW = (pageW - (margin + 2) * 2) / kpis.length;
  kpis.forEach((kpi, idx) => {
    const cx = margin + 2 + slotW * idx + slotW / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, cx, afterTableY + 6, { align: 'center' });
    doc.setFontSize(10);
    doc.setTextColor(kpi.value === 'FAIL' ? 185 : r, kpi.value === 'FAIL' ? 28 : g, kpi.value === 'FAIL' ? 28 : b);
    doc.text(kpi.value, cx, afterTableY + 13.5, { align: 'center' });
  });

  // Attendance Summary
  const attY = afterTableY + 23;
  const present = data.attendance.filter((a) => a.status === 'present').length;
  const late = data.attendance.filter((a) => a.status === 'late').length;
  const absent = data.attendance.filter((a) => a.status === 'absent').length;
  const leave = data.attendance.filter((a) => a.status === 'leave').length;
  const totalAtt = data.attendance.length;
  const attRate = totalAtt > 0 ? (((present + late) / totalAtt) * 100).toFixed(1) : '0.0';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('ATTENDANCE SUMMARY', margin + 2, attY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Present: ${present}   |   Late: ${late}   |   Absent: ${absent}   |   Leave: ${leave}   |   Rate: ${attRate}%`,
    margin + 2,
    attY + 5.5
  );

  // Teacher Remarks
  const remY = attY + 13;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('TEACHER / IN-CHARGE REMARKS', margin + 2, remY);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin + 2, remY + 2, pageW - (margin + 2) * 2, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    data.teacherRemarks || overallGrade.remarks || 'Keep up the consistent effort.',
    margin + 5,
    remY + 9,
    { maxWidth: pageW - (margin + 2) * 2 - 6 }
  );

  // Grading Scale Key
  const scaleY = remY + 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const scaleText = (settings.grades || DEFAULT_GRADES)
    .map((gr) => `${gr.grade}: ${gr.minPercentage}-${gr.maxPercentage}%`)
    .join('   |   ');
  doc.text(`GRADING SCALE:  ${scaleText}`, margin + 2, scaleY, {
    maxWidth: pageW - (margin + 2) * 2,
  });

  // Signatures
  const sigY = pageH - margin - 18;
  const sigImgData = settings.principalSignatureAssetId
    ? getMediaCacheEntry(settings.principalSignatureAssetId)
    : undefined;
  if (sigImgData) {
    const loadedSig = await loadImageAsDataUrl(sigImgData);
    if (loadedSig) {
      doc.addImage(loadedSig, 'JPEG', pageW - margin - 48, sigY - 12, 34, 11);
    }
  }

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.line(margin + 6, sigY, margin + 56, sigY);
  doc.line(pageW / 2 - 25, sigY, pageW / 2 + 25, sigY);
  doc.line(pageW - margin - 56, sigY, pageW - margin - 6, sigY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(data.inChargeName ? `Class In-Charge (${data.inChargeName})` : 'Class In-Charge', margin + 31, sigY + 4.5, { align: 'center' });
  doc.text('Parent / Guardian', pageW / 2, sigY + 4.5, { align: 'center' });
  doc.text(`Principal (${settings.principalName || 'Principal'})`, pageW - margin - 31, sigY + 4.5, { align: 'center' });

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Issued on: ${new Date().toLocaleDateString('en-GB')}`, margin + 2, pageH - margin - 5);
}

export async function downloadSingleResultCardPdf(
  data: ResultCardPdfData,
  settings: SchoolSettings,
  template: ResultTemplate,
  accentHex: string
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await renderSingleResultCardPage(doc, data, settings, template, accentHex);
  const safeReg = data.student.registrationNo.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeExam = data.exam.name.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`ResultCard_${safeReg}_${safeExam}.pdf`);
}

export async function downloadBulkResultCardsPdf(
  cards: ResultCardPdfData[],
  settings: SchoolSettings,
  template: ResultTemplate,
  accentHex: string,
  filename: string
): Promise<void> {
  const capped = cards.slice(0, 60);
  if (capped.length === 0) return;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  for (let i = 0; i < capped.length; i++) {
    if (i > 0) doc.addPage('a4', 'portrait');
    await renderSingleResultCardPage(doc, capped[i], settings, template, accentHex);
  }
  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function exportTableToPdf(params: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number)[][];
  filename: string;
  accentHex?: string;
  orientation?: 'portrait' | 'landscape';
}): void {
  const doc = new jsPDF({
    orientation: params.orientation || 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const [r, g, b] = hexToRgb(params.accentHex || '#047857');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(params.title, 14, 15);
  if (params.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(params.subtitle, 14, 21);
  }
  autoTable(doc, {
    startY: params.subtitle ? 26 : 21,
    head: [params.headers],
    body: params.rows.map((row) => row.map(String)),
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2 },
  });
  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}
