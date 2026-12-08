import Link from "next/link";
import { HiOutlineEye, HiOutlinePencilSquare } from "react-icons/hi2";
import type { SaBaiAPIEndpointsReferralsListGetResponse } from "@sabai/sdk/types";
import { PatientPhoto } from "@/components/PatientPhoto";
import { PatientCode } from "@/components/PatientCode";
import { PatientCard, PatientCardList } from "@/components/PatientCard";
import TableHeader from "@/components/TableHeader";
import TableRow from "@/components/TableRow";
import TableCell from "@/components/TableCell";
import { ReferralKindBadge } from "@/components/referrals/ReferralKindBadge";
import { ReferralPdfButton } from "@/components/referrals/ReferralPdfButton";
import { ReferralStateDropdown } from "@/components/referrals/ReferralStateDropdown";
import { REFERRAL_PRIORITY_LABELS } from "@/lib/constants/referralPriorities";
import { usePatientDisplayIds } from "@/lib/context/PatientsContext";
import { formatRun } from "@/lib/utils/referralRun";
import { formatVisitDate } from "@/lib/utils/visit";
import { paths } from "@/utils/paths";
import { formatPatientNameWithId } from "@/lib/utils/patient";

export type ReferralListItem = SaBaiAPIEndpointsReferralsListGetResponse;

function ReferralLinks({ referral }: { referral: ReferralListItem }) {
  return (
    <div className="flex w-full flex-col gap-2">
      <Link
        href={paths.referralsDetail(referral.id)}
        className="inline-flex items-center justify-center gap-2 whitespace-normal rounded-lg bg-emerald-600 px-3 py-2 text-center text-sm text-white transition hover:bg-emerald-700"
      >
        <HiOutlinePencilSquare className="h-5 w-5 shrink-0" />
        Referral Details
      </Link>
      <Link
        href={paths.consultsDetail(referral.patientId)}
        className="inline-flex items-center justify-center gap-2 whitespace-normal rounded-lg border border-slate-300 px-3 py-2 text-center text-sm text-slate-800 transition hover:bg-slate-50"
      >
        <HiOutlineEye className="h-5 w-5 shrink-0" />
        Go to patient&apos;s consults
      </Link>
      {referral.kind === "Dental" && (
        <Link
          href={paths.dentalDetail(referral.patientId)}
          className="inline-flex items-center justify-center gap-2 whitespace-normal rounded-lg border border-slate-300 px-3 py-2 text-center text-sm text-slate-800 transition hover:bg-slate-50"
        >
          <HiOutlineEye className="h-5 w-5 shrink-0" />
          Go to dental consultation
        </Link>
      )}
      <ReferralPdfButton
        referralId={referral.id}
        size="small"
        className="w-full whitespace-normal text-center"
      />
    </div>
  );
}

/** What the referral is for: its short summary (if any), reason, visit and run. */
function ReferralSummary({ referral }: { referral: ReferralListItem }) {
  return (
    <>
      {referral.referralSummary && (
        <p className="wrap-break-word font-medium text-slate-900">
          {referral.referralSummary}
        </p>
      )}
      <p className="text-slate-600">
        <ReferralKindBadge kind={referral.kind} /> Referred for:{" "}
        {referral.referredFor}
      </p>
      {referral.priority && (
        <p className="text-slate-600">
          Priority: {REFERRAL_PRIORITY_LABELS[referral.priority]}
        </p>
      )}
      {referral.recommendedFacility && (
        <p className="wrap-break-word text-slate-600">
          Recommended facility: {referral.recommendedFacility}
        </p>
      )}
      <p className="text-slate-500">
        {referral.kind === "Dental" ? "Dental consult on" : "Visited on"}:{" "}
        {formatVisitDate(referral.consultDate)}
      </p>
      <p className="text-slate-500">
        Bus run:{" "}
        {referral.runDate && referral.runTime
          ? formatRun(referral.runDate, referral.runTime)
          : "Not scheduled"}
      </p>
    </>
  );
}

/**
 * The referrals as stacked cards on mobile and a table from `md` up. Each row
 * links to the referral and the patient's consults, and changes its status.
 */
export function ReferralList({ referrals }: { referrals: ReferralListItem[] }) {
  const displayIdOf = usePatientDisplayIds();

  return (
    <>
      {/* Mobile screens: stacked cards */}
      <PatientCardList>
        {referrals.map((referral) => (
          <PatientCard
            key={referral.id}
            patientId={referral.patientId}
            hasPhoto={referral.hasPhoto}
            patientCode={
              <PatientCode
                villageCode={referral.villageCode}
                villageColorHex={referral.villageColorHex}
                displayId={
                  displayIdOf(referral.patientId) ?? referral.villageCode
                }
              />
            }
            name={formatPatientNameWithId(
              displayIdOf(referral.patientId),
              referral.patientName,
            )}
          >
            <div className="space-y-1 text-sm">
              <ReferralSummary referral={referral} />
            </div>
            <div className="w-full">
              <ReferralStateDropdown
                referralId={referral.id}
                referralState={referral.referralState}
              />
            </div>
            <ReferralLinks referral={referral} />
          </PatientCard>
        ))}
      </PatientCardList>

      {/* Tablet and desktop screens: full table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="min-w-full divide-y divide-slate-200">
          <TableHeader
            headers={[
              "Photo",
              "Referral Summary",
              "Referral Status",
              "Actions",
            ]}
          />
          <tbody className="divide-y divide-slate-200 bg-white">
            {referrals.map((referral) => (
              <TableRow key={referral.id}>
                <TableCell>
                  <PatientPhoto
                    patientId={referral.patientId}
                    hasPhoto={referral.hasPhoto}
                  />
                </TableCell>
                <TableCell>
                  <div className="w-28 space-y-1 whitespace-normal text-sm sm:w-auto">
                    <p className="font-medium text-slate-900">
                      <PatientCode
                        villageCode={referral.villageCode}
                        villageColorHex={referral.villageColorHex}
                        displayId={
                          displayIdOf(referral.patientId) ??
                          referral.villageCode
                        }
                      />
                    </p>
                    <p className="text-slate-900">
                      {formatPatientNameWithId(
                        displayIdOf(referral.patientId),
                        referral.patientName,
                      )}
                    </p>
                    <ReferralSummary referral={referral} />
                  </div>
                </TableCell>
                <TableCell>
                  <div className="w-24 sm:w-48">
                    <ReferralStateDropdown
                      referralId={referral.id}
                      referralState={referral.referralState}
                    />
                  </div>
                </TableCell>
                <TableCell>
                  <div className="w-44">
                    <ReferralLinks referral={referral} />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
