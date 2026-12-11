import { useRouter } from "next/router";
import {
  FormProvider,
  useForm,
  useWatch,
  useFormContext,
} from "react-hook-form";
import withDefaultLayout from "@/components/layouts/withDefaultLayout";
import Breadcrumbs from "@/components/Breadcrumbs";
import { PatientPageHeading } from "@/components/patient/PatientPageHeading";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  saBaiAPIEndpointsPatientsGetEndpointQueryOptions,
  saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions,
  saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryKey,
  saBaiAPIEndpointsVitalsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsVitalsUpdateByVisitPatchEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import type { SaBaiAPIDomainGenderKey } from "@sabai/sdk/types";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage, withNoRecordAsNull } from "@/lib/api/errors";
import { useFirstLoad } from "@/hooks/useFirstLoad";
import PatientTopMenuLayout from "@/components/layouts/PatientTopMenuLayout";
import LoadingSpinner from "@/components/LoadingSpinner";
import { RHFDropdown } from "@/components/interactive/RHF/RHFDropdown";
import { useEffect, useMemo } from "react";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { RHFRadio } from "@/components/interactive/RHF/RHFRadio";
import { RHFTextArea } from "@/components/interactive/RHF/RHFTextArea";
import { Button } from "@/components/interactive/Button/Button";
import toast from "react-hot-toast";
import { formatVisitDate, latestVisit } from "@/lib/utils/visit";
import FormSection from "@/components/interactive/inputs/FormSection";
import { EditPatientDetailsButton } from "@/components/patient/EditPatientDetailsButton";
import { HeightWeightChart } from "@/components/vitals/HeightWeightChart";
import clsx from "clsx";
import { HiExclamationTriangle } from "react-icons/hi2";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  vitalsFormSchema,
  type VitalsFormInput,
  type VitalsFormOutput,
} from "@/lib/validation/vitals";
import {
  collectVitalClinicalFlags,
  hasLowHeightAndWeight,
  isBloodPressureFlag,
  isHeartRateFlag,
  type ClinicalFlag,
} from "@/lib/utils/vitals";
import { formatPatientNameWithId } from "@/lib/utils/patient";

export default function PatientVitalsPage() {
  const router = useRouter();
  const { id } = router.query;
  // Out-of-range values (e.g. ones that overflow a database column) are caught
  // inline instead of failing on save.
  const methods = useForm<VitalsFormInput, unknown, VitalsFormOutput>({
    resolver: zodResolver(vitalsFormSchema),
  });
  const { setValue, getValues } = methods;

  // Fetch patient
  const { data: patient, isLoading: patientLoading } = useQuery({
    ...saBaiAPIEndpointsPatientsGetEndpointQueryOptions(
      { path: { id: String(id) } },
      apiConfig,
    ),
    enabled: !!id,
  });

  // Fetch visits
  const { data: visitsData, isLoading: visitsLoading } = useQuery({
    ...saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions(
      { path: { patientId: String(id) } },
      apiConfig,
    ),
    enabled: !!id,
  });
  const visits = visitsData?.visits;

  // Watch the form field to get selected visit (must be before early returns)
  const selectedVisitValue = useWatch({
    control: methods.control,
    name: "visitSelect",
  });

  // Default to the most recent visit.
  useEffect(() => {
    const latest = latestVisit(visits);
    if (latest && !getValues("visitSelect")) {
      setValue("visitSelect", latest.id.toString());
    }
  }, [visits, setValue, getValues]);

  // Ensure the router is fully initialized and patientId exists
  if (!router.isReady || patientLoading || visitsLoading) {
    return (
      <LoadingSpinner
        message="Loading patient and visits..."
        className="p-12"
      />
    );
  }

  // Only check if patient is missing AFTER we are certain the query ran
  if (!patient) {
    return (
      <div className="p-5 text-center font-semibold text-red-500">
        Patient not found
      </div>
    );
  }

  // Only get selected visit when explicitly chosen from dropdown
  const selectedVisit = selectedVisitValue
    ? visits?.find((v) => v.id.toString() === selectedVisitValue)
    : null;

  return (
    <div className="min-h-screen flex-1 p-8 bg-slate-50">
      <div className="w-full max-w-5xl has-[[data-growth-chart]]:max-w-7xl">
        <Breadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Vitals", href: "/vitals" },
            {
              label: `Vitals for — ${formatPatientNameWithId(patient.displayId, patient.name)}`,
            },
          ]}
        />

        <PatientPageHeading
          patientId={patient.id}
          hasPhoto={patient.hasPhoto}
          patientName={patient.name}
          title={`Patient Vitals — ${formatPatientNameWithId(patient.displayId, patient.name)}`}
          actions={<EditPatientDetailsButton patient={patient} />}
        />

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-clip">
          <FormProvider {...methods}>
            <div className="p-6 border-b border-slate-100 bg-slate-50/50">
              {visits && visits.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-center">
                  <div className="w-full max-w-md">
                    <RHFDropdown
                      name="visitSelect"
                      label="Choose visit"
                      dropdownOptions={visits.map((visit) => ({
                        label: formatVisitDate(visit.date),
                        value: visit.id.toString(),
                      }))}
                    />
                  </div>
                  <div className="text-center text-sm text-slate-600">
                    Filling up vitals form for visit on{" "}
                    <span className="font-semibold text-slate-900">
                      {selectedVisit
                        ? formatVisitDate(selectedVisit.date)
                        : "-"}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-700">
                  No visits found for patient.
                </div>
              )}
            </div>

            <div className="bg-slate-50/50 p-6">
              {selectedVisit ? (
                <VitalsForm
                  visitId={selectedVisit.id}
                  visitDate={selectedVisit.date}
                  patient={patient}
                />
              ) : (
                visits &&
                visits.length > 0 && (
                  <div className="text-center py-12 text-slate-400 font-medium border-2 border-dashed border-slate-200 rounded-xl">
                    Please choose a visit to view vitals.
                  </div>
                )
              )}
            </div>
          </FormProvider>
        </div>
      </div>
    </div>
  );
}

