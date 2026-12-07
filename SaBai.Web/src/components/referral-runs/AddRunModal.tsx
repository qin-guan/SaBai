import { useState } from "react";
import { FormProvider, useForm, SubmitHandler } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import toast from "react-hot-toast";
import {
  saBaiAPIEndpointsReferralRunsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
} from "@sabai/sdk/hooks";
import Modal from "@/components/interactive/Modal";
import ModalToast from "@/components/interactive/ModalToast";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { Button } from "@/components/interactive/Button/Button";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import { todayIso } from "@/lib/utils/date";
import { toApiTime } from "@/lib/utils/referralRun";
import {
  newRunFormSchema,
  type NewRunFormFields,
} from "@/lib/validation/referralRuns";

const DEFAULT_VALUES: NewRunFormFields = {
  date: "",
  time: "",
  isAcceptingNewReferrals: true,
};

/** Adds a single run at a date and time of the clinic's choosing. */
export default function AddRunModal() {
  const [modalIsOpen, setModalIsOpen] = useState(false);

  const form = useForm<NewRunFormFields>({
    resolver: zodResolver(newRunFormSchema),
    defaultValues: DEFAULT_VALUES,
  });
  const queryClient = useQueryClient();

  const closeModal = () => {
    form.reset();
    setModalIsOpen(false);
  };

  const createRun = useMutation({
    ...saBaiAPIEndpointsReferralRunsCreatePostEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: () => {
      toast.success("Run added!");
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
      });
      closeModal();
    },
    // 409 when a run already exists at this date and time.
    onError: (err) =>
      toast.error(getApiErrorMessage(err, "Unable to add run."), {
        toasterId: "modal",
      }),
  });

  const handleSubmit: SubmitHandler<NewRunFormFields> = (data) =>
    createRun.mutate({
      body: {
        date: data.date,
        time: toApiTime(data.time),
        isAcceptingNewReferrals: data.isAcceptingNewReferrals,
      },
    });

  return (
    <>
      {modalIsOpen && (
        <Modal title="Add Run" onClose={closeModal}>
          <ModalToast />
          <FormProvider {...form}>
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                form.handleSubmit(handleSubmit)(e);
              }}
            >
              <RHFInput
                name="date"
                label="Date"
                type="date"
                min={todayIso()}
                isRequired
              />
              <RHFInput name="time" label="Time" type="time" isRequired />
              <RHFInput
                name="isAcceptingNewReferrals"
                label="Accepting new referrals?"
                type="checkbox"
              />
              <div className="mt-4 flex flex-row gap-2">
                <Button
                  colour="emerald"
                  type="submit"
                  className="w-full"
                  title={createRun.isPending ? "Saving..." : "Save"}
                  disabled={createRun.isPending}
                />
                <Button
                  colour="red"
                  title="Cancel"
                  className="w-full"
                  onClick={closeModal}
                />
              </div>
            </form>
          </FormProvider>
        </Modal>
      )}

      <Button
        colour="emerald"
        variant="outline"
        onClick={() => setModalIsOpen(true)}
        title="Add Run"
      />
    </>
  );
}
