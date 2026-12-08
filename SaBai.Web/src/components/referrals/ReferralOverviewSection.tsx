import { PatientPhoto } from "@/components/PatientPhoto";
import { DetailRow } from "@/components/referrals/DetailRow";
import { REFERRAL_PRIORITY_LABELS } from "@/lib/constants/referralPriorities";
import { ReferralKindBadge } from "@/components/referrals/ReferralKindBadge";
import { calculateAge, formatPatientNameWithId } from "@/lib/utils/patient";
import type { SaBaiAPIEndpointsReferralsGetResponse } from "@sabai/sdk/types";

/** The fields of a fetched referral this section shows, plus the display code. */
export type ReferralOverview = Pick<
  SaBaiAPIEndpointsReferralsGetResponse,
  | "patientId"
  | "patientName"
  | "hasPhoto"
  | "patientDateOfBirth"
  | "patientGender"
  | "patientContactNo"
  | "patientHasPoorCard"
  | "patientHasBS2Card"
  | "patientHasSabaiCard"
  | "villageCode"
  | "villageColorHex"
  | "referredFor"
  | "referralSummary"
  | "referralNotes"
  | "kind"
  | "priority"
  | "recommendedFacility"
> & {
  /** The patient's display code (village code + number); not part of the referral. */
  patientCode: string;
};

/** Cards a patient can hold, in display order. */
const CARDS = [
  { label: "POOR", field: "patientHasPoorCard" },
  { label: "BS2", field: "patientHasBS2Card" },
  { label: "Sabai Card", field: "patientHasSabaiCard" },
] as const satisfies readonly {
  label: string;
  field: keyof ReferralOverview;
}[];

const Placeholder = ({ text }: { text: string }) => (
  <span className="text-slate-500">{text}</span>
);

/**
 * Read-only summary of the patient and why they were referred. First section
 * of the referral details accordion.
 */
export function ReferralOverviewSection({
  referral,
}: {
  referral: ReferralOverview;
}) {
  const cards = CARDS.filter((card) => referral[card.field]);
  const ageYears = calculateAge(referral.patientDateOfBirth);
  const genderLabel = referral.patientGender === "male" ? "Male" : "Female";

  return (
    <>
      <div className="flex items-center gap-4 border-b border-slate-100 py-6">
        <PatientPhoto
          patientId={referral.patientId}
          hasPhoto={referral.hasPhoto}
          className="h-20 w-20 rounded-lg border border-slate-200 object-cover"
        />
        <div>
          <p className="text-lg font-semibold text-slate-900">
            {formatPatientNameWithId(
              referral.patientCode,
              referral.patientName,
            )}
          </p>
          <p className="inline-flex items-center gap-2 text-sm text-slate-600">
            <span
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: referral.villageColorHex }}
              title={referral.villageCode}
            />
            {referral.patientCode}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {ageYears} yrs • {genderLabel}
          </p>
        </div>
      </div>

      <dl className="divide-y divide-slate-100">
        <DetailRow label="Gender">{genderLabel}</DetailRow>
        <DetailRow label="Age">{ageYears} years</DetailRow>
        <DetailRow label="Date of Birth">
          {new Date(referral.patientDateOfBirth).toLocaleDateString()}
        </DetailRow>
        <DetailRow label="Phone Number">
          {referral.patientContactNo || <Placeholder text="Not recorded" />}
        </DetailRow>
        <DetailRow label="Cards">
          {cards.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {cards.map((card) => (
                <li
                  key={card.label}
                  className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200"
                >
                  {card.label}
                </li>
              ))}
            </ul>
          ) : (
            <Placeholder text="No cards" />
          )}
        </DetailRow>
        <DetailRow label="Referral Type">
          <ReferralKindBadge kind={referral.kind} /> {referral.referredFor}
        </DetailRow>
        {referral.priority && (
          <DetailRow label="Priority">
            {REFERRAL_PRIORITY_LABELS[referral.priority]}
          </DetailRow>
        )}
        {referral.recommendedFacility && (
          <DetailRow label="Recommended Facility">
            <p className="wrap-break-word">{referral.recommendedFacility}</p>
          </DetailRow>
        )}
        <DetailRow label="Referral Summary">
          {referral.referralSummary ? (
            <p className="wrap-break-word">{referral.referralSummary}</p>
          ) : (
            <Placeholder text="No summary entered" />
          )}
        </DetailRow>
        <DetailRow label="Referral Notes">
          {referral.referralNotes ? (
            <p className="whitespace-pre-wrap">{referral.referralNotes}</p>
          ) : (
            <Placeholder text="No notes entered" />
          )}
        </DetailRow>
      </dl>
    </>
  );
}
