import { ShieldCheck, Compass, Ban, CheckCircle2 } from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';

interface SystemGuideProps {
  t: TranslationDict;
}

export function SystemGuide({ t }: SystemGuideProps) {
  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6">
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">{t.guideTitle}</h2>
        <p className="text-sm text-slate-600 mt-1.5 max-w-3xl">{t.guideSubtitle}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2.5 text-slate-900 mb-3">
            <Compass className="w-5 h-5 text-emerald-600 shrink-0" />
            <h3 className="text-base font-semibold">{t.guideSec1Title}</h3>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">{t.guideSec1Body}</p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2.5 text-slate-900 mb-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <h3 className="text-base font-semibold">{t.guideSec2Title}</h3>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">{t.guideSec2Body}</p>
          <div className="mt-4 pt-3 border-t border-slate-100 font-mono text-xs text-slate-700 tabular-nums" dir="ltr">
            d = 2R · asin(sqrt(sin²(Δφ/2) + cos(φ₁)·cos(φ₂)·sin²(Δλ/2))) ≤ 50.0 m
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2.5 text-slate-900 mb-3">
            <Ban className="w-5 h-5 text-red-600 shrink-0" />
            <h3 className="text-base font-semibold">{t.guideSec3Title}</h3>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">{t.guideSec3Body}</p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2.5 text-slate-900 mb-3">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            <h3 className="text-base font-semibold">{t.guideSec4Title}</h3>
          </div>
          <ul className="space-y-2.5 text-sm text-slate-600">
            {t.guideSec4Items.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-emerald-700 font-semibold mt-0.5 tabular-nums">
                  0{idx + 1}.
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
