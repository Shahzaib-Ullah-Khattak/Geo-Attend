import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  GraduationCap,
  KeyRound,
  Layers,
  LogOut,
  MailCheck,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AcademicSection,
  AcademicSemester,
  AdminAccount,
  CatalogCourse,
  CourseAssignment,
  CourseAttendanceSummary,
  Department,
  StudentAccount,
  TeacherAccount,
} from '../types/attendance';
import type { TranslationDict } from '../i18n/translations';
import { parseJsonSafe } from '../utils/http';

interface AdminPortalProps {
  t: TranslationDict;
  adminToken: string;
  currentAdmin: AdminAccount | null;
  onAdminSignOut: () => void;
}

type AdminSection =
  | 'departments'
  | 'terms'
  | 'courses'
  | 'teachers'
  | 'assignments'
  | 'students'
  | 'admins';

const ENROLLMENT_YEAR_OPTIONS = [
  '2020',
  '2021',
  '2022',
  '2023',
  '2024',
  '2025',
  '2026',
  '2027',
  '2028',
  '2029',
  '2030',
];

export function AdminPortal({
  t,
  adminToken,
  currentAdmin,
  onAdminSignOut,
}: AdminPortalProps) {
  const [activeSection, setActiveSection] = useState<AdminSection>('assignments');
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [semesters, setSemesters] = useState<AcademicSemester[]>([]);
  const [sections, setSections] = useState<AcademicSection[]>([]);
  const [teachers, setTeachers] = useState<TeacherAccount[]>([]);
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [courses, setCourses] = useState<CatalogCourse[]>([]);
  const [assignments, setAssignments] = useState<CourseAssignment[]>([]);
  const [summaries, setSummaries] = useState<CourseAttendanceSummary[]>([]);

  // Departments state
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptError, setDeptError] = useState<string | null>(null);
  const [deptSuccess, setDeptSuccess] = useState<string | null>(null);
  const [creatingDept, setCreatingDept] = useState(false);

  // Semesters & Sections state
  const [newSemesterName, setNewSemesterName] = useState('');
  const [semesterCatalogError, setSemesterCatalogError] = useState<string | null>(null);
  const [semesterCatalogSuccess, setSemesterCatalogSuccess] = useState<string | null>(null);
  const [creatingSemester, setCreatingSemester] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [sectionCatalogError, setSectionCatalogError] = useState<string | null>(null);
  const [sectionCatalogSuccess, setSectionCatalogSuccess] = useState<string | null>(null);
  const [creatingSection, setCreatingSection] = useState(false);

  // Courses catalog state
  const [newCourseCode, setNewCourseCode] = useState('');
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseDepartment, setNewCourseDepartment] = useState('');
  const [courseCatalogError, setCourseCatalogError] = useState<string | null>(null);
  const [courseCatalogSuccess, setCourseCatalogSuccess] = useState<string | null>(null);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [filterCourseDept, setFilterCourseDept] = useState('all');

  // Add Teacher (Pre-register with @iba-suk.edu.pk + OTP + Department Dropdown)
  const [teacherName, setTeacherName] = useState('');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherDepartment, setTeacherDepartment] = useState('');
  const [teacherError, setTeacherError] = useState<string | null>(null);
  const [teacherSuccess, setTeacherSuccess] = useState<string | null>(null);
  const [creatingTeacher, setCreatingTeacher] = useState(false);
  const [teacherOtpChallenge, setTeacherOtpChallenge] = useState<{
    challengeId: string;
    email: string;
  } | null>(null);
  const [teacherOtpInput, setTeacherOtpInput] = useState('');
  const [filterTeacherDept, setFilterTeacherDept] = useState('all');

  // Assign Teacher to Course Dropdown (filtered by Department!) + Semester + Section
  const [assignDepartment, setAssignDepartment] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [semester, setSemester] = useState('');
  const [section, setSection] = useState('');
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignSuccess, setAssignSuccess] = useState<string | null>(null);
  const [creatingAssign, setCreatingAssign] = useState(false);

  // Register Student (CMS 023-XX-XXXX + @iba-suk.edu.pk + OTP)
  const [cmsId, setCmsId] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentSemester, setStudentSemester] = useState('');
  const [enrollmentYear, setEnrollmentYear] = useState('2024');
  const [studentSection, setStudentSection] = useState('');
  const [studentError, setStudentError] = useState<string | null>(null);
  const [studentSuccess, setStudentSuccess] = useState<string | null>(null);
  const [creatingStudent, setCreatingStudent] = useState(false);
  const [studentOtpChallenge, setStudentOtpChallenge] = useState<{
    challengeId: string;
    email: string;
  } | null>(null);
  const [studentOtpInput, setStudentOtpInput] = useState('');

  // Student filters
  const [filterSemester, setFilterSemester] = useState('all');
  const [filterSection, setFilterSection] = useState('all');
  const [filterYear, setFilterYear] = useState('all');
  const [studentSearch, setStudentSearch] = useState('');

  // Inline section edit
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editSemester, setEditSemester] = useState('');
  const [editSection, setEditSection] = useState('');

  // Add New Admin (with OTP) & Self-Deactivate
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPasskey, setNewAdminPasskey] = useState('');
  const [newAdminError, setNewAdminError] = useState<string | null>(null);
  const [newAdminSuccess, setNewAdminSuccess] = useState<string | null>(null);
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [newAdminOtpChallenge, setNewAdminOtpChallenge] = useState<{
    challengeId: string;
    email: string;
  } | null>(null);
  const [newAdminOtpInput, setNewAdminOtpInput] = useState('');

  const [showRetireConfirm, setShowRetireConfirm] = useState(false);
  const [retireError, setRetireError] = useState<string | null>(null);
  const [retiring, setRetiring] = useState(false);

  const loadAdminData = useCallback(async () => {
    const headers = {
      Authorization: `Bearer ${adminToken}`,
      Accept: 'application/json',
    };
    try {
      const [admRes, deptRes, semRes, secRes, tRes, stRes, cRes, aRes, sRes] = await Promise.all([
        fetch('/api/admin/admins', { credentials: 'same-origin', headers }),
        fetch('/api/admin/departments', { credentials: 'same-origin', headers }),
        fetch('/api/admin/semesters', { credentials: 'same-origin', headers }),
        fetch('/api/admin/sections', { credentials: 'same-origin', headers }),
        fetch('/api/admin/teachers', { credentials: 'same-origin', headers }),
        fetch('/api/admin/students', { credentials: 'same-origin', headers }),
        fetch('/api/admin/courses', { credentials: 'same-origin', headers }),
        fetch('/api/admin/assignments', { credentials: 'same-origin', headers }),
        fetch('/api/admin/analytics', { credentials: 'same-origin', headers }),
      ]);
      if (tRes.status === 401 || admRes.status === 401) {
        onAdminSignOut();
        return;
      }
      if (admRes.ok) {
        const d = (await admRes.json()) as { admins: AdminAccount[] };
        setAdmins(d.admins);
      }
      if (deptRes.ok) {
        const d = (await deptRes.json()) as { departments: Department[] };
        setDepartments(d.departments);
        if (d.departments.length > 0) {
          setTeacherDepartment((prev) => prev || d.departments[0].name);
          setAssignDepartment((prev) => prev || d.departments[0].name);
        }
      }
      if (semRes.ok) {
        const d = (await semRes.json()) as { semesters: AcademicSemester[] };
        setSemesters(d.semesters);
        if (d.semesters.length > 0) {
          setSemester((prev) => prev || d.semesters[0].name);
          setStudentSemester((prev) => prev || d.semesters[0].name);
        }
      }
      if (secRes.ok) {
        const d = (await secRes.json()) as { sections: AcademicSection[] };
        setSections(d.sections);
        if (d.sections.length > 0) {
          setSection((prev) => prev || d.sections[0].name);
          setStudentSection((prev) => prev || d.sections[0].name);
        }
      }
      if (tRes.ok) {
        const d = (await tRes.json()) as { teachers: TeacherAccount[] };
        setTeachers(d.teachers);
      }
      if (stRes.ok) {
        const d = (await stRes.json()) as { students: StudentAccount[] };
        setStudents(d.students);
      }
      if (cRes.ok) {
        const d = (await cRes.json()) as { courses: CatalogCourse[] };
        setCourses(d.courses);
        if (d.courses.length > 0) {
          setSelectedCourseId((prev) => prev || d.courses[0].id);
        }
      }
      if (aRes.ok) {
        const d = (await aRes.json()) as { assignments: CourseAssignment[] };
        setAssignments(d.assignments);
      }
      if (sRes.ok) {
        const d = (await sRes.json()) as { summaries: CourseAttendanceSummary[] };
        setSummaries(d.summaries);
      }
    } catch {
      // Network error
    }
  }, [adminToken, onAdminSignOut]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  // Teachers belonging strictly to the selected department in Assign Courses
  const departmentTeachers = useMemo(() => {
    if (!assignDepartment) return [];
    const target = assignDepartment.trim().toLowerCase();
    return teachers.filter((tch) => tch.department.trim().toLowerCase() === target);
  }, [teachers, assignDepartment]);

  // Keep selectedTeacherId synchronized with departmentTeachers
  useEffect(() => {
    if (departmentTeachers.length === 0) {
      if (selectedTeacherId !== '') setSelectedTeacherId('');
      return;
    }
    const stillValid = departmentTeachers.some((tch) => tch.id === selectedTeacherId);
    if (!stillValid) {
      setSelectedTeacherId(departmentTeachers[0].id);
    }
  }, [departmentTeachers, selectedTeacherId]);

  const filteredTeachers = useMemo(() => {
    if (filterTeacherDept === 'all') return teachers;
    const target = filterTeacherDept.trim().toLowerCase();
    return teachers.filter((tch) => tch.department.trim().toLowerCase() === target);
  }, [teachers, filterTeacherDept]);

  const filteredCourses = useMemo(() => {
    if (filterCourseDept === 'all') return courses;
    const target = filterCourseDept.trim().toLowerCase();
    return courses.filter((c) => (c.department || '').trim().toLowerCase() === target);
  }, [courses, filterCourseDept]);

  // Order courses in Assign Courses so the selected department's courses appear first
  const orderedCoursesForAssign = useMemo(() => {
    if (!assignDepartment) return courses;
    const target = assignDepartment.trim().toLowerCase();
    const matching = courses.filter((c) => (c.department || '').trim().toLowerCase() === target);
    const others = courses.filter((c) => (c.department || '').trim().toLowerCase() !== target);
    return [...matching, ...others];
  }, [courses, assignDepartment]);

  // --- Department Handlers ---
  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeptError(null);
    setDeptSuccess(null);
    setCreatingDept(true);
    try {
      const res = await fetch('/api/admin/departments', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: deptName.trim(),
          code: deptCode.trim(),
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        department?: Department;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.department) {
        setDeptError(errorText || data?.error || 'Could not add department.');
        return;
      }
      setDepartments((prev) => [...prev, data.department!]);
      setTeacherDepartment((prev) => prev || data.department!.name);
      setAssignDepartment((prev) => prev || data.department!.name);
      setDeptName('');
      setDeptCode('');
      setDeptSuccess(`Department "${data.department.name}" added.`);
    } catch {
      setDeptError('Network error while adding department.');
    } finally {
      setCreatingDept(false);
    }
  };

  const handleDeleteDepartment = async (id: string) => {
    setDeptError(null);
    setDeptSuccess(null);
    const res = await fetch(`/api/admin/departments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
    });
    const { data, errorText } = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
    if (errorText || !res.ok) {
      setDeptError(errorText || data?.error || 'Could not remove department.');
      return;
    }
    setDepartments((prev) => prev.filter((d) => d.id !== id));
  };

  // --- Semesters & Sections Handlers ---
  const handleCreateSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    setSemesterCatalogError(null);
    setSemesterCatalogSuccess(null);
    setCreatingSemester(true);
    try {
      const res = await fetch('/api/admin/semesters', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ name: newSemesterName.trim() }),
      });
      const { data, errorText } = await parseJsonSafe<{
        semester?: AcademicSemester;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.semester) {
        setSemesterCatalogError(errorText || data?.error || 'Could not add semester.');
        return;
      }
      setSemesters((prev) => [...prev, data.semester!]);
      setSemester((prev) => prev || data.semester!.name);
      setStudentSemester((prev) => prev || data.semester!.name);
      setNewSemesterName('');
      setSemesterCatalogSuccess(`Semester "${data.semester.name}" added.`);
    } catch {
      setSemesterCatalogError('Network error while adding semester.');
    } finally {
      setCreatingSemester(false);
    }
  };

  const handleDeleteSemester = async (id: string) => {
    setSemesterCatalogError(null);
    const res = await fetch(`/api/admin/semesters/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setSemesters((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSectionCatalogError(null);
    setSectionCatalogSuccess(null);
    setCreatingSection(true);
    try {
      const res = await fetch('/api/admin/sections', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ name: newSectionName.trim() }),
      });
      const { data, errorText } = await parseJsonSafe<{
        section?: AcademicSection;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.section) {
        setSectionCatalogError(errorText || data?.error || 'Could not add section.');
        return;
      }
      setSections((prev) => [...prev, data.section!]);
      setSection((prev) => prev || data.section!.name);
      setStudentSection((prev) => prev || data.section!.name);
      setNewSectionName('');
      setSectionCatalogSuccess(`Section "${data.section.name}" added.`);
    } catch {
      setSectionCatalogError('Network error while adding section.');
    } finally {
      setCreatingSection(false);
    }
  };

  const handleDeleteSection = async (id: string) => {
    setSectionCatalogError(null);
    const res = await fetch(`/api/admin/sections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setSections((prev) => prev.filter((s) => s.id !== id));
    }
  };

  // --- Course Catalog Handlers ---
  const handleAddCourseToCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    setCourseCatalogError(null);
    setCourseCatalogSuccess(null);
    setCreatingCourse(true);
    try {
      const res = await fetch('/api/admin/courses', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          courseCode: newCourseCode.trim(),
          courseTitle: newCourseTitle.trim(),
          department: newCourseDepartment.trim(),
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        course?: CatalogCourse;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.course) {
        setCourseCatalogError(errorText || data?.error || 'Could not add course.');
        return;
      }
      setCourses((prev) => [...prev, data.course!]);
      setSelectedCourseId(data.course.id);
      setNewCourseCode('');
      setNewCourseTitle('');
      setCourseCatalogSuccess(
        `Course "${data.course.courseCode} — ${data.course.courseTitle}" added.`
      );
    } catch {
      setCourseCatalogError('Network error while adding course.');
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleDeleteCourse = async (id: string) => {
    const res = await fetch(`/api/admin/courses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
    });
    if (res.ok) {
      setCourses((prev) => prev.filter((c) => c.id !== id));
    }
  };

  // --- Teacher OTP Handlers ---
  const sendTeacherOtp = async () => {
    setTeacherError(null);
    setTeacherSuccess(null);
    const emailTrimmed = teacherEmail.trim().toLowerCase();
    if (!emailTrimmed.endsWith('@iba-suk.edu.pk')) {
      setTeacherError('Teacher email must end with @iba-suk.edu.pk.');
      return;
    }
    if (!teacherDepartment.trim()) {
      setTeacherError('Please select a department first.');
      return;
    }

    setCreatingTeacher(true);
    try {
      const res = await fetch('/api/admin/teachers/request-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: teacherName.trim(),
          email: emailTrimmed,
          department: teacherDepartment.trim(),
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        challengeId?: string;
        email?: string;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.challengeId) {
        setTeacherError(errorText || data?.error || 'Could not send teacher verification OTP.');
        return;
      }
      setTeacherOtpInput('');
      setTeacherOtpChallenge({
        challengeId: data.challengeId,
        email: data.email || emailTrimmed,
      });
    } catch {
      setTeacherError('Network error while sending teacher verification OTP.');
    } finally {
      setCreatingTeacher(false);
    }
  };

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendTeacherOtp();
  };

  const handleVerifyTeacherOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherOtpChallenge) return;
    setTeacherError(null);
    const code = teacherOtpInput.trim();
    if (!/^\d{6}$/.test(code)) {
      setTeacherError('Please enter the 6-digit OTP code sent to the teacher email.');
      return;
    }

    setCreatingTeacher(true);
    try {
      const res = await fetch('/api/admin/teachers/verify-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          challengeId: teacherOtpChallenge.challengeId,
          otp: code,
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        teacher?: TeacherAccount;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.teacher) {
        setTeacherError(errorText || data?.error || 'Could not verify OTP.');
        return;
      }
      setTeacherName('');
      setTeacherEmail('');
      setTeacherOtpInput('');
      setTeacherOtpChallenge(null);
      setTeacherSuccess(t.otpVerifiedAddedNotice);
      setTeachers((prev) => [data.teacher!, ...prev]);
      setAssignDepartment(data.teacher.department);
      setSelectedTeacherId(data.teacher.id);
    } catch {
      setTeacherError('Network error while verifying teacher OTP.');
    } finally {
      setCreatingTeacher(false);
    }
  };

  const handleDeleteTeacher = async (id: string) => {
    const res = await fetch(`/api/admin/teachers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setTeachers((prev) => prev.filter((tch) => tch.id !== id));
      setAssignments((prev) => prev.filter((a) => a.teacherId !== id));
    }
  };

  // --- Assignment Handlers ---
  const handleAssignCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssignError(null);
    setAssignSuccess(null);
    setCreatingAssign(true);
    try {
      const res = await fetch('/api/admin/assignments', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          department: assignDepartment.trim(),
          teacherId: selectedTeacherId,
          courseId: selectedCourseId,
          semester: semester.trim(),
          section: section.trim(),
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        assignment?: CourseAssignment;
        error?: string;
      }>(res);
      if (errorText || !res.ok) {
        setAssignError(errorText || data?.error || 'Could not assign course.');
        return;
      }
      setAssignSuccess('Course assigned successfully.');
      await loadAdminData();
    } catch {
      setAssignError('Network error while assigning course.');
    } finally {
      setCreatingAssign(false);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    const res = await fetch(`/api/admin/assignments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setAssignments((prev) => prev.filter((a) => a.id !== id));
    }
  };

  // --- Student OTP Handlers ---
  const sendStudentOtp = async () => {
    setStudentError(null);
    setStudentSuccess(null);

    if (!/^\d{3}-\d{2}-\d{4}$/.test(cmsId.trim())) {
      setStudentError('CMS ID must follow 3-2-4 pattern (e.g. 023-24-0324).');
      return;
    }
    const emailTrimmed = studentEmail.trim().toLowerCase();
    if (!emailTrimmed.endsWith('@iba-suk.edu.pk')) {
      setStudentError('Student email must end with @iba-suk.edu.pk.');
      return;
    }

    setCreatingStudent(true);
    try {
      const res = await fetch('/api/admin/students/request-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          cmsId: cmsId.trim(),
          name: studentName.trim(),
          email: emailTrimmed,
          semester: studentSemester.trim(),
          enrollmentYear: Number(enrollmentYear),
          section: studentSection.trim(),
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        challengeId?: string;
        email?: string;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.challengeId) {
        setStudentError(errorText || data?.error || 'Could not send student verification OTP.');
        return;
      }
      setStudentOtpInput('');
      setStudentOtpChallenge({
        challengeId: data.challengeId,
        email: data.email || emailTrimmed,
      });
    } catch {
      setStudentError('Network error while sending student verification OTP.');
    } finally {
      setCreatingStudent(false);
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendStudentOtp();
  };

  const handleVerifyStudentOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentOtpChallenge) return;
    setStudentError(null);
    const code = studentOtpInput.trim();
    if (!/^\d{6}$/.test(code)) {
      setStudentError('Please enter the 6-digit OTP code sent to the student email.');
      return;
    }

    setCreatingStudent(true);
    try {
      const res = await fetch('/api/admin/students/verify-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          challengeId: studentOtpChallenge.challengeId,
          otp: code,
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        student?: StudentAccount;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.student) {
        setStudentError(errorText || data?.error || 'Could not verify student OTP.');
        return;
      }
      setCmsId('');
      setStudentName('');
      setStudentEmail('');
      setStudentOtpInput('');
      setStudentOtpChallenge(null);
      setStudentSuccess(t.otpVerifiedAddedNotice);
      setStudents((prev) => [data.student!, ...prev]);
    } catch {
      setStudentError('Network error while verifying student OTP.');
    } finally {
      setCreatingStudent(false);
    }
  };

  const handleSaveReclassify = async (id: string) => {
    const res = await fetch(`/api/admin/students/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        semester: editSemester.trim(),
        section: editSection.trim(),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { student: StudentAccount };
      setStudents((prev) => prev.map((s) => (s.id === id ? data.student : s)));
      setEditingStudentId(null);
    }
  };

  const handleDeleteStudent = async (id: string) => {
    const res = await fetch(`/api/admin/students/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setStudents((prev) => prev.filter((s) => s.id !== id));
    }
  };

  // --- Admin OTP Handlers ---
  const sendNewAdminOtp = async () => {
    setNewAdminError(null);
    setNewAdminSuccess(null);
    const emailTrimmed = newAdminEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTrimmed)) {
      setNewAdminError('Please enter a valid admin email address.');
      return;
    }

    setCreatingAdmin(true);
    try {
      const res = await fetch('/api/admin/admins/request-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: newAdminName.trim(),
          email: emailTrimmed,
          passkey: newAdminPasskey,
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        challengeId?: string;
        email?: string;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.challengeId) {
        setNewAdminError(errorText || data?.error || 'Could not send admin verification OTP.');
        return;
      }
      setNewAdminOtpInput('');
      setNewAdminOtpChallenge({
        challengeId: data.challengeId,
        email: data.email || emailTrimmed,
      });
    } catch {
      setNewAdminError('Network error while sending admin verification OTP.');
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendNewAdminOtp();
  };

  const handleVerifyNewAdminOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminOtpChallenge) return;
    setNewAdminError(null);
    const code = newAdminOtpInput.trim();
    if (!/^\d{6}$/.test(code)) {
      setNewAdminError('Please enter the 6-digit OTP code sent to the admin email.');
      return;
    }

    setCreatingAdmin(true);
    try {
      const res = await fetch('/api/admin/admins/verify-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          challengeId: newAdminOtpChallenge.challengeId,
          otp: code,
        }),
      });
      const { data, errorText } = await parseJsonSafe<{
        admin?: AdminAccount;
        error?: string;
      }>(res);
      if (errorText || !res.ok || !data?.admin) {
        setNewAdminError(errorText || data?.error || 'Could not verify admin OTP.');
        return;
      }
      setNewAdminName('');
      setNewAdminEmail('');
      setNewAdminPasskey('');
      setNewAdminOtpInput('');
      setNewAdminOtpChallenge(null);
      setNewAdminSuccess(t.otpVerifiedAddedNotice);
      setAdmins((prev) => [data.admin!, ...prev]);
    } catch {
      setNewAdminError('Network error while verifying admin OTP.');
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleRetireSelf = async () => {
    setRetireError(null);
    setRetiring(true);
    try {
      const res = await fetch('/api/admin/admins/deactivate-self', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${adminToken}`, Accept: 'application/json' },
      });
      const { data, errorText } = await parseJsonSafe<{ error?: string }>(res);
      if (errorText || !res.ok) {
        setRetireError(errorText || data?.error || 'Could not deactivate account.');
        return;
      }
      onAdminSignOut();
    } catch {
      setRetireError('Network error while deactivating account.');
    } finally {
      setRetiring(false);
    }
  };

  const semesterOptions = useMemo(
    () => Array.from(new Set(students.map((s) => s.semester))).sort(),
    [students]
  );
  const sectionOptions = useMemo(
    () => Array.from(new Set(students.map((s) => s.section))).sort(),
    [students]
  );
  const yearOptions = useMemo(
    () => Array.from(new Set(students.map((s) => String(s.enrollmentYear)))).sort(),
    [students]
  );

  const filteredStudents = useMemo(() => {
    return students.filter((st) => {
      if (filterSemester !== 'all' && st.semester !== filterSemester) return false;
      if (filterSection !== 'all' && st.section !== filterSection) return false;
      if (filterYear !== 'all' && String(st.enrollmentYear) !== filterYear) return false;
      if (studentSearch.trim()) {
        const q = studentSearch.trim().toLowerCase();
        return (
          st.name.toLowerCase().includes(q) ||
          st.cmsId.toLowerCase().includes(q) ||
          (st.username && st.username.toLowerCase().includes(q)) ||
          st.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, filterSemester, filterSection, filterYear, studentSearch]);

  const activeAdminCount = admins.filter((a) => a.active).length;

  const sidebarItems: {
    id: AdminSection;
    label: string;
    count: number;
    icon: typeof Building2;
  }[] = [
    {
      id: 'departments',
      label: t.adminTabDepartments,
      count: departments.length,
      icon: Building2,
    },
    {
      id: 'terms',
      label: t.adminTabTerms,
      count: semesters.length + sections.length,
      icon: Layers,
    },
    {
      id: 'courses',
      label: t.adminTabCourses,
      count: courses.length,
      icon: BookOpen,
    },
    {
      id: 'teachers',
      label: t.adminTabTeachers,
      count: teachers.length,
      icon: UserPlus,
    },
    {
      id: 'assignments',
      label: t.adminTabAssignments,
      count: assignments.length,
      icon: ClipboardList,
    },
    {
      id: 'students',
      label: t.adminTabStudents,
      count: students.length,
      icon: GraduationCap,
    },
    {
      id: 'admins',
      label: t.adminTabAdmins,
      count: activeAdminCount,
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
          {t.adminPortalTitle}
        </h2>
        <p className="text-sm text-slate-600 mt-1">{t.adminPortalSubtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar Navigation */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 space-y-2 lg:sticky lg:top-20">
          <div className="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {t.adminSidebarTitle}
          </div>
          <nav className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-col gap-1">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-between gap-2 text-start cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] shrink-0 ${
                      isActive ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Admin Content Area */}
        <div className="lg:col-span-9 space-y-6">
          {/* SECTION 1: Departments */}
          {activeSection === 'departments' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleCreateDepartment}
                className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2 text-slate-900">
                  <Building2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <h3 className="text-base font-semibold">{t.addDepartmentTitle}</h3>
                </div>

                {deptSuccess && (
                  <p className="text-xs text-emerald-700 font-medium">{deptSuccess}</p>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t.departmentNameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    placeholder={t.departmentNamePlaceholder}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t.departmentCodeLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
                    placeholder={t.departmentCodePlaceholder}
                    dir="ltr"
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>

                {deptError && (
                  <p className="text-xs text-red-600" role="alert">
                    {deptError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={creatingDept}
                  className="w-full h-10 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>{t.addDepartmentBtn}</span>
                </button>
              </form>

              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-slate-600 shrink-0" />
                    <h3 className="text-base font-semibold text-slate-900">
                      {t.registeredDepartmentsTitle}
                    </h3>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {departments.length}
                  </span>
                </div>

                {departments.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    {t.noDepartmentsYet}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500">
                          <th className="py-2.5 px-4 text-start">{t.departmentCodeLabel}</th>
                          <th className="py-2.5 px-4 text-start">{t.departmentNameLabel}</th>
                          <th className="py-2.5 px-4 text-end">{t.adminTabTeachers}</th>
                          <th className="py-2.5 px-4 text-end">{t.adminTabCourses}</th>
                          <th className="py-2.5 px-4 text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {departments.map((d) => {
                          const deptTeacherCount = teachers.filter(
                            (tch) =>
                              tch.department.trim().toLowerCase() === d.name.trim().toLowerCase()
                          ).length;
                          const deptCourseCount = courses.filter(
                            (c) =>
                              (c.department || '').trim().toLowerCase() ===
                              d.name.trim().toLowerCase()
                          ).length;
                          return (
                            <tr key={d.id} className="hover:bg-slate-50/70">
                              <td
                                className="py-2.5 px-4 font-mono font-semibold text-slate-900"
                                dir="ltr"
                              >
                                {d.code}
                              </td>
                              <td className="py-2.5 px-4 font-semibold text-slate-800">{d.name}</td>
                              <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-600">
                                {deptTeacherCount}
                              </td>
                              <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-600">
                                {deptCourseCount}
                              </td>
                              <td className="py-2.5 px-4 text-end">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDepartment(d.id)}
                                  className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{t.removeBtn}</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 1B: Semesters & Sections */}
          {activeSection === 'terms' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Semesters Column */}
              <div className="xl:col-span-6 space-y-6">
                <form
                  onSubmit={handleCreateSemester}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 text-slate-900">
                    <Layers className="w-4 h-4 text-emerald-600 shrink-0" />
                    <h3 className="text-base font-semibold">{t.addSemesterTitle}</h3>
                  </div>

                  {semesterCatalogSuccess && (
                    <p className="text-xs text-emerald-700 font-medium">
                      {semesterCatalogSuccess}
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t.semesterLabel}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={1}
                      maxLength={40}
                      value={newSemesterName}
                      onChange={(e) => setNewSemesterName(e.target.value)}
                      placeholder={t.semesterOptionNamePlaceholder}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  {semesterCatalogError && (
                    <p className="text-xs text-red-600" role="alert">
                      {semesterCatalogError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={creatingSemester}
                    className="w-full h-10 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>{t.addSemesterBtn}</span>
                  </button>
                </form>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-slate-900">
                      {t.registeredSemestersTitle}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {semesters.length}
                    </span>
                  </div>
                  {semesters.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {t.noSemestersYet}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500">
                            <th className="py-2.5 px-4 text-start">{t.semesterLabel}</th>
                            <th className="py-2.5 px-4 text-end">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {semesters.map((sem) => (
                            <tr key={sem.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4 font-semibold text-slate-800">
                                {sem.name}
                              </td>
                              <td className="py-2.5 px-4 text-end">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSemester(sem.id)}
                                  className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{t.removeBtn}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Sections Column */}
              <div className="xl:col-span-6 space-y-6">
                <form
                  onSubmit={handleCreateSection}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 text-slate-900">
                    <Layers className="w-4 h-4 text-emerald-600 shrink-0" />
                    <h3 className="text-base font-semibold">{t.addSectionTitle}</h3>
                  </div>

                  {sectionCatalogSuccess && (
                    <p className="text-xs text-emerald-700 font-medium">
                      {sectionCatalogSuccess}
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t.sectionLabel}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={1}
                      maxLength={30}
                      value={newSectionName}
                      onChange={(e) => setNewSectionName(e.target.value)}
                      placeholder={t.sectionOptionNamePlaceholder}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  {sectionCatalogError && (
                    <p className="text-xs text-red-600" role="alert">
                      {sectionCatalogError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={creatingSection}
                    className="w-full h-10 px-4 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>{t.addSectionBtn}</span>
                  </button>
                </form>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-slate-900">
                      {t.registeredSectionsTitle}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {sections.length}
                    </span>
                  </div>
                  {sections.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">{t.noSectionsYet}</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500">
                            <th className="py-2.5 px-4 text-start">{t.sectionLabel}</th>
                            <th className="py-2.5 px-4 text-end">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {sections.map((sec) => (
                            <tr key={sec.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4 font-semibold text-slate-800">
                                {sec.name}
                              </td>
                              <td className="py-2.5 px-4 text-end">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSection(sec.id)}
                                  className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{t.removeBtn}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: Courses Catalog */}
          {activeSection === 'courses' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleAddCourseToCatalog}
                className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2 text-slate-900">
                  <BookOpen className="w-4 h-4 text-emerald-600 shrink-0" />
                  <h3 className="text-base font-semibold">{t.addNewCourseTitle}</h3>
                </div>

                {courseCatalogSuccess && (
                  <p className="text-xs text-emerald-700 font-medium">{courseCatalogSuccess}</p>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t.courseCodeLabel}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={30}
                    value={newCourseCode}
                    onChange={(e) => setNewCourseCode(e.target.value.toUpperCase())}
                    placeholder={t.courseCodePlaceholder}
                    dir="ltr"
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t.courseTitleLabel}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={newCourseTitle}
                    onChange={(e) => setNewCourseTitle(e.target.value)}
                    placeholder={t.courseTitlePlaceholder}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t.courseDepartmentLabel}
                  </label>
                  <select
                    value={newCourseDepartment}
                    onChange={(e) => setNewCourseDepartment(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  >
                    <option value="">{t.allDepartmentsOption}</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>

                {courseCatalogError && (
                  <p className="text-xs text-red-600" role="alert">
                    {courseCatalogError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={creatingCourse}
                  className="w-full h-10 px-4 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>{t.addCourseCatalogBtn}</span>
                </button>
              </form>

              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-slate-600 shrink-0" />
                    <h3 className="text-base font-semibold text-slate-900">
                      {t.registeredCoursesTitle}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      ({filteredCourses.length})
                    </span>
                  </div>
                  <select
                    value={filterCourseDept}
                    onChange={(e) => setFilterCourseDept(e.target.value)}
                    className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="all">{t.filterDepartmentAll}</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                {filteredCourses.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">{t.noCoursesYet}</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500">
                          <th className="py-2.5 px-4 text-start">{t.courseCodeLabel}</th>
                          <th className="py-2.5 px-4 text-start">{t.courseTitleLabel}</th>
                          <th className="py-2.5 px-4 text-start">{t.teacherDepartmentLabel}</th>
                          <th className="py-2.5 px-4 text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredCourses.map((c) => (
                          <tr key={c.id} className="hover:bg-slate-50/70">
                            <td
                              className="py-2.5 px-4 font-mono font-semibold text-slate-900"
                              dir="ltr"
                            >
                              {c.courseCode}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-800">
                              {c.courseTitle}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600">
                              {c.department || t.allDepartmentsOption}
                            </td>
                            <td className="py-2.5 px-4 text-end">
                              <button
                                type="button"
                                onClick={() => handleDeleteCourse(c.id)}
                                className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{t.removeBtn}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 3: Add & Manage Teachers (with Department Dropdown) */}
          {activeSection === 'teachers' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <div className="xl:col-span-5">
                {teacherOtpChallenge ? (
                  <form
                    onSubmit={handleVerifyTeacherOtp}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                  >
                    <div className="flex items-center gap-2 text-slate-900">
                      <UserPlus className="w-4 h-4 text-emerald-600 shrink-0" />
                      <h3 className="text-base font-semibold">{t.addTeacherTitle}</h3>
                    </div>

                    <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/70 space-y-1 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-emerald-900">
                        <MailCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          {t.otpSentNotice}{' '}
                          <span className="font-mono" dir="ltr">
                            {teacherOtpChallenge.email}
                          </span>
                        </span>
                      </div>
                      <p className="text-emerald-800 ps-6">{t.otpCheckInboxHint}</p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.otpCodeLabel}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        required
                        value={teacherOtpInput}
                        onChange={(e) =>
                          setTeacherOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder={t.otpCodePlaceholder}
                        dir="ltr"
                        className="w-full h-11 px-3 text-center text-base font-mono tracking-[0.4em] bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    {teacherError && (
                      <p className="text-xs text-red-600" role="alert">
                        {teacherError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={creatingTeacher || teacherOtpInput.length !== 6}
                      className="w-full h-10 px-4 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound className="w-4 h-4 shrink-0" />
                      <span>{creatingTeacher ? t.verifyingOtpBtn : t.verifyAndRegisterBtn}</span>
                    </button>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setTeacherOtpChallenge(null);
                          setTeacherOtpInput('');
                          setTeacherError(null);
                        }}
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>{t.editDetailsBtn}</span>
                      </button>
                      <button
                        type="button"
                        disabled={creatingTeacher}
                        onClick={() => void sendTeacherOtp()}
                        className="text-emerald-700 hover:underline font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {t.resendOtpBtn}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form
                    onSubmit={handleCreateTeacher}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                  >
                    <div className="flex items-center gap-2 text-slate-900">
                      <UserPlus className="w-4 h-4 text-emerald-600 shrink-0" />
                      <h3 className="text-base font-semibold">{t.addTeacherTitle}</h3>
                    </div>

                    {teacherSuccess && (
                      <p className="text-xs text-emerald-700 font-medium">{teacherSuccess}</p>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.teacherFullNameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={teacherName}
                        onChange={(e) => setTeacherName(e.target.value)}
                        placeholder="Prof. Tariq Mahmood"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.teacherEmailLabel}
                      </label>
                      <input
                        type="email"
                        required
                        value={teacherEmail}
                        onChange={(e) => setTeacherEmail(e.target.value)}
                        placeholder={t.teacherEmailPlaceholder}
                        dir="ltr"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-slate-700">
                          {t.teacherDepartmentLabel}
                        </label>
                        <button
                          type="button"
                          onClick={() => setActiveSection('departments')}
                          className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                        >
                          + {t.addDepartmentBtn}
                        </button>
                      </div>
                      <select
                        required
                        value={teacherDepartment}
                        onChange={(e) => setTeacherDepartment(e.target.value)}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      >
                        <option value="" disabled>
                          {t.selectDepartmentPlaceholder}
                        </option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.name}>
                            {d.name} ({d.code})
                          </option>
                        ))}
                      </select>
                    </div>

                    {teacherError && (
                      <p className="text-xs text-red-600" role="alert">
                        {teacherError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={creatingTeacher || departments.length === 0}
                      className="w-full h-10 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      {creatingTeacher ? t.sendingOtpBtn : t.sendOtpBtn}
                    </button>
                  </form>
                )}
              </div>

              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-slate-600 shrink-0" />
                    <h3 className="text-base font-semibold text-slate-900">
                      {t.registeredTeachersTitle}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      ({filteredTeachers.length})
                    </span>
                  </div>
                  <select
                    value={filterTeacherDept}
                    onChange={(e) => setFilterTeacherDept(e.target.value)}
                    className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="all">{t.filterDepartmentAll}</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                {filteredTeachers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">{t.noTeachersYet}</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-4 text-start">{t.teacherFullNameLabel}</th>
                          <th className="py-2.5 px-4 text-start">Email / Username</th>
                          <th className="py-2.5 px-4 text-start">{t.colStatus}</th>
                          <th className="py-2.5 px-4 text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredTeachers.map((tch) => (
                          <tr key={tch.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-slate-900">{tch.name}</div>
                              <div className="text-slate-500">{tch.department}</div>
                            </td>
                            <td className="py-2.5 px-4" dir="ltr">
                              <div className="text-slate-800">{tch.email}</div>
                              {tch.username && (
                                <div className="font-mono text-slate-500">@{tch.username}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-4">
                              {tch.accountActivated ? (
                                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{t.accountActivatedBadge}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>{t.accountPendingBadge}</span>
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-end">
                              <button
                                type="button"
                                onClick={() => handleDeleteTeacher(tch.id)}
                                className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{t.removeBtn}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 4: Assign Courses (Department Dropdown + Filtered Teacher Dropdown + Course Dropdown) */}
          {activeSection === 'assignments' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleAssignCourse}
                className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2 text-slate-900">
                  <ClipboardList className="w-4 h-4 text-emerald-600 shrink-0" />
                  <h3 className="text-base font-semibold">{t.assignCourseTitle}</h3>
                </div>

                {assignSuccess && (
                  <p className="text-xs text-emerald-700 font-medium">{assignSuccess}</p>
                )}

                {/* Department Dropdown */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      {t.selectDepartmentLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() => setActiveSection('departments')}
                      className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                    >
                      + {t.addDepartmentBtn}
                    </button>
                  </div>
                  <select
                    required
                    value={assignDepartment}
                    onChange={(e) => {
                      setAssignDepartment(e.target.value);
                      setAssignError(null);
                    }}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  >
                    <option value="" disabled>
                      {t.selectDepartmentPlaceholder}
                    </option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Teacher Dropdown (Strictly filtered to selected Department) */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t.selectTeacherLabel}
                  </label>
                  <select
                    required
                    value={selectedTeacherId}
                    onChange={(e) => setSelectedTeacherId(e.target.value)}
                    disabled={departmentTeachers.length === 0}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    {departmentTeachers.length === 0 ? (
                      <option value="">{t.noTeachersInDeptHint}</option>
                    ) : (
                      departmentTeachers.map((tch) => (
                        <option key={tch.id} value={tch.id}>
                          {tch.name} ({tch.email})
                        </option>
                      ))
                    )}
                  </select>
                  {departmentTeachers.length === 0 && (
                    <p className="text-[11px] text-amber-700 mt-1">
                      {t.noTeachersInDeptHint}{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setTeacherDepartment(assignDepartment);
                          setActiveSection('teachers');
                        }}
                        className="font-semibold underline cursor-pointer"
                      >
                        {t.createTeacherBtn}
                      </button>
                    </p>
                  )}
                </div>

                {/* Course Catalog Dropdown */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      {t.selectCourseLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setNewCourseDepartment(assignDepartment);
                        setActiveSection('courses');
                      }}
                      className="text-[11px] font-medium text-emerald-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{t.addNewCourseTitle}</span>
                    </button>
                  </div>
                  <select
                    required
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  >
                    <option value="" disabled>
                      {t.selectCoursePlaceholder}
                    </option>
                    {orderedCoursesForAssign.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.courseCode} — {c.courseTitle}
                        {c.department ? ` (${c.department})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-slate-700">
                        {t.semesterLabel}
                      </label>
                      <button
                        type="button"
                        onClick={() => setActiveSection('terms')}
                        className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                      >
                        + {t.addSemesterBtn}
                      </button>
                    </div>
                    <select
                      required
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    >
                      <option value="" disabled>
                        {t.selectSemesterPlaceholder}
                      </option>
                      {semesters.map((sem) => (
                        <option key={sem.id} value={sem.name}>
                          {sem.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-slate-700">
                        {t.sectionLabel}
                      </label>
                      <button
                        type="button"
                        onClick={() => setActiveSection('terms')}
                        className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                      >
                        + {t.addSectionBtn}
                      </button>
                    </div>
                    <select
                      required
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    >
                      <option value="" disabled>
                        {t.selectSectionPlaceholder}
                      </option>
                      {sections.map((sec) => (
                        <option key={sec.id} value={sec.name}>
                          {sec.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {assignError && (
                  <p className="text-xs text-red-600" role="alert">
                    {assignError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={
                    creatingAssign ||
                    departmentTeachers.length === 0 ||
                    !selectedTeacherId ||
                    courses.length === 0
                  }
                  className="w-full h-10 px-4 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {t.assignCourseBtn}
                </button>
              </form>

              <div className="xl:col-span-7 space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-slate-900">
                      {t.assignedCoursesTitle}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {assignments.length}
                    </span>
                  </div>

                  {assignments.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {t.noAssignmentsYet}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                            <th className="py-2.5 px-4 text-start">{t.courseCodeLabel}</th>
                            <th className="py-2.5 px-4 text-start">{t.teacherDepartmentLabel}</th>
                            <th className="py-2.5 px-4 text-start">{t.semesterLabel}</th>
                            <th className="py-2.5 px-4 text-start">{t.sectionLabel}</th>
                            <th className="py-2.5 px-4 text-start">{t.selectTeacherLabel}</th>
                            <th className="py-2.5 px-4 text-end">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {assignments.map((a) => (
                            <tr key={a.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4">
                                <div className="font-mono font-semibold text-slate-900" dir="ltr">
                                  {a.courseCode}
                                </div>
                                <div className="text-slate-500">{a.courseTitle}</div>
                              </td>
                              <td className="py-2.5 px-4 text-slate-600">
                                {a.department || '—'}
                              </td>
                              <td className="py-2.5 px-4 text-slate-700">{a.semester}</td>
                              <td className="py-2.5 px-4 font-medium text-slate-700">
                                {a.section}
                              </td>
                              <td className="py-2.5 px-4 text-slate-900 font-medium">
                                {a.teacherName}
                              </td>
                              <td className="py-2.5 px-4 text-end">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAssignment(a.id)}
                                  className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{t.removeBtn}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {summaries.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200">
                      <h3 className="text-base font-semibold text-slate-900">{t.analyticsTitle}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{t.analyticsSubtitle}</p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-start border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                            <th className="py-2.5 px-4 text-start">{t.courseCodeLabel}</th>
                            <th className="py-2.5 px-4 text-start">{t.selectTeacherLabel}</th>
                            <th className="py-2.5 px-4 text-end">{t.colSessionsHeld}</th>
                            <th className="py-2.5 px-4 text-end">{t.studentsPresent}</th>
                            <th className="py-2.5 px-4 text-end">{t.attemptsRejected}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {summaries.map((sum) => (
                            <tr key={sum.assignmentId} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4">
                                <span className="font-mono font-semibold text-slate-900" dir="ltr">
                                  {sum.courseCode}
                                </span>{' '}
                                <span className="text-slate-500">
                                  · {sum.semester} · {sum.section}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-slate-700">{sum.teacherName}</td>
                              <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-700">
                                {sum.totalSessions}
                              </td>
                              <td className="py-2.5 px-4 text-end font-mono tabular-nums font-semibold text-emerald-700">
                                {sum.totalPresent}
                              </td>
                              <td className="py-2.5 px-4 text-end font-mono tabular-nums font-semibold text-red-600">
                                {sum.totalRejected}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 5: Students & Section Classification */}
          {activeSection === 'students' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {studentOtpChallenge ? (
                <form
                  onSubmit={handleVerifyStudentOtp}
                  className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 text-slate-900">
                    <GraduationCap className="w-4 h-4 text-emerald-600 shrink-0" />
                    <h3 className="text-base font-semibold">{t.registerStudentTitle}</h3>
                  </div>

                  <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/70 space-y-1 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-emerald-900">
                      <MailCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        {t.otpSentNotice}{' '}
                        <span className="font-mono" dir="ltr">
                          {studentOtpChallenge.email}
                        </span>
                      </span>
                    </div>
                    <p className="text-emerald-800 ps-6">{t.otpCheckInboxHint}</p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t.otpCodeLabel}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={studentOtpInput}
                      onChange={(e) =>
                        setStudentOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder={t.otpCodePlaceholder}
                      dir="ltr"
                      className="w-full h-11 px-3 text-center text-base font-mono tracking-[0.4em] bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  {studentError && (
                    <p className="text-xs text-red-600" role="alert">
                      {studentError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={creatingStudent || studentOtpInput.length !== 6}
                    className="w-full h-10 px-4 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>{creatingStudent ? t.verifyingOtpBtn : t.verifyAndRegisterBtn}</span>
                  </button>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setStudentOtpChallenge(null);
                        setStudentOtpInput('');
                        setStudentError(null);
                      }}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{t.editDetailsBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={creatingStudent}
                      onClick={() => void sendStudentOtp()}
                      className="text-emerald-700 hover:underline font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t.resendOtpBtn}
                    </button>
                  </div>
                </form>
              ) : (
                <form
                  onSubmit={handleCreateStudent}
                  className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 text-slate-900">
                    <GraduationCap className="w-4 h-4 text-emerald-600 shrink-0" />
                    <h3 className="text-base font-semibold">{t.registerStudentTitle}</h3>
                  </div>

                  {studentSuccess && (
                    <p className="text-xs text-emerald-700 font-medium">{studentSuccess}</p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.cmsIdLabel}
                      </label>
                      <input
                        type="text"
                        required
                        value={cmsId}
                        onChange={(e) => setCmsId(e.target.value)}
                        placeholder={t.cmsIdPlaceholder}
                        dir="ltr"
                        className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.studentFullNameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        placeholder={t.studentFullNamePlaceholder}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t.studentEmailLabel}
                    </label>
                    <input
                      type="email"
                      required
                      value={studentEmail}
                      onChange={(e) => setStudentEmail(e.target.value)}
                      placeholder={t.studentEmailPlaceholder}
                      dir="ltr"
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-slate-700">
                          {t.semesterLabel}
                        </label>
                        <button
                          type="button"
                          onClick={() => setActiveSection('terms')}
                          className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                      <select
                        required
                        value={studentSemester}
                        onChange={(e) => setStudentSemester(e.target.value)}
                        className="w-full h-10 px-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      >
                        <option value="" disabled>
                          {t.selectSemesterPlaceholder}
                        </option>
                        {semesters.map((sem) => (
                          <option key={sem.id} value={sem.name}>
                            {sem.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.enrollmentYearLabel}
                      </label>
                      <select
                        required
                        value={enrollmentYear}
                        onChange={(e) => setEnrollmentYear(e.target.value)}
                        dir="ltr"
                        className="w-full h-10 px-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      >
                        <option value="" disabled>
                          {t.selectYearPlaceholder}
                        </option>
                        {ENROLLMENT_YEAR_OPTIONS.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-slate-700">
                          {t.sectionLabel}
                        </label>
                        <button
                          type="button"
                          onClick={() => setActiveSection('terms')}
                          className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                      <select
                        required
                        value={studentSection}
                        onChange={(e) => setStudentSection(e.target.value)}
                        className="w-full h-10 px-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      >
                        <option value="" disabled>
                          {t.selectSectionPlaceholder}
                        </option>
                        {sections.map((sec) => (
                          <option key={sec.id} value={sec.name}>
                            {sec.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {studentError && (
                    <p className="text-xs text-red-600" role="alert">
                      {studentError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={creatingStudent}
                    className="w-full h-10 px-4 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {creatingStudent ? t.sendingOtpBtn : t.sendOtpBtn}
                  </button>
                </form>
              )}

              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-slate-900">
                      {t.classifiedStudentsTitle}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {filteredStudents.length} / {students.length}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder={t.searchStudentsPlaceholder}
                        className="w-full h-8 ps-8 pe-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <select
                      value={filterSemester}
                      onChange={(e) => setFilterSemester(e.target.value)}
                      className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="all">{t.filterSemesterAll}</option>
                      {semesterOptions.map((sem) => (
                        <option key={sem} value={sem}>
                          {sem}
                        </option>
                      ))}
                    </select>
                    <select
                      value={filterSection}
                      onChange={(e) => setFilterSection(e.target.value)}
                      className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="all">{t.filterSectionAll}</option>
                      {sectionOptions.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                    </select>
                    <select
                      value={filterYear}
                      onChange={(e) => setFilterYear(e.target.value)}
                      className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="all">{t.filterYearAll}</option>
                      {yearOptions.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {filteredStudents.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">{t.noStudentsYet}</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-4 text-start">CMS ID</th>
                          <th className="py-2.5 px-4 text-start">{t.colStudent}</th>
                          <th className="py-2.5 px-4 text-start">
                            {t.semesterLabel} / {t.sectionLabel}
                          </th>
                          <th className="py-2.5 px-4 text-start">{t.colStatus}</th>
                          <th className="py-2.5 px-4 text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredStudents.map((st) => (
                          <tr key={st.id} className="hover:bg-slate-50/70">
                            <td
                              className="py-2.5 px-4 font-mono font-semibold text-slate-900"
                              dir="ltr"
                            >
                              {st.cmsId}
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-slate-900">{st.name}</div>
                              <div className="text-slate-500" dir="ltr">
                                {st.email}
                                {st.username ? ` · @${st.username}` : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-4">
                              {editingStudentId === st.id ? (
                                <div className="flex items-center gap-1.5">
                                  <select
                                    value={editSemester}
                                    onChange={(e) => setEditSemester(e.target.value)}
                                    className="h-7 px-1.5 text-xs bg-white border border-slate-300 rounded"
                                  >
                                    {semesters.map((sem) => (
                                      <option key={sem.id} value={sem.name}>
                                        {sem.name}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={editSection}
                                    onChange={(e) => setEditSection(e.target.value)}
                                    className="h-7 px-1.5 text-xs bg-white border border-slate-300 rounded"
                                  >
                                    {sections.map((sec) => (
                                      <option key={sec.id} value={sec.name}>
                                        {sec.name}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveReclassify(st.id)}
                                    className="text-emerald-700 font-semibold cursor-pointer"
                                  >
                                    Save
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStudentId(st.id);
                                    setEditSemester(st.semester);
                                    setEditSection(st.section);
                                  }}
                                  className="text-slate-700 hover:text-emerald-700 underline-offset-2 hover:underline cursor-pointer"
                                >
                                  {st.semester} · {st.section} ({st.enrollmentYear})
                                </button>
                              )}
                            </td>
                            <td className="py-2.5 px-4">
                              {st.accountActivated ? (
                                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{t.accountActivatedBadge}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>{t.accountPendingBadge}</span>
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-end">
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(st.id)}
                                className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{t.removeBtn}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 6: Admins & Self-Deactivate (Retire) */}
          {activeSection === 'admins' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <div className="xl:col-span-5 space-y-6">
                {newAdminOtpChallenge ? (
                  <form
                    onSubmit={handleVerifyNewAdminOtp}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                  >
                    <div className="flex items-center gap-2 text-slate-900">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <h3 className="text-base font-semibold">{t.addAdminTitle}</h3>
                    </div>

                    <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/70 space-y-1 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-emerald-900">
                        <MailCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          {t.otpSentNotice}{' '}
                          <span className="font-mono" dir="ltr">
                            {newAdminOtpChallenge.email}
                          </span>
                        </span>
                      </div>
                      <p className="text-emerald-800 ps-6">{t.otpCheckInboxHint}</p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.otpCodeLabel}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        required
                        value={newAdminOtpInput}
                        onChange={(e) =>
                          setNewAdminOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder={t.otpCodePlaceholder}
                        dir="ltr"
                        className="w-full h-11 px-3 text-center text-base font-mono tracking-[0.4em] bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    {newAdminError && (
                      <p className="text-xs text-red-600" role="alert">
                        {newAdminError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={creatingAdmin || newAdminOtpInput.length !== 6}
                      className="w-full h-10 px-4 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound className="w-4 h-4 shrink-0" />
                      <span>{creatingAdmin ? t.verifyingOtpBtn : t.verifyAndRegisterBtn}</span>
                    </button>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setNewAdminOtpChallenge(null);
                          setNewAdminOtpInput('');
                          setNewAdminError(null);
                        }}
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>{t.editDetailsBtn}</span>
                      </button>
                      <button
                        type="button"
                        disabled={creatingAdmin}
                        onClick={() => void sendNewAdminOtp()}
                        className="text-emerald-700 hover:underline font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {t.resendOtpBtn}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form
                    onSubmit={handleAddAdmin}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                  >
                    <div className="flex items-center gap-2 text-slate-900">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <h3 className="text-base font-semibold">{t.addAdminTitle}</h3>
                    </div>

                    {newAdminSuccess && (
                      <p className="text-xs text-emerald-700 font-medium">{newAdminSuccess}</p>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.adminNameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="Dr. Salman Ahmed"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.adminEmailLabel}
                      </label>
                      <input
                        type="email"
                        required
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        placeholder="admin@gmail.com or admin@iba-suk.edu.pk"
                        dir="ltr"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t.adminPasskeyLabel}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        maxLength={100}
                        value={newAdminPasskey}
                        onChange={(e) => setNewAdminPasskey(e.target.value)}
                        placeholder={t.adminPasscodePlaceholder}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    {newAdminError && (
                      <p className="text-xs text-red-600" role="alert">
                        {newAdminError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={creatingAdmin}
                      className="w-full h-10 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      {creatingAdmin ? t.sendingOtpBtn : t.sendOtpBtn}
                    </button>
                  </form>
                )}

                {currentAdmin && currentAdmin.id !== 'env_admin' && (
                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                    <div className="flex items-center gap-2 text-slate-900">
                      <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                      <h3 className="text-base font-semibold">{t.retireSelfTitle}</h3>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{t.retireSelfDesc}</p>

                    {!showRetireConfirm ? (
                      <button
                        type="button"
                        disabled={activeAdminCount <= 1}
                        onClick={() => setShowRetireConfirm(true)}
                        className="w-full h-10 px-4 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t.retireSelfBtn}</span>
                      </button>
                    ) : (
                      <div className="space-y-2.5">
                        {retireError && (
                          <p className="text-xs text-red-600" role="alert">
                            {retireError}
                          </p>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={retiring}
                            onClick={handleRetireSelf}
                            className="flex-1 h-9 px-3 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-60"
                          >
                            {t.confirmRetireBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowRetireConfirm(false)}
                            className="h-9 px-3 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            {t.cancelBtn}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">{t.adminListTitle}</h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {activeAdminCount} {t.activeStatus} / {admins.length}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-start border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                        <th className="py-2.5 px-4 text-start">{t.adminNameLabel}</th>
                        <th className="py-2.5 px-4 text-start">{t.adminEmailLabel}</th>
                        <th className="py-2.5 px-4 text-start">{t.colStatus}</th>
                        <th className="py-2.5 px-4 text-end">{t.colTime}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {admins.map((adm) => (
                        <tr key={adm.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            {adm.name}
                            {currentAdmin?.id === adm.id ? ' (You)' : ''}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-700" dir="ltr">
                            {adm.email}
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`font-medium ${
                                adm.active ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {adm.active ? t.activeStatus : t.inactiveStatus}
                            </span>
                          </td>
                          <td
                            className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-500"
                            dir="ltr"
                          >
                            {new Date(adm.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
