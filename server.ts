import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = 3000;
const GEOFENCE_RADIUS_METERS = 50;
const DEFAULT_ROTATION_SECONDS = 30;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'attendance.json');

if (!DATA_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid data storage path configuration');
}

const SIGNING_SECRET =
  process.env.QR_SIGNING_SECRET && process.env.QR_SIGNING_SECRET.trim().length >= 16
    ? process.env.QR_SIGNING_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const IBA_EMAIL_REGEX = /^[a-z0-9._%+-]+@iba-suk\.edu\.pk$/i;
const CMS_ID_REGEX = /^\d{3}-\d{2}-\d{4}$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,40}$/;

const DEFAULT_DEPARTMENTS: { name: string; code: string }[] = [
  { name: 'Computer Science', code: 'CS' },
  { name: 'Software Engineering', code: 'SE' },
  { name: 'Electrical Engineering', code: 'EE' },
  { name: 'Mathematics', code: 'MT' },
  { name: 'Business Administration', code: 'BBA' },
];

const DEFAULT_SEMESTERS: string[] = [
  'Fall 2025',
  'Spring 2026',
  'Fall 2026',
  'Semester 1',
  'Semester 2',
  'Semester 3',
  'Semester 4',
  'Semester 5',
  'Semester 6',
  'Semester 7',
  'Semester 8',
];

const DEFAULT_SECTIONS: string[] = [
  'Section A',
  'Section B',
  'Section C',
  'Section D',
];

const DEFAULT_COURSES: { courseCode: string; courseTitle: string; department: string }[] = [
  { courseCode: 'CS-101', courseTitle: 'Programming Fundamentals', department: 'Computer Science' },
  { courseCode: 'CS-201', courseTitle: 'Data Structures & Algorithms', department: 'Computer Science' },
  { courseCode: 'SE-202', courseTitle: 'Object Oriented Programming', department: 'Software Engineering' },
  { courseCode: 'CS-301', courseTitle: 'Software Engineering', department: 'Computer Science' },
  { courseCode: 'CS-302', courseTitle: 'Database Management Systems', department: 'Computer Science' },
  { courseCode: 'CS-303', courseTitle: 'Operating Systems', department: 'Computer Science' },
  { courseCode: 'CS-304', courseTitle: 'Computer Networks', department: 'Computer Science' },
  { courseCode: 'CS-401', courseTitle: 'Artificial Intelligence', department: 'Computer Science' },
  { courseCode: 'MT-101', courseTitle: 'Calculus & Analytical Geometry', department: 'Mathematics' },
  { courseCode: 'EE-201', courseTitle: 'Digital Logic Design', department: 'Electrical Engineering' },
];

type SessionStatus = 'active' | 'discarded' | 'expired' | 'ended';

type CheckInStatus =
  | 'present'
  | 'manual_present'
  | 'rejected_out_of_range'
  | 'rejected_invalid_qr'
  | 'rejected_duplicate'
  | 'rejected_discarded'
  | 'rejected_wrong_section';

interface StoredAdmin {
  id: string;
  name: string;
  email: string;
  passkeyHash: string;
  active: boolean;
  createdAt: string;
  deactivatedAt?: string;
}

interface StoredTeacher {
  id: string;
  name: string;
  email: string;
  username: string;
  department: string;
  passwordHash: string;
  accountActivated: boolean;
  createdAt: string;
}

interface StoredStudent {
  id: string;
  cmsId: string;
  name: string;
  email: string;
  username: string;
  semester: string;
  enrollmentYear: number;
  section: string;
  passwordHash: string;
  accountActivated: boolean;
  createdAt: string;
}

interface StoredDepartment {
  id: string;
  name: string;
  code: string;
  createdAt: string;
}

interface StoredTermItem {
  id: string;
  name: string;
  createdAt: string;
}

interface StoredCatalogCourse {
  id: string;
  courseCode: string;
  courseTitle: string;
  department?: string;
}

interface StoredAssignment {
  id: string;
  teacherId: string;
  department?: string;
  courseCode: string;
  courseTitle: string;
  semester: string;
  section: string;
  createdAt: string;
}

interface StoredRecord {
  id: string;
  sessionId: string;
  studentId?: string;
  studentName: string;
  rollNumber: string;
  studentLat: number | null;
  studentLng: number | null;
  studentAccuracyMeters: number | null;
  distanceMeters: number;
  bearingDeg: number;
  status: CheckInStatus;
  reason: string;
  timestamp: string;
}

interface StoredSession {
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
  nonce: string;
  qrToken: string;
}

interface StoreData {
  admins: StoredAdmin[];
  departments: StoredDepartment[];
  semesters: StoredTermItem[];
  sections: StoredTermItem[];
  teachers: StoredTeacher[];
  students: StoredStudent[];
  courseCatalog: StoredCatalogCourse[];
  assignments: StoredAssignment[];
  sessions: StoredSession[];
  records: StoredRecord[];
}

interface QrPayload {
  v: 1;
  sid: string;
  nonce: string;
  lat: number;
  lng: number;
  rad: number;
  iat: number;
  exp: number;
  rot?: number;
  slot?: number;
}

interface AuthClaims {
  role: 'admin' | 'teacher' | 'student';
  adminId?: string;
  teacherId?: string;
  studentId?: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  auth?: AuthClaims;
}

function deriveDepartmentCode(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 8);
  }
  return name.trim().slice(0, 4).toUpperCase();
}

function buildDefaultDepartments(): StoredDepartment[] {
  const now = new Date().toISOString();
  return DEFAULT_DEPARTMENTS.map((d, idx) => ({
    id: `dept_seed_${idx + 1}`,
    name: d.name,
    code: d.code,
    createdAt: now,
  }));
}

function buildDefaultSemesters(): StoredTermItem[] {
  const now = new Date().toISOString();
  return DEFAULT_SEMESTERS.map((name, idx) => ({
    id: `sem_seed_${idx + 1}`,
    name,
    createdAt: now,
  }));
}

function buildDefaultSections(): StoredTermItem[] {
  const now = new Date().toISOString();
  return DEFAULT_SECTIONS.map((name, idx) => ({
    id: `sec_seed_${idx + 1}`,
    name,
    createdAt: now,
  }));
}

function buildDefaultCourses(): StoredCatalogCourse[] {
  return DEFAULT_COURSES.map((c, idx) => ({
    id: `crs_seed_${idx + 1}`,
    courseCode: c.courseCode,
    courseTitle: c.courseTitle,
    department: c.department,
  }));
}

function ensureStoreFile(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial: StoreData = {
      admins: [],
      departments: buildDefaultDepartments(),
      semesters: buildDefaultSemesters(),
      sections: buildDefaultSections(),
      teachers: [],
      students: [],
      courseCatalog: buildDefaultCourses(),
      assignments: [],
      sessions: [],
      records: [],
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const catalog =
      Array.isArray(parsed.courseCatalog) && parsed.courseCatalog.length > 0
        ? parsed.courseCatalog.map((c) => {
            const matchedDefault = DEFAULT_COURSES.find(
              (dc) => dc.courseCode.toLowerCase() === String(c.courseCode || '').toLowerCase()
            );
            return {
              id: String(c.id || ''),
              courseCode: String(c.courseCode || ''),
              courseTitle: String(c.courseTitle || ''),
              department:
                typeof c.department === 'string' && c.department.trim()
                  ? c.department.trim()
                  : matchedDefault?.department || '',
            };
          })
        : buildDefaultCourses();
    const admins: StoredAdmin[] = Array.isArray(parsed.admins)
      ? parsed.admins.map((a) => ({
          id: String(a.id || ''),
          name: String(a.name || ''),
          email: String(a.email || ''),
          passkeyHash: String(a.passkeyHash || ''),
          active: typeof a.active === 'boolean' ? a.active : true,
          createdAt: String(a.createdAt || new Date().toISOString()),
          deactivatedAt: a.deactivatedAt,
        }))
      : [];
    const teachers: StoredTeacher[] = Array.isArray(parsed.teachers)
      ? parsed.teachers.map((t) => ({
          id: String(t.id || ''),
          name: String(t.name || ''),
          email: String(t.email || ''),
          username: String(t.username || ''),
          department: String(t.department || ''),
          passwordHash: String(t.passwordHash || ''),
          accountActivated:
            typeof t.accountActivated === 'boolean'
              ? t.accountActivated
              : Boolean(t.passwordHash),
          createdAt: String(t.createdAt || new Date().toISOString()),
        }))
      : [];
    const departments: StoredDepartment[] =
      Array.isArray(parsed.departments) && parsed.departments.length > 0
        ? parsed.departments.map((d) => ({
            id: String(d.id || ''),
            name: String(d.name || '').trim(),
            code: String(d.code || deriveDepartmentCode(String(d.name || ''))).trim().toUpperCase(),
            createdAt: String(d.createdAt || new Date().toISOString()),
          }))
        : buildDefaultDepartments();

    for (const tch of teachers) {
      const deptName = tch.department.trim();
      if (
        deptName &&
        !departments.some((d) => d.name.toLowerCase() === deptName.toLowerCase())
      ) {
        departments.push({
          id: `dept_${crypto.randomBytes(5).toString('hex')}`,
          name: deptName,
          code: deriveDepartmentCode(deptName),
          createdAt: new Date().toISOString(),
        });
      }
    }

    const students: StoredStudent[] = Array.isArray(parsed.students)
      ? parsed.students.map((s) => ({
          id: String(s.id || ''),
          cmsId: String(s.cmsId || ''),
          name: String(s.name || ''),
          email: String(s.email || ''),
          username: String(s.username || ''),
          semester: String(s.semester || ''),
          enrollmentYear: Number(s.enrollmentYear || 2024),
          section: String(s.section || ''),
          passwordHash: String(s.passwordHash || ''),
          accountActivated:
            typeof s.accountActivated === 'boolean'
              ? s.accountActivated
              : Boolean(s.passwordHash),
          createdAt: String(s.createdAt || new Date().toISOString()),
        }))
      : [];

    const semesters: StoredTermItem[] =
      Array.isArray(parsed.semesters) && parsed.semesters.length > 0
        ? parsed.semesters.map((s) => ({
            id: String(s.id || ''),
            name: String(s.name || '').trim(),
            createdAt: String(s.createdAt || new Date().toISOString()),
          }))
        : buildDefaultSemesters();

    const sections: StoredTermItem[] =
      Array.isArray(parsed.sections) && parsed.sections.length > 0
        ? parsed.sections.map((s) => ({
            id: String(s.id || ''),
            name: String(s.name || '').trim(),
            createdAt: String(s.createdAt || new Date().toISOString()),
          }))
        : buildDefaultSections();

    const rawAssignments = Array.isArray(parsed.assignments) ? parsed.assignments : [];

    for (const st of students) {
      const semName = st.semester.trim();
      if (semName && !semesters.some((s) => s.name.toLowerCase() === semName.toLowerCase())) {
        semesters.push({
          id: `sem_${crypto.randomBytes(5).toString('hex')}`,
          name: semName,
          createdAt: new Date().toISOString(),
        });
      }
      const secName = st.section.trim();
      if (secName && !sections.some((s) => s.name.toLowerCase() === secName.toLowerCase())) {
        sections.push({
          id: `sec_${crypto.randomBytes(5).toString('hex')}`,
          name: secName,
          createdAt: new Date().toISOString(),
        });
      }
    }

    for (const asg of rawAssignments) {
      const semName = String(asg.semester || '').trim();
      if (semName && !semesters.some((s) => s.name.toLowerCase() === semName.toLowerCase())) {
        semesters.push({
          id: `sem_${crypto.randomBytes(5).toString('hex')}`,
          name: semName,
          createdAt: new Date().toISOString(),
        });
      }
      const secName = String(asg.section || '').trim();
      if (secName && !sections.some((s) => s.name.toLowerCase() === secName.toLowerCase())) {
        sections.push({
          id: `sec_${crypto.randomBytes(5).toString('hex')}`,
          name: secName,
          createdAt: new Date().toISOString(),
        });
      }
    }

    return {
      admins,
      departments,
      semesters,
      sections,
      teachers,
      students,
      courseCatalog: catalog,
      assignments: rawAssignments,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      records: Array.isArray(parsed.records) ? parsed.records : [],
    };
  } catch {
    return {
      admins: [],
      departments: buildDefaultDepartments(),
      semesters: buildDefaultSemesters(),
      sections: buildDefaultSections(),
      teachers: [],
      students: [],
      courseCatalog: buildDefaultCourses(),
      assignments: [],
      sessions: [],
      records: [],
    };
  }
}

