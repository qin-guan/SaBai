import { useQuery } from "@tanstack/react-query";
import { HiExclamationTriangle } from "react-icons/hi2";
import clsx from "clsx";
import {
  saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpointQueryOptions,
  saBaiAPIEndpointsPubertyGetByVitalsGetEndpointQueryOptions,
} from "@sabai/sdk/hooks";
import type { SaBaiAPIDomainGenderKey } from "@sabai/sdk/types";
import { apiConfig } from "@/lib/api/config";
import { withNoRecordAsNull } from "@/lib/api/errors";
import { PUBERTY_ITEMS_BY_GENDER } from "@/lib/constants/puberty";
import {
  collectVitalClinicalFlags,
  formatScoliosisFlag,
  type ClinicalFlag,
} from "@/lib/utils/vitals";

type ScreeningAnswer = {
  id: string;
  label: string;
  value: "Yes" | "No";
  flagged: boolean;
};

/** The visit's vitals as the summary panel already loaded them. */
export type FlaggedVitals = {
  /** Vitals record id, used to read the child vitals recorded against it. */
  id: string;
  systolic?: number | null;
  diastolic?: number | null;
  temperature?: number | null;
  heartRate?: number | null;
  height?: number | null;
  weight?: number | null;
};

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

function ScreeningRow({ answer }: { answer: ScreeningAnswer }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded bg-slate-100 px-3 py-2 text-sm">
      <span className="font-medium text-slate-900">{answer.label}</span>
      <span
        className={clsx(
          "inline-flex items-center gap-1 font-semibold",
          answer.flagged ? "text-danger" : "text-slate-700",
        )}
      >
        {answer.flagged && (
          <HiExclamationTriangle aria-hidden="true" className="h-4 w-4" />
        )}
        {answer.value}
      </span>
    </div>
  );
}

/**
 * Clinical flags shown above vitals on the consults page: abnormal vitals
 * thresholds plus the registration scoliosis / pallor / puberty yes-no answers.
 * Puberty "Yes" is shown for context and is not an abnormal flag.
 */
export function ClinicalFlagsPanel({
  vitals,
  visitDate,
  patient,
}: {
  vitals: FlaggedVitals | null;
  visitDate: Date | string;
  patient: { dateOfBirth: Date | string; gender: SaBaiAPIDomainGenderKey };
}) {
  const vitalsId = vitals?.id ?? "";
  // "Not recorded" answers 404; withNoRecordAsNull caches it as `null`.
  const childVitalsQuery = useQuery({
    ...withNoRecordAsNull(
      saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpointQueryOptions(
        { path: { vitalsId } },
        apiConfig,
      ),
    ),
    enabled: vitalsId.length > 0,
    // The API errors when no child vitals were recorded: that is "absent".
    retry: false,
  });
  const childVitals = childVitalsQuery.data ?? null;
  const pubertyQuery = useQuery({
    ...withNoRecordAsNull(
      saBaiAPIEndpointsPubertyGetByVitalsGetEndpointQueryOptions(
        { path: { vitalsId } },
        apiConfig,
      ),
    ),
    enabled: vitalsId.length > 0,
    // The API errors when no puberty assessment was recorded: that is "absent".
    retry: false,
  });
  const puberty = pubertyQuery.data ?? null;

  const vitalFlags = collectVitalClinicalFlags({
    systolic: vitals?.systolic,
    diastolic: vitals?.diastolic,
    temperature: vitals?.temperature,
    heartRate: vitals?.heartRate,
    height: vitals?.height,
    weight: vitals?.weight,
    dateOfBirth: patient.dateOfBirth,
    gender: patient.gender,
    asOf: new Date(visitDate),
  });

  const screeningAnswers: ScreeningAnswer[] = [];

  const scoliosis = formatScoliosisFlag(childVitals?.scoliosis);
  if (scoliosis) {
    screeningAnswers.push({
      id: "scoliosis",
      label: "Scoliosis",
      value: scoliosis,
      flagged: scoliosis === "Yes",
    });
  }

  if (childVitals?.pallor != null) {
    screeningAnswers.push({
      id: "pallor",
      label: "Pallor",
      value: childVitals.pallor ? "Yes" : "No",
      flagged: childVitals.pallor === true,
    });
  }

  if (puberty) {
    const items =
      PUBERTY_ITEMS_BY_GENDER[patient.gender as "male" | "female"] ?? [];
    for (const item of items) {
      const value = puberty[item.flag];
      if (value == null) continue;
      // Puberty answers are shown for context; Yes is not treated as abnormal.
      screeningAnswers.push({
        id: item.flag,
        label: item.label,
        value: value ? "Yes" : "No",
        flagged: false,
      });
    }
  }

  if (vitalFlags.length === 0 && screeningAnswers.length === 0) {
    return null;
  }

  return (
    <section className="space-y-4" aria-label="Clinical flags">
      <h2 className="text-base font-bold text-slate-900">Clinical Flags</h2>

      {vitalFlags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {vitalFlags.map((flag) => (
            <FlagBadge key={flag.id} flag={flag} />
          ))}
        </div>
      )}

      {screeningAnswers.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-bold text-slate-600">
            Registration Screening
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {screeningAnswers.map((answer) => (
              <ScreeningRow key={answer.id} answer={answer} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