function FlagBadge({ flag }: { flag: ClinicalFlag }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset",
        flag.severity === "warning"
          ? "bg-warning-subtle text-warning"
          : "bg-danger-subtle text-danger",
      )}
      title={flag.detail}
    >
      <HiExclamationTriangle aria-hidden="true" className="mr-1 h-4 w-4" />
      {flag.label}
    </span>
  );
}

function VitalsForm({
  visitId,
  visitDate,
  patient,
}: {
  visitId: string;
  visitDate: Date | string;
  patient: { dateOfBirth: Date | string; gender: SaBaiAPIDomainGenderKey };
}) {
  const {
    reset,
    handleSubmit,
    control,
    formState: { isDirty },
  } = useFormContext<VitalsFormInput, unknown, VitalsFormOutput>();

  const heightValue = useWatch({ control, name: "height" });
  const weightValue = useWatch({ control, name: "weight" });

  const patientAge = useMemo(() => {
    const atDate = new Date(visitDate);
    const dob = new Date(patient.dateOfBirth);
    return Math.floor(
      (atDate.getTime() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000),
    );
  }, [patient.dateOfBirth, visitDate]);

  const chartHeight = heightValue ? parseFloat(String(heightValue)) : null;
  const chartWeight = weightValue ? parseFloat(String(weightValue)) : null;
  const showChart = patientAge >= 2 && patientAge <= 18;
  const lowHeightAndWeight = hasLowHeightAndWeight(chartHeight, chartWeight);

  const systolicValue = useWatch({ control, name: "systolic" });
  const diastolicValue = useWatch({ control, name: "diastolic" });
  const temperatureValue = useWatch({ control, name: "temperature" });
  const heartRateValue = useWatch({ control, name: "heartRate" });
  const toNumber = (value: unknown) =>
    value == null || value === "" ? null : Number(value);

  const clinicalFlags = collectVitalClinicalFlags({
    systolic: toNumber(systolicValue),
    diastolic: toNumber(diastolicValue),
    temperature: toNumber(temperatureValue),
    heartRate: toNumber(heartRateValue),
    height: chartHeight,
    weight: chartWeight,
    dateOfBirth: patient.dateOfBirth,
    gender: patient.gender,
    asOf: new Date(visitDate),
  });
  const bloodPressureFlags = clinicalFlags.filter(isBloodPressureFlag);
  const heartRateFlags = clinicalFlags.filter(isHeartRateFlag);
  const otherClinicalFlags = clinicalFlags.filter(
    (flag) => !isBloodPressureFlag(flag) && !isHeartRateFlag(flag),
  );

  // Fetch the visit's vitals. A visit with no vitals yet answers 404, which
  // withNoRecordAsNull caches as `null` (a blank form), not an error.
  const { data: vitalData, isLoading: vitalsQueryLoading } = useQuery({
    ...withNoRecordAsNull(
      saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions(
        { path: { visitId } },
        apiConfig,
      ),
    ),
    enabled: !!visitId,
    retry: false,
  });
  // Only the first load may replace the form with a spinner: a background
  // refetch must not unmount the form or reset what was typed.
  const vitalsLoading = useFirstLoad(vitalsQueryLoading, visitId);

  const queryClient = useQueryClient();

  const createVitalsMutation = useMutation({
    ...saBaiAPIEndpointsVitalsCreatePostEndpointMutationOptions(apiConfig),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryKey({
          path: { visitId },
        }),
      });
      toast.success("Vitals saved successfully!");
    },
    onError: (error) => {
      toast.error(getApiErrorMessage(error, "Failed to save vitals."));
    },
  });

  const updateVitalsMutation = useMutation({
    ...saBaiAPIEndpointsVitalsUpdateByVisitPatchEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryKey({
          path: { visitId },
        }),
      });
      toast.success("Vitals saved successfully!");
    },
    onError: (error) => {
      toast.error(getApiErrorMessage(error, "Failed to save vitals."));
    },
  });

  useEffect(() => {
    if (vitalData) {
      reset({
        ...vitalData,
        visitSelect: visitId.toString(), // Keeps the dropdown populated with the active data
      });
    } else if (!vitalsLoading) {
      reset({
        height: "",
        weight: "",
        temperature: "",
        systolic: "",
        diastolic: "",
        heartRate: "",
        hemocueCount: "",
        diabetesMellitus: null,
        urineTest: "",
        bloodGlucoseNonFasting: "",
        bloodGlucoseFasting: "",
        hba1c: "",
        others: "",
        visitSelect: visitId.toString(), // Keeps the dropdown populated for new records
      });
    }
  }, [vitalData, vitalsLoading, reset, visitId]);

  if (vitalsLoading)
    return <LoadingSpinner message="Loading Vitals" className="p-12" />;

  const onSubmit = (data: VitalsFormOutput) => {
    if (!isDirty) {
      toast("No form field changed!");
      return;
    }

    // `data` is already parsed by the schema: blank number inputs are `null`
    // and an explicit 0 stays 0. The API expects JSON numbers.
    // TODO: the PATCH endpoint only applies non-null fields, so clearing an
    // already-saved measurement cannot be persisted (the previous value stays).
    const payload = {
      visitId: visitId,
      height: data.height ?? null,
      weight: data.weight ?? null,
      temperature: data.temperature ?? null,
      systolic: data.systolic ?? null,
      diastolic: data.diastolic ?? null,
      heartRate: data.heartRate ?? null,
      hemocueCount: data.hemocueCount ?? null,
      diabetesMellitus: data.diabetesMellitus ?? null,
      urineTest: data.urineTest || null,
      bloodGlucoseNonFasting: data.bloodGlucoseNonFasting ?? null,
      bloodGlucoseFasting: data.bloodGlucoseFasting ?? null,
      hba1c: data.hba1c ?? null,
      others: data.others || null,
    };

    if (!vitalData) {
      createVitalsMutation.mutate({ body: payload });
    } else {
      updateVitalsMutation.mutate({ path: { visitId }, body: payload });
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className={clsx(
        "grid grid-cols-1 gap-6",
        showChart && "min-[1128px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]",
      )}
    >
      {/* Body measurements */}
      <FormSection
        title="Body Measurements"
        description="General physical measurements."
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <RHFInput
            name="height"
            label="Height (cm)"
            type="number"
            step="0.1"
          />
          <RHFInput
            name="weight"
            label="Weight (kg)"
            type="number"
            step="0.01"
          />
          <RHFInput
            name="temperature"
            label="Body Temperature (°C)"
            type="number"
            step="0.1"
          />
        </div>
        {showChart && lowHeightAndWeight && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 text-sm text-warning"
          >
            <HiExclamationTriangle aria-hidden="true" className="h-4 w-4" />
            Height and weight are both below the growth chart range. Please
            review these measurements.
          </div>
        )}
        {otherClinicalFlags.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {otherClinicalFlags.map((flag) => (
              <FlagBadge key={flag.id} flag={flag} />
            ))}
          </div>
        )}
      </FormSection>

      {/* Growth chart: below Body Measurements on narrow screens, pinned in a
          side column spanning every form row on wide screens, offset below the
          sticky patient search bar. */}
      {showChart && (
        <div
          className="min-[1128px]:col-start-2 min-[1128px]:row-start-1 min-[1128px]:row-span-6 self-start min-[1128px]:sticky min-[1128px]:top-20"
          data-growth-chart
        >
          <FormSection
            title="Growth Charts"
            description="Height (blue) and weight (red) plotted on the NCHS growth chart for this patient's age and gender."
          >
            <HeightWeightChart
              age={patientAge}
              height={chartHeight}
              weight={chartWeight}
              gender={patient.gender}
            />
          </FormSection>
        </div>
      )}

      {/* Cardiovascular */}
      <FormSection
        title="Cardiovascular"
        description="Blood pressure and heart rate readings."
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <RHFInput
            name="systolic"
            label="Systolic Blood Pressure (mmHg)"
            type="number"
          />
          <RHFInput
            name="diastolic"
            label="Diastolic Blood Pressure (mmHg)"
            type="number"
          />
          <RHFInput name="heartRate" label="Heart Rate (BPM)" type="number" />
        </div>

        {bloodPressureFlags.map((flag) => (
          <div key={flag.id} className="mt-4 flex items-center gap-2">
            <FlagBadge flag={flag} />
            <span className="text-xs text-text-muted">{flag.detail}</span>
          </div>
        ))}

        {heartRateFlags.map((flag) => (
          <div key={flag.id} className="mt-4 flex items-center gap-2">
            <FlagBadge flag={flag} />
            <span className="text-xs text-text-muted">{flag.detail}</span>
          </div>
        ))}
      </FormSection>

      {/* Blood & metabolic */}
      <FormSection
        title="Blood & Metabolic"
        description="Blood glucose, haemoglobin and diabetes status."
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <RHFInput
            name="bloodGlucoseFasting"
            label="Fasting Blood Glucose (mmol/L)"
            type="number"
            step="0.01"
          />
          <RHFInput
            name="bloodGlucoseNonFasting"
            label="Non-Fasting Blood Glucose (mmol/L)"
            type="number"
            step="0.01"
          />
          <RHFInput
            name="hba1c"
            label="HbA1c Level (%)"
            type="number"
            step="0.01"
          />
          <RHFInput
            name="hemocueCount"
            label="Hemocue Hemoglobin Count (g/dL)"
            type="number"
            step="0.01"
          />
        </div>
        <div className="mt-6">
          <RHFRadio
            name="diabetesMellitus"
            label="History of Diabetes Mellitus?"
            radioOptions={[
              { label: "Yes", value: true },
              { label: "No", value: false },
            ]}
          />
        </div>
      </FormSection>

      {/* Urinalysis is hidden; a saved urine test is still loaded and kept. */}

      {/* Additional remarks */}
      <FormSection
        title="Additional Remarks"
        description="Any additional clinical notes."
      >
        <RHFTextArea
          name="others"
          label="Additional Clinical Remarks"
          rows={3}
        />
      </FormSection>

      <div className="flex justify-end pt-2">
        <div className="w-full md:w-44">
          <Button
            type="submit"
            title="Save Records"
            colour="emerald"
            loading={
              createVitalsMutation.isPending || updateVitalsMutation.isPending
            }
          />
        </div>
      </div>
    </form>
  );
}

PatientVitalsPage.getLayout = (page: React.ReactNode) =>
  withDefaultLayout(
    <PatientTopMenuLayout getPatientLink={(id) => `/vitals/${id}`}>
      {page}
    </PatientTopMenuLayout>,
  );
