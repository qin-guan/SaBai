import { ReactNode, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { saBaiAPIEndpointsReferralsListGetEndpointQueryOptions } from "@sabai/sdk/hooks";
import withDefaultLayout from "@/components/layouts/withDefaultLayout";
import PageHeader from "@/components/PageHeader";
import LoadingSpinner from "@/components/LoadingSpinner";
import { ReferralList } from "@/components/referrals/ReferralList";
import { ReferralRunsView } from "@/components/referrals/ReferralRunsView";
import {
  ReferralViewToggle,
  type ReferralView,
} from "@/components/referrals/ReferralViewToggle";
import ReferralsLayout from "@/components/referrals/ReferralsLayout";
import { apiConfig } from "@/lib/api/config";

function ReferralsPage() {
  const [view, setView] = useState<ReferralView>("list");
  const {
    data: referrals,
    isLoading,
    isError,
  } = useQuery(
    saBaiAPIEndpointsReferralsListGetEndpointQueryOptions(apiConfig),
  );

  function renderContent() {
    if (isError) {
      return <h1 className="text-red-500">An error has occurred!</h1>;
    }

    if (isLoading) {
      return <LoadingSpinner message="Loading referrals..." className="p-12" />;
    }

    if (!referrals || referrals.length === 0) {
      return (
        <div className="p-12 text-center text-slate-500">
          No referrals yet. Referrals made during consults or dental visits will
          appear here.
        </div>
      );
    }

    return view === "runs" ? (
      <ReferralRunsView referrals={referrals} />
    ) : (
      <ReferralList referrals={referrals} />
    );
  }

  return (
    <div className="min-h-screen flex-1 p-4 sm:p-6">
      <PageHeader
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Referrals" }]}
        title="Referrals"
        description="Track patients referred for further care."
        actions={<ReferralViewToggle view={view} onChange={setView} />}
      />
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {renderContent()}
      </div>
    </div>
  );
}

ReferralsPage.getLayout = (page: ReactNode) =>
  withDefaultLayout(<ReferralsLayout>{page}</ReferralsLayout>);

export default ReferralsPage;
