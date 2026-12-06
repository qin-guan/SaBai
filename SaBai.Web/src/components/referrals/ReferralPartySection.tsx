import { FormProvider, useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdatePartyPatchEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import type { SaBaiAPIEndpointsReferralsGetResponse } from "@sabai/sdk/types";
import { RHFDropdown } from "@/components/interactive/RHF/RHFDropdown";
import { RHFTextArea } from "@/components/interactive/RHF/RHFTextArea";
import { Button } from "@/components/interactive/Button/Button";
import { FormCheckbox } from "@/components/referrals/FormCheckbox";
import { usePnMemberOptions } from "@/components/referrals/referralFormOptions";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import { PartyFormValues, partyPayload } from "@/lib/utils/referralParty";

export type ReferralParty = Pick<
  SaBaiAPIEndpointsReferralsGetResponse,
  | "id"
  | "memberOnRunId"
  | "presentAtReferralParty"
  | "referralPartyResults"
  | "followUp"
  | "doctorsUpdated"
>;

/**
 * Referral party section of the referral details accordion: who from PN was
 * on the run, whether the patient turned up, the party results, and the
 * follow-up checks. Saves only the party fields.
 */
export function ReferralPartySection({
  referral,
}: {
  referral: ReferralParty;
}) {
  const pnMemberOptions = usePnMemberOptions(referral.memberOnRunId);

  const queryClient = useQueryClient();
  const updateParty = useMutation({
    ...saBaiAPIEndpointsReferralsUpdatePartyPatchEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralsGetEndpointQueryKey({
            path: { id: referral.id },
          }),
        }),
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
        }),
      ]);
      toast.success("Referral party details saved");
    },
    onError: (error) =>
      toast.error(
        getApiErrorMessage(error, "Failed to save referral party details"),
      ),
  });

  const methods = useForm<PartyFormValues>({
    defaultValues: {
      memberOnRunId: referral.memberOnRunId ?? "",
      presentAtReferralParty: referral.presentAtReferralParty,
      referralPartyResults: referral.referralPartyResults ?? "",
      followUp: referral.followUp,
      doctorsUpdated: referral.doctorsUpdated,
    },
  });

  const onSubmit = (data: PartyFormValues) => {
    updateParty.mutate({
      path: { id: referral.id },
      body: partyPayload(data),
    });
  };

  return (
    <FormProvider {...methods}>
      <form
        onSubmit={methods.handleSubmit(onSubmit)}
        className="space-y-2 pt-6"
        noValidate
      >
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <RHFDropdown
            name="memberOnRunId"
            label="PN member on run"
            dropdownOptions={pnMemberOptions}
            placeholder="Select a PN member"
          />
          <div className="flex items-end pb-2">
            <FormCheckbox
              name="presentAtReferralParty"
              label="Present at referral party"
            />
          </div>
        </div>

        <div className="pt-2">
          <RHFTextArea
            name="referralPartyResults"
            label="Referral party results"
            rows={4}
            placeholder="Type the results from the referral party..."
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:gap-8">
          <FormCheckbox name="followUp" label="Follow up" />
          <FormCheckbox name="doctorsUpdated" label="Doctors updated" />
        </div>

        <div className="flex justify-end pt-2">
          <div className="w-full sm:w-44">
            <Button
              type="submit"
              title="Save"
              colour="emerald"
              variant="filled"
              loading={updateParty.isPending}
            />
          </div>
        </div>
      </form>
    </FormProvider>
  );
}
