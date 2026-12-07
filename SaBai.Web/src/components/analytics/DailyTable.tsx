import {
  METRICS,
  dailyStatsCsv,
  longDayLabel,
  type DayStats,
} from "@/lib/utils/analytics";

interface DailyTableProps {
  days: readonly DayStats[];
  totals: DayStats;
}

function downloadCsv(days: readonly DayStats[], totals: DayStats) {
  const blob = new Blob([dailyStatsCsv(days, totals)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `sabai-daily-${days[0]?.date}-to-${days[days.length - 1]?.date}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

const cell = "px-3 py-2 text-right tabular-nums";

export default function DailyTable({ days, totals }: DailyTableProps) {
  // Newest day first, like the other lists.
  const rows = [...days].reverse();
  return (
    <section aria-labelledby="daily-table-heading" className="mb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="daily-table-heading"
          className="text-xl font-semibold text-slate-900"
        >
          Day by day
        </h2>
        <button
          type="button"
          onClick={() => downloadCsv(days, totals)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Download CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow">
        <table className="min-w-full text-sm">
          <caption className="sr-only">Clinic activity for each day</caption>
          <thead className="bg-slate-50 text-xs uppercase text-slate-600">
            <tr>
              <th
                scope="col"
                className="sticky left-0 bg-slate-50 px-3 py-2 text-left"
              >
                Day
              </th>
              {METRICS.map((m) => (
                <th
                  key={m.key}
                  scope="col"
                  title={m.hint}
                  className="px-3 py-2 text-right"
                >
                  {m.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((day) => (
              <tr key={day.date} className="hover:bg-slate-50">
                <th
                  scope="row"
                  className="sticky left-0 whitespace-nowrap bg-white px-3 py-2 text-left font-medium text-slate-900"
                >
                  {longDayLabel(day.date)}
                </th>
                {METRICS.map((m) => (
                  <td
                    key={m.key}
                    className={`${cell} ${day[m.key] === 0 ? "text-slate-300" : "text-slate-800"}`}
                  >
                    {day[m.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
            <tr>
              <th
                scope="row"
                className="sticky left-0 bg-slate-50 px-3 py-2 text-left"
              >
                Total
              </th>
              {METRICS.map((m) => (
                <td key={m.key} className={cell}>
                  {totals[m.key]}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Patients seen in the total counts each patient once, however many days
        they came.
      </p>
    </section>
  );
}
