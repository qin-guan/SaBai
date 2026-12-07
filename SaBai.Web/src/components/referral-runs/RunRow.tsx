import { useState } from "react";
import { FormProvider, useForm, SubmitHandler } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import toast from "react-hot-toast";
import {
  saBaiAPIEndpointsReferralRunsDeleteDeleteEndpointMutationOptions,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralRunsUpdatePutEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import TableRow from "@/components/TableRow";
import TableCell from "@/components/TableCell";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { Button } from "@/components/interactive/Button/Button";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import {
  formatRunDate,
  formatRunTime,
  toApiTime,
  toTimeInputValue,
} from "@/lib/utils/referralRun";
import {
  editRunFormSchema,
  type EditRunFormFields,
} from "@/lib/validation/referralRuns";
import DeleteRunModal from "./DeleteRunModal";
import type { ReferralRun } from "./types";

/**
 * One run in the settings table. The "Active" checkbox (accepting new
 * referrals) saves as soon as it is toggled; Edit changes the date and time;
 * Delete removes a run that has no referrals scheduled on it.
 */
export default function RunRow(run: ReferralRun) {
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const label = `${formatRunDate(run.date)} ${formatRunTime(run.time)}`;

  const form = useForm<EditRunFormFields>({
    resolver: zodResolver(editRunFormSchema(run.date)),
    values: {
      date: run.date,
      time: toTimeInputValue(run.time),
      isAcceptingNewReferrals: run.isAcceptingNewReferrals,
    },
  });

  const queryClient = useQueryClient();
  const invalidateList = () =>
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
    });

  const updateMutation = useMutation({
    ...saBaiAPIEndpointsReferralRunsUpdatePutEndpointMutationOptions(apiConfig),
    onSuccess: () => {
      toast.success("Successfully updated!");
      invalidateList();
      setIsEditing(false);
    },
    // 400 for a past date, 409 for a duplicate date and time.
    onError: (err) =>
      toast.error(getApiErrorMessage(err, "An error has occurred.")),
  });

  const deleteMutation = useMutation({
    ...saBaiAPIEndpointsReferralRunsDeleteDeleteEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: () => {
      toast.success("Successfully deleted.");
      invalidateList();
      setIsDeleting(false);
    },
    // 409 when referrals are still scheduled on the run: show the API's message.
    onError: (err) => {
      toast.error(getApiErrorMessage(err, "Unable to delete referral run."));
      setIsDeleting(false);
    },
  });

  const save = (values: EditRunFormFields) =>
    updateMutation.mutate({
      path: { id: run.id },
      body: {
        date: values.date,
        time: toApiTime(values.time),
        isAcceptingNewReferrals: values.isAcceptingNewReferrals,
      },
    });

  const cancelEdit = () => {
    form.reset();
    setIsEditing(false);
  };

  const handleSubmit: SubmitHandler<EditRunFormFields> = (data) => {
    if (
      data.date === run.date &&
      data.time === toTimeInputValue(run.time) &&
      data.isAcceptingNewReferrals === run.isAcceptingNewReferrals
    ) {
      toast.error("No form field changed!");
      return;
    }
    save(data);
  };

  const isSaving = updateMutation.isPending;

  return (
    <TableRow>
      {/* The editing cells sit under FormProvider and the read-only ones under a
          fragment, so React swaps the whole row rather than reusing one checkbox
          as both controlled and registered. */}
      {isEditing ? (
        <FormProvider {...form}>
          <TableCell>
            <RHFInput
              name="date"
              label=""
              type="date"
              aria-label={`${label} date`}
              className="text-sm font-medium text-slate-900"
            />
          </TableCell>
          <TableCell>
            <RHFInput
              name="time"
              label=""
              type="time"
              aria-label={`${label} time`}
              className="text-sm font-medium text-slate-900"
            />
          </TableCell>
          <TableCell>
            <input
              type="checkbox"
              aria-label={`${label} accepts new referrals`}
              className="h-4 w-4 cursor-pointer accent-blue-500"
              {...form.register("isAcceptingNewReferrals")}
            />
          </TableCell>
          <TableCell>
            <span className="text-sm text-slate-600">{run.referralCount}</span>
          </TableCell>
          <TableCell>
            <div className="flex gap-2">
              <Button
                colour="emerald"
                disabled={isSaving}
                onClick={() => form.handleSubmit(handleSubmit)()}
                title={isSaving ? "Saving..." : "Save"}
              />
              <Button colour="red" onClick={cancelEdit} title="Cancel" />
            </div>
          </TableCell>
        </FormProvider>
      ) : (
        <>
          <TableCell>
            <span className="text-sm font-medium text-slate-900">
              {formatRunDate(run.date)}
            </span>
          </TableCell>
          <TableCell>
            <span className="text-sm font-medium text-slate-900">
              {formatRunTime(run.time)}
            </span>
          </TableCell>
          <TableCell>
            <input
              type="checkbox"
              aria-label={`${label} accepts new referrals`}
              checked={run.isAcceptingNewReferrals}
              disabled={isSaving}
              onChange={(e) =>
                save({
                  date: run.date,
                  time: toTimeInputValue(run.time),
                  isAcceptingNewReferrals: e.target.checked,
                })
              }
              className="h-4 w-4 cursor-pointer accent-blue-500"
            />
          </TableCell>
          <TableCell>
            <span className="text-sm text-slate-600">{run.referralCount}</span>
          </TableCell>
          <TableCell>
            <div className="flex gap-2">
              <Button
                colour="emerald"
                onClick={() => setIsEditing(true)}
                title="Edit"
              />
              <Button
                colour="red"
                onClick={() => setIsDeleting(true)}
                title="Delete"
              />
              {isDeleting && (
                <DeleteRunModal
                  run={run}
                  isDeleting={deleteMutation.isPending}
                  onCancel={() => setIsDeleting(false)}
                  onConfirm={() =>
                    deleteMutation.mutate({ path: { id: run.id } })
                  }
                />
              )}
            </div>
          </TableCell>
        </>
      )}
    </TableRow>
  );
}
