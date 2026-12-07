import { useState } from "react";
import clsx from "clsx";
import {
  METRICS,
  barPercent,
  longDayLabel,
  metricInfo,
  shortDayLabel,
  type DayStats,
  type MetricKey,
} from "@/lib/utils/analytics";

/** Past this many days the per-bar labels no longer fit, so only every few are shown. */
const DENSE_AFTER_DAYS = 16;

export default function DailyBarChart({ days }: { days: readonly DayStats[] }) {
  const [metric, setMetric] = useState<MetricKey>("patientsSeen");
  const info = metricInfo(metric);
  const max = Math.max(0, ...days.map((d) => d[metric]));
  const dense = days.length > DENSE_AFTER_DAYS;
  const labelEvery = Math.ceil(days.length / 14);

  return (
    <section
      aria-labelledby="daily-chart-heading"
      className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-6"
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="daily-chart-heading"
          className="text-xl font-semibold text-slate-900"
        >
          {info.label} per day
        </h2>
        <p className="text-sm text-slate-500">{info.hint}</p>
      </div>
      <div
        role="group"
        aria-label="Chart measure"
        className="mb-4 flex flex-wrap gap-2"
      >
        {METRICS.map((m) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={metric === m.key}
            onClick={() => setMetric(m.key)}
            className={clsx(
              "rounded-full border px-3 py-1 text-xs font-medium transition",
              metric === m.key
                ? "border-indigo-700 bg-indigo-700 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      {/* The table below has the same numbers, so the bars are hidden from screen readers. */}
      <div
        aria-hidden
        className="flex h-56 items-end gap-1 border-b border-slate-300"
      >
        {days.map((day, i) => {
          const value = day[metric];
          return (
            <div
              key={day.date}
              title={`${longDayLabel(day.date)}: ${value}`}
              className="flex h-full min-w-0 flex-1 flex-col justify-end"
            >
              <span className="mb-1 text-center text-xs tabular-nums text-slate-600">
                {!dense || i % labelEvery === 0 ? value : ""}
              </span>
              <div
                className="w-full rounded-t bg-indigo-600"
                style={{ height: `${barPercent(value, max) * 0.8}%` }}
              />
            </div>
          );
        })}
      </div>
      <div aria-hidden className="mt-1 flex gap-1">
        {days.map((day, i) => (
          <span
            key={day.date}
            className="min-w-0 flex-1 truncate text-center text-[10px] text-slate-500"
          >
            {!dense || i % labelEvery === 0 ? shortDayLabel(day.date) : ""}
          </span>
        ))}
      </div>
    </section>
  );
}
