import { useCallback, useEffect, useState } from 'react';
import { translations } from './i18n/translations';
import type {
  AdminAccount,
  AttendanceSession,
  Language,
  StudentAccount,
  TeacherAccount,
  UserRole,
} from './types/attendance';
import { LoginPage } from './components/LoginPage';
import { AdminPortal } from './components/AdminPortal';
import { TeacherConsole } from './components/TeacherConsole';
import { StudentCheckIn } from './components/StudentCheckIn';
import { AttendanceLogs } from './components/AttendanceLogs';
import { SystemGuide } from './components/SystemGuide';

type ActiveView = 'admin' | 'teacher' | 'student' | 'logs' | 'guide';

function readInitialTokenFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('token') || params.get('qr') || '').trim();
}

export default function App() {
  const [initialToken] = useState<string>(() => readInitialTokenFromUrl());
  const [lang, setLang] = useState<Language>('en');

  // Auth tokens kept strictly in React memory (never localStorage)
  const [authRole, setAuthRole] = useState<UserRole | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminAccount, setAdminAccount] = useState<AdminAccount | null>(null);
  const [teacherAccount, setTeacherAccount] = useState<TeacherAccount | null>(null);
  const [studentAccount, setStudentAccount] = useState<StudentAccount | null>(null);

  const [view, setView] = useState<ActiveView>('student');
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const t = translations[lang];

  const fetchAuthorizedSessions = useCallback(
    async (role: UserRole | null, token: string | null) => {
      if (!token || (role !== 'admin' && role !== 'teacher')) {
        setSessions([]);
        setSelectedSessionId(null);
        return;
      }
      try {
        const res = await fetch('/api/sessions', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { sessions: AttendanceSession[] };
        setSessions(data.sessions);
        if (data.sessions.length > 0) {
          setSelectedSessionId((prev) =>
            prev && data.sessions.some((s) => s.id === prev) ? prev : data.sessions[0].id
          );
        } else {
          setSelectedSessionId(null);
        }
      } catch {
        // Ignore network errors
      }
    },
    []
  );

  useEffect(() => {
    void fetchAuthorizedSessions(authRole, authToken);
  }, [authRole, authToken, fetchAuthorizedSessions]);

  const handleSignOut = () => {
    setAuthRole(null);
    setAuthToken(null);
    setAdminAccount(null);
    setTeacherAccount(null);
    setStudentAccount(null);
    setSessions([]);
    setSelectedSessionId(null);
  };

  const handleAuthenticated = (
    role: UserRole,
    token: string,
    account: AdminAccount | TeacherAccount | StudentAccount
  ) => {
    setAuthRole(role);
    setAuthToken(token);
    if (role === 'admin') {
      setAdminAccount(account as AdminAccount);
      setTeacherAccount(null);
      setStudentAccount(null);
      setView('admin');
    } else if (role === 'teacher') {
      setTeacherAccount(account as TeacherAccount);
      setAdminAccount(null);
      setStudentAccount(null);
      setView('teacher');
    } else {
      setStudentAccount(account as StudentAccount);
      setAdminAccount(null);
      setTeacherAccount(null);
      setView('student');
    }
  };

  const handleSessionCreated = (session: AttendanceSession) => {
    setSessions((prev) => [session, ...prev]);
    setSelectedSessionId(session.id);
  };

  const handleSessionUpdated = (updated: AttendanceSession) => {
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleInspectSession = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setView('teacher');
  };

  // First Login Gate
  if (!authRole || !authToken) {
    return (
      <LoginPage
        t={t}
        lang={lang}
        onChangeLang={setLang}
        hasPendingQr={Boolean(initialToken)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const navItems: { id: ActiveView; label: string }[] =
    authRole === 'admin'
      ? [
          { id: 'admin', label: t.navAdmin },
          { id: 'logs', label: t.navLogs },
          { id: 'guide', label: t.navGuide },
        ]
      : authRole === 'teacher'
        ? [
            { id: 'teacher', label: t.navTeacher },
            { id: 'logs', label: t.navLogs },
            { id: 'guide', label: t.navGuide },
          ]
        : [
            { id: 'student', label: t.navStudent },
            { id: 'guide', label: t.navGuide },
          ];

  return (
    <div
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col"
    >
      {/* Top Bar Contract: Zone 1 (Brand) — Zone 2 (single-line links) — Zone 3 (1 primary CTA) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setView(authRole === 'admin' ? 'admin' : authRole === 'teacher' ? 'teacher' : 'student');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            {t.brand}
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-emerald-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.signOutBtn}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Nav Strip */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 overflow-x-auto">
        <div className="flex items-center gap-4 text-xs font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`py-1 border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                view === item.id
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-500'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Workspace Header & Language Switcher */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="space-y-2 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              {t.heroTitle}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">{t.heroSubtitle}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-slate-500">
              <span>
                {t.strictRadiusLabel}:{' '}
                <strong className="font-mono tabular-nums text-slate-800">
                  {t.strictRadiusValue}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.verificationLabel}:{' '}
                <strong className="font-medium text-slate-800">
                  {t.verificationValue}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.validationLabel}:{' '}
                <strong className="font-medium text-slate-800">
                  {t.validationValue}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start lg:self-end shrink-0">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'en'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('ur')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'ur'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              اردو
            </button>
          </div>
        </section>

        {/* Role-Scoped Views */}
        {authRole === 'admin' && view === 'admin' && (
          <AdminPortal
            t={t}
            adminToken={authToken}
            currentAdmin={adminAccount}
            onAdminSignOut={handleSignOut}
          />
        )}

        {authRole === 'teacher' && view === 'teacher' && (
          <TeacherConsole
            t={t}
            teacherToken={authToken}
            teacherAccount={teacherAccount}
            sessions={sessions}
            selectedSessionId={selectedSessionId}
            onTeacherSignOut={handleSignOut}
            onSelectSession={setSelectedSessionId}
            onSessionCreated={handleSessionCreated}
            onSessionUpdated={handleSessionUpdated}
          />
        )}

        {authRole === 'student' && view === 'student' && studentAccount && (
          <StudentCheckIn
            t={t}
            studentToken={authToken}
            studentAccount={studentAccount}
            initialToken={initialToken}
          />
        )}

        {(authRole === 'admin' || authRole === 'teacher') && view === 'logs' && (
          <AttendanceLogs
            t={t}
            authToken={authToken}
            authRole={authRole}
            sessions={sessions}
            onInspectSession={handleInspectSession}
          />
        )}

        {view === 'guide' && <SystemGuide t={t} />}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-4 sm:px-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>GeoAttend · 50m Geofenced QR Attendance</span>
          <span className="font-mono tabular-nums">WGS84 · Haversine 50.0 m</span>
        </div>
      </footer>
    </div>
  );
}
