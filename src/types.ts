export type UserRole = 'admin' | 'teacher' | 'parent';
export type ResultTemplate = 'classic' | 'modern' | 'prestige';
export type AttendanceStatus = 'present' | 'absent' | 'leave' | 'late';
export type ExamStatus = 'draft' | 'open' | 'submitted' | 'approved' | 'locked';
export type MarkStatus = 'draft' | 'submitted' | 'approved' | 'locked';
export type StudentStatus = 'active' | 'inactive' | 'graduated' | 'archived' | 'transferred';
export type EmploymentStatus = 'active' | 'inactive' | 'on_leave' | 'resigned';
export type AnnouncementCategory =
  | 'Holiday'
  | 'General'
  | 'Examination'
  | 'Parent Meeting'
  | 'Event'
  | 'Emergency';
export type AnnouncementAudience = 'all' | 'teachers' | 'parents' | 'class';
export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
export type MediaOwnerType = 'student' | 'staff' | 'school_logo' | 'signature' | 'campus_banner';
export type Gender = 'Male' | 'Female' | 'Other';

export interface GradeCriterion {
  grade: string;
  minPercentage: number;
  maxPercentage: number;
  remarks: string;
}

export interface SchoolSettings {
  id?: string;
  schoolName: string;
  address?: string;
  phone?: string;
  email?: string;
  academicSession: string;
  principalName?: string;
  resultTemplate: ResultTemplate;
  primaryColor: string;
  showPosition: boolean;
  passingPercentage: number;
  grades: GradeCriterion[];
  schoolLogoAssetId?: string;
  principalSignatureAssetId?: string;
  campusBannerAssetId?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface MediaAsset {
  id?: string;
  ownerType: MediaOwnerType;
  ownerId: string;
  mimeType: 'image/jpeg' | 'image/jpg' | 'image/png';
  dataUrl: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface ErpUser {
  id: string;
  username: string;
  role: UserRole;
  displayName: string;
  email?: string;
  linkedEntityId?: string;
  linkedStudentIds?: string[];
  passwordHash: string;
  passwordSalt: string;
  mustChangePassword: boolean;
  isActive: boolean;
  firebaseUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PasswordResetRequest {
  id: string;
  username: string;
  role: UserRole;
  contactInfo?: string;
  note?: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
  resolvedAt?: string;
}

export interface ClassRecord {
  id: string;
  name: string;
  code: string;
  order: number;
  inChargeStaffId?: string;
  sections: string[];
  subjects: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SubjectRecord {
  id: string;
  name: string;
  code: string;
  maxMarksDefault: number;
  passingMarksDefault: number;
  weightage?: number;
  isActive: boolean;
  createdAt: string;
}

export interface StaffRecord {
  id: string;
  staffIdCode: string;
  employeeName: string;
  fatherName?: string;
  designation: string;
  qualification?: string;
  mobile?: string;
  email?: string;
  address?: string;
  joiningDate?: string;
  assignedClassIds?: string[];
  assignedSections?: string[];
  assignedSubjects?: string[];
  employmentStatus: EmploymentStatus;
  photoAssetId?: string;
  userAccountId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentRecord {
  id: string;
  registrationNo: string;
  studentName: string;
  fatherName: string;
  classId: string;
  className?: string;
  section: string;
  gender: Gender;
  admissionNo: string;
  dateOfBirth?: string;
  admissionDate?: string;
  bFormNumber?: string;
  parentMobile?: string;
  address?: string;
  photoAssetId?: string;
  status: StudentStatus;
  parentUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentAttendance {
  id: string;
  date: string;
  month: string;
  studentId: string;
  studentName?: string;
  registrationNo?: string;
  classId: string;
  section: string;
  status: AttendanceStatus;
  remarks?: string;
  markedBy?: string;
  isLocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffAttendance {
  id: string;
  date: string;
  month: string;
  staffId: string;
  employeeName?: string;
  staffIdCode?: string;
  status: AttendanceStatus;
  remarks?: string;
  markedBy?: string;
  isLocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Examination {
  id: string;
  name: string;
  type: string;
  examDate?: string;
  session: string;
  classIds: string[];
  sections?: string[];
  subjects: string[];
  maxMarks: number;
  passingMarks: number;
  status: ExamStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MarkRecord {
  id: string;
  examId: string;
  studentId: string;
  studentName?: string;
  registrationNo?: string;
  classId: string;
  section?: string;
  subject: string;
  maxMarks: number;
  passingMarks: number;
  obtainedMarks: number;
  isAbsent: boolean;
  remarks?: string;
  enteredBy?: string;
  status: MarkStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ResultRemark {
  id: string;
  examId: string;
  studentId: string;
  teacherRemarks: string;
  inChargeName?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface DiaryEntry {
  id: string;
  date: string;
  classId: string;
  className?: string;
  section?: string;
  subject: string;
  teacherId?: string;
  teacherName?: string;
  title: string;
  homeworkDetails?: string;
  classworkDetails?: string;
  instructions?: string;
  testAnnouncement?: string;
  submissionDate?: string;
  teacherRemarks?: string;
  attachmentName?: string;
  attachmentData?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  category: AnnouncementCategory;
  body: string;
  audience: AnnouncementAudience;
  targetClassId?: string;
  targetDate?: string;
  isPinned: boolean;
  authorName?: string;
  authorRole?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimetableSlot {
  id: string;
  classId: string;
  className?: string;
  section?: string;
  dayOfWeek: DayOfWeek;
  periodNumber: number;
  startTime?: string;
  endTime?: string;
  subject: string;
  staffId?: string;
  staffName?: string;
  room?: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  action: string;
  module: string;
  severity: 'info' | 'warning' | 'error';
  actorName: string;
  actorRole: string;
  details: string;
  createdAt: string;
}

export type ActiveTab =
  | 'dashboard'
  | 'students'
  | 'classes'
  | 'attendance'
  | 'staff'
  | 'staff_attendance'
  | 'examinations'
  | 'result_cards'
  | 'diary'
  | 'announcements'
  | 'timetable'
  | 'users'
  | 'settings';
