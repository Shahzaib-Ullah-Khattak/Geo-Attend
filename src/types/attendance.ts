export type Language = 'en' | 'ur';

export type UserRole = 'student' | 'teacher' | 'admin';

export type SessionStatus = 'active' | 'discarded' | 'expired' | 'ended';

export type CheckInStatus =
  | 'present'
  | 'manual_present'
  | 'rejected_out_of_range'
  | 'rejected_invalid_qr'
  | 'rejected_duplicate'
  | 'rejected_discarded'
  | 'rejected_wrong_section';

export interface AdminAccount {
  id: string;
  name: string;
  email: string;
  active: boolean;
  createdAt: string;
  deactivatedAt?: string;
}

export interface TeacherAccount {
  id: string;
  name: string;
  email: string;
  username: string;
  department: string;
  accountActivated: boolean;
  createdAt: string;
}

export interface StudentAccount {
  id: string;
  cmsId: string;
  name: string;
  email: string;
  username: string;
  semester: string;
  enrollmentYear: number;
  section: string;
  accountActivated: boolean;
  createdAt: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  createdAt: string;
}

export interface AcademicSemester {
  id: string;
  name: string;
  createdAt: string;
}

export interface AcademicSection {
  id: string;
  name: string;
  createdAt: string;
}

export interface CatalogCourse {
  id: string;
  courseCode: string;
  courseTitle: string;
  department?: string;
}

export interface CourseAssignment {
  id: string;
  teacherId: string;
  teacherName: string;
  department?: string;
  courseCode: string;
  courseTitle: string;
  semester: string;
  section: string;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  studentId?: string;
  studentName: string;
  rollNumber: string; // Stores CMS ID (3-2-4 format: XXX-XX-XXXX)
  studentLat: number | null;
  studentLng: number | null;
  studentAccuracyMeters: number | null;
  distanceMeters: number;
  bearingDeg: number;
  status: CheckInStatus;
  reason: string;
  timestamp: string;
}

export interface AttendanceSession {
  id: string;
  assignmentId: string;
  courseCode: string;
  courseTitle: string;
  semester: string;
  section: string;
  className: string;
  teacherId: string;
  teacherName: string;
  anchorLat: number;
  anchorLng: number;
  anchorAccuracyMeters: number | null;
  radiusMeters: number;
  rotatingQr: boolean;
  rotationSeconds: number;
  createdAt: string;
  expiresAt: string;
  status: SessionStatus;
  discardReason?: string;
  qrToken: string;
  presentCount: number;
  rejectedCount: number;
}

export interface SessionDetailResponse {
  session: AttendanceSession;
  records: AttendanceRecord[];
  sectionStudents?: StudentAccount[];
}

export interface VerifyQrResponse {
  valid: boolean;
  reasonCode:
    | 'ok'
    | 'malformed'
    | 'invalid_signature'
    | 'not_found'
    | 'discarded'
    | 'expired'
    | 'ended'
    | 'stale_rotation'
    | 'invalid_coordinates';
  reason: string;
  session?: AttendanceSession;
}

export interface CheckInResponse {
  accepted: boolean;
  status: CheckInStatus;
  distanceMeters?: number;
  radiusMeters?: number;
  reason: string;
  record?: AttendanceRecord;
  session?: AttendanceSession;
}

export interface AuthStatusResponse {
  hasActiveAdmin: boolean;
  envConfigured: boolean;
  serverMailConfigured?: boolean;
}

export interface CourseAttendanceSummary {
  assignmentId: string;
  courseCode: string;
  courseTitle: string;
  semester: string;
  section: string;
  teacherName: string;
  totalSessions: number;
  totalPresent: number;
  totalRejected: number;
  students: {
    rollNumber: string;
    studentName: string;
    presentSessions: number;
    attendancePercent: number;
  }[];
}

export interface StudentHistoryItem {
  recordId: string;
  sessionId: string;
  courseCode: string;
  courseTitle: string;
  semester: string;
  section: string;
  teacherName: string;
  distanceMeters: number;
  status: CheckInStatus;
  reason: string;
  timestamp: string;
}
