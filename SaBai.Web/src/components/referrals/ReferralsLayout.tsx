import { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { saBaiAPIEndpointsReferralsListGetEndpointQueryOptions } from "@sabai/sdk/hooks";
import PatientTopMenuLayout from "@/components/layouts/PatientTopMenuLayout";
import { apiConfig } from "@/lib/api/config";
import { paths } from "@/utils/paths";

/**
 * Patient search bar for the referrals pages. Picking a patient opens their
 * latest referral, or their patient page if they have never been referred.
 */
export default function ReferralsLayout({ children }: { children: ReactNode }) {
  const { data: referrals } = useQuery(
    saBaiAPIEndpointsReferralsListGetEndpointQueryOptions(apiConfig),
  );

  const getPatientLink = (patientId: string) => {
    // Assumes the list is ordered newest first, so the first match is the latest referral.
    const latestReferral = referrals?.find(
      (referral) => referral.patientId === patientId,
    );

    return latestReferral
      ? paths.referralsDetail(latestReferral.id)
      : paths.patientDetail(patientId);
  };

  return (
    <PatientTopMenuLayout getPatientLink={getPatientLink}>
      {children}
    </PatientTopMenuLayout>
  );
}
