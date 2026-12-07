import { useId } from "react";
import { REGISTRATION_REMARKS_MAX_LENGTH } from "@/lib/constants/registration";

/**
 * Optional free-text remarks captured at registration / check-in and stored
 * on the visit. Used by the returning-patient and link-existing visit flows
 * (the new-patient form uses `RHFTextArea` with the same limit).
 */
export function RegistrationRemarksField({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const tooLong = value.trim().length > REGISTRATION_REMARKS_MAX_LENGTH;
  return (
    <div className="block space-y-1">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        Registration Remarks
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        rows={3}
        aria-invalid={tooLong}
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-slate-100"
        placeholder="Optional notes from registration"
      />
      <p
        className={`text-xs ${tooLong ? "text-red-500" : "text-slate-500"}`}
        role={tooLong ? "alert" : undefined}
      >
        {tooLong
          ? `Registration Remarks must be at most ${REGISTRATION_REMARKS_MAX_LENGTH} characters.`
          : `${value.trim().length}/${REGISTRATION_REMARKS_MAX_LENGTH}`}
      </p>
    </div>
  );
}
