import { FormProvider, useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateMoneyPatchEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import type { SaBaiAPIEndpointsReferralsGetResponse } from "@sabai/sdk/types";
import { RHFDropdown } from "@/components/interactive/RHF/RHFDropdown";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { Button } from "@/components/interactive/Button/Button";
import { usePnMemberOptions } from "@/components/referrals/referralFormOptions";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import {
  MoneyFormValues,
  RIELS_AMOUNT_ERROR,
  USD_AMOUNT_ERROR,
  isValidRiels,
  isValidUsd,
  moneyPayload,
} from "@/lib/utils/referralMoney";

export type ReferralMoney = Pick<
  SaBaiAPIEndpointsReferralsGetResponse,
  "id" | "amountPaidUsd" | "amountPaidRiels" | "memberWhoPaidId"
>;

/**
 * Money section of the referral details accordion: how much was paid, in USD
 * and/or riels, and which PN member paid. Saves only the money fields.
 */
export function ReferralMoneySection({
  referral,
}: {
  referral: ReferralMoney;
}) {
  const pnMemberOptions = usePnMemberOptions(referral.memberWhoPaidId);

  const queryClient = useQueryClient();
  const updateMoney = useMutation({
    ...saBaiAPIEndpointsReferralsUpdateMoneyPatchEndpointMutationOptions(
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
      toast.success("Payment details saved");
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Failed to save payment details")),
  });

  const methods = useForm<MoneyFormValues>({
    defaultValues: {
      amountPaidUsd: referral.amountPaidUsd?.toString() ?? "",
      amountPaidRiels: referral.amountPaidRiels?.toString() ?? "",
      memberWhoPaidId: referral.memberWhoPaidId ?? "",
    },
  });

  const onSubmit = (data: MoneyFormValues) => {
    updateMoney.mutate({
      path: { id: referral.id },
      body: moneyPayload(data),
    });
  };

  return (
    <FormProvider {...methods}>
      <form
        onSubmit={methods.handleSubmit(onSubmit)}
        className="space-y-6 pt-6"
        noValidate
      >
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <RHFInput
            name="amountPaidUsd"
            label="Amount paid (USD)"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            placeholder="0.00"
            registerOptions={{
              validate: (value: string) =>
                isValidUsd(value) || USD_AMOUNT_ERROR,
            }}
          />
          <RHFInput
            name="amountPaidRiels"
            label="Amount paid (Riels)"
            type="number"
            inputMode="numeric"
            min={0}
            step="1"
            placeholder="0"
            registerOptions={{
              validate: (value: string) =>
                isValidRiels(value) || RIELS_AMOUNT_ERROR,
            }}
          />
          <RHFDropdown
            name="memberWhoPaidId"
            label="PN member who paid"
            dropdownOptions={pnMemberOptions}
            placeholder="Select a PN member"
          />
        </div>

        <div className="flex justify-end">
          <div className="w-full sm:w-44">
            <Button
              type="submit"
              title="Save"
              colour="emerald"
              variant="filled"
              loading={updateMoney.isPending}
            />
          </div>
        </div>
      </form>
    </FormProvider>
  );
}
