import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Ban,
  Camera,
  CameraOff,
  CheckCircle2,
  GraduationCap,
  MapPin,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  CheckInResponse,
  StudentAccount,
  StudentHistoryItem,
  VerifyQrResponse,
} from '../types/attendance';
import type { TranslationDict } from '../i18n/translations';
import { extractQrToken, formatCoord, haversineDistanceMeters } from '../utils/geo';
import { parseJsonSafe } from '../utils/http';

interface StudentCheckInProps {
  t: TranslationDict;
  studentToken: string;
  studentAccount: StudentAccount;
  initialToken: string;
}

export function StudentCheckIn({
  t,
  studentToken,
  studentAccount,
  initialToken,
}: StudentCheckInProps) {
  const [rawQrInput, setRawQrInput] = useState(initialToken);
  const [verifiedQr, setVerifiedQr] = useState<VerifyQrResponse | null>(null);
  const [verifyingQr, setVerifyingQr] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [studentCoords, setStudentCoords] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
    previewDist: number | null;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [checkInResult, setCheckInResult] = useState<CheckInResponse | null>(null);

  const [history, setHistory] = useState<StudentHistoryItem[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/student/attendance', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { history: StudentHistoryItem[] };
      setHistory(data.history);
    } catch {
      // Ignore network errors
    }
  }, [studentToken]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const verifyToken = useCallback(
    async (input: string) => {
      const token = extractQrToken(input);
      if (!token) {
        setVerifiedQr(null);
        return;
      }
      setVerifyingQr(true);
      setScanError(null);
      setCheckInResult(null);
      try {
        const res = await fetch('/api/qr/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${studentToken}`,
          },
          body: JSON.stringify({ qrToken: token }),
        });
        const data = (await res.json()) as VerifyQrResponse;
        setVerifiedQr(data);
      } catch {
        setVerifiedQr({
          valid: false,
          reasonCode: 'malformed',
          reason: 'Could not reach verification server.',
        });
      } finally {
        setVerifyingQr(false);
      }
    },
    [studentToken]
  );

  useEffect(() => {
    if (initialToken) {
      setRawQrInput(initialToken);
      void verifyToken(initialToken);
    }
  }, [initialToken, verifyToken]);

  const startCamera = async () => {
    setCameraError(null);
    setScanError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(t.cameraError);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play();

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        const tick = () => {
          if (!streamRef.current || !videoRef.current || !ctx) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: 'attemptBoth',
            });
            if (decoded && decoded.data) {
              const extracted = extractQrToken(decoded.data);
              stopCamera();
              setRawQrInput(extracted);
              void verifyToken(extracted);
              return;
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      });
    } catch {
      stopCamera();
      setCameraError(t.cameraError);
    }
  };

  const handleUploadQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanError(null);
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setScanError(t.qrNotFoundInImage);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!decoded || !decoded.data) {
          setScanError(t.qrNotFoundInImage);
          return;
        }
        const extracted = extractQrToken(decoded.data);
        setRawQrInput(extracted);
        void verifyToken(extracted);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setScanError(t.qrNotFoundInImage);
    };
    img.src = objectUrl;
  };

  const handleMarkAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    setGpsError(null);
    setCheckInResult(null);

    const token = extractQrToken(rawQrInput);
    if (!token) {
      setScanError(t.pasteTokenPlaceholder);
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsError(t.locationPermissionError);
      return;
    }

    setSubmitting(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Math.round(pos.coords.accuracy * 10) / 10;
        const previewDist =
          verifiedQr?.session
            ? haversineDistanceMeters(
                verifiedQr.session.anchorLat,
                verifiedQr.session.anchorLng,
                lat,
                lng
              )
            : null;

        setStudentCoords({ lat, lng, accuracy, previewDist });

        try {
          const res = await fetch('/api/attendance/checkin', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              Authorization: `Bearer ${studentToken}`,
            },
            body: JSON.stringify({
              qrToken: token,
              studentLat: lat,
              studentLng: lng,
              studentAccuracyMeters: accuracy,
            }),
          });
          const { data, errorText } = await parseJsonSafe<CheckInResponse>(res);
          if (errorText || !data) {
            setCheckInResult({
              accepted: false,
              status: 'rejected_invalid_qr',
              reason: errorText || 'Invalid server response while submitting attendance.',
            });
            return;
          }
          setCheckInResult(data);
          void loadHistory();
        } catch {
          setCheckInResult({
            accepted: false,
            status: 'rejected_invalid_qr',
            reason: 'Network error while submitting attendance.',
          });
        } finally {
          setSubmitting(false);
        }
      },
      (err) => {
        setSubmitting(false);
        setGpsError(err.message || t.locationPermissionError);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
          {t.studentPortalTitle}
        </h2>
        <p className="text-sm text-slate-600 mt-1">{t.studentPortalSubtitle}</p>
      </div>

      <form
        onSubmit={handleMarkAttendance}
        className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
      >
        {/* Step 1: Verified Authenticated Student Profile */}
        <div className="p-6 space-y-3">
          <div className="flex items-center gap-2 text-slate-900">
            <GraduationCap className="w-4 h-4 text-emerald-600 shrink-0" />
            <h3 className="text-base font-semibold">{t.step1Title}</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
            <div>
              <div className="text-slate-500">{t.studentFullNameLabel}</div>
              <div className="font-semibold text-slate-900 mt-0.5 text-sm">
                {studentAccount.name}
              </div>
              <div className="text-slate-500 font-mono" dir="ltr">
                @{studentAccount.username} · {studentAccount.email}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{t.cmsIdLabel}</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5 text-sm" dir="ltr">
                {studentAccount.cmsId}
              </div>
            </div>
            <div>
              <div className="text-slate-500">
                {t.semesterLabel} · {t.sectionLabel} · {t.enrollmentYearLabel}
              </div>
              <div className="font-semibold text-slate-900 mt-0.5 text-sm">
                {studentAccount.semester} · {studentAccount.section} ·{' '}
                <span className="font-mono tabular-nums">{studentAccount.enrollmentYear}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Step 2: Scan or Load QR */}
        <div className="p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">{t.step2Title}</h3>

          <div className="flex flex-wrap items-center gap-3">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="h-11 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>{t.startCameraBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="h-11 px-4 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <CameraOff className="w-4 h-4 shrink-0" />
                <span>{t.stopCameraBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-11 px-4 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>{t.uploadQrBtn}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadQrImage}
              className="hidden"
            />
          </div>

          {cameraActive && (
            <div className="relative overflow-hidden rounded-xl border border-slate-300 bg-slate-950 max-w-sm">
              <video ref={videoRef} playsInline muted className="w-full h-64 object-cover" />
              <div className="pointer-events-none absolute inset-0 border-2 border-emerald-400/70 m-8 rounded-lg" />
            </div>
          )}

          {cameraError && (
            <p className="text-xs text-amber-700" role="alert">
              {cameraError}
            </p>
          )}
          {scanError && (
            <p className="text-xs text-red-600" role="alert">
              {scanError}
            </p>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              {t.pasteTokenLabel}
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={rawQrInput}
                onChange={(e) => setRawQrInput(e.target.value)}
                placeholder={t.pasteTokenPlaceholder}
                dir="ltr"
                className="flex-1 h-11 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
              <button
                type="button"
                onClick={() => verifyToken(rawQrInput)}
                disabled={verifyingQr || !rawQrInput.trim()}
                className="h-11 px-4 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {t.verifyQrBtn}
              </button>
            </div>
          </div>

          {verifiedQr && (
            <div
              className={`p-4 rounded-lg border text-sm space-y-1 ${
                verifiedQr.valid
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                  : 'border-red-200 bg-red-50/70 text-red-950'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {verifiedQr.valid ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Ban className="w-4 h-4 text-red-600 shrink-0" />
                )}
                <span>{verifiedQr.valid ? t.qrVerifiedOk : t.qrInvalidTitle}</span>
              </div>
              {verifiedQr.valid && verifiedQr.session ? (
                <div className="text-xs text-emerald-800 space-y-0.5 ps-6">
                  <div className="font-semibold">
                    {verifiedQr.session.courseCode
                      ? `${verifiedQr.session.courseCode} — ${verifiedQr.session.courseTitle}`
                      : verifiedQr.session.className}
                  </div>
                  <div>
                    {verifiedQr.session.semester && verifiedQr.session.section
                      ? `${verifiedQr.session.semester} · ${verifiedQr.session.section} · `
                      : ''}
                    {verifiedQr.session.teacherName} ·{' '}
                    <span className="font-mono tabular-nums">
                      {verifiedQr.session.radiusMeters}m
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-emerald-700" dir="ltr">
                    {formatCoord(verifiedQr.session.anchorLat)},{' '}
                    {formatCoord(verifiedQr.session.anchorLng)}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-red-800 ps-6">{verifiedQr.reason}</p>
              )}
            </div>
          )}
        </div>

        {/* Step 3: 50m GPS Check & Submit */}
        <div className="p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">{t.step3Title}</h3>

          {gpsError && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{gpsError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={
              submitting ||
              !rawQrInput.trim() ||
              (verifiedQr !== null && !verifiedQr.valid)
            }
            className="w-full h-12 px-5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <MapPin className="w-4 h-4 shrink-0" />
            <span>
              {submitting ? t.checkingLocationAndSubmitting : t.acquireStudentGpsBtn}
            </span>
          </button>

          {studentCoords && studentCoords.previewDist !== null && (
            <div className="text-xs text-slate-600 space-y-1 pt-1">
              <div className="flex items-center justify-between font-mono tabular-nums">
                <span className="font-sans text-slate-500">{t.distancePreviewLabel}:</span>
                <span
                  className={`font-semibold ${
                    studentCoords.previewDist <= 50 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                  dir="ltr"
                >
                  {studentCoords.previewDist.toFixed(1)} m / 50.0 m
                </span>
              </div>
              <div className="text-slate-500 font-mono tabular-nums" dir="ltr">
                GPS: {formatCoord(studentCoords.lat)}, {formatCoord(studentCoords.lng)} · ±
                {studentCoords.accuracy}m
              </div>
            </div>
          )}

          {checkInResult && (
            <div
              className={`p-5 rounded-xl border space-y-2 ${
                checkInResult.accepted
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  : 'border-red-300 bg-red-50 text-red-950'
              }`}
              role="status"
            >
              <div className="flex items-center gap-2.5 text-base font-bold">
                {checkInResult.accepted ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                ) : checkInResult.status === 'rejected_out_of_range' ? (
                  <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
                ) : (
                  <XCircle className="w-5 h-5 text-red-600 shrink-0" />
                )}
                <span>
                  {checkInResult.accepted
                    ? t.checkInSuccessTitle
                    : t.checkInRejectedTitle}
                </span>
              </div>

              <p className="text-sm">{checkInResult.reason}</p>

              {typeof checkInResult.distanceMeters === 'number' && (
                <div className="text-xs font-mono tabular-nums pt-1 border-t border-current/15 flex flex-wrap items-center gap-3">
                  <span dir="ltr">
                    Distance: {checkInResult.distanceMeters.toFixed(1)} m (Limit:{' '}
                    {checkInResult.radiusMeters ?? 50} m)
                  </span>
                  <span dir="ltr">
                    {studentAccount.name} · {studentAccount.cmsId}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </form>

      {/* Student Attendance History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">
            {t.myAttendanceHistoryTitle}
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {history.length}
          </span>
        </div>

        {history.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {t.myAttendanceHistoryEmpty}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                  <th className="py-2.5 px-4 text-start">{t.courseCodeLabel}</th>
                  <th className="py-2.5 px-4 text-start">
                    {t.semesterLabel} · {t.sectionLabel}
                  </th>
                  <th className="py-2.5 px-4 text-end">{t.colDistance}</th>
                  <th className="py-2.5 px-4 text-start">{t.colStatus}</th>
                  <th className="py-2.5 px-4 text-end">{t.colTime}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => {
                  const isPres =
                    item.status === 'present' || item.status === 'manual_present';
                  return (
                    <tr key={item.recordId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <div className="font-mono font-semibold text-slate-900" dir="ltr">
                          {item.courseCode}
                        </div>
                        <div className="text-slate-500">{item.courseTitle}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {item.semester} · {item.section}
                      </td>
                      <td
                        className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-700"
                        dir="ltr"
                      >
                        {item.status === 'manual_present'
                          ? 'Manual'
                          : `${item.distanceMeters.toFixed(1)} m`}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            isPres ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {isPres ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {item.status === 'present'
                              ? t.statusPresent
                              : item.status === 'manual_present'
                                ? t.statusManualPresent
                                : item.status === 'rejected_out_of_range'
                                  ? t.statusOutOfRange
                                  : item.status === 'rejected_wrong_section'
                                    ? t.statusWrongSection
                                    : t.statusInvalidQr}
                          </span>
                        </span>
                      </td>
                      <td
                        className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-500"
                        dir="ltr"
                      >
                        {new Date(item.timestamp).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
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
    </div>
  );
}
