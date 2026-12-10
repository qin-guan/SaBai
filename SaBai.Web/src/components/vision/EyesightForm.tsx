import { RegisterOptions, useFormContext, useWatch } from "react-hook-form";
import { useEffect, useState } from "react";
import { HiOutlineEye } from "react-icons/hi2";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryKey,
  saBaiAPIEndpointsEyesightCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsEyesightUpdateByVisitPatchEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage, withNoRecordAsNull } from "@/lib/api/errors";
import { useFirstLoad } from "@/hooks/useFirstLoad";
import { visualAcuitySchema, pinholeSchema } from "@/lib/validation/eyesight";
import LoadingSpinner from "@/components/LoadingSpinner";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { RHFTextArea } from "@/components/interactive/RHF/RHFTextArea";
import { Button } from "@/components/interactive/Button/Button";
import toast from "react-hot-toast";
import { EyesightFormValues } from "@/types/eyesight";
import { SnellenGuide } from "@/components/vision/SnellenGuide";
import type { GuideResults } from "@/lib/utils/snellenGuide";
import {
  ACUITY_FIELDS,
  legacyLowVisionAnswers,
  lowVisionAcuity,
  lowVisionFromApi,
  needsLowVisionChecks,
  type AcuityField,
  type LowVisionAnswers,
  type LowVisionResults,
} from "@/lib/utils/lowVision";

const BLANK_EYESIGHT: EyesightFormValues = {
  rightEyeDegreeAfterGlasses: "",
  leftEyeDegreeAfterGlasses: "",
  leftEyeDegree: "",
  rightEyeDegree: "",
  leftEyePinhole: "",
  rightEyePinhole: "",
  leftAstigmatism: "",
  rightAstigmatism: "",
  leftPrescribedGlassesDegree: "",
  rightPrescribedGlassesDegree: "",
  comments: "",
  lowVisionResults: null,
};

// Validate a Visual Acuity field against the shared Zod schema so the client
// and server enforce the exact same rule. Returns true when valid, or the
// error message string RHF should display.
const validateVisualAcuity: RegisterOptions["validate"] = (value) => {
  const result = visualAcuitySchema.safeParse(value ?? "");
  return result.success || result.error.issues[0]?.message;
};

const validatePinhole: RegisterOptions["validate"] = (value) => {
  const result = pinholeSchema.safeParse(value ?? "");
  return result.success || result.error.issues[0]?.message;
};

const EYE_SECTIONS: {
  title: string;
  fields: {
    name: keyof EyesightFormValues;
    label: string;
    registerOptions?: RegisterOptions;
  }[];
}[] = [
  {
    title: "Visual Acuity",
    fields: [
      {
        name: "leftEyeDegree",
        label: "Left Eye Visual Acuity",
        registerOptions: { validate: validateVisualAcuity },
      },
      {
        name: "rightEyeDegree",
        label: "Right Eye Visual Acuity",
        registerOptions: { validate: validateVisualAcuity },
      },
    ],
  },
  {
    title: "Pinhole",
    fields: [
      {
        name: "leftEyePinhole",
        label: "Left Eye Pinhole",
        registerOptions: { validate: validatePinhole },
      },
      {
        name: "rightEyePinhole",
        label: "Right Eye Pinhole",
        registerOptions: { validate: validatePinhole },
      },
    ],
  },
  {
    title: "Visual Acuity After Glasses",
    fields: [
      {
        name: "leftEyeDegreeAfterGlasses",
        label: "Left Eye After Glasses",
        registerOptions: { validate: validateVisualAcuity },
      },
      {
        name: "rightEyeDegreeAfterGlasses",
        label: "Right Eye After Glasses",
        registerOptions: { validate: validateVisualAcuity },
      },
    ],
  },
  {
    title: "Astigmatism",
    fields: [
      { name: "leftAstigmatism", label: "Left Astigmatism" },
      { name: "rightAstigmatism", label: "Right Astigmatism" },
    ],
  },
  {
    title: "Prescribed Glasses (Degree)",
    fields: [
      {
        name: "leftPrescribedGlassesDegree",
        label: "Left Prescribed Glasses Degree",
      },
      {
        name: "rightPrescribedGlassesDegree",
        label: "Right Prescribed Glasses Degree",
      },
    ],
  },
];

