import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryKey,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsReferralsListByConsultGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
} from "@sabai/sdk/hooks";
import { FormProvider, useForm } from "react-hook-form";
import toast from "react-hot-toast";
import Modal from "@/components/interactive/Modal";
import { Button } from "@/components/interactive/Button/Button";
import { RHFDropdown } from "@/components/interactive/RHF/RHFDropdown";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { RHFTextArea } from "@/components/interactive/RHF/RHFTextArea";
import { ReferralRunField } from "@/components/referrals/ReferralRunField";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import {
  REFERRAL_SUMMARY_MAX_LENGTH,
  REFERRAL_TYPE_OPTIONS,
} from "@/lib/constants/referralCategories";
import {
  toCreateReferralBody,
  type ConsultDto,
  type ConsultReferralValues,
} from "@/lib/mappers/consult.mapper";
import { NO_RUN } from "@/lib/utils/referralRun";
import { formatVisitDate } from "@/lib/utils/visit";

type ReferralFields = Required<ConsultReferralValues>;

/**
 * Starts a referral from a consult that is already saved: the same type,
 * summary, notes and bus run the consult form asks for. A consult saved as not
 * referred is marked as referred by it (the server does this).
 */
export default function ConsultReferralModal({
  consult,
  onClose,
}: {
  consult: ConsultDto;
  onClose: () => void;
}) {
  const form = useForm<ReferralFields>({
    defaultValues: {
      referredFor: "",
      referralSummary: "",
      referralNotes: "",
      referralRunId: NO_RUN,
    },
  });
  const queryClient = useQueryClient();
  const createReferral = useMutation(
    saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions(apiConfig),
  );

  const onSubmit = async (values: ReferralFields) => {
    const body = toCreateReferralBody(values, consult.id);
    if (!body) return;
    try {
      await createReferral.mutateAsync({ body });
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, "The referral could not be created."),
      );
      return;
    }
    for (const queryKey of [
      saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
      saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
      saBaiAPIEndpointsReferralsListByConsultGetEndpointQueryKey({
        path: { consultId: consult.id },
      }),
      // The consult itself is marked as referred when it was not.
      saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryKey({
        path: { visitId: consult.visitId },
      }),
    ]) {
      queryClient.invalidateQueries({ queryKey });
    }
    toast.success("Referral submitted!");
    onClose();
  };

  return (
    <Modal title="Add Referral" onClose={onClose} maxWidthClassName="max-w-lg">
      <p className="mb-4 text-sm text-slate-600">
        For the consult from {formatVisitDate(new Date(consult.date))}
        {consult.doctorNickname ? ` (Dr. ${consult.doctorNickname})` : ""}.
      </p>
      <FormProvider {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-4"
          aria-label="Add referral"
        >
          <RHFDropdown
            name="referredFor"
            label="Referred for"
            dropdownOptions={REFERRAL_TYPE_OPTIONS}
            isRequired
          />
          <RHFInput
            name="referralSummary"
            label="Referral Summary"
            type="text"
            maxLength={REFERRAL_SUMMARY_MAX_LENGTH}
            placeholder="e.g. Chest X-ray"
          />
          <RHFTextArea
            name="referralNotes"
            label="Referral Notes"
            rows={3}
            placeholder="Type your referral notes here..."
          />
          <ReferralRunField />
          <Button
            colour="emerald"
            title="Save Referral"
            type="submit"
            loading={createReferral.isPending}
          />
        </form>
      </FormProvider>
    </Modal>
  );
}