let store: StoreData = ensureStoreFile();

interface OtpChallenge {
  id: string;
  purpose:
    | 'admin_claim'
    | 'account_activate'
    | 'admin_create_admin'
    | 'admin_create_teacher'
    | 'admin_create_student';
  email: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
  adminActorKey?: string;
  payload:
    | {
        purpose: 'admin_claim';
        name: string;
        email: string;
        passkeyHash: string;
      }
    | {
        purpose: 'account_activate';
        role: 'teacher' | 'student';
        targetId: string;
        email: string;
        username: string;
        passwordHash: string;
      }
    | {
        purpose: 'admin_create_admin';
        name: string;
        email: string;
        passkeyHash: string;
      }
    | {
        purpose: 'admin_create_teacher';
        name: string;
        email: string;
        department: string;
      }
    | {
        purpose: 'admin_create_student';
        cmsId: string;
        name: string;
        email: string;
        semester: string;
        enrollmentYear: number;
        section: string;
      };
}

const otpChallenges = new Map<string, OtpChallenge>();
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function cleanupExpiredOtps(): void {
  const now = Date.now();
  for (const [key, ch] of otpChallenges.entries()) {
    if (now > ch.expiresAt) {
      otpChallenges.delete(key);
    }
  }
}

function getMailConfig() {
  const smtpUser = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim();
  const rawSmtpPass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim() || (smtpUser ? 'smtp.gmail.com' : '');
  const smtpPass =
    smtpHost.toLowerCase() === 'smtp.gmail.com' || process.env.GMAIL_APP_PASSWORD
      ? rawSmtpPass.replace(/\s+/g, '')
      : rawSmtpPass;
  const smtpPort = Number((process.env.SMTP_PORT || '').trim() || 465);
  const smtpFrom = (process.env.OTP_FROM_EMAIL || '').trim() || smtpUser;

  const hasSmtp =
    smtpHost.length > 0 &&
    smtpUser.length > 0 &&
    smtpPass.length > 0 &&
    !smtpUser.startsWith('MY_') &&
    !smtpPass.startsWith('MY_');

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const resendFrom =
    (process.env.OTP_FROM_EMAIL || '').trim() || 'GeoAttend <onboarding@resend.dev>';
  const hasResend = resendKey.length > 0 && !resendKey.startsWith('MY_');

  return {
    hasSmtp,
    smtpHost,
    smtpPort: Number.isFinite(smtpPort) && smtpPort > 0 ? smtpPort : 465,
    smtpUser,
    smtpPass,
    smtpFrom,
    hasResend,
    resendKey,
    resendFrom,
  };
}

async function dispatchOtpEmail(
  email: string,
  otp: string,
  purposeLabel: string
): Promise<
  | { ok: true; deliveredVia: 'email' }
  | { ok: false; status: number; error: string }
> {
  const mail = getMailConfig();
  const subject = `GeoAttend Verification OTP: ${otp}`;
  const bodyText = `Your GeoAttend verification code for ${purposeLabel} is: ${otp}\n\nThis code expires in 10 minutes. Do not share it with anyone.`;

  if (mail.hasSmtp) {
    try {
      const transporter = nodemailer.createTransport({
        host: mail.smtpHost,
        port: mail.smtpPort,
        secure: mail.smtpPort === 465,
        auth: {
          user: mail.smtpUser,
          pass: mail.smtpPass,
        },
      });
      await transporter.sendMail({
        from: mail.smtpFrom,
        to: email,
        subject,
        text: bodyText,
      });
      return { ok: true, deliveredVia: 'email' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery failed.';
      return {
        ok: false,
        status: 422,
        error: `Could not send verification email via SMTP (${msg}). Please check your email and SMTP configuration.`,
      };
    }
  }

  if (mail.hasResend) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mail.resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: mail.resendFrom,
          to: [email],
          subject,
          text: bodyText,
        }),
      });
      if (resp.ok) {
        return { ok: true, deliveredVia: 'email' };
      }
      const errBody = (await resp.json().catch(() => null)) as { message?: string } | null;
      const rawMsg = errBody?.message || '';
      const isInvalidKey =
        resp.status === 401 ||
        resp.status === 403 ||
        rawMsg.toLowerCase().includes('api key');
      return {
        ok: false,
        status: 422,
        error: isInvalidKey
          ? 'Configured email service key is invalid. Add GMAIL_USER and GMAIL_APP_PASSWORD in server Secrets (and reload) to send OTP emails via Gmail.'
          : `Email service rejected sending the OTP${rawMsg ? `: ${rawMsg}` : ''}.`,
      };
    } catch {
      return {
        ok: false,
        status: 422,
        error: 'Failed to reach email delivery service.',
      };
    }
  }

  return {
    ok: false,
    status: 422,
    error:
      'Email sender is not configured on the server. Add GMAIL_USER + GMAIL_APP_PASSWORD (or SMTP_HOST/SMTP_USER/SMTP_PASS, or RESEND_API_KEY) in server Secrets to send real OTP emails.',
  };
}

function persistStore(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = path.resolve(DATA_DIR, `attendance.${process.pid}.tmp`);
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temporary file path');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(keyHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyEnvPasscode(input: string, envValue: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(envValue).digest();
  return crypto.timingSafeEqual(a, b);
}

function signAuthToken(claims: AuthClaims): string {
  const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`AUTH.${encoded}`)
    .digest('base64url');
  return `GAA.${encoded}.${sig}`;
}

function verifyAuthToken(token: string): AuthClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'GAA' || !parts[1] || !parts[2]) return null;
  const [, encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`AUTH.${encoded}`)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const claims = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthClaims;
    if (
      !claims ||
      (claims.role !== 'admin' && claims.role !== 'teacher' && claims.role !== 'student')
    ) {
      return null;
    }
    if (typeof claims.exp !== 'number' || Date.now() > claims.exp) return null;
    return claims;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const claims = verifyAuthToken(extractBearerToken(req));
  if (!claims || claims.role !== 'admin') {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }
  if (claims.adminId) {
    const admin = store.admins.find((a) => a.id === claims.adminId);
    if (!admin || !admin.active) {
      res.status(401).json({ error: 'This administrator account is inactive or retired.' });
      return;
    }
  }
  req.auth = claims;
  next();
}

function requireTeacher(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const claims = verifyAuthToken(extractBearerToken(req));
  if (!claims || claims.role !== 'teacher' || !claims.teacherId) {
    res.status(401).json({ error: 'Teacher sign-in required.' });
    return;
  }
  const teacher = store.teachers.find((t) => t.id === claims.teacherId);
  if (!teacher || !teacher.accountActivated) {
    res.status(401).json({ error: 'Teacher account not found or not activated.' });
    return;
  }
  req.auth = claims;
  next();
}

function requireStudent(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const claims = verifyAuthToken(extractBearerToken(req));
  if (!claims || claims.role !== 'student' || !claims.studentId) {
    res.status(401).json({ error: 'Student sign-in required.' });
    return;
  }
  const student = store.students.find((s) => s.id === claims.studentId);
  if (!student || !student.accountActivated) {
    res.status(401).json({ error: 'Student account not found or not activated.' });
    return;
  }
  req.auth = claims;
  next();
}

function requireAdminOrTeacher(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const claims = verifyAuthToken(extractBearerToken(req));
  if (!claims || (claims.role !== 'admin' && claims.role !== 'teacher')) {
    res.status(401).json({ error: 'Admin or Teacher authentication required.' });
    return;
  }
  if (claims.role === 'admin' && claims.adminId) {
    const admin = store.admins.find((a) => a.id === claims.adminId);
    if (!admin || !admin.active) {
      res.status(401).json({ error: 'This administrator account is inactive or retired.' });
      return;
    }
  }
  if (claims.role === 'teacher') {
    const teacher = store.teachers.find((t) => t.id === claims.teacherId);
    if (!teacher || !teacher.accountActivated) {
      res.status(401).json({ error: 'Teacher account no longer exists.' });
      return;
    }
  }
  req.auth = claims;
  next();
}