const LOW_VISION_CHECKS = [
  ["fingers", "Counting fingers"],
  ["hand", "Hand movement"],
  ["light", "Light perception"],
] as const;

/**
 * Independent counting fingers / hand movement / light perception answers for
 * one acuity reading. Records saved before the checks were independent have no
 * answers, so they are derived from the CF/HM/LP/NLP code.
 */
function LowVisionControls({
  name,
  label,
}: {
  name: AcuityField;
  label: string;
}) {
  const { control, getValues, setValue } = useFormContext<EyesightFormValues>();
  const value = useWatch({ control, name })?.trim().toUpperCase() ?? "";
  const results = useWatch({ control, name: "lowVisionResults" });
  const answers = results?.[name] ?? legacyLowVisionAnswers(value);
  // Other Snellen readings do not use the low-vision checks.
  const disabled = value.startsWith("6/") && !needsLowVisionChecks(value);

  function record(check: keyof LowVisionAnswers, answer: boolean) {
    const updated = { ...answers, [check]: answer };
    setValue(
      "lowVisionResults",
      { ...getValues("lowVisionResults"), [name]: updated },
      { shouldDirty: true },
    );
    setValue(
      name,
      needsLowVisionChecks(value) ? value : lowVisionAcuity(updated),
      { shouldDirty: true, shouldValidate: true },
    );
  }

  return (
    <fieldset className="mt-3 space-y-2">
      <legend className="text-sm font-medium text-slate-700">
        {label}: low vision
      </legend>
      <p className="text-xs text-slate-600">
        For 6/60, 6/120, or an unreadable top row, complete all three checks.
      </p>
      {LOW_VISION_CHECKS.map(([check, title]) => (
        <div
          key={check}
          role="group"
          aria-label={title}
          className="flex flex-wrap items-center gap-2 text-sm text-slate-700"
        >
          <span className="w-36">{title}</span>
          {[true, false].map((answer) => (
            <button
              key={String(answer)}
              type="button"
              disabled={disabled}
              aria-pressed={!disabled && answers[check] === answer}
              className="rounded border border-slate-300 bg-white px-3 py-1 transition aria-pressed:border-indigo-700 aria-pressed:bg-indigo-700 aria-pressed:font-semibold aria-pressed:text-white disabled:opacity-40"
              onClick={() => record(check, answer)}
            >
              {answer ? "Yes" : "No"}
            </button>
          ))}
        </div>
      ))}
    </fieldset>
  );
}

const ACUITY_LABELS: Record<AcuityField, string> = {
  leftEyeDegree: "Left Eye Visual Acuity",
  rightEyeDegree: "Right Eye Visual Acuity",
  leftEyeDegreeAfterGlasses: "Left Eye After Glasses",
  rightEyeDegreeAfterGlasses: "Right Eye After Glasses",
};

const isAcuityField = (name: string): name is AcuityField =>
  (ACUITY_FIELDS as readonly string[]).includes(name);

/**
 * The answers to send: one entry per reading, null where there are none. A
 * reading sent without answers clears its stored answers, so every reading that
 * still has answers must be sent with them.
 */
function lowVisionPayload(results: LowVisionResults | null | undefined) {
  const out: Record<string, LowVisionAnswers | null> = {};
  for (const field of ACUITY_FIELDS) out[field] = results?.[field] ?? null;
  return out;
}

