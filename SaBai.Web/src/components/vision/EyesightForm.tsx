import { RegisterOptions, useFormContext } from "react-hook-form";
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
import { getApiErrorMessage } from "@/lib/api/errors";
import { visualAcuitySchema, pinholeSchema } from "@/lib/validation/eyesight";
import LoadingSpinner from "@/components/LoadingSpinner";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { RHFTextArea } from "@/components/interactive/RHF/RHFTextArea";
import { Button } from "@/components/interactive/Button/Button";
import toast from "react-hot-toast";
import { EyesightFormValues } from "@/types/eyesight";
import { SnellenGuide } from "@/components/vision/SnellenGuide";
import type { GuideResults } from "@/lib/utils/snellenGuide";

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
        name: "rightEyeDegreeAfterGlasses",
        label: "Right Eye After Glasses",
        registerOptions: { validate: validateVisualAcuity },
      },
      {
        name: "leftEyeDegreeAfterGlasses",
        label: "Left Eye After Glasses",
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

  // Fetch the visit's eyesight. The API responds 400 when the visit has no
  // eyesight yet; that is an expected "empty form" state, so disable retries
  // and let the error fall through to a blank form.
  const { data: eyesightData, isLoading: eyesightLoading } = useQuery({
    ...saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions(
      { path: { visitId } },
      apiConfig,
    ),
    enabled: !!visitId,
    retry: false,
  });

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
    reset({ ...BLANK_EYESIGHT, ...eyesightData, visitSelect });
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
    if (guideFrom?.afterGlasses) {
      if (values.rightEyeDegree !== undefined)
        setValue("rightEyeDegreeAfterGlasses", values.rightEyeDegree, {
          shouldDirty: true,
          shouldValidate: true,
        });
      if (values.leftEyeDegree !== undefined)
        setValue("leftEyeDegreeAfterGlasses", values.leftEyeDegree, {
          shouldDirty: true,
          shouldValidate: true,
        });
      setGuideFrom(null);
      return;
    }
    for (const [key, value] of Object.entries(values) as [
      keyof GuideResults,
      string,
    ][]) {
      setValue(key, value, { shouldDirty: true, shouldValidate: true });
    }
    setGuideFrom(null);
  }

  const onSubmit = (data: EyesightFormValues) => {
    if (!isDirty) {
      toast.error("No form field changed!");
      return;
    }

    const payload = {
      visitId,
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

    const onSuccess = () => {
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryKey({
          path: { visitId },
        }),
      });
      toast.success("Vision record saved successfully!");

      reset({ ...data, visitSelect });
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
              title="Guided test after glasses"
              icon={<HiOutlineEye aria-hidden className="h-4 w-4" />}
              colour="white"
              variant="outline"
              size="small"
              onClick={() => openGuide(true)}
            />
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {section.fields.map((field) => (
              <RHFInput
                key={field.name}
                name={field.name}
                label={field.label}
                type="text"
                registerOptions={field.registerOptions}
              />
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
