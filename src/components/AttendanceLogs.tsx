import { useEffect, useState } from 'react';
import { Ban, CheckCircle2, Clock, FileSpreadsheet, Lock, StopCircle } from 'lucide-react';
import type { AttendanceSession, CourseAttendanceSummary } from '../types/attendance';
import type { TranslationDict } from '../i18n/translations';
import { formatCoord } from '../utils/geo';

interface AttendanceLogsProps {
  t: TranslationDict;
  authToken: string | null;
  authRole: 'admin' | 'teacher' | null;
  sessions: AttendanceSession[];
  onInspectSession: (sessionId: string) => void;
}

export function AttendanceLogs({
  t,
  authToken,
  authRole,
  sessions,
  onInspectSession,
}: AttendanceLogsProps) {
  const [summaries, setSummaries] = useState<CourseAttendanceSummary[]>([]);

  useEffect(() => {
    if (!authToken || !authRole) {
      setSummaries([]);
      return;
    }
    const endpoint =
      authRole === 'admin' ? '/api/admin/analytics' : '/api/teacher/analytics';
    fetch(endpoint, { headers: { Authorization: `Bearer ${authToken}` } })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: { summaries: CourseAttendanceSummary[] }) =>
        setSummaries(data.summaries)
      )
      .catch(() => setSummaries([]));
  }, [authToken, authRole, sessions.length]);

  const handleExportCsv = async (session: AttendanceSession) => {
    if (!authToken) return;
    const res = await fetch(
      `/api/sessions/${encodeURIComponent(session.id)}/export`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${session.courseCode || 'attendance'}_${session.semester}_${session.section}.csv`.replace(
      /\s+/g,
      '_'
    );
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!authToken || !authRole) {
    return (
      <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
        <Lock className="w-7 h-7 text-slate-400 mx-auto" />
        <h2 className="text-lg font-semibold text-slate-900">{t.logsTitle}</h2>
        <p className="text-xs text-slate-600 leading-relaxed">{t.logsAuthNotice}</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">{t.logsTitle}</h2>
        <p className="text-sm text-slate-600 mt-1">{t.logsSubtitle}</p>
      </div>

      {/* Sessions Table */}
      {sessions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          {t.noSessionsYet}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 text-start">{t.courseCodeLabel}</th>
                  <th className="py-3 px-4 text-start">{t.semesterLabel}</th>
                  <th className="py-3 px-4 text-start">{t.sectionLabel}</th>
                  <th className="py-3 px-4 text-start">{t.selectTeacherLabel}</th>
                  <th className="py-3 px-4 text-start">{t.colStatus}</th>
                  <th className="py-3 px-4 text-end">{t.studentsPresent}</th>
                  <th className="py-3 px-4 text-end">{t.attemptsRejected}</th>
                  <th className="py-3 px-4 text-start">GPS Anchor</th>
                  <th className="py-3 px-4 text-end">{t.colTime}</th>
                  <th className="py-3 px-4 text-end">CSV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {authRole === 'teacher' ? (
                        <button
                          type="button"
                          onClick={() => onInspectSession(s.id)}
                          className="hover:text-emerald-700 underline-offset-2 hover:underline text-start cursor-pointer"
                        >
                          {s.courseCode || s.className}
                        </button>
                      ) : (
                        <span>{s.courseCode || s.className}</span>
                      )}
                      {s.courseTitle && (
                        <div className="text-slate-500 font-normal">{s.courseTitle}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{s.semester || '—'}</td>
                    <td className="py-3 px-4 text-slate-700">{s.section || '—'}</td>
                    <td className="py-3 px-4 text-slate-600">{s.teacherName}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          s.status === 'active'
                            ? 'text-emerald-700'
                            : s.status === 'discarded'
                              ? 'text-red-600'
                              : 'text-amber-700'
                        }`}
                      >
                        {s.status === 'active' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : s.status === 'discarded' ? (
                          <Ban className="w-3.5 h-3.5" />
                        ) : s.status === 'ended' ? (
                          <StopCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {s.status === 'active'
                            ? t.sessionActive
                            : s.status === 'discarded'
                              ? t.sessionDiscarded
                              : s.status === 'ended'
                                ? t.sessionEnded
                                : t.sessionExpired}
                        </span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-emerald-700">
                      {s.presentCount}
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-red-600">
                      {s.rejectedCount}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500" dir="ltr">
                      {formatCoord(s.anchorLat)}, {formatCoord(s.anchorLng)}
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-500" dir="ltr">
                      {new Date(s.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-end">
                      <button
                        type="button"
                        onClick={() => handleExportCsv(s)}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium underline underline-offset-2 whitespace-nowrap cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>CSV</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Per-Course / Student Percentage Analytics */}
      {summaries.length > 0 && (
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{t.analyticsTitle}</h3>
            <p className="text-xs text-slate-500">{t.analyticsSubtitle}</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {summaries.map((sum) => (
              <div
                key={sum.assignmentId}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {sum.courseCode} — {sum.courseTitle}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {sum.semester} · {sum.section} · {sum.teacherName}
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-600">
                    {sum.totalSessions} {t.colSessionsHeld}
                  </div>
                </div>
                {sum.students.length === 0 ? (
                  <div className="p-5 text-xs text-slate-500">{t.emptyRoster}</div>
                ) : (
                  <table className="w-full text-start border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500">
                        <th className="py-2 px-4 text-start">{t.colRoll}</th>
                        <th className="py-2 px-4 text-start">{t.colStudent}</th>
                        <th className="py-2 px-4 text-end">{t.studentsPresent}</th>
                        <th className="py-2 px-4 text-end">{t.colAttendanceRate}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sum.students.map((st) => (
                        <tr key={st.rollNumber}>
                          <td className="py-2 px-4 font-mono tabular-nums text-slate-700">
                            {st.rollNumber}
                          </td>
                          <td className="py-2 px-4 font-medium text-slate-900">
                            {st.studentName}
                          </td>
                          <td className="py-2 px-4 text-end font-mono tabular-nums text-slate-600">
                            {st.presentSessions}/{sum.totalSessions}
                          </td>
                          <td
                            className={`py-2 px-4 text-end font-mono tabular-nums font-semibold ${
                              st.attendancePercent >= 75
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {st.attendancePercent.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
