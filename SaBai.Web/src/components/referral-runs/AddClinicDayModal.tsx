import { useState } from "react";
import { FormProvider, useForm, SubmitHandler } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import toast from "react-hot-toast";
import {
  saBaiAPIEndpointsReferralRunsCreateDayPostEndpointMutationOptions,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
} from "@sabai/sdk/hooks";
import Modal from "@/components/interactive/Modal";
import ModalToast from "@/components/interactive/ModalToast";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { Button } from "@/components/interactive/Button/Button";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import { DEFAULT_REFERRAL_RUN_TIMES } from "@/lib/constants/referralRunTimes";
import { todayIso } from "@/lib/utils/date";
import { formatRunTime } from "@/lib/utils/referralRun";
import {
  clinicDayFormSchema,
  type ClinicDayFormFields,
} from "@/lib/validation/referralRuns";

const DEFAULT_TIMES_TEXT =
  DEFAULT_REFERRAL_RUN_TIMES.map(formatRunTime).join(" and ");

/** Adds a clinic day: picks a date and creates a run at each default time on it. */
export default function AddClinicDayModal() {
  const [modalIsOpen, setModalIsOpen] = useState(false);

  const form = useForm<ClinicDayFormFields>({
    resolver: zodResolver(clinicDayFormSchema),
    defaultValues: { date: "" },
  });
  const queryClient = useQueryClient();

  const closeModal = () => {
    form.reset();
    setModalIsOpen(false);
  };

  const createDay = useMutation({
    ...saBaiAPIEndpointsReferralRunsCreateDayPostEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: () => {
      toast.success("Clinic day added!");
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
      });
      closeModal();
    },
    // 409 when the day already has every run.
    onError: (err) =>
      toast.error(getApiErrorMessage(err, "Unable to add clinic day."), {
        toasterId: "modal",
      }),
  });

  const handleSubmit: SubmitHandler<ClinicDayFormFields> = (data) =>
    createDay.mutate({ body: { date: data.date } });

  return (
    <>
      {modalIsOpen && (
        <Modal title="Add Clinic Day" onClose={closeModal}>
          <ModalToast />
          <FormProvider {...form}>
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                form.handleSubmit(handleSubmit)(e);
              }}
            >
              <p className="mb-4 text-sm text-slate-600">
                Creates a run at {DEFAULT_TIMES_TEXT} on this day. You can edit
                each run afterwards.
              </p>
              {/* min only greys out past days in the picker; the schema still
                  rejects one that is typed in */}
              <RHFInput
                name="date"
                label="Date"
                type="date"
                min={todayIso()}
                isRequired
              />
              <div className="mt-4 flex flex-row gap-2">
                <Button
                  colour="emerald"
                  type="submit"
                  className="w-full"
                  title={createDay.isPending ? "Saving..." : "Save"}
                  disabled={createDay.isPending}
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
        colour="indigo"
        onClick={() => setModalIsOpen(true)}
        title="Add Clinic Day"
      />
    </>
  );
}
