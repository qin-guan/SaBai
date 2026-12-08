import { ReactNode, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import toast from "react-hot-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HiOutlineEye } from "react-icons/hi2";
import {
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsGetEndpointQueryOptions,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateOutcomePatchEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import withDefaultLayout from "@/components/layouts/withDefaultLayout";
import PageHeader from "@/components/PageHeader";
import LoadingSpinner from "@/components/LoadingSpinner";
import { Button } from "@/components/interactive/Button/Button";
import { AccordionSection } from "@/components/interactive/Accordion";
import { DetailRow } from "@/components/referrals/DetailRow";
import { ReferralOverviewSection } from "@/components/referrals/ReferralOverviewSection";
import { ReferralBoothSection } from "@/components/referrals/ReferralBoothSection";
import { ReferralPartySection } from "@/components/referrals/ReferralPartySection";
import { ReferralMoneySection } from "@/components/referrals/ReferralMoneySection";
import ReferralsLayout from "@/components/referrals/ReferralsLayout";
import PatientDocuments from "@/components/patient-documents/PatientDocuments";
import { ReferralStateDropdown } from "@/components/referrals/ReferralStateDropdown";
import { ReferralPdfButton } from "@/components/referrals/ReferralPdfButton";
import { ReferralRunDropdown } from "@/components/referrals/ReferralRunDropdown";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import { usePatientDisplayId } from "@/lib/context/PatientsContext";
import { formatVisitDate } from "@/lib/utils/visit";
import { paths } from "@/utils/paths";

function ReferralDetailsPage() {
  const router = useRouter();
  const referralId = typeof router.query.id === "string" ? router.query.id : "";

  const {
    data: referral,
    isLoading,
    isError,
  } = useQuery({
    ...saBaiAPIEndpointsReferralsGetEndpointQueryOptions(
      { path: { id: referralId } },
      apiConfig,
    ),
    enabled: router.isReady && !!referralId,
  });

  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [outcomeDraft, setOutcomeDraft] = useState("");
  const patientDisplayId = usePatientDisplayId(referral?.patientId);

  const saveOutcome = useMutation({
    ...saBaiAPIEndpointsReferralsUpdateOutcomePatchEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralsGetEndpointQueryKey({
            path: { id: referralId },
          }),
        }),
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
        }),
      ]);
      setIsEditing(false);
      toast.success("Referral outcome saved");
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Failed to save referral outcome")),
  });

  if (!router.isReady || isLoading) {
    return <LoadingSpinner message="Loading referral..." className="p-12" />;
  }

  if (isError) {
    return (
      <div className="p-8 text-center font-semibold text-red-500">
        An error has occurred!
      </div>
    );
  }

  if (!referral) {
    return (
      <div className="p-8 text-center font-semibold text-red-500">
        Referral not found
      </div>
    );
  }

  const patientCode = patientDisplayId ?? referral.villageCode;

  const startEditing = () => {
    setOutcomeDraft(referral.referralOutcome ?? "");
    setIsEditing(true);
  };

  return (
    <div className="min-h-screen flex-1 p-4 sm:p-6">
      <PageHeader
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Referrals", href: paths.referrals() },
          { label: "Referral Details" },
        ]}
        title="Referral Details"
        description="Viewing Referral Details"
        actions={
          // One equal-width column, like the PatientDocuments buttons it holds.
          <div className="flex w-full flex-col gap-2 sm:w-auto">
            <ReferralPdfButton referralId={referral.id} />
            <PatientDocuments patientId={referral.patientId} showTakePhoto />
          </div>
        }
      />

      <div className="mb-4 divide-y divide-slate-300 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
        <AccordionSection title="Patient Details" defaultOpen>
          <ReferralOverviewSection referral={{ ...referral, patientCode }} />
        </AccordionSection>
        <AccordionSection title="Referral Booth">
          <ReferralBoothSection key={referral.id} referral={referral} />
        </AccordionSection>
        <AccordionSection title="Referral Party">
          <ReferralPartySection key={referral.id} referral={referral} />
        </AccordionSection>
        <AccordionSection title="Money">
          <ReferralMoneySection key={referral.id} referral={referral} />
        </AccordionSection>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <dl className="divide-y divide-slate-100 px-6">
          <DetailRow label="Referral Status">
            <div className="max-w-xs">
              <ReferralStateDropdown
                referralId={referral.id}
                referralState={referral.referralState}
              />
            </div>
          </DetailRow>
          <DetailRow label="Bus Run">
            <div className="max-w-xs">
              <ReferralRunDropdown
                referralId={referral.id}
                referralRunId={referral.referralRunId}
              />
            </div>
          </DetailRow>
          <DetailRow label="Referral Date">
            {formatVisitDate(referral.createdAt)}
          </DetailRow>
          {referral.kind === "Dental" && (
            <DetailRow label="Dental Consult Date">
              {formatVisitDate(referral.consultDate)}
            </DetailRow>
          )}
          <DetailRow label="Referral Outcome">
            {isEditing ? (
              <div className="space-y-2">
                <label htmlFor="referral-outcome" className="sr-only">
                  Referral outcome
                </label>
                <textarea
                  id="referral-outcome"
                  value={outcomeDraft}
                  onChange={(e) => setOutcomeDraft(e.target.value)}
                  rows={4}
                  placeholder="Enter referral outcome here..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
                />
                <div className="flex gap-2">
                  <Button
                    title="Save"
                    colour="emerald"
                    loading={saveOutcome.isPending}
                    onClick={() =>
                      saveOutcome.mutate({
                        path: { id: referral.id },
                        body: { referralOutcome: outcomeDraft.trim() },
                      })
                    }
                  />
                  <Button
                    title="Cancel"
                    colour="red"
                    disabled={saveOutcome.isPending}
                    onClick={() => setIsEditing(false)}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-4">
                <p className="whitespace-pre-wrap">
                  {referral.referralOutcome || (
                    <span className="text-slate-500">No outcome recorded</span>
                  )}
                </p>
                <Button
                  title="Edit outcome"
                  colour="indigo"
                  onClick={startEditing}
                  className="shrink-0"
                />
              </div>
            )}
          </DetailRow>
          <DetailRow label="Consultation">
            <div className="flex flex-wrap gap-2">
              {referral.kind === "Dental" && (
                <Link
                  href={paths.dentalDetail(referral.patientId)}
                  className="inline-flex items-center gap-2 rounded-lg border border-indigo-600 px-3 py-2 text-sm text-indigo-600 transition hover:bg-indigo-50"
                >
                  <HiOutlineEye className="h-5 w-5" />
                  Go to dental consultation
                </Link>
              )}
              <Link
                href={paths.consultsDetail(referral.patientId)}
                className="inline-flex items-center gap-2 rounded-lg border border-indigo-600 px-3 py-2 text-sm text-indigo-600 transition hover:bg-indigo-50"
              >
                <HiOutlineEye className="h-5 w-5" />
                Go to patient&apos;s consults
              </Link>
            </div>
          </DetailRow>
        </dl>
      </div>
    </div>
  );
}

ReferralDetailsPage.getLayout = (page: ReactNode) =>
  withDefaultLayout(<ReferralsLayout>{page}</ReferralsLayout>);

export default ReferralDetailsPage;
