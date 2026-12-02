import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  Download,
  FileSpreadsheet,
  LogOut,
  MapPin,
  QrCode,
  RefreshCw,
  Search,
  StopCircle,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  AcademicSection,
  AttendanceRecord,
  AttendanceSession,
  CourseAssignment,
  SessionDetailResponse,
  StudentAccount,
  TeacherAccount,
} from '../types/attendance';
import type { TranslationDict } from '../i18n/translations';
import { formatCoord } from '../utils/geo';
import { GeofenceRadar } from './GeofenceRadar';

interface TeacherConsoleProps {
  t: TranslationDict;
  teacherToken: string | null;
  teacherAccount: TeacherAccount | null;
  sessions: AttendanceSession[];
  selectedSessionId: string | null;
  onTeacherSignOut: () => void;
  onSelectSession: (id: string) => void;
  onSessionCreated: (session: AttendanceSession) => void;
  onSessionUpdated: (session: AttendanceSession) => void;
}

interface CapturedLocation {
  lat: number;
  lng: number;
  accuracy: number;
}

export function TeacherConsole({
  t,
  teacherToken,
  teacherAccount,
  sessions,
  selectedSessionId,
  onTeacherSignOut,
  onSelectSession,
  onSessionCreated,
  onSessionUpdated,
}: TeacherConsoleProps) {

  // Assignments & Sections
  const [assignments, setAssignments] = useState<CourseAssignment[]>([]);
  const [sections, setSections] = useState<AcademicSection[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [selectedSection, setSelectedSection] = useState('');

  // Create session form
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [rotatingQr, setRotatingQr] = useState(false);
  const [location, setLocation] = useState<CapturedLocation | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Active session & roster
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [sectionStudents, setSectionStudents] = useState<StudentAccount[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedType, setCopiedType] = useState<'link' | 'token' | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Discard / End / Manual
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [discardReason, setDiscardReason] = useState('');
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualRoll, setManualRoll] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);

  const [filterTab, setFilterTab] = useState<'all' | 'present' | 'rejected'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId]
  );

  // Fetch teacher's assigned courses & available sections
  useEffect(() => {
    if (!teacherToken) {
      setAssignments([]);
      setSections([]);
      setSelectedAssignmentId('');
      setSelectedSection('');
      return;
    }
    setLoadingAssignments(true);
    fetch('/api/teacher/assignments', {
      headers: { Authorization: `Bearer ${teacherToken}` },
    })
      .then((res) => {
        if (res.status === 401) {
          onTeacherSignOut();
          return Promise.reject();
        }
        return res.ok ? res.json() : Promise.reject();
      })
      .then((data: { assignments: CourseAssignment[]; sections?: AcademicSection[] }) => {
        setAssignments(data.assignments);
        setSections(Array.isArray(data.sections) ? data.sections : []);
        if (data.assignments.length > 0) {
          const initialAssignment =
            data.assignments.find((a) => a.id === selectedAssignmentId) || data.assignments[0];
          setSelectedAssignmentId(initialAssignment.id);
          setSelectedSection((prev) => prev || initialAssignment.section);
        } else {
          setSelectedAssignmentId('');
          setSelectedSection('');
        }
      })
      .catch(() => {
        setAssignments([]);
        setSections([]);
      })
      .finally(() => setLoadingAssignments(false));
  }, [teacherToken, onTeacherSignOut]);

  const sectionOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const s of sections) {
      const name = s.name.trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        list.push(name);
      }
    }
    for (const a of assignments) {
      const name = (a.section || '').trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        list.push(name);
      }
    }
    return list;
  }, [sections, assignments]);

  // Countdown tick
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Generate QR image whenever activeSession qrToken updates
  useEffect(() => {
    if (!activeSession) {
      setQrDataUrl('');
      return;
    }
    const scanUrl = `${window.location.origin}/?token=${encodeURIComponent(activeSession.qrToken)}`;
    QRCode.toDataURL(scanUrl, {
      width: 260,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [activeSession?.qrToken, activeSession?.id]);

  // Fetch session details & poll every 3s for live check-ins and rotating QR frames
  const fetchSessionDetail = useCallback(
    async (sessionId: string, showSpinner: boolean) => {
      if (!teacherToken) return;
      if (showSpinner) setLoadingRecords(true);
      try {
        const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
          headers: { Authorization: `Bearer ${teacherToken}` },
        });
        if (res.status === 401) {
          onTeacherSignOut();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as SessionDetailResponse;
        setRecords(data.records);
        setSectionStudents(data.sectionStudents || []);
        onSessionUpdated(data.session);
      } finally {
        if (showSpinner) setLoadingRecords(false);
      }
    },
    [teacherToken, onTeacherSignOut, onSessionUpdated]
  );

  useEffect(() => {
    if (!selectedSessionId || !teacherToken) {
      setRecords([]);
      return;
    }
    setShowDiscardConfirm(false);
    setDiscardError(null);
    void fetchSessionDetail(selectedSessionId, true);

    const interval = setInterval(() => {
      void fetchSessionDetail(selectedSessionId, false);
    }, 3000);

    return () => clearInterval(interval);
  }, [selectedSessionId, teacherToken, fetchSessionDetail]);

  const handleCaptureLocation = () => {
    setGpsError(null);
    if (!('geolocation' in navigator)) {
      setGpsError(t.locationPermissionError);
      return;
    }
    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy * 10) / 10,
        });
        setCapturingGps(false);
      },
      (err) => {
        setCapturingGps(false);
        setGpsError(err.message || t.locationPermissionError);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherToken) return;
    setFormError(null);

    if (!selectedAssignmentId) {
      setFormError(t.noCoursesAssignedNotice);
      return;
    }
    if (!location) {
      setFormError(t.locationRequiredError);
      return;
    }

    setCreating(true);
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify({
          assignmentId: selectedAssignmentId,
          section: selectedSection.trim(),
          anchorLat: location.lat,
          anchorLng: location.lng,
          anchorAccuracyMeters: location.accuracy,
          durationMinutes,
          rotatingQr,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Failed to generate QR session.');
        return;
      }
      onSessionCreated(data.session);
    } catch {
      setFormError('Network error while generating QR session.');
    } finally {
      setCreating(false);
    }
  };

  const handleDiscardSession = async () => {
    if (!activeSession || !teacherToken) return;
    setDiscarding(true);
    setDiscardError(null);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(activeSession.id)}/discard`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teacherToken}`,
          },
          body: JSON.stringify({ reason: discardReason.trim() }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setDiscardError(data.error || 'Could not discard QR session.');
        return;
      }
      onSessionUpdated(data.session);
      setShowDiscardConfirm(false);
      setDiscardReason('');
    } catch {
      setDiscardError('Network error while discarding QR.');
    } finally {
      setDiscarding(false);
    }
  };

  const handleEndSession = async () => {
    if (!activeSession || !teacherToken) return;
    const res = await fetch(
      `/api/sessions/${encodeURIComponent(activeSession.id)}/end`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherToken}` },
      }
    );
    if (res.ok) {
      const data = await res.json();
      onSessionUpdated(data.session);
    }
  };

  const handleManualCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !teacherToken) return;
    setManualError(null);
    setManualSubmitting(true);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(activeSession.id)}/manual-checkin`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teacherToken}`,
          },
          body: JSON.stringify({
            studentName: manualName.trim(),
            rollNumber: manualRoll.trim(),
            reason: manualReason.trim(),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setManualError(data.error || 'Manual check-in failed.');
        return;
      }
      setManualName('');
      setManualRoll('');
      setManualReason('');
      setShowManualForm(false);
      setRecords((prev) => [data.record, ...prev]);
      onSessionUpdated(data.session);
    } catch {
      setManualError('Network error during manual verification.');
    } finally {
      setManualSubmitting(false);
    }
  };

  const handleExportCsv = async () => {
    if (!activeSession || !teacherToken) return;
    const res = await fetch(
      `/api/sessions/${encodeURIComponent(activeSession.id)}/export`,
      { headers: { Authorization: `Bearer ${teacherToken}` } }
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSession.courseCode}_${activeSession.semester}_${activeSession.section}.csv`.replace(
      /\s+/g,
      '_'
    );
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async (type: 'link' | 'token') => {
    if (!activeSession) return;
    const text =
      type === 'link'
        ? `${window.location.origin}/?token=${encodeURIComponent(activeSession.qrToken)}`
        : activeSession.qrToken;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl || !activeSession) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `GeoAttend_${activeSession.courseCode || activeSession.id}.png`;
    a.click();
  };

  const remainingText = useMemo(() => {
    if (!activeSession) return '';
    if (activeSession.status === 'discarded') return t.sessionDiscarded;
    if (activeSession.status === 'ended') return t.sessionEnded;
    const diffMs = Date.parse(activeSession.expiresAt) - nowMs;
    if (diffMs <= 0 || activeSession.status === 'expired') return t.sessionExpired;
    const totalSec = Math.floor(diffMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [activeSession, nowMs, t.sessionDiscarded, t.sessionEnded, t.sessionExpired]);

  const rotationSecondsLeft = useMemo(() => {
    if (!activeSession || !activeSession.rotatingQr) return 0;
    const rot = activeSession.rotationSeconds || 30;
    const elapsedInSlot = Math.floor(nowMs / 1000) % rot;
    return rot - elapsedInSlot;
  }, [activeSession, nowMs]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      const isPres = r.status === 'present' || r.status === 'manual_present';
      if (filterTab === 'present' && !isPres) return false;
      if (filterTab === 'rejected' && isPres) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          r.studentName.toLowerCase().includes(q) ||
          r.rollNumber.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [records, filterTab, searchQuery]);

  if (!teacherToken || !teacherAccount) {
    return null;
  }

  const isSessionLive =
    activeSession &&
    activeSession.status === 'active' &&
    Date.parse(activeSession.expiresAt) > nowMs;

  return (
    <div className="space-y-6">
      {/* Signed-in Teacher Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          {t.signedInAs}{' '}
          <strong className="text-slate-900 font-semibold">{teacherAccount.name}</strong>{' '}
          <span aria-hidden="true">·</span>{' '}
          <span>{teacherAccount.department}</span>{' '}
          <span aria-hidden="true">·</span>{' '}
          <span className="font-mono text-slate-500" dir="ltr">
            @{teacherAccount.username}
          </span>
        </div>
        <button
          type="button"
          onClick={onTeacherSignOut}
          className="h-8 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t.signOutBtn}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Assigned Course Picker + QR Session Generator + Active QR */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleCreateSession}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900">
                {t.createSessionTitle}
              </h2>
              <span className="text-xs font-mono text-emerald-700 font-medium tabular-nums">
                50.0 m
              </span>
            </div>

            {/* Assigned Courses Only */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
                <span>{t.myAssignedCoursesTitle}</span>
              </div>

              {loadingAssignments ? (
                <div className="h-16 bg-slate-100 rounded-lg animate-pulse" />
              ) : assignments.length === 0 ? (
                <div className="p-3.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                  {t.noCoursesAssignedNotice}
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pe-1">
                  {assignments.map((a) => {
                    const selected = selectedAssignmentId === a.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setSelectedAssignmentId(a.id);
                          setSelectedSection(a.section);
                        }}
                        className={`w-full text-start p-3 rounded-lg border transition-colors cursor-pointer ${
                          selected
                            ? 'border-emerald-600 bg-emerald-50/60'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono font-semibold text-slate-900" dir="ltr">
                            {a.courseCode}
                          </span>
                          <span className="text-xs text-slate-600">
                            {a.semester} · {a.section}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-slate-900 mt-0.5 truncate">
                          {a.courseTitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section Selection + Duration + Rotating Anti-Proxy Option */}
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t.sessionSectionLabel}
                  </label>
                  <select
                    required
                    value={selectedSection}
                    onChange={(e) => setSelectedSection(e.target.value)}
                    disabled={assignments.length === 0}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    {sectionOptions.length === 0 && (
                      <option value="">{t.selectSectionPlaceholder}</option>
                    )}
                    {sectionOptions.map((secName) => (
                      <option key={secName} value={secName}>
                        {secName}
                      </option>
                    ))}
                    <option value="All Sections">{t.allSectionsOption}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t.durationLabel}
                  </label>
                  <select
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  >
                    <option value={10}>{t.duration10}</option>
                    <option value={15}>{t.duration15}</option>
                    <option value={30}>{t.duration30}</option>
                    <option value={60}>{t.duration60}</option>
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rotatingQr}
                  onChange={(e) => setRotatingQr(e.target.checked)}
                  className="mt-0.5 accent-emerald-600"
                />
                <div className="text-xs">
                  <div className="font-medium text-slate-900">{t.rotatingQrLabel}</div>
                  <div className="text-slate-500 mt-0.5">{t.rotatingQrHint}</div>
                </div>
              </label>
            </div>

            {/* GPS Anchor Capture */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <button
                type="button"
                onClick={handleCaptureLocation}
                disabled={capturingGps}
                className="w-full h-10 px-4 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Crosshair className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{capturingGps ? t.capturingLocation : t.captureLocationBtn}</span>
              </button>

              {location && (
                <div className="text-xs text-slate-600 space-y-1">
                  <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.locationCaptured}</span>
                  </div>
                  <div className="font-mono tabular-nums text-slate-500" dir="ltr">
                    {formatCoord(location.lat)}, {formatCoord(location.lng)} · ±{location.accuracy}m
                  </div>
                  {location.accuracy > 50 && (
                    <p className="text-amber-700 text-xs">{t.accuracyWarning}</p>
                  )}
                </div>
              )}

              {gpsError && (
                <p className="text-xs text-red-600" role="alert">
                  {gpsError}
                </p>
              )}
            </div>

            {formError && (
              <p className="text-xs text-red-600" role="alert">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={creating || assignments.length === 0}
              className="w-full h-11 px-5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span>{creating ? t.generatingQr : t.generateQrBtn}</span>
            </button>
          </form>

          {/* Active QR Code Display */}
          {activeSession ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-slate-900 truncate">
                    {activeSession.courseCode} — {activeSession.courseTitle}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeSession.semester} · {activeSession.section} ·{' '}
                    <span className="font-mono tabular-nums">
                      {activeSession.radiusMeters}m
                    </span>
                  </p>
                </div>
                <div className="text-end shrink-0">
                  <div
                    className={`text-xs font-semibold inline-flex items-center gap-1 ${
                      activeSession.status === 'discarded'
                        ? 'text-red-600'
                        : isSessionLive
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {activeSession.status === 'discarded' ? (
                      <Ban className="w-3.5 h-3.5" />
                    ) : isSessionLive ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {activeSession.status === 'discarded'
                        ? t.sessionDiscarded
                        : activeSession.status === 'ended'
                          ? t.sessionEnded
                          : isSessionLive
                            ? t.sessionActive
                            : t.sessionExpired}
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                    {isSessionLive ? `${t.expiresIn} ${remainingText}` : remainingText}
                  </div>
                </div>
              </div>

              {activeSession.status === 'discarded' ? (
                <div className="py-8 px-4 text-center border border-red-200 bg-red-50/60 rounded-lg space-y-1">
                  <Ban className="w-7 h-7 text-red-600 mx-auto" />
                  <p className="text-sm font-semibold text-red-800">{t.sessionDiscarded}</p>
                  {activeSession.discardReason && (
                    <p className="text-xs text-red-700">{activeSession.discardReason}</p>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center py-3 border-y border-slate-100">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`Attendance QR for ${activeSession.className}`}
                      className={`w-52 h-52 object-contain border border-slate-200 rounded-lg p-2 bg-white ${
                        !isSessionLive ? 'opacity-40 grayscale' : ''
                      }`}
                    />
                  ) : (
                    <div className="w-52 h-52 bg-slate-100 rounded-lg animate-pulse" />
                  )}

                  {activeSession.rotatingQr && isSessionLive && (
                    <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 font-mono tabular-nums">
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {t.rotatingActiveLabel} {rotationSecondsLeft}s
                      </span>
                    </div>
                  )}

                  <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-500" dir="ltr">
                    {formatCoord(activeSession.anchorLat)},{' '}
                    {formatCoord(activeSession.anchorLng)}
                  </div>
                </div>
              )}

              {/* Share & Download Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('link')}
                  className="flex-1 min-w-[130px] h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedType === 'link' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedType === 'link' ? t.linkCopied : t.copyScanLink}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('token')}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedType === 'token' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedType === 'token' ? t.tokenCopied : t.copyRawToken}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  disabled={!qrDataUrl || activeSession.status === 'discarded'}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.downloadQrPng}</span>
                </button>
              </div>

              {/* Session Lifecycle Controls: End Session / Discard Wrong QR */}
              {activeSession.status === 'active' && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  {!showDiscardConfirm ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleEndSession}
                        className="h-9 px-3 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <StopCircle className="w-3.5 h-3.5" />
                        <span>{t.endSessionBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDiscardConfirm(true)}
                        className="h-9 px-3 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>{t.discardQrBtn}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={discardReason}
                        onChange={(e) => setDiscardReason(e.target.value)}
                        placeholder={t.discardReasonPlaceholder}
                        className="w-full h-9 px-3 text-xs bg-white border border-red-300 rounded-lg focus:outline-none"
                      />
                      {discardError && (
                        <p className="text-xs text-red-600">{discardError}</p>
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDiscardSession}
                          disabled={discarding}
                          className="flex-1 h-9 px-3 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          {t.confirmDiscardBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowDiscardConfirm(false)}
                          className="h-9 px-3 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {t.cancelBtn}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2">
              <QrCode className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-sm font-semibold text-slate-900">
                {t.noActiveSessionTitle}
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                {t.noActiveSessionDesc}
              </p>
            </div>
          )}
        </div>

        {/* Right Column: Radar + Live Roster + Manual Override */}
        <div className="lg:col-span-7 space-y-6">
          {sessions.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <label className="text-xs font-medium text-slate-500 whitespace-nowrap">
                  {t.recentSessionsTitle}:
                </label>
                <select
                  value={selectedSessionId || ''}
                  onChange={(e) => onSelectSession(e.target.value)}
                  className="h-9 px-3 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 max-w-[280px] truncate"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.courseCode} · {s.semester} · {s.section} ({s.status})
                    </option>
                  ))}
                </select>
              </div>
              {activeSession && (
                <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                  <span className="text-emerald-700 font-semibold">
                    {activeSession.presentCount} {t.studentsPresent}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">
                    /
                  </span>
                  <span className="text-red-600 font-semibold">
                    {activeSession.rejectedCount} {t.attemptsRejected}
                  </span>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-900 font-sans font-medium underline underline-offset-2 whitespace-nowrap cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>{t.exportCsvBtn}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <GeofenceRadar
            records={records}
            radiusMeters={activeSession?.radiusMeters || 50}
            t={t}
          />

          {/* Live Roster + Manual Override */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h3 className="text-base font-semibold text-slate-900">
                  {t.liveRosterTitle}
                </h3>
                {activeSession && activeSession.status !== 'discarded' && (
                  <button
                    type="button"
                    onClick={() => setShowManualForm((v) => !v)}
                    className="h-7 px-2.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{t.markManualPresentBtn}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchStudentsPlaceholder}
                    className="h-8 ps-8 pe-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                  {(['all', 'present', 'rejected'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFilterTab(tab)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        filterTab === tab
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab === 'all'
                        ? t.filterAll
                        : tab === 'present'
                          ? t.filterPresent
                          : t.filterRejected}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {showManualForm && activeSession && (
              <form
                onSubmit={handleManualCheckIn}
                className="p-4 bg-slate-50 border-b border-slate-200 space-y-3"
              >
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">{t.manualOverrideTitle}</div>
                  <div className="text-slate-500">{t.manualOverrideHint}</div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder={t.studentNamePlaceholder}
                    className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    required
                    value={manualRoll}
                    onChange={(e) => setManualRoll(e.target.value)}
                    placeholder={t.rollNumberPlaceholder}
                    className="h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                    placeholder={t.manualReasonPlaceholder}
                    className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                {manualError && <p className="text-xs text-red-600">{manualError}</p>}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={manualSubmitting}
                    className="h-8 px-3 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                  >
                    {t.markManualPresentBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualForm(false)}
                    className="h-8 px-3 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg cursor-pointer"
                  >
                    {t.cancelBtn}
                  </button>
                </div>
              </form>
            )}

            {loadingRecords ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />
                ))}
              </div>
            ) : filteredRecords.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">{t.emptyRoster}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4 text-start">{t.colStudent}</th>
                      <th className="py-2.5 px-4 text-start">{t.colRoll}</th>
                      <th className="py-2.5 px-4 text-end">{t.colDistance}</th>
                      <th className="py-2.5 px-4 text-end">{t.colAccuracy}</th>
                      <th className="py-2.5 px-4 text-start">{t.colStatus}</th>
                      <th className="py-2.5 px-4 text-end">{t.colTime}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredRecords.map((rec) => {
                      const isPresent =
                        rec.status === 'present' || rec.status === 'manual_present';
                      const statusLabel =
                        rec.status === 'present'
                          ? t.statusPresent
                          : rec.status === 'manual_present'
                            ? t.statusManualPresent
                            : rec.status === 'rejected_out_of_range'
                              ? t.statusOutOfRange
                              : rec.status === 'rejected_wrong_section'
                                ? t.statusWrongSection
                                : rec.status === 'rejected_duplicate'
                                  ? t.statusDuplicate
                                  : rec.status === 'rejected_discarded'
                                    ? t.statusDiscarded
                                    : t.statusInvalidQr;

                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            {rec.studentName}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                            {rec.rollNumber}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-end font-mono tabular-nums font-medium ${
                              rec.status === 'manual_present'
                                ? 'text-slate-600'
                                : rec.distanceMeters <= 50
                                  ? 'text-emerald-700'
                                  : 'text-red-600'
                            }`}
                            dir="ltr"
                          >
                            {rec.status === 'manual_present'
                              ? 'Manual'
                              : `${rec.distanceMeters.toFixed(1)} m`}
                          </td>
                          <td
                            className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-500"
                            dir="ltr"
                          >
                            {rec.studentAccuracyMeters !== null
                              ? `±${rec.studentAccuracyMeters}m`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 font-medium ${
                                isPresent ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {isPresent ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{statusLabel}</span>
                            </span>
                          </td>
                          <td
                            className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-500"
                            dir="ltr"
                          >
                            {new Date(rec.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Classified Section Roster */}
          {activeSession && sectionStudents.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {t.sectionRosterTitle}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeSession.semester} · {activeSession.section}
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {sectionStudents.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                      <th className="py-2.5 px-4 text-start">{t.cmsIdLabel}</th>
                      <th className="py-2.5 px-4 text-start">{t.colStudent}</th>
                      <th className="py-2.5 px-4 text-start">{t.colStatus}</th>
                      <th className="py-2.5 px-4 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sectionStudents.map((st) => {
                      const matchedPresent = records.find(
                        (r) =>
                          (r.status === 'present' || r.status === 'manual_present') &&
                          r.rollNumber.toLowerCase() === st.cmsId.toLowerCase()
                      );
                      return (
                        <tr key={st.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-mono font-semibold text-slate-900" dir="ltr">
                            {st.cmsId}
                          </td>
                          <td className="py-2.5 px-4 text-slate-900 font-medium">{st.name}</td>
                          <td className="py-2.5 px-4">
                            {matchedPresent ? (
                              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {matchedPresent.status === 'manual_present'
                                    ? t.statusManualPresent
                                    : t.statusPresent}
                                </span>
                              </span>
                            ) : (
                              <span className="text-slate-500">{t.statusNotCheckedIn}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-end">
                            {!matchedPresent && activeSession.status !== 'discarded' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setManualName(st.name);
                                  setManualRoll(st.cmsId);
                                  setShowManualForm(true);
                                }}
                                className="text-emerald-700 hover:underline font-medium cursor-pointer"
                              >
                                {t.markManualPresentBtn}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
