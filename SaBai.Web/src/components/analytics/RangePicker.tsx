import clsx from "clsx";
import {
  RANGE_PRESETS,
  daysInRange,
  lastDays,
  rangeError,
} from "@/lib/utils/analytics";

export interface DateRange {
  from: string;
  to: string;
}

interface RangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
}

const inputClass =
  "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500";

export default function RangePicker({ value, onChange }: RangePickerProps) {
  const error = rangeError(value.from, value.to);
  const today = lastDays(1).to;
  const activePreset = RANGE_PRESETS.find((p) => {
    const preset = lastDays(p.days);
    return preset.from === value.from && preset.to === value.to;
  });

  return (
    <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-end gap-4">
        <div role="group" aria-label="Quick ranges" className="flex gap-2">
          {RANGE_PRESETS.map((preset) => (
            <button
              key={preset.days}
              type="button"
              aria-pressed={activePreset?.days === preset.days}
              onClick={() => onChange(lastDays(preset.days))}
              className={clsx(
                "rounded-md border px-3 py-1.5 text-sm font-medium transition",
                activePreset?.days === preset.days
                  ? "border-indigo-700 bg-indigo-700 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              Last {preset.label}
            </button>
          ))}
        </div>
        <label className="flex flex-col text-sm text-slate-600">
          From
          <input
            type="date"
            value={value.from}
            max={value.to || today}
            onChange={(e) => onChange({ ...value, from: e.target.value })}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col text-sm text-slate-600">
          To
          <input
            type="date"
            value={value.to}
            min={value.from}
            max={today}
            onChange={(e) => onChange({ ...value, to: e.target.value })}
            className={inputClass}
          />
        </label>
        {!error && (
          <p className="pb-2 text-sm text-slate-500">
            {daysInRange(value.from, value.to)} days
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