function isValidCoordinate(lat: unknown, lng: unknown): lat is number {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

function isIbaEmail(email: string): boolean {
  return IBA_EMAIL_REGEX.test(email.trim());
}

function isValidCmsId(cmsId: string): boolean {
  return CMS_ID_REGEX.test(cmsId.trim());
}

function isEmailTakenAnywhere(emailLower: string): boolean {
  if (!emailLower) return false;
  return (
    store.admins.some((a) => (a.email || '').toLowerCase() === emailLower) ||
    store.teachers.some((t) => (t.email || '').toLowerCase() === emailLower) ||
    store.students.some((s) => (s.email || '').toLowerCase() === emailLower)
  );
}

function isUsernameTakenAnywhere(usernameLower: string): boolean {
  if (!usernameLower) return false;
  return (
    store.teachers.some((t) => (t.username || '').toLowerCase() === usernameLower) ||
    store.students.some((s) => (s.username || '').toLowerCase() === usernameLower)
  );
}

function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function computeBearingDegrees(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = Math.atan2(y, x);
  return Math.round(((toDeg(theta) + 360) % 360) * 10) / 10;
}

function signQrPayload(payload: QrPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `GA1.${encoded}.${sig}`;
}

function buildRotatingTokenForSession(session: StoredSession): string {
  const rotSec = session.rotationSeconds || DEFAULT_ROTATION_SECONDS;
  const slot = Math.floor(Date.now() / (rotSec * 1000));
  return signQrPayload({
    v: 1,
    sid: session.id,
    nonce: session.nonce,
    lat: session.anchorLat,
    lng: session.anchorLng,
    rad: session.radiusMeters,
    iat: Date.parse(session.createdAt),
    exp: Date.parse(session.expiresAt),
    rot: rotSec,
    slot,
  });
}

function refreshSessionStatus(session: StoredSession): boolean {
  if (session.status === 'active' && Date.now() > Date.parse(session.expiresAt)) {
    session.status = 'expired';
    return true;
  }
  return false;
}

function parseAndVerifyQrToken(rawToken: unknown): {
  ok: boolean;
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
  session?: StoredSession;
} {
  if (typeof rawToken !== 'string') {
    return { ok: false, reasonCode: 'malformed', reason: 'QR token is missing or malformed.' };
  }

  let token = rawToken.trim();
  if (token.startsWith('http://') || token.startsWith('https://')) {
    try {
      const parsedUrl = new URL(token);
      const fromQuery = parsedUrl.searchParams.get('token') || parsedUrl.searchParams.get('qr');
      if (fromQuery) {
        token = fromQuery.trim();
      }
    } catch {
      return { ok: false, reasonCode: 'malformed', reason: 'QR URL could not be parsed.' };
    }
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'GA1' || !parts[1] || !parts[2]) {
    return {
      ok: false,
      reasonCode: 'malformed',
      reason: 'Unrecognized or corrupted QR token format. Discarded.',
    };
  }

  const [, encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      reasonCode: 'invalid_signature',
      reason: 'QR signature verification failed (tampered or forged QR). Discarded.',
    };
  }

  let payload: QrPayload;
  try {
    const decoded = Buffer.from(encoded, 'base64url').toString('utf8');
    payload = JSON.parse(decoded) as QrPayload;
  } catch {
    return { ok: false, reasonCode: 'malformed', reason: 'QR payload is unreadable. Discarded.' };
  }

  if (
    !payload ||
    payload.v !== 1 ||
    typeof payload.sid !== 'string' ||
    typeof payload.nonce !== 'string' ||
    !isValidCoordinate(payload.lat, payload.lng)
  ) {
    return {
      ok: false,
      reasonCode: 'invalid_coordinates',
      reason: 'QR payload contains invalid GPS anchor coordinates. Discarded.',
    };
  }

  const session = store.sessions.find((s) => s.id === payload.sid);
  if (!session || session.nonce !== payload.nonce) {
    return {
      ok: false,
      reasonCode: 'not_found',
      reason: 'QR session does not exist or is no longer recognized. Discarded.',
    };
  }

  refreshSessionStatus(session);

  if (session.status === 'discarded') {
    return {
      ok: false,
      reasonCode: 'discarded',
      reason: session.discardReason
        ? `This QR code was discarded by the teacher: ${session.discardReason}`
        : 'This QR code was discarded by the teacher and cannot be used.',
      session,
    };
  }

  if (session.status === 'ended') {
    return {
      ok: false,
      reasonCode: 'ended',
      reason: 'This attendance session was closed by the teacher.',
      session,
    };
  }

  if (session.status === 'expired' || Date.now() > payload.exp) {
    return {
      ok: false,
      reasonCode: 'expired',
      reason: 'This QR code has expired. Ask your teacher for a fresh QR code.',
      session,
    };
  }

  if (session.rotatingQr) {
    const rotSec = session.rotationSeconds || DEFAULT_ROTATION_SECONDS;
    const currentSlot = Math.floor(Date.now() / (rotSec * 1000));
    if (
      typeof payload.slot !== 'number' ||
      payload.slot < currentSlot - 1 ||
      payload.slot > currentSlot + 1
    ) {
      return {
        ok: false,
        reasonCode: 'stale_rotation',
        reason:
          'Anti-Proxy Rotating QR frame expired. Scan the live QR currently shown on the classroom screen.',
        session,
      };
    }
  }

  return { ok: true, reasonCode: 'ok', reason: 'Valid active classroom QR code.', session };
}

function toPublicAdmin(a: StoredAdmin) {
  return {
    id: a.id,
    name: a.name,
    email: a.email,
    active: a.active,
    createdAt: a.createdAt,
    deactivatedAt: a.deactivatedAt,
  };
}

function toPublicTeacher(t: StoredTeacher) {
  return {
    id: t.id,
    name: t.name,
    email: t.email,
    username: t.username,
    department: t.department,
    accountActivated: Boolean(t.accountActivated),
    createdAt: t.createdAt,
  };
}

function toPublicStudent(s: StoredStudent) {
  return {
    id: s.id,
    cmsId: s.cmsId,
    name: s.name,
    email: s.email,
    username: s.username,
    semester: s.semester,
    enrollmentYear: s.enrollmentYear,
    section: s.section,
    accountActivated: Boolean(s.accountActivated),
    createdAt: s.createdAt,
  };
}

function toPublicAssignment(a: StoredAssignment) {
  const teacher = store.teachers.find((t) => t.id === a.teacherId);
  return {
    id: a.id,
    teacherId: a.teacherId,
    teacherName: teacher ? teacher.name : 'Unassigned',
    department: a.department || teacher?.department || '',
    courseCode: a.courseCode,
    courseTitle: a.courseTitle,
    semester: a.semester,
    section: a.section,
    createdAt: a.createdAt,
  };
}

function toPublicSession(session: StoredSession) {
  refreshSessionStatus(session);
  const sessionRecords = store.records.filter((r) => r.sessionId === session.id);
  const presentCount = sessionRecords.filter(
    (r) => r.status === 'present' || r.status === 'manual_present'
  ).length;
  const rejectedCount = sessionRecords.filter(
    (r) => r.status !== 'present' && r.status !== 'manual_present'
  ).length;

  const liveQrToken =
    session.rotatingQr && session.status === 'active'
      ? buildRotatingTokenForSession(session)
      : session.qrToken;

  return {
    id: session.id,
    assignmentId: session.assignmentId || '',
    courseCode: session.courseCode || '',
    courseTitle: session.courseTitle || session.className,
    semester: session.semester || '',
    section: session.section || '',
    className: session.className,
    teacherId: session.teacherId || '',
    teacherName: session.teacherName,
    anchorLat: session.anchorLat,
    anchorLng: session.anchorLng,
    anchorAccuracyMeters: session.anchorAccuracyMeters,
    radiusMeters: session.radiusMeters,
    rotatingQr: Boolean(session.rotatingQr),
    rotationSeconds: session.rotationSeconds || DEFAULT_ROTATION_SECONDS,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    status: session.status,
    discardReason: session.discardReason,
    qrToken: liveQrToken,
    presentCount,
    rejectedCount,
  };
}

