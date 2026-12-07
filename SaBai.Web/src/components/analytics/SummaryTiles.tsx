import { SUMMARY_KEYS, metricInfo, type DayStats } from "@/lib/utils/analytics";

export default function SummaryTiles({ totals }: { totals: DayStats }) {
  return (
    <ul
      aria-label="Totals for the selected days"
      className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5"
    >
      {SUMMARY_KEYS.map((key) => {
        const info = metricInfo(key);
        return (
          <li
            key={key}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <p className="text-3xl font-bold tabular-nums text-slate-900">
              {totals[key].toLocaleString("en-GB")}
            </p>
            <p className="mt-1 text-sm font-medium text-slate-700">
              {info.label}
            </p>
            <p className="text-xs text-slate-500">{info.hint}</p>
          </li>
        );
      })}
    </ul>
  );
}
