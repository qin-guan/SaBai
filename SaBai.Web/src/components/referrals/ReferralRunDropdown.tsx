import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { HiChevronDown } from "react-icons/hi2";
import {
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions,
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateRunPatchEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import { fromRunOption, NO_RUN, toRunOptions } from "@/lib/utils/referralRun";

/**
 * Run dropdown for a referral: schedules it on a run, moves it, or
 * unschedules it. Saves on change (`PATCH /referrals/{id}/run`, which changes
 * nothing else) and refreshes the referral and run queries.
 *
 * Closed and past runs are listed but disabled, except the run already saved,
 * which stays so it shows what is saved even after it has closed.
 */
export function ReferralRunDropdown({
  referralId,
  referralRunId,
}: {
  referralId: string;
  referralRunId: string | null;
}) {
  const { data: runs } = useQuery(
    saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions(apiConfig),
  );

  const queryClient = useQueryClient();
  const updateRun = useMutation({
    ...saBaiAPIEndpointsReferralsUpdateRunPatchEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
        }),
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralsGetEndpointQueryKey({
            path: { id: referralId },
          }),
        }),
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
        }),
      ]);
      toast.success("Bus run updated");
    },
    // e.g. 409 when the run stopped accepting new referrals meanwhile.
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Failed to update bus run")),
  });

  const options = toRunOptions(runs ?? [], referralRunId);

  return (
    <label className="relative block">
      <span className="sr-only">Bus run</span>
      <select
        value={referralRunId ?? NO_RUN}
        // Until the runs load, the saved run has no option to show.
        disabled={!runs || updateRun.isPending}
        onChange={(e) =>
          updateRun.mutate({
            path: { id: referralId },
            body: { referralRunId: fromRunOption(e.target.value) },
          })
        }
        className="w-full cursor-pointer appearance-none rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm text-slate-900 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:cursor-wait disabled:bg-slate-100 disabled:text-slate-500"
      >
        {options.map((option) => (
          <option
            key={option.value}
            value={option.value}
            disabled={option.disabled}
          >
            {option.label}
          </option>
        ))}
      </select>
      <HiChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
    </label>
  );
}