function buildAnalytics(teacherIdFilter?: string) {
  const relevantAssignments = teacherIdFilter
    ? store.assignments.filter((a) => a.teacherId === teacherIdFilter)
    : store.assignments;

  return relevantAssignments.map((assignment) => {
    const teacher = store.teachers.find((t) => t.id === assignment.teacherId);
    const matchingSessions = store.sessions.filter(
      (s) => s.assignmentId === assignment.id && s.status !== 'discarded'
    );
    const sessionIds = new Set(matchingSessions.map((s) => s.id));
    const records = store.records.filter((r) => sessionIds.has(r.sessionId));

    const presentRecords = records.filter(
      (r) => r.status === 'present' || r.status === 'manual_present'
    );
    const rejectedRecords = records.filter(
      (r) => r.status !== 'present' && r.status !== 'manual_present'
    );

    const byRoll = new Map<
      string,
      { rollNumber: string; studentName: string; sessionIds: Set<string> }
    >();

    const sectionStudents = store.students.filter(
      (st) =>
        st.semester.trim().toLowerCase() === assignment.semester.trim().toLowerCase() &&
        st.section.trim().toLowerCase() === assignment.section.trim().toLowerCase()
    );
    for (const st of sectionStudents) {
      byRoll.set(st.cmsId.trim().toLowerCase(), {
        rollNumber: st.cmsId,
        studentName: st.name,
        sessionIds: new Set(),
      });
    }

    for (const r of presentRecords) {
      const key = r.rollNumber.trim().toLowerCase();
      if (!byRoll.has(key)) {
        byRoll.set(key, {
          rollNumber: r.rollNumber,
          studentName: r.studentName,
          sessionIds: new Set(),
        });
      }
      byRoll.get(key)!.sessionIds.add(r.sessionId);
    }

    const totalSessions = matchingSessions.length;
    const students = Array.from(byRoll.values())
      .map((entry) => ({
        rollNumber: entry.rollNumber,
        studentName: entry.studentName,
        presentSessions: entry.sessionIds.size,
        attendancePercent:
          totalSessions > 0
            ? Math.round((entry.sessionIds.size / totalSessions) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));

    return {
      assignmentId: assignment.id,
      courseCode: assignment.courseCode,
      courseTitle: assignment.courseTitle,
      semester: assignment.semester,
      section: assignment.section,
      teacherName: teacher ? teacher.name : 'Unassigned',
      totalSessions,
      totalPresent: presentRecords.length,
      totalRejected: rejectedRecords.length,
      students,
    };
  });
}

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const needsPrefix = /^[=+\-@\t\r]/.test(raw);
  const safe = needsPrefix ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, radiusMeters: GEOFENCE_RADIUS_METERS });
  });

  // --- Auth Status & Initial First Admin Setup ---
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    const envConfigured = envPass.length > 0;
    const mail = getMailConfig();
    const serverMailConfigured = mail.hasSmtp || mail.hasResend;
    const hasActiveAdmin = store.admins.some((a) => a.active);
    res.json({ hasActiveAdmin, envConfigured, serverMailConfigured });
  });

  app.post('/api/auth/admin/claim/request-otp', async (req: Request, res: Response) => {
    cleanupExpiredOtps();
    if (store.admins.some((a) => a.active)) {
      res.status(409).json({
        error: 'An active Admin already exists. Sign in via the Login Portal.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const passkey = typeof body.passkey === 'string' ? body.passkey.trim() : '';

    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Admin name must be 2–80 characters.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({
        error: 'Please enter a valid email address.',
      });
      return;
    }
    if (passkey.length < 6 || passkey.length > 100) {
      res.status(400).json({ error: 'Admin passkey must be 6–100 characters.' });
      return;
    }
    if (store.admins.some((a) => (a.email || '').toLowerCase() === email)) {
      res.status(409).json({ error: 'This admin email is already registered.' });
      return;
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const delivery = await dispatchOtpEmail(email, otp, 'First Admin Registration');
    if (!delivery.ok) {
      res.status(delivery.status).json({ error: delivery.error });
      return;
    }

    const challengeId = `otp_${crypto.randomBytes(10).toString('hex')}`;
    otpChallenges.set(challengeId, {
      id: challengeId,
      purpose: 'admin_claim',
      email,
      otpHash: hashPassword(otp),
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
      payload: {
        purpose: 'admin_claim',
        name,
        email,
        passkeyHash: hashPassword(passkey),
      },
    });

    res.json({
      challengeId,
      email,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      deliveredVia: delivery.deliveredVia,
    });
  });

  app.post('/api/auth/admin/claim/verify-otp', (req: Request, res: Response) => {
    cleanupExpiredOtps();
    const body = req.body as Record<string, unknown>;
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';

    if (!challengeId || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Please enter the valid 6-digit OTP code.' });
      return;
    }

    const challenge = otpChallenges.get(challengeId);
    if (!challenge || challenge.purpose !== 'admin_claim' || challenge.payload.purpose !== 'admin_claim') {
      res.status(404).json({ error: 'OTP session expired or not found. Request a new OTP.' });
      return;
    }
    if (Date.now() > challenge.expiresAt) {
      otpChallenges.delete(challengeId);
      res.status(401).json({ error: 'OTP has expired. Please request a new OTP.' });
      return;
    }

    if (!verifyPassword(otp, challenge.otpHash)) {
      challenge.attempts += 1;
      const remaining = OTP_MAX_ATTEMPTS - challenge.attempts;
      if (remaining <= 0) {
        otpChallenges.delete(challengeId);
        res.status(429).json({
          error: 'Too many wrong OTP attempts. Please request a fresh OTP.',
        });
        return;
      }
      res.status(401).json({
        error: `Incorrect OTP code. ${remaining} attempt(s) remaining.`,
      });
      return;
    }

    if (store.admins.some((a) => a.active)) {
      otpChallenges.delete(challengeId);
      res.status(409).json({
        error: 'An active Admin already exists. Sign in via the Login Portal.',
      });
      return;
    }
    if (store.admins.some((a) => (a.email || '').toLowerCase() === challenge.payload.email)) {
      otpChallenges.delete(challengeId);
      res.status(409).json({ error: 'This admin email is already registered.' });
      return;
    }

    const admin: StoredAdmin = {
      id: `adm_${crypto.randomBytes(6).toString('hex')}`,
      name: challenge.payload.name,
      email: challenge.payload.email,
      passkeyHash: challenge.payload.passkeyHash,
      active: true,
      createdAt: new Date().toISOString(),
    };

    otpChallenges.delete(challengeId);
    store.admins.push(admin);
    persistStore();

    const token = signAuthToken({
      role: 'admin',
      adminId: admin.id,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });

    res.status(201).json({
      role: 'admin',
      token,
      account: toPublicAdmin(admin),
      admin: toPublicAdmin(admin),
    });
  });

  // --- Unified Login Endpoint (Auto-detects Admin / Teacher / Student) ---
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const identifier =
      typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Email / Username / CMS ID and password are required.' });
      return;
    }

    // 1. Check Active Admins (by email, or env ADMIN_PASSCODE)
    const matchedAdmin = store.admins.find((a) => (a.email || '').toLowerCase() === identifier);
    if (matchedAdmin) {
      if (!matchedAdmin.active) {
        res.status(401).json({
          error: 'This administrator account has been deactivated (retired).',
        });
        return;
      }
      if (verifyPassword(password, matchedAdmin.passkeyHash)) {
        const token = signAuthToken({
          role: 'admin',
          adminId: matchedAdmin.id,
          exp: Date.now() + 12 * 60 * 60 * 1000,
        });
        res.json({ role: 'admin', token, account: toPublicAdmin(matchedAdmin) });
        return;
      }
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPass && identifier === 'admin' && verifyEnvPasscode(password, envPass)) {
      const token = signAuthToken({
        role: 'admin',
        exp: Date.now() + 12 * 60 * 60 * 1000,
      });
      res.json({
        role: 'admin',
        token,
        account: {
          id: 'env_admin',
          name: 'System Administrator',
          email: 'admin@iba-suk.edu.pk',
          active: true,
          createdAt: new Date().toISOString(),
        },
      });
      return;
    }

    // 2. Check Teachers (by email or username)
    const matchedTeacher = store.teachers.find(
      (t) =>
        (t.email && t.email.toLowerCase() === identifier) ||
        (t.username && t.username.toLowerCase() === identifier)
    );
    if (matchedTeacher) {
      if (!matchedTeacher.accountActivated) {
        res.status(422).json({
          error:
            'Your teacher email is pre-registered by Admin. Click "Create Account" first to verify OTP and set your password.',
        });
        return;
      }
      if (verifyPassword(password, matchedTeacher.passwordHash)) {
        const token = signAuthToken({
          role: 'teacher',
          teacherId: matchedTeacher.id,
          exp: Date.now() + 12 * 60 * 60 * 1000,
        });
        res.json({ role: 'teacher', token, account: toPublicTeacher(matchedTeacher) });
        return;
      }
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    // 3. Check Students (by email, username, or CMS ID)
    const matchedStudent = store.students.find(
      (s) =>
        (s.email && s.email.toLowerCase() === identifier) ||
        (s.cmsId && s.cmsId.toLowerCase() === identifier) ||
        (s.username && s.username.toLowerCase() === identifier)
    );
    if (matchedStudent) {
      if (!matchedStudent.accountActivated) {
        res.status(422).json({
          error:
            'Your student email is pre-registered by Admin. Click "Create Account" first to verify OTP using your @iba-suk.edu.pk email and CMS ID.',
        });
        return;
      }
      if (verifyPassword(password, matchedStudent.passwordHash)) {
        const token = signAuthToken({
          role: 'student',
          studentId: matchedStudent.id,
          exp: Date.now() + 12 * 60 * 60 * 1000,
        });
        res.json({ role: 'student', token, account: toPublicStudent(matchedStudent) });
        return;
      }
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    res.status(401).json({ error: 'No matching account found or invalid credentials.' });
  });

  // --- Self-Service Account Creation with Mandatory OTP Verification ---
  app.post('/api/auth/activate/request-otp', async (req: Request, res: Response) => {
    cleanupExpiredOtps();
    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const cmsId = typeof body.cmsId === 'string' ? body.cmsId.trim() : '';
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!isIbaEmail(email)) {
      res.status(400).json({
        error: 'Official email must end with @iba-suk.edu.pk.',
      });
      return;
    }
    if (!USERNAME_REGEX.test(username)) {
      res.status(400).json({
        error: 'Username must be 3–40 characters using letters, numbers, dot, underscore, or dash.',
      });
      return;
    }
    if (password.length < 4 || password.length > 80) {
      res.status(400).json({ error: 'Password must be 4–80 characters.' });
      return;
    }
    if (isUsernameTakenAnywhere(username)) {
      res.status(409).json({ error: `Username "${username}" is already taken.` });
      return;
    }

    const teacher = store.teachers.find((t) => (t.email || '').toLowerCase() === email);
    if (teacher) {
      if (teacher.accountActivated) {
        res.status(409).json({
          error: 'This teacher account is already activated. Please sign in.',
        });
        return;
      }
      const otp = String(crypto.randomInt(100000, 1000000));
      const delivery = await dispatchOtpEmail(email, otp, 'Teacher Account Activation');
      if (!delivery.ok) {
        res.status(delivery.status).json({ error: delivery.error });
        return;
      }
      const challengeId = `otp_${crypto.randomBytes(10).toString('hex')}`;
      otpChallenges.set(challengeId, {
        id: challengeId,
        purpose: 'account_activate',
        email,
        otpHash: hashPassword(otp),
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
        payload: {
          purpose: 'account_activate',
          role: 'teacher',
          targetId: teacher.id,
          email,
          username,
          passwordHash: hashPassword(password),
        },
      });
      res.json({
        challengeId,
        email,
        role: 'teacher',
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        deliveredVia: delivery.deliveredVia,
      });
      return;
    }

    const student = store.students.find((s) => (s.email || '').toLowerCase() === email);
    if (student) {
      if (student.accountActivated) {
        res.status(409).json({
          error: 'This student account is already activated. Please sign in.',
        });
        return;
      }
      if (!isValidCmsId(cmsId)) {
        res.status(400).json({
          error: 'Students must enter a valid CMS ID in 3-2-4 format (e.g. 023-24-0324).',
        });
        return;
      }
      if ((student.cmsId || '').toLowerCase() !== cmsId.toLowerCase()) {
        res.status(422).json({
          error: 'CMS ID does not match the Admin registration record for this email.',
        });
        return;
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const delivery = await dispatchOtpEmail(email, otp, 'Student Account Activation');
      if (!delivery.ok) {
        res.status(delivery.status).json({ error: delivery.error });
        return;
      }
      const challengeId = `otp_${crypto.randomBytes(10).toString('hex')}`;
      otpChallenges.set(challengeId, {
        id: challengeId,
        purpose: 'account_activate',
        email,
        otpHash: hashPassword(otp),
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
        payload: {
          purpose: 'account_activate',
          role: 'student',
          targetId: student.id,
          email,
          username,
          passwordHash: hashPassword(password),
        },
      });
      res.json({
        challengeId,
        email,
        role: 'student',
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        deliveredVia: delivery.deliveredVia,
      });
      return;
    }

    res.status(404).json({
      error:
        'This @iba-suk.edu.pk email was not registered by the Admin. Ask the Admin to register your email first.',
    });
  });

  app.post('/api/auth/activate/verify-otp', (req: Request, res: Response) => {
    cleanupExpiredOtps();
    const body = req.body as Record<string, unknown>;
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';

    if (!challengeId || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Please enter the valid 6-digit OTP code.' });
      return;
    }

    const challenge = otpChallenges.get(challengeId);
    if (
      !challenge ||
      challenge.purpose !== 'account_activate' ||
      challenge.payload.purpose !== 'account_activate'
    ) {
      res.status(404).json({ error: 'OTP session expired or not found. Request a new OTP.' });
      return;
    }
    if (Date.now() > challenge.expiresAt) {
      otpChallenges.delete(challengeId);
      res.status(401).json({ error: 'OTP has expired. Please request a new OTP.' });
      return;
    }

    if (!verifyPassword(otp, challenge.otpHash)) {
      challenge.attempts += 1;
      const remaining = OTP_MAX_ATTEMPTS - challenge.attempts;
      if (remaining <= 0) {
        otpChallenges.delete(challengeId);
        res.status(429).json({
          error: 'Too many wrong OTP attempts. Please request a fresh OTP.',
        });
        return;
      }
      res.status(401).json({
        error: `Incorrect OTP code. ${remaining} attempt(s) remaining.`,
      });
      return;
    }

    const payload = challenge.payload;
    if (isUsernameTakenAnywhere(payload.username)) {
      otpChallenges.delete(challengeId);
      res.status(409).json({ error: 'This username was just claimed. Please try another.' });
      return;
    }

    if (payload.role === 'teacher') {
      const teacher = store.teachers.find((t) => t.id === payload.targetId);
      if (!teacher || teacher.accountActivated) {
        otpChallenges.delete(challengeId);
        res.status(409).json({ error: 'Teacher account is no longer pending activation.' });
        return;
      }
      teacher.username = payload.username;
      teacher.passwordHash = payload.passwordHash;
      teacher.accountActivated = true;
      otpChallenges.delete(challengeId);
      persistStore();

      const token = signAuthToken({
        role: 'teacher',
        teacherId: teacher.id,
        exp: Date.now() + 12 * 60 * 60 * 1000,
      });
      res.status(201).json({
        role: 'teacher',
        token,
        account: toPublicTeacher(teacher),
      });
      return;
    }

    const student = store.students.find((s) => s.id === payload.targetId);
    if (!student || student.accountActivated) {
      otpChallenges.delete(challengeId);
      res.status(409).json({ error: 'Student account is no longer pending activation.' });
      return;
    }
    student.username = payload.username;
    student.passwordHash = payload.passwordHash;
    student.accountActivated = true;
    otpChallenges.delete(challengeId);
    persistStore();

    const token = signAuthToken({
      role: 'student',
      studentId: student.id,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.status(201).json({
      role: 'student',
      token,
      account: toPublicStudent(student),
    });
  });

  // --- Admin Self & Multi-Admin Governance ---
  app.get('/api/admin/admins', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const list = [...store.admins]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(toPublicAdmin);
    res.json({ admins: list });
  });

  app.post(
    '/api/admin/admins/request-otp',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      cleanupExpiredOtps();
      const body = req.body as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const passkey = typeof body.passkey === 'string' ? body.passkey.trim() : '';

      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Admin name must be 2–80 characters.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid admin email address.' });
        return;
      }
      if (passkey.length < 6 || passkey.length > 100) {
        res.status(400).json({ error: 'Admin passkey must be 6–100 characters.' });
        return;
      }
      if (store.admins.some((a) => (a.email || '').toLowerCase() === email)) {
        res.status(409).json({ error: 'This admin email is already registered.' });
        return;
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const delivery = await dispatchOtpEmail(email, otp, 'New Admin Registration');
      if (!delivery.ok) {
        res.status(delivery.status).json({ error: delivery.error });
        return;
      }

      const challengeId = `otp_${crypto.randomBytes(10).toString('hex')}`;
      otpChallenges.set(challengeId, {
        id: challengeId,
        purpose: 'admin_create_admin',
        email,
        otpHash: hashPassword(otp),
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
        adminActorKey: req.auth?.adminId || 'env_admin',
        payload: {
          purpose: 'admin_create_admin',
          name,
          email,
          passkeyHash: hashPassword(passkey),
        },
      });

      res.json({
        challengeId,
        email,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      });
    }
  );

  app.post(
    '/api/admin/admins/verify-otp',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      cleanupExpiredOtps();
      const body = req.body as Record<string, unknown>;
      const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
      const otp = typeof body.otp === 'string' ? body.otp.trim() : '';

      if (!challengeId || !/^\d{6}$/.test(otp)) {
        res.status(400).json({ error: 'Please enter the valid 6-digit OTP code.' });
        return;
      }

      const challenge = otpChallenges.get(challengeId);
      const actorKey = req.auth?.adminId || 'env_admin';
      if (
        !challenge ||
        challenge.purpose !== 'admin_create_admin' ||
        challenge.payload.purpose !== 'admin_create_admin' ||
        challenge.adminActorKey !== actorKey
      ) {
        res.status(404).json({ error: 'OTP session expired or not found. Request a new OTP.' });
        return;
      }
      if (Date.now() > challenge.expiresAt) {
        otpChallenges.delete(challengeId);
        res.status(401).json({ error: 'OTP has expired. Please request a new OTP.' });
        return;
      }
      if (!verifyPassword(otp, challenge.otpHash)) {
        challenge.attempts += 1;
        const remaining = OTP_MAX_ATTEMPTS - challenge.attempts;
        if (remaining <= 0) {
          otpChallenges.delete(challengeId);
          res.status(429).json({
            error: 'Too many wrong OTP attempts. Please request a fresh OTP.',
          });
          return;
        }
        res.status(401).json({
          error: `Incorrect OTP code. ${remaining} attempt(s) remaining.`,
        });
        return;
      }

      const payload = challenge.payload;
      if (store.admins.some((a) => (a.email || '').toLowerCase() === payload.email)) {
        otpChallenges.delete(challengeId);
        res.status(409).json({ error: 'This admin email is already registered.' });
        return;
      }

      const admin: StoredAdmin = {
        id: `adm_${crypto.randomBytes(6).toString('hex')}`,
        name: payload.name,
        email: payload.email,
        passkeyHash: payload.passkeyHash,
        active: true,
        createdAt: new Date().toISOString(),
      };
      otpChallenges.delete(challengeId);
      store.admins.push(admin);
      persistStore();
      res.status(201).json({ admin: toPublicAdmin(admin) });
    }
  );

  app.post(
    '/api/admin/admins/deactivate-self',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const adminId = req.auth?.adminId;
      if (!adminId) {
        res.status(400).json({
          error: 'Environment passcode admin cannot be deactivated here.',
        });
        return;
      }
      const admin = store.admins.find((a) => a.id === adminId);
      if (!admin || !admin.active) {
        res.status(404).json({ error: 'Active admin record not found.' });
        return;
      }
      const activeCount = store.admins.filter((a) => a.active).length;
      if (activeCount <= 1) {
        res.status(400).json({
          error: 'Cannot deactivate yourself: add at least one other active admin before retiring.',
        });
        return;
      }
      admin.active = false;
      admin.deactivatedAt = new Date().toISOString();
      persistStore();
      res.json({ ok: true, admin: toPublicAdmin(admin) });
    }
  );

  // --- Admin Department Routes ---
  app.get('/api/admin/departments', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ departments: store.departments });
  });

  app.post('/api/admin/departments', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const rawCode = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Department name must be 2–80 characters.' });
      return;
    }
    const code = rawCode || deriveDepartmentCode(name);
    if (code.length < 1 || code.length > 16) {
      res.status(400).json({ error: 'Department code must be 1–16 characters.' });
      return;
    }
    if (store.departments.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: `Department "${name}" already exists.` });
      return;
    }
    const department: StoredDepartment = {
      id: `dept_${crypto.randomBytes(5).toString('hex')}`,
      name,
      code,
      createdAt: new Date().toISOString(),
    };
    store.departments.push(department);
    persistStore();
    res.status(201).json({ department });
  });

  app.delete(
    '/api/admin/departments/:id',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || '').trim();
      const idx = store.departments.findIndex((d) => d.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Department not found.' });
        return;
      }
      const dept = store.departments[idx];
      const hasTeachers = store.teachers.some(
        (t) => t.department.trim().toLowerCase() === dept.name.toLowerCase()
      );
      if (hasTeachers) {
        res.status(409).json({
          error: `Cannot remove "${dept.name}" while teachers are registered under it.`,
        });
        return;
      }
      store.departments.splice(idx, 1);
      persistStore();
      res.json({ ok: true });
    }
  );

  // --- Admin Semester & Section Routes ---
  app.get('/api/admin/semesters', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ semesters: store.semesters });
  });

  app.post('/api/admin/semesters', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 40) {
      res.status(400).json({ error: 'Semester name must be 1–40 characters.' });
      return;
    }
    if (store.semesters.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: `Semester "${name}" already exists.` });
      return;
    }
    const semester: StoredTermItem = {
      id: `sem_${crypto.randomBytes(5).toString('hex')}`,
      name,
      createdAt: new Date().toISOString(),
    };
    store.semesters.push(semester);
    persistStore();
    res.status(201).json({ semester });
  });

  app.delete(
    '/api/admin/semesters/:id',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || '').trim();
      const idx = store.semesters.findIndex((s) => s.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Semester not found.' });
        return;
      }
      store.semesters.splice(idx, 1);
      persistStore();
      res.json({ ok: true });
    }
  );

  app.get('/api/admin/sections', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ sections: store.sections });
  });

  app.post('/api/admin/sections', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 30) {
      res.status(400).json({ error: 'Section name must be 1–30 characters.' });
      return;
    }
    if (store.sections.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: `Section "${name}" already exists.` });
      return;
    }
    const section: StoredTermItem = {
      id: `sec_${crypto.randomBytes(5).toString('hex')}`,
      name,
      createdAt: new Date().toISOString(),
    };
    store.sections.push(section);
    persistStore();
    res.status(201).json({ section });
  });

  app.delete(
    '/api/admin/sections/:id',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || '').trim();
      const idx = store.sections.findIndex((s) => s.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Section not found.' });
        return;
      }
      store.sections.splice(idx, 1);
      persistStore();
      res.json({ ok: true });
    }
  );

  // --- Admin Course Catalog Routes ---
  app.get('/api/admin/courses', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ courses: store.courseCatalog });
  });

  app.post('/api/admin/courses', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim().toUpperCase() : '';
    const courseTitle = typeof body.courseTitle === 'string' ? body.courseTitle.trim() : '';
    const department = typeof body.department === 'string' ? body.department.trim() : '';
    if (courseCode.length < 2 || courseCode.length > 30) {
      res.status(400).json({ error: 'Course code must be 2–30 characters.' });
      return;
    }
    if (courseTitle.length < 2 || courseTitle.length > 100) {
      res.status(400).json({ error: 'Course title must be 2–100 characters.' });
      return;
    }
    if (department.length > 80) {
      res.status(400).json({ error: 'Department must be 80 characters or fewer.' });
      return;
    }
    if (
      store.courseCatalog.some(
        (c) => c.courseCode.toLowerCase() === courseCode.toLowerCase()
      )
    ) {
      res.status(409).json({ error: `Course "${courseCode}" already exists in the catalog.` });
      return;
    }
    const course: StoredCatalogCourse = {
      id: `crs_${crypto.randomBytes(5).toString('hex')}`,
      courseCode,
      courseTitle,
      department,
    };
    store.courseCatalog.push(course);
    persistStore();
    res.status(201).json({ course });
  });

  app.delete(
    '/api/admin/courses/:id',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || '').trim();
      const idx = store.courseCatalog.findIndex((c) => c.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Course not found.' });
        return;
      }
      store.courseCatalog.splice(idx, 1);
      persistStore();
      res.json({ ok: true });
    }
  );

  // --- Admin Teacher Pre-Registration & Assignment Routes ---
  app.get('/api/admin/teachers', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const list = [...store.teachers]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(toPublicTeacher);
    res.json({ teachers: list });
  });

  app.post(
    '/api/admin/teachers/request-otp',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      cleanupExpiredOtps();
      const body = req.body as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const department = typeof body.department === 'string' ? body.department.trim() : '';

      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Teacher name must be 2–80 characters.' });
        return;
      }
      if (!isIbaEmail(email)) {
        res.status(400).json({
          error: 'Teacher email must end with @iba-suk.edu.pk.',
        });
        return;
      }
      if (department.length < 2 || department.length > 80) {
        res.status(400).json({ error: 'Department must be 2–80 characters.' });
        return;
      }
      if (isEmailTakenAnywhere(email)) {
        res.status(409).json({ error: 'This @iba-suk.edu.pk email is already registered.' });
        return;
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const delivery = await dispatchOtpEmail(email, otp, 'Teacher Registration');
      if (!delivery.ok) {
        res.status(delivery.status).json({ error: delivery.error });
        return;
      }

      const challengeId = `otp_${crypto.randomBytes(10).toString('hex')}`;
      otpChallenges.set(challengeId, {
        id: challengeId,
        purpose: 'admin_create_teacher',
        email,
        otpHash: hashPassword(otp),
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
        adminActorKey: req.auth?.adminId || 'env_admin',
        payload: {
          purpose: 'admin_create_teacher',
          name,
          email,
          department,
        },
      });

      res.json({
        challengeId,
        email,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      });
    }
  );

  app.post(
    '/api/admin/teachers/verify-otp',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      cleanupExpiredOtps();
      const body = req.body as Record<string, unknown>;
      const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
      const otp = typeof body.otp === 'string' ? body.otp.trim() : '';

      if (!challengeId || !/^\d{6}$/.test(otp)) {
        res.status(400).json({ error: 'Please enter the valid 6-digit OTP code.' });
        return;
      }

      const challenge = otpChallenges.get(challengeId);
      const actorKey = req.auth?.adminId || 'env_admin';
      if (
        !challenge ||
        challenge.purpose !== 'admin_create_teacher' ||
        challenge.payload.purpose !== 'admin_create_teacher' ||
        challenge.adminActorKey !== actorKey
      ) {
        res.status(404).json({ error: 'OTP session expired or not found. Request a new OTP.' });
        return;
      }
      if (Date.now() > challenge.expiresAt) {
        otpChallenges.delete(challengeId);
        res.status(401).json({ error: 'OTP has expired. Please request a new OTP.' });
        return;
      }
      if (!verifyPassword(otp, challenge.otpHash)) {
        challenge.attempts += 1;
        const remaining = OTP_MAX_ATTEMPTS - challenge.attempts;
        if (remaining <= 0) {
          otpChallenges.delete(challengeId);
          res.status(429).json({
            error: 'Too many wrong OTP attempts. Please request a fresh OTP.',
          });
          return;
        }
        res.status(401).json({
          error: `Incorrect OTP code. ${remaining} attempt(s) remaining.`,
        });
        return;
      }

      const payload = challenge.payload;
      if (isEmailTakenAnywhere(payload.email)) {
        otpChallenges.delete(challengeId);
        res.status(409).json({ error: 'This @iba-suk.edu.pk email is already registered.' });
        return;
      }

      const teacher: StoredTeacher = {
        id: `tch_${crypto.randomBytes(6).toString('hex')}`,
        name: payload.name,
        email: payload.email,
        username: '',
        department: payload.department,
        passwordHash: '',
        accountActivated: false,
        createdAt: new Date().toISOString(),
      };

      otpChallenges.delete(challengeId);
      store.teachers.push(teacher);
      persistStore();
      res.status(201).json({ teacher: toPublicTeacher(teacher) });
    }
  );

  app.delete('/api/admin/teachers/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const idx = store.teachers.findIndex((t) => t.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }
    store.teachers.splice(idx, 1);
    store.assignments = store.assignments.filter((a) => a.teacherId !== id);
    persistStore();
    res.json({ ok: true });
  });

  // --- Admin Student Pre-Registration & Section Classification Routes ---
  app.get('/api/admin/students', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const list = [...store.students]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(toPublicStudent);
    res.json({ students: list });
  });

  app.post(
    '/api/admin/students/request-otp',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      cleanupExpiredOtps();
      const body = req.body as Record<string, unknown>;
      const cmsId = typeof body.cmsId === 'string' ? body.cmsId.trim() : '';
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const semester = typeof body.semester === 'string' ? body.semester.trim() : '';
      const enrollmentYear = Number(body.enrollmentYear);
      const section = typeof body.section === 'string' ? body.section.trim() : '';

      if (!isValidCmsId(cmsId)) {
        res.status(400).json({
          error: 'CMS ID must strictly follow the 3-2-4 pattern (e.g. 023-24-0324).',
        });
        return;
      }
      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Student name must be 2–80 characters.' });
        return;
      }
      if (!isIbaEmail(email)) {
        res.status(400).json({
          error: 'Student email must end with @iba-suk.edu.pk.',
        });
        return;
      }
      if (semester.length < 1 || semester.length > 40) {
        res.status(400).json({ error: 'Semester is required.' });
        return;
      }
      if (!Number.isInteger(enrollmentYear) || enrollmentYear < 2000 || enrollmentYear > 2100) {
        res.status(400).json({ error: 'Enrollment year must be a valid year (2000–2100).' });
        return;
      }
      if (section.length < 1 || section.length > 30) {
        res.status(400).json({ error: 'Section is required.' });
        return;
      }

      if (
        store.students.some((s) => s.cmsId.toLowerCase() === cmsId.toLowerCase()) ||
        isEmailTakenAnywhere(email)
      ) {
        res.status(409).json({
          error: 'A student with this CMS ID or @iba-suk.edu.pk email is already registered.',
        });
        return;
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const delivery = await dispatchOtpEmail(email, otp, 'Student Registration');
      if (!delivery.ok) {
        res.status(delivery.status).json({ error: delivery.error });
        return;
      }

      const challengeId = `otp_${crypto.randomBytes(10).toString('hex')}`;
      otpChallenges.set(challengeId, {
        id: challengeId,
        purpose: 'admin_create_student',
        email,
        otpHash: hashPassword(otp),
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
        adminActorKey: req.auth?.adminId || 'env_admin',
        payload: {
          purpose: 'admin_create_student',
          cmsId,
          name,
          email,
          semester,
          enrollmentYear,
          section,
        },
      });

      res.json({
        challengeId,
        email,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      });
    }
  );

  app.post(
    '/api/admin/students/verify-otp',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      cleanupExpiredOtps();
      const body = req.body as Record<string, unknown>;
      const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
      const otp = typeof body.otp === 'string' ? body.otp.trim() : '';

      if (!challengeId || !/^\d{6}$/.test(otp)) {
        res.status(400).json({ error: 'Please enter the valid 6-digit OTP code.' });
        return;
      }

      const challenge = otpChallenges.get(challengeId);
      const actorKey = req.auth?.adminId || 'env_admin';
      if (
        !challenge ||
        challenge.purpose !== 'admin_create_student' ||
        challenge.payload.purpose !== 'admin_create_student' ||
        challenge.adminActorKey !== actorKey
      ) {
        res.status(404).json({ error: 'OTP session expired or not found. Request a new OTP.' });
        return;
      }
      if (Date.now() > challenge.expiresAt) {
        otpChallenges.delete(challengeId);
        res.status(401).json({ error: 'OTP has expired. Please request a new OTP.' });
        return;
      }
      if (!verifyPassword(otp, challenge.otpHash)) {
        challenge.attempts += 1;
        const remaining = OTP_MAX_ATTEMPTS - challenge.attempts;
        if (remaining <= 0) {
          otpChallenges.delete(challengeId);
          res.status(429).json({
            error: 'Too many wrong OTP attempts. Please request a fresh OTP.',
          });
          return;
        }
        res.status(401).json({
          error: `Incorrect OTP code. ${remaining} attempt(s) remaining.`,
        });
        return;
      }

      const payload = challenge.payload;
      if (
        store.students.some((s) => s.cmsId.toLowerCase() === payload.cmsId.toLowerCase()) ||
        isEmailTakenAnywhere(payload.email)
      ) {
        otpChallenges.delete(challengeId);
        res.status(409).json({
          error: 'A student with this CMS ID or @iba-suk.edu.pk email is already registered.',
        });
        return;
      }

      const student: StoredStudent = {
        id: `stu_${crypto.randomBytes(6).toString('hex')}`,
        cmsId: payload.cmsId,
        name: payload.name,
        email: payload.email,
        username: '',
        semester: payload.semester,
        enrollmentYear: payload.enrollmentYear,
        section: payload.section,
        passwordHash: '',
        accountActivated: false,
        createdAt: new Date().toISOString(),
      };

      otpChallenges.delete(challengeId);
      store.students.push(student);
      persistStore();
      res.status(201).json({ student: toPublicStudent(student) });
    }
  );

  app.patch('/api/admin/students/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const student = store.students.find((s) => s.id === id);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const semester = typeof body.semester === 'string' ? body.semester.trim() : student.semester;
    const section = typeof body.section === 'string' ? body.section.trim() : student.section;
    if (!semester || !section) {
      res.status(400).json({ error: 'Semester and Section cannot be empty.' });
      return;
    }
    student.semester = semester;
    student.section = section;
    persistStore();
    res.json({ student: toPublicStudent(student) });
  });

  app.delete('/api/admin/students/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const idx = store.students.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    store.students.splice(idx, 1);
    persistStore();
    res.json({ ok: true });
  });

  app.get('/api/admin/assignments', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const list = [...store.assignments]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(toPublicAssignment);
    res.json({ assignments: list });
  });

  app.post('/api/admin/assignments', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const teacherId = typeof body.teacherId === 'string' ? body.teacherId.trim() : '';
    const department = typeof body.department === 'string' ? body.department.trim() : '';
    const courseId = typeof body.courseId === 'string' ? body.courseId.trim() : '';
    let courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : '';
    let courseTitle = typeof body.courseTitle === 'string' ? body.courseTitle.trim() : '';
    const semester = typeof body.semester === 'string' ? body.semester.trim() : '';
    const section = typeof body.section === 'string' ? body.section.trim() : '';

    const teacher = store.teachers.find((t) => t.id === teacherId);
    if (!teacher) {
      res.status(404).json({ error: 'Selected teacher does not exist.' });
      return;
    }

    if (
      department &&
      teacher.department.trim().toLowerCase() !== department.toLowerCase()
    ) {
      res.status(422).json({
        error: `Selected teacher belongs to "${teacher.department}", not "${department}".`,
      });
      return;
    }

    if (courseId) {
      const catalogCourse = store.courseCatalog.find((c) => c.id === courseId);
      if (!catalogCourse) {
        res.status(404).json({ error: 'Selected course does not exist in catalog.' });
        return;
      }
      courseCode = catalogCourse.courseCode;
      courseTitle = catalogCourse.courseTitle;
    }

    if (courseCode.length < 2 || courseCode.length > 30) {
      res.status(400).json({ error: 'Course code must be 2–30 characters.' });
      return;
    }
    if (courseTitle.length < 2 || courseTitle.length > 100) {
      res.status(400).json({ error: 'Course title must be 2–100 characters.' });
      return;
    }
    if (semester.length < 1 || semester.length > 40) {
      res.status(400).json({ error: 'Semester must be 1–40 characters.' });
      return;
    }
    if (section.length < 1 || section.length > 30) {
      res.status(400).json({ error: 'Section must be 1–30 characters.' });
      return;
    }

    const duplicate = store.assignments.some(
      (a) =>
        a.teacherId === teacherId &&
        a.courseCode.toLowerCase() === courseCode.toLowerCase() &&
        a.semester.toLowerCase() === semester.toLowerCase() &&
        a.section.toLowerCase() === section.toLowerCase()
    );
    if (duplicate) {
      res.status(409).json({
        error: 'This exact Course, Semester, and Section is already assigned to this teacher.',
      });
      return;
    }

    const assignment: StoredAssignment = {
      id: `asg_${crypto.randomBytes(6).toString('hex')}`,
      teacherId,
      department: department || teacher.department,
      courseCode,
      courseTitle,
      semester,
      section,
      createdAt: new Date().toISOString(),
    };

    store.assignments.push(assignment);
    persistStore();
    res.status(201).json({ assignment: toPublicAssignment(assignment) });
  });

  app.delete('/api/admin/assignments/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const idx = store.assignments.findIndex((a) => a.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }
    store.assignments.splice(idx, 1);
    persistStore();
    res.json({ ok: true });
  });

  app.get('/api/admin/analytics', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ summaries: buildAnalytics() });
  });

  // --- Teacher Scoped Routes ---
  app.get('/api/teacher/assignments', requireTeacher, (req: AuthenticatedRequest, res: Response) => {
    const teacherId = req.auth!.teacherId!;
    const list = store.assignments
      .filter((a) => a.teacherId === teacherId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(toPublicAssignment);
    res.json({ assignments: list });
  });

  app.get('/api/teacher/analytics', requireTeacher, (req: AuthenticatedRequest, res: Response) => {
    res.json({ summaries: buildAnalytics(req.auth!.teacherId!) });
  });

  // --- Student Scoped Routes ---
  app.get('/api/student/attendance', requireStudent, (req: AuthenticatedRequest, res: Response) => {
    const student = store.students.find((s) => s.id === req.auth!.studentId)!;
    const records = store.records
      .filter(
        (r) =>
          r.studentId === student.id ||
          r.rollNumber.trim().toLowerCase() === student.cmsId.trim().toLowerCase()
      )
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .map((r) => {
        const ses = store.sessions.find((s) => s.id === r.sessionId);
        return {
          recordId: r.id,
          sessionId: r.sessionId,
          courseCode: ses?.courseCode || '',
          courseTitle: ses?.courseTitle || ses?.className || '',
          semester: ses?.semester || '',
          section: ses?.section || '',
          teacherName: ses?.teacherName || '',
          distanceMeters: r.distanceMeters,
          status: r.status,
          reason: r.reason,
          timestamp: r.timestamp,
        };
      });

    res.json({ student: toPublicStudent(student), history: records });
  });

  // --- Attendance Session Routes ---
  app.get('/api/sessions', requireAdminOrTeacher, (req: AuthenticatedRequest, res: Response) => {
    let changed = false;
    for (const s of store.sessions) {
      if (refreshSessionStatus(s)) changed = true;
    }
    if (changed) persistStore();

    const visible =
      req.auth!.role === 'admin'
        ? store.sessions
        : store.sessions.filter((s) => s.teacherId === req.auth!.teacherId);

    const list = [...visible]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(toPublicSession);

    res.json({ sessions: list });
  });

  app.post('/api/sessions', requireTeacher, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const teacherId = req.auth!.teacherId!;
    const teacher = store.teachers.find((t) => t.id === teacherId);
    if (!teacher) {
      res.status(401).json({ error: 'Teacher account not found.' });
      return;
    }

    const assignmentId = typeof body.assignmentId === 'string' ? body.assignmentId.trim() : '';
    const assignment = store.assignments.find(
      (a) => a.id === assignmentId && a.teacherId === teacherId
    );
    if (!assignment) {
      res.status(422).json({
        error: 'Forbidden: you can only take attendance for a course assigned to you by Admin.',
      });
      return;
    }

    const anchorLat = typeof body.anchorLat === 'number' ? body.anchorLat : Number.NaN;
    const anchorLng = typeof body.anchorLng === 'number' ? body.anchorLng : Number.NaN;
    const rawAccuracy = body.anchorAccuracyMeters;
    const anchorAccuracyMeters =
      typeof rawAccuracy === 'number' && Number.isFinite(rawAccuracy) && rawAccuracy >= 0
        ? Math.round(rawAccuracy * 10) / 10
        : null;
    const rawDuration = typeof body.durationMinutes === 'number' ? body.durationMinutes : 15;
    const durationMinutes = Math.min(180, Math.max(1, Math.round(rawDuration)));
    const rotatingQr = Boolean(body.rotatingQr);

    if (!isValidCoordinate(anchorLat, anchorLng)) {
      res.status(400).json({
        error: 'Invalid classroom GPS coordinates. QR generation discarded.',
      });
      return;
    }

    const nowMs = Date.now();
    const expiresMs = nowMs + durationMinutes * 60 * 1000;
    const id = `ses_${crypto.randomBytes(6).toString('hex')}`;
    const nonce = crypto.randomBytes(12).toString('hex');
    const slot = Math.floor(nowMs / (DEFAULT_ROTATION_SECONDS * 1000));

    const qrToken = signQrPayload({
      v: 1,
      sid: id,
      nonce,
      lat: anchorLat,
      lng: anchorLng,
      rad: GEOFENCE_RADIUS_METERS,
      iat: nowMs,
      exp: expiresMs,
      ...(rotatingQr ? { rot: DEFAULT_ROTATION_SECONDS, slot } : {}),
    });

    const className = `${assignment.courseCode} — ${assignment.courseTitle} (${assignment.semester} · ${assignment.section})`;

    const newSession: StoredSession = {
      id,
      assignmentId: assignment.id,
      courseCode: assignment.courseCode,
      courseTitle: assignment.courseTitle,
      semester: assignment.semester,
      section: assignment.section,
      className,
      teacherId: teacher.id,
      teacherName: teacher.name,
      anchorLat,
      anchorLng,
      anchorAccuracyMeters,
      radiusMeters: GEOFENCE_RADIUS_METERS,
      rotatingQr,
      rotationSeconds: DEFAULT_ROTATION_SECONDS,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(expiresMs).toISOString(),
      status: 'active',
      nonce,
      qrToken,
    };

    store.sessions.push(newSession);
    persistStore();

    res.status(201).json({ session: toPublicSession(newSession) });
  });

  app.get('/api/sessions/:id', requireAdminOrTeacher, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const session = store.sessions.find((s) => s.id === id);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (req.auth!.role === 'teacher' && session.teacherId !== req.auth!.teacherId) {
      res.status(422).json({ error: 'Forbidden: you do not own this session.' });
      return;
    }
    if (refreshSessionStatus(session)) {
      persistStore();
    }

    const records = store.records
      .filter((r) => r.sessionId === session.id)
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

    const sectionStudents = store.students
      .filter(
        (st) =>
          st.semester.trim().toLowerCase() === session.semester.trim().toLowerCase() &&
          st.section.trim().toLowerCase() === session.section.trim().toLowerCase()
      )
      .map(toPublicStudent);

    res.json({
      session: toPublicSession(session),
      records,
      sectionStudents,
    });
  });

  app.post(
    '/api/sessions/:id/discard',
    requireAdminOrTeacher,
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || '').trim();
      const session = store.sessions.find((s) => s.id === id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      if (req.auth!.role === 'teacher' && session.teacherId !== req.auth!.teacherId) {
        res.status(422).json({ error: 'Forbidden: you cannot discard another teacher’s QR.' });
        return;
      }

      const rawReason = (req.body as Record<string, unknown>)?.reason;
      const discardReason =
        typeof rawReason === 'string' && rawReason.trim().length > 0
          ? rawReason.trim().slice(0, 120)
          : 'Discarded by instructor';

      session.status = 'discarded';
      session.discardReason = discardReason;
      persistStore();

      res.json({ session: toPublicSession(session) });
    }
  );

  app.post(
    '/api/sessions/:id/end',
    requireAdminOrTeacher,
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || '').trim();
      const session = store.sessions.find((s) => s.id === id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      if (req.auth!.role === 'teacher' && session.teacherId !== req.auth!.teacherId) {
        res.status(422).json({ error: 'Forbidden: you cannot end another teacher’s session.' });
        return;
      }
      if (session.status === 'active') {
        session.status = 'ended';
        persistStore();
      }
      res.json({ session: toPublicSession(session) });
    }
  );

  app.post(
    '/api/sessions/:id/manual-checkin',
    requireTeacher,
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || '').trim();
      const session = store.sessions.find((s) => s.id === id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      if (session.teacherId !== req.auth!.teacherId) {
        res.status(422).json({ error: 'Forbidden: you do not own this session.' });
        return;
      }
      if (session.status === 'discarded') {
        res.status(400).json({ error: 'Cannot add manual attendance to a discarded session.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const studentName = typeof body.studentName === 'string' ? body.studentName.trim() : '';
      const rollNumber = typeof body.rollNumber === 'string' ? body.rollNumber.trim() : '';
      const rawReason = typeof body.reason === 'string' ? body.reason.trim() : '';

      if (studentName.length < 2 || studentName.length > 80) {
        res.status(400).json({ error: 'Student name must be 2–80 characters.' });
        return;
      }
      if (!isValidCmsId(rollNumber)) {
        res.status(400).json({ error: 'CMS ID must follow 3-2-4 format (e.g. 023-24-0324).' });
        return;
      }

      const normalizedRoll = rollNumber.toLowerCase();
      const alreadyPresent = store.records.some(
        (r) =>
          r.sessionId === session.id &&
          (r.status === 'present' || r.status === 'manual_present') &&
          r.rollNumber.toLowerCase() === normalizedRoll
      );
      if (alreadyPresent) {
        res.status(409).json({ error: `CMS ID "${rollNumber}" is already marked present.` });
        return;
      }

      const matchedStudent = store.students.find(
        (s) => s.cmsId.toLowerCase() === normalizedRoll
      );

      const record: StoredRecord = {
        id: `rec_${crypto.randomBytes(6).toString('hex')}`,
        sessionId: session.id,
        studentId: matchedStudent?.id,
        studentName: matchedStudent ? matchedStudent.name : studentName,
        rollNumber: matchedStudent ? matchedStudent.cmsId : rollNumber,
        studentLat: null,
        studentLng: null,
        studentAccuracyMeters: null,
        distanceMeters: 0,
        bearingDeg: 0,
        status: 'manual_present',
        reason: rawReason
          ? `Manual teacher verification: ${rawReason.slice(0, 100)}`
          : 'Manual teacher verification in classroom',
        timestamp: new Date().toISOString(),
      };

      store.records.push(record);
      persistStore();

      res.status(201).json({
        record,
        session: toPublicSession(session),
      });
    }
  );

  // --- Student QR Verification & Authenticated 50m Check-In ---
  app.post('/api/qr/verify', requireStudent, (req: AuthenticatedRequest, res: Response) => {
    const rawToken = (req.body as Record<string, unknown>)?.qrToken;
    const check = parseAndVerifyQrToken(rawToken);

    if (!check.ok || !check.session) {
      res.json({
        valid: false,
        reasonCode: check.reasonCode,
        reason: check.reason,
        session: check.session ? toPublicSession(check.session) : undefined,
      });
      return;
    }

    res.json({
      valid: true,
      reasonCode: 'ok',
      reason: check.reason,
      session: toPublicSession(check.session),
    });
  });

  app.post('/api/attendance/checkin', requireStudent, (req: AuthenticatedRequest, res: Response) => {
    const student = store.students.find((s) => s.id === req.auth!.studentId)!;
    const body = req.body as Record<string, unknown>;
    const rawQrToken = body.qrToken;
    const studentLat = typeof body.studentLat === 'number' ? body.studentLat : Number.NaN;
    const studentLng = typeof body.studentLng === 'number' ? body.studentLng : Number.NaN;
    const rawAccuracy = body.studentAccuracyMeters;
    const studentAccuracyMeters =
      typeof rawAccuracy === 'number' && Number.isFinite(rawAccuracy) && rawAccuracy >= 0
        ? Math.round(rawAccuracy * 10) / 10
        : null;

    if (!isValidCoordinate(studentLat, studentLng)) {
      res.status(400).json({
        accepted: false,
        status: 'rejected_invalid_qr',
        reason: 'Valid mobile GPS coordinates are required to verify the 50m radius.',
      });
      return;
    }

    const qrCheck = parseAndVerifyQrToken(rawQrToken);
    if (!qrCheck.ok || !qrCheck.session) {
      const status: CheckInStatus =
        qrCheck.reasonCode === 'discarded' ? 'rejected_discarded' : 'rejected_invalid_qr';

      if (qrCheck.session) {
        const dist = haversineDistanceMeters(
          qrCheck.session.anchorLat,
          qrCheck.session.anchorLng,
          studentLat,
          studentLng
        );
        const bearing = computeBearingDegrees(
          qrCheck.session.anchorLat,
          qrCheck.session.anchorLng,
          studentLat,
          studentLng
        );
        const rejectedRec: StoredRecord = {
          id: `rec_${crypto.randomBytes(6).toString('hex')}`,
          sessionId: qrCheck.session.id,
          studentId: student.id,
          studentName: student.name,
          rollNumber: student.cmsId,
          studentLat,
          studentLng,
          studentAccuracyMeters,
          distanceMeters: dist,
          bearingDeg: bearing,
          status,
          reason: qrCheck.reason,
          timestamp: new Date().toISOString(),
        };
        store.records.push(rejectedRec);
        persistStore();
      }

      res.status(400).json({
        accepted: false,
        status,
        reason: qrCheck.reason,
      });
      return;
    }

    const session = qrCheck.session;
    const distanceMeters = haversineDistanceMeters(
      session.anchorLat,
      session.anchorLng,
      studentLat,
      studentLng
    );
    const bearingDeg = computeBearingDegrees(
      session.anchorLat,
      session.anchorLng,
      studentLat,
      studentLng
    );

    if (
      session.semester &&
      session.section &&
      (student.semester.trim().toLowerCase() !== session.semester.trim().toLowerCase() ||
        student.section.trim().toLowerCase() !== session.section.trim().toLowerCase())
    ) {
      const wrongSecRec: StoredRecord = {
        id: `rec_${crypto.randomBytes(6).toString('hex')}`,
        sessionId: session.id,
        studentId: student.id,
        studentName: student.name,
        rollNumber: student.cmsId,
        studentLat,
        studentLng,
        studentAccuracyMeters,
        distanceMeters,
        bearingDeg,
        status: 'rejected_wrong_section',
        reason: `Section mismatch: classified in ${student.semester} · ${student.section}, session is ${session.semester} · ${session.section}.`,
        timestamp: new Date().toISOString(),
      };
      store.records.push(wrongSecRec);
      persistStore();

      res.status(422).json({
        accepted: false,
        status: 'rejected_wrong_section',
        distanceMeters,
        radiusMeters: session.radiusMeters,
        reason: wrongSecRec.reason,
        record: wrongSecRec,
        session: toPublicSession(session),
      });
      return;
    }

    const normalizedCms = student.cmsId.toLowerCase();
    const alreadyPresent = store.records.some(
      (r) =>
        r.sessionId === session.id &&
        (r.status === 'present' || r.status === 'manual_present') &&
        r.rollNumber.toLowerCase() === normalizedCms
    );

    if (alreadyPresent) {
      res.status(409).json({
        accepted: false,
        status: 'rejected_duplicate',
        distanceMeters,
        radiusMeters: session.radiusMeters,
        reason: `CMS ID "${student.cmsId}" is already marked Present in this session.`,
        session: toPublicSession(session),
      });
      return;
    }

    const withinGeofence = distanceMeters <= session.radiusMeters;
    const record: StoredRecord = {
      id: `rec_${crypto.randomBytes(6).toString('hex')}`,
      sessionId: session.id,
      studentId: student.id,
      studentName: student.name,
      rollNumber: student.cmsId,
      studentLat,
      studentLng,
      studentAccuracyMeters,
      distanceMeters,
      bearingDeg,
      status: withinGeofence ? 'present' : 'rejected_out_of_range',
      reason: withinGeofence
        ? `Verified within ${distanceMeters}m (<= ${session.radiusMeters}m limit).`
        : `Outside 50m perimeter (${distanceMeters}m from QR anchor).`,
      timestamp: new Date().toISOString(),
    };

    store.records.push(record);
    persistStore();

    if (!withinGeofence) {
      res.status(422).json({
        accepted: false,
        status: 'rejected_out_of_range',
        distanceMeters,
        radiusMeters: session.radiusMeters,
        reason: record.reason,
        record,
        session: toPublicSession(session),
      });
      return;
    }

    res.status(201).json({
      accepted: true,
      status: 'present',
      distanceMeters,
      radiusMeters: session.radiusMeters,
      reason: record.reason,
      record,
      session: toPublicSession(session),
    });
  });

  app.get(
    '/api/sessions/:id/export',
    requireAdminOrTeacher,
    (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || '').trim();
      const session = store.sessions.find((s) => s.id === id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      if (req.auth!.role === 'teacher' && session.teacherId !== req.auth!.teacherId) {
        res.status(422).json({ error: 'Forbidden: you do not own this session.' });
        return;
      }

      const records = store.records
        .filter((r) => r.sessionId === session.id)
        .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

      const header = [
        'Session ID',
        'Course Code',
        'Course Title',
        'Semester',
        'Section',
        'Instructor',
        'Student Name',
        'CMS ID',
        'Status',
        'Distance (m)',
        'Max Radius (m)',
        'GPS Accuracy (m)',
        'Timestamp',
        'Reason',
      ].join(',');

      const lines = records.map((r) =>
        [
          sanitizeCsvCell(session.id),
          sanitizeCsvCell(session.courseCode),
          sanitizeCsvCell(session.courseTitle || session.className),
          sanitizeCsvCell(session.semester),
          sanitizeCsvCell(session.section),
          sanitizeCsvCell(session.teacherName),
          sanitizeCsvCell(r.studentName),
          sanitizeCsvCell(r.rollNumber),
          sanitizeCsvCell(r.status),
          sanitizeCsvCell(r.distanceMeters),
          sanitizeCsvCell(session.radiusMeters),
          sanitizeCsvCell(r.studentAccuracyMeters),
          sanitizeCsvCell(r.timestamp),
          sanitizeCsvCell(r.reason),
        ].join(',')
      );

      const csv = [header, ...lines].join('\n');
      const safeFile =
        `${session.courseCode}_${session.semester}_${session.section}`
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .slice(0, 50) || 'attendance';

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFile}_${session.id}.csv"`);
      res.send(csv);
    }
  );

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('API Error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error. Please try again.' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GeoAttend server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
