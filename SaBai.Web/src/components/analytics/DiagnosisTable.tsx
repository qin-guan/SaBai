import type { SaBaiAPIEndpointsAnalyticsDailyGetDiagnosisCategoryStats as CategoryStats } from "@sabai/sdk/types";
import { barPercent, diagnosisCategoryLabel } from "@/lib/utils/analytics";

export default function DiagnosisTable({
  categories,
}: {
  categories: readonly CategoryStats[];
}) {
  const max = Math.max(0, ...categories.map((c) => c.total));
  return (
    <section aria-labelledby="diagnosis-heading" className="mb-6">
      <h2
        id="diagnosis-heading"
        className="mb-4 text-xl font-semibold text-slate-900"
      >
        Diagnoses by category
      </h2>
      {categories.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500 shadow">
          No diagnoses recorded in these days.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow">
          {categories.map((c) => (
            <li
              key={c.category ?? "uncategorised"}
              className="flex items-center gap-4 px-4 py-3"
            >
              <span className="w-48 shrink-0 text-sm font-medium text-slate-800">
                {diagnosisCategoryLabel(c.category)}
              </span>
              <div aria-hidden className="h-3 flex-1 rounded bg-slate-100">
                <div
                  className="h-3 rounded bg-indigo-600"
                  style={{ width: `${barPercent(c.total, max)}%` }}
                />
              </div>
              <span className="w-10 text-right text-sm font-semibold tabular-nums text-slate-900">
                {c.total}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
