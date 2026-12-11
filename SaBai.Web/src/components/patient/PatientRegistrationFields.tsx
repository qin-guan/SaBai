import { useEffect } from "react";
import { useFormContext } from "react-hook-form";
import { RHFDropdown } from "@/components/interactive/RHF/RHFDropdown";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { RHFRadio } from "@/components/interactive/RHF/RHFRadio";
import { RHFTextArea } from "@/components/interactive/RHF/RHFTextArea";
import { REGISTRATION_REMARKS_MAX_LENGTH } from "@/lib/constants/registration";
import {
  ALL_PUBERTY_ITEMS,
  PEDIATRIC_AGE_THRESHOLD,
  PUBERTY_ITEMS_BY_GENDER,
  SCOLIOSIS_OPTIONS,
  type Gender,
} from "@/lib/constants/puberty";
import { calculateAge } from "@/lib/utils/patient";

const yesNoOptions = [
  { label: "Yes", value: true },
  { label: "No", value: false },
];

/** Whether a date of birth (yyyy-MM-dd) makes the patient a child. */
export function isPediatricDob(dateOfBirth: string | undefined) {
  if (!dateOfBirth) return false;
  // "T00:00:00" reads the day as local time; a bare date is UTC midnight, which
  // is wrong around the 19th birthday west of UTC.
  const age = calculateAge(new Date(`${dateOfBirth}T00:00:00`));
  return Number.isFinite(age) && age < PEDIATRIC_AGE_THRESHOLD;
}

/**
 * Registration remarks for everyone; scoliosis, pallor and the puberty
 * milestones of the patient's gender (with ages) only at 18 or under. Rendered inside
 * the edit form's `FormProvider`, which also holds `dateOfBirth` and `gender`.
 */
export function PatientRegistrationFields() {
  return (
    <div className="space-y-4 border-t border-slate-100 pt-6">
      <RHFTextArea
        name="registrationRemarks"
        label="Registration Remarks"
        textAreaRows={3}
        maxLength={REGISTRATION_REMARKS_MAX_LENGTH}
      />
      <ChildRegistrationFields />
    </div>
  );
}

/**
 * The child assessment (scoliosis, pallor) and the puberty milestones of the
 * patient's gender, shown only while the date of birth makes them 18 or under.
 * Used by the registration page and the edit patient form; needs a
 * `FormProvider` holding `dateOfBirth` and `gender`.
 */
export function ChildRegistrationFields() {
  const form = useFormContext();
  const dateOfBirth = form.watch("dateOfBirth") as string | undefined;
  const gender = form.watch("gender") as Gender | undefined;
  const flags = form.watch(ALL_PUBERTY_ITEMS.map((item) => item.flag));
  const flagKey = flags.join("|");

  const pediatric = isPediatricDob(dateOfBirth);
  const items = gender ? PUBERTY_ITEMS_BY_GENDER[gender] : [];

  // An age only makes sense while its milestone is Yes.
  useEffect(() => {
    for (const { flag, age } of ALL_PUBERTY_ITEMS) {
      if (form.getValues(flag) !== true && form.getValues(age) !== "") {
        form.setValue(age, "");
      }
    }
  }, [flagKey, form]);

  if (!pediatric) return null;
  return (
    <div className="space-y-4 rounded-lg border border-gray-500 p-4">
      <p className="text-sm font-semibold">Child Vitals</p>
      <RHFDropdown
        name="scoliosis"
        label="Scoliosis"
        dropdownOptions={[...SCOLIOSIS_OPTIONS]}
      />
      <RHFRadio
        name="pallor"
        label="Pallor"
        radioOptions={yesNoOptions}
        inline
      />
      <p className="text-sm font-semibold">Puberty</p>
      {items.map(({ flag, age, label, ageLabel }) => (
        <div key={flag} className="space-y-4">
          <RHFRadio
            name={flag}
            label={label}
            radioOptions={yesNoOptions}
            inline
          />
          {form.watch(flag) === true && (
            <RHFInput name={age} label={ageLabel} type="number" min={1} />
          )}
        </div>
      ))}
    </div>
  );
}