export function EyesightForm({
  visitId,
  visitSelect,
}: {
  visitId: string;
  visitSelect: string;
}) {
  const {
    handleSubmit,
    formState: { isDirty },
    reset: resetCtx,
    getValues,
    setValue,
  } = useFormContext<EyesightFormValues>();
  /** The form's acuity and pinhole values when the guide opened; null while it is closed. */
  const [guideFrom, setGuideFrom] = useState<{
    afterGlasses: boolean;
    current: GuideResults;
  } | null>(null);

  const reset = resetCtx as (
    values: EyesightFormValues & { visitSelect: string },
  ) => void;

  // Fetch the visit's eyesight. A visit with no eyesight yet answers 404,
  // which withNoRecordAsNull caches as `null` (a blank form), not an error.
  const { data: eyesightData, isLoading: eyesightQueryLoading } = useQuery({
    ...withNoRecordAsNull(
      saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions(
        { path: { visitId } },
        apiConfig,
      ),
    ),
    enabled: !!visitId,
    retry: false,
  });
  // Only the first load may replace the form with a spinner: a background
  // refetch must not unmount the form (and the guided test inside it).
  const eyesightLoading = useFirstLoad(eyesightQueryLoading, visitId);

  const queryClient = useQueryClient();

  const createEyesightMutation = useMutation(
    saBaiAPIEndpointsEyesightCreatePostEndpointMutationOptions(apiConfig),
  );
  const updateEyesightMutation = useMutation(
    saBaiAPIEndpointsEyesightUpdateByVisitPatchEndpointMutationOptions(
      apiConfig,
    ),
  );

  useEffect(() => {
    if (eyesightLoading) return;
    reset({
      ...BLANK_EYESIGHT,
      ...eyesightData,
      lowVisionResults: lowVisionFromApi(eyesightData?.lowVisionResults),
      visitSelect,
    });
  }, [eyesightData, eyesightLoading, reset, visitId, visitSelect]); // eyesightData and visitSelect are redundant alongside visitId (both change when visitId changes), but included to satisfy the linter

  if (eyesightLoading) return <LoadingSpinner message="Loading vision data" />;

  function openGuide(afterGlasses = false) {
    const values = getValues();
    setGuideFrom({
      afterGlasses,
      current: {
        rightEyeDegree:
          (afterGlasses
            ? values.rightEyeDegreeAfterGlasses
            : values.rightEyeDegree) ?? "",
        leftEyeDegree:
          (afterGlasses
            ? values.leftEyeDegreeAfterGlasses
            : values.leftEyeDegree) ?? "",
        rightEyePinhole: afterGlasses ? "" : (values.rightEyePinhole ?? ""),
        leftEyePinhole: afterGlasses ? "" : (values.leftEyePinhole ?? ""),
      },
    });
  }

  function applyGuide(values: Partial<GuideResults>) {
    for (const eye of ["right", "left"] as const) {
      const acuity = values[`${eye}EyeDegree`];
      if (acuity === undefined) continue;
      const field: AcuityField = guideFrom?.afterGlasses
        ? `${eye}EyeDegreeAfterGlasses`
        : `${eye}EyeDegree`;
      setValue(field, acuity, { shouldDirty: true, shouldValidate: true });
      setValue(
        "lowVisionResults",
        {
          ...getValues("lowVisionResults"),
          [field]: values.lowVision?.[eye] ?? null,
        },
        { shouldDirty: true },
      );
      if (!guideFrom?.afterGlasses) {
        const pinhole = `${eye}EyePinhole` as const;
        setValue(pinhole, values[pinhole] ?? "", {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
    }
    setGuideFrom(null);
  }

  const onSubmit = (data: EyesightFormValues) => {
    if (!isDirty) {
      toast.error("No form field changed!");
      return;
    }

    // Changed 6/60 and 6/120 readings need all three low-vision checks.
    const previousAnswers = lowVisionFromApi(eyesightData?.lowVisionResults);
    for (const field of ACUITY_FIELDS) {
      if (!needsLowVisionChecks(data[field] ?? "")) continue;
      const answers = data.lowVisionResults?.[field];
      const previous = previousAnswers[field];
      const checks = ["fingers", "hand", "light"] as const;
      const changed =
        (data[field] ?? "") !== (eyesightData?.[field] ?? "") ||
        checks.some((check) => answers?.[check] !== previous?.[check]);
      if (
        changed &&
        checks.some((check) => typeof answers?.[check] !== "boolean")
      ) {
        toast.error(
          `Complete counting fingers, hand movement, and light perception for ${ACUITY_LABELS[field]} before saving.`,
        );
        return;
      }
    }

    const payload = {
      visitId,
      lowVisionResults: lowVisionPayload(data.lowVisionResults),
      leftEyeDegree: data.leftEyeDegree || undefined,
      // After-glasses scores follow the pinhole rule: blank is sent as "" so
      // the API clears them on a reassessment.
      leftEyeDegreeAfterGlasses: data.leftEyeDegreeAfterGlasses?.trim() ?? "",
      rightEyeDegreeAfterGlasses: data.rightEyeDegreeAfterGlasses?.trim() ?? "",
      rightEyeDegree: data.rightEyeDegree || undefined,
      // A blank pinhole is sent as "" (the API stores it as null) so that a
      // reassessment clears an old pinhole result; undefined would leave it.
      leftEyePinhole: data.leftEyePinhole ?? undefined,
      rightEyePinhole: data.rightEyePinhole ?? undefined,
      leftAstigmatism: data.leftAstigmatism || undefined,
      rightAstigmatism: data.rightAstigmatism || undefined,
      leftPrescribedGlassesDegree:
        data.leftPrescribedGlassesDegree || undefined,
      rightPrescribedGlassesDegree:
        data.rightPrescribedGlassesDegree || undefined,
      comments: data.comments || undefined,
    };

    const onSuccess = (saved?: unknown) => {
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryKey({
          path: { visitId },
        }),
      });
      toast.success("Vision record saved successfully!");

      // Prefer the saved record: the API turns answers into the acuity they
      // stand for, which the form should now show.
      const record =
        saved && typeof saved === "object" && "visitId" in saved
          ? (saved as NonNullable<typeof eyesightData>)
          : null;
      reset(
        record
          ? {
              ...BLANK_EYESIGHT,
              ...record,
              lowVisionResults: lowVisionFromApi(record.lowVisionResults),
              visitSelect,
            }
          : { ...data, visitSelect },
      );
    };
    const onError = (error: unknown) =>
      toast.error(getApiErrorMessage(error, "Failed to save vision record."));

    if (!eyesightData) {
      createEyesightMutation.mutate({ body: payload }, { onSuccess, onError });
    } else {
      updateEyesightMutation.mutate(
        { path: { visitId }, body: payload },
        { onSuccess, onError },
      );
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Not sure how to measure? The guided test walks you through the Snellen
          chart, right eye first.
        </p>
        <Button
          title="Guided test"
          icon={<HiOutlineEye aria-hidden className="h-4 w-4" />}
          colour="white"
          variant="outline"
          size="small"
          onClick={() => openGuide()}
        />
      </div>

      {EYE_SECTIONS.map((section) => (
        <section key={section.title} className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-700">
            {section.title}
          </h2>
          {section.title === "Visual Acuity After Glasses" && (
            <Button
              title="Guided test"
              icon={<HiOutlineEye aria-hidden className="h-4 w-4" />}
              colour="white"
              variant="outline"
              size="small"
              onClick={() => openGuide(true)}
            />
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {section.fields.map((field) => (
              <div key={field.name}>
                <RHFInput
                  name={field.name}
                  label={field.label}
                  type="text"
                  registerOptions={{
                    ...field.registerOptions,
                    onChange: () => {
                      // Typing a reading by hand discards its recorded answers.
                      if (isAcuityField(field.name)) {
                        setValue(
                          "lowVisionResults",
                          {
                            ...getValues("lowVisionResults"),
                            [field.name]: null,
                          },
                          { shouldDirty: true },
                        );
                      }
                    },
                  }}
                />
                {isAcuityField(field.name) && (
                  <LowVisionControls name={field.name} label={field.label} />
                )}
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="space-y-4">
        <RHFTextArea name="comments" label="Comments" rows={3} />
      </section>

      <div className="flex justify-end pt-4 border-t border-slate-100">
        <div className="w-full md:w-44">
          <Button
            type="submit"
            title="Save Records"
            colour="emerald"
            variant="filled"
            loading={
              createEyesightMutation.isPending ||
              updateEyesightMutation.isPending
            }
          />
        </div>
      </div>
      {guideFrom ? (
        <SnellenGuide
          current={guideFrom.current}
          afterGlasses={guideFrom.afterGlasses}
          onApply={applyGuide}
          onClose={() => setGuideFrom(null)}
        />
      ) : null}
    </form>
  );
}
