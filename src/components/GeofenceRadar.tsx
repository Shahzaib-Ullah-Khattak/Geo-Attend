import type { AttendanceRecord } from '../types/attendance';
import type { TranslationDict } from '../i18n/translations';

interface GeofenceRadarProps {
  records: AttendanceRecord[];
  radiusMeters: number;
  t: TranslationDict;
}

export function GeofenceRadar({ records, radiusMeters, t }: GeofenceRadarProps) {
  const size = 300;
  const center = size / 2;
  const maxDisplayMeters = 100;
  const maxRadiusPx = 122;
  const fenceRadiusPx = (radiusMeters / maxDisplayMeters) * maxRadiusPx;

  const plotPoints = records
    .filter((rec) => rec.status !== 'manual_present')
    .map((rec) => {
      const clampedDist = Math.min(rec.distanceMeters, maxDisplayMeters);
      const rPx = (clampedDist / maxDisplayMeters) * maxRadiusPx;
      const rad = ((rec.bearingDeg - 90) * Math.PI) / 180;
      const x = center + rPx * Math.cos(rad);
      const y = center + rPx * Math.sin(rad);
      const isPresent = rec.status === 'present';
      return {
        ...rec,
        x,
        y,
        isPresent,
        clamped: rec.distanceMeters > maxDisplayMeters,
      };
    });

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{t.radarTitle}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{t.radarSubtitle}</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
          <span>0m</span>
          <span aria-hidden="true">·</span>
          <span className="text-emerald-700 font-medium">{radiusMeters}m</span>
          <span aria-hidden="true">·</span>
          <span>100m+</span>
        </div>
      </div>

      <div className="flex justify-center py-2">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="w-full max-w-[280px] h-auto select-none"
          role="img"
          aria-label={t.radarTitle}
        >
          {/* Outer 100m context ring */}
          <circle
            cx={center}
            cy={center}
            r={maxRadiusPx}
            fill="#f8fafc"
            stroke="#e2e8f0"
            strokeWidth="1"
          />

          {/* 75m subtle guide */}
          <circle
            cx={center}
            cy={center}
            r={(75 / maxDisplayMeters) * maxRadiusPx}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* 50m Strict Geofence Zone */}
          <circle
            cx={center}
            cy={center}
            r={fenceRadiusPx}
            fill="#ecfdf5"
            fillOpacity="0.65"
            stroke="#059669"
            strokeWidth="1.75"
            strokeDasharray="5 3"
          />

          {/* 25m inner guide */}
          <circle
            cx={center}
            cy={center}
            r={(25 / maxDisplayMeters) * maxRadiusPx}
            fill="none"
            stroke="#a7f3d0"
            strokeWidth="1"
          />

          {/* Crosshair axes */}
          <line
            x1={center - maxRadiusPx}
            y1={center}
            x2={center + maxRadiusPx}
            y2={center}
            stroke="#cbd5e1"
            strokeWidth="0.75"
          />
          <line
            x1={center}
            y1={center - maxRadiusPx}
            x2={center}
            y2={center + maxRadiusPx}
            stroke="#cbd5e1"
            strokeWidth="0.75"
          />

          {/* Distance Labels */}
          <text
            x={center + 4}
            y={center - fenceRadiusPx - 4}
            fontSize="10"
            fill="#047857"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            50m
          </text>
          <text
            x={center + 4}
            y={center - maxRadiusPx + 12}
            fontSize="9"
            fill="#64748b"
            fontFamily="JetBrains Mono, monospace"
          >
            100m
          </text>

          {/* Student Check-in Plots */}
          {plotPoints.map((pt) => (
            <g key={pt.id}>
              <line
                x1={center}
                y1={center}
                x2={pt.x}
                y2={pt.y}
                stroke={pt.isPresent ? '#10b981' : '#ef4444'}
                strokeOpacity="0.25"
                strokeWidth="1"
              />
              {pt.isPresent ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="5"
                  fill="#059669"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                >
                  <title>{`${pt.studentName} (${pt.rollNumber}) — ${pt.distanceMeters}m`}</title>
                </circle>
              ) : (
                <g>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="5"
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  >
                    <title>{`${pt.studentName} (${pt.rollNumber}) — ${pt.distanceMeters}m (Rejected)`}</title>
                  </circle>
                </g>
              )}
            </g>
          ))}

          {/* Teacher QR Anchor Center */}
          <rect
            x={center - 5}
            y={center - 5}
            width="10"
            height="10"
            rx="2"
            fill="#0f172a"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
        </svg>
      </div>

      {/* Unboxed Clean Legend */}
      <div className="mt-3 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-slate-900" />
          {t.radarCenterLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full border border-dashed border-emerald-600 bg-emerald-50" />
          {t.radarBoundaryLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-600" />
          {t.radarInsideLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-600" />
          {t.radarOutsideLabel}
        </span>
      </div>
    </div>
  );
}
