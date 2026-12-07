import { useQuery } from "@tanstack/react-query";
import { saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions } from "@sabai/sdk/hooks";
import { RHFDropdown } from "@/components/interactive/RHF/RHFDropdown";
import { apiConfig } from "@/lib/api/config";
import { toRunOptions } from "@/lib/utils/referralRun";

/**
 * Run picker for a form: schedules the referral on a run, or leaves it
 * unscheduled. Only runs accepting new referrals on or after today can be
 * chosen; closed and past runs are listed but disabled.
 *
 * Must be rendered inside a `FormProvider` whose values include `name`.
 */
export function ReferralRunField({
  name = "referralRunId",
}: {
  name?: string;
}) {
  const { data: runs, isError } = useQuery(
    saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions(apiConfig),
  );

  return (
    <div>
      <RHFDropdown
        name={name}
        label="Bus Run"
        dropdownOptions={toRunOptions(runs ?? [])}
      />
      {isError && (
        <p className="text-sm text-red-600">
          Could not load the bus runs. You can schedule the referral later from
          its details page.
        </p>
      )}
    </div>
  );
}
