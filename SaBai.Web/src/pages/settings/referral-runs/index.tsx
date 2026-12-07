import { useQuery } from "@tanstack/react-query";
import { saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions } from "@sabai/sdk/hooks";
import { apiConfig } from "@/lib/api/config";
import PageHeader from "@/components/PageHeader";
import LoadingSpinner from "@/components/LoadingSpinner";
import TableHeader from "@/components/TableHeader";
import AddClinicDayModal from "@/components/referral-runs/AddClinicDayModal";
import AddRunModal from "@/components/referral-runs/AddRunModal";
import RunRow from "@/components/referral-runs/RunRow";
import { paths } from "@/utils/paths";

function ReferralRunsPage() {
  const {
    data: runs,
    isLoading,
    isError,
  } = useQuery(
    saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions(apiConfig),
  );

  function renderContent() {
    if (isError) {
      return <h1 className="text-red-500">An error has occurred!</h1>;
    }

    if (isLoading) {
      return (
        <LoadingSpinner message="Loading referral runs..." className="p-12" />
      );
    }

    if (!runs || runs.length === 0) {
      return (
        <div className="p-12 text-center text-slate-500">
          No referral runs found. Add a clinic day to get started.
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200">
          <TableHeader
            headers={["Date", "Time", "Active", "Referrals", "Actions"]}
          />
          <tbody className="bg-white divide-y divide-slate-200">
            {runs.map((run) => (
              <RunRow key={run.id} {...run} />
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="max-w-5xl">
        <PageHeader
          breadcrumbs={[
            { label: "Home", href: "/" },
            { label: "Settings", href: paths.settings() },
            { label: "Referral Runs" },
          ]}
          title="Referral Runs"
          description="Manage the runs that take referred patients out on each clinic day. Stop a run accepting new referrals once it is full or has left."
          actions={
            <div className="flex flex-wrap gap-2">
              <AddRunModal />
              <AddClinicDayModal />
            </div>
          }
        />
        <div className="bg-white rounded-xl shadow border border-slate-200 overflow-hidden">
          {renderContent()}
        </div>
      </div>
    </div>
  );
}

export default ReferralRunsPage;
