import {
  FormProvider,
  useFieldArray,
  useForm,
  useWatch,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  saBaiAPIEndpointsConsultsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryKey,
  saBaiAPIEndpointsConsultsUpdatePatchEndpointMutationOptions,
  saBaiAPIEndpointsMedicationStockByIngredientGetEndpointQueryKey,
  saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey,
  saBaiAPIEndpointsOrdersCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsOrdersListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
} from "@sabai/sdk/hooks";
import { useState } from "react";
import toast from "react-hot-toast";
import { HiOutlineTrash } from "react-icons/hi2";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { RHFTextArea } from "@/components/interactive/RHF/RHFTextArea";
import { RHFDropdown } from "@/components/interactive/RHF/RHFDropdown";
import { Button } from "@/components/interactive/Button/Button";
import { IsRequiredStar } from "@/components/IsRequiredStar";
import { ReferralRunField } from "@/components/referrals/ReferralRunField";
import { DIAGNOSIS_CATEGORY_OPTIONS } from "@/lib/constants/consults";
import {
  isReferred,
  NOT_REFERRED,
  REFERRAL_CATEGORY_OPTIONS,
  REFERRAL_SUMMARY_MAX_LENGTH,
} from "@/lib/constants/referralCategories";
import {
  toConsultEditValues,
  toConsultUpdateBody,
  toCreateConsultBody,
  toCreateReferralBody,
  type ConsultDto,
} from "@/lib/mappers/consult.mapper";
import { NO_RUN } from "@/lib/utils/referralRun";
import OrderModal from "./OrderModal";

/**
 * Client-side form schema. Mirrors the create-consult request (minus `visitId`,
 * which the page supplies). Category is relaxed to a plain string so the empty
 * default is valid until the user picks one; the API re-validates the enum.
 */
const consultFormSchema = z.object({
  pastMedicalHistory: z.string().trim().optional(),
  consultation: z.string().trim().optional(),
  treatmentPlan: z.string().trim().optional(),
  remarks: z.string().trim().optional(),
  diagnoses: z
    .array(
      z.object({
        id: z.string().optional(),
        details: z.string().trim().min(1, "Diagnosis details are required"),
        category: z.string().min(1, "Please select a category"),
      }),
    )
    .min(1, "At least one diagnosis is required"),
  referredFor: z.string(),
  referralSummary: z
    .string()
    .trim()
    .max(
      REFERRAL_SUMMARY_MAX_LENGTH,
      `Referral summary must be ${REFERRAL_SUMMARY_MAX_LENGTH} characters or fewer`,
    )
    .optional(),
  referralNotes: z.string().optional(),
  // A run id, or NO_RUN to leave the referral unscheduled.
  referralRunId: z.string(),
  // Orders are checked in OrderModal and again by the server when placed.
  orders: z.array(
    z.object({
      activeIngredientId: z.string(),
      activeIngredientName: z.string(),
      unitOfMeasurement: z.string(),
      quantity: z.number().int().positive(),
      dosageInstructions: z.string(),
    }),
  ),
});

type ConsultFormValues = z.infer<typeof consultFormSchema>;

const BLANK_CONSULT: ConsultFormValues = {
  pastMedicalHistory: "",
  consultation: "",
  treatmentPlan: "",
  remarks: "",
  diagnoses: [{ details: "", category: "" }],
  referredFor: NOT_REFERRED,
  referralSummary: "",
  referralNotes: "",
  referralRunId: NO_RUN,
  orders: [],
};

/**
 * The consultation form for a single visit. Owns its own form state.
 * Remount via `key` (e.g. per visit) to get a fresh form.
 *
 * @param visitId - The visit this consult belongs to.
 * @param drugAllergy - The patient's drug allergies, shown when ordering medication.
 * @param editingConsult - When set, the form edits this consult instead of
 *   creating one. Text, diagnoses and (for a referred consult) the referral
 *   summary and notes are editable; orders, the referral type and its bus run
 *   are not.
 * @param onCancelEdit - Called when editing is cancelled or the update succeeds.
 */
export function ConsultForm({
  visitId,
  drugAllergy = "",
  editingConsult,
  onCancelEdit,
}: {
  visitId: string;
  drugAllergy?: string;
  editingConsult?: ConsultDto | null;
  onCancelEdit?: () => void;
}) {
  const isEditing = !!editingConsult;
  const methods = useForm<ConsultFormValues>({
    resolver: zodResolver(consultFormSchema),
    defaultValues: editingConsult
      ? toConsultEditValues(editingConsult)
      : BLANK_CONSULT,
  });
  const { control, handleSubmit } = methods;
  const referredFor = useWatch({ control, name: "referredFor" });
  const showReferralFields = isReferred(referredFor);

  const { fields, append, remove } = useFieldArray({
    control,
    name: "diagnoses",
  });

  const {
    fields: orderFields,
    append: appendOrder,
    remove: removeOrder,
  } = useFieldArray({
    control,
    name: "orders",
  });
  const [orderModalIsOpen, setOrderModalIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const queryClient = useQueryClient();
  const createConsult = useMutation(
    saBaiAPIEndpointsConsultsCreatePostEndpointMutationOptions(apiConfig),
  );
  const updateConsult = useMutation(
    saBaiAPIEndpointsConsultsUpdatePatchEndpointMutationOptions(apiConfig),
  );
  const createReferral = useMutation(
    saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions(apiConfig),
  );
  const createOrder = useMutation(
    saBaiAPIEndpointsOrdersCreatePostEndpointMutationOptions(apiConfig),
  );

  const onInvalid = () =>
    toast.error("Please fill in all required fields before saving.");

  const invalidateConsults = () =>
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryKey({
        path: { visitId },
      }),
    });

  const onSubmit = async (data: ConsultFormValues) => {
    if (editingConsult) {
      try {
        await updateConsult.mutateAsync({
          path: { id: editingConsult.id },
          body: toConsultUpdateBody(data),
        });
        toast.success("Consult updated successfully!");
      } catch (error) {
        // A consult past its edit window is rejected by the API (405 Locked);
        // refresh the list so the Edit button reflects what the server knows.
        invalidateConsults();
        toast.error(getApiErrorMessage(error, "Failed to update consult."));
        return;
      }
      invalidateConsults();
      onCancelEdit?.();
      return;
    }

    setIsSaving(true);

    let consult;
    try {
      consult = await createConsult.mutateAsync({
        body: toCreateConsultBody(data, visitId),
      });
    } catch (error) {
      setIsSaving(false);
      toast.error(getApiErrorMessage(error, "Failed to save consult."));
      return;
    }

    // The referral is opened against the saved consult, with its bus run if one
    // was chosen. If it fails (e.g. the run closed meanwhile) the consult stays.
    let referralError: string | null = null;
    const referralBody = toCreateReferralBody(data, consult.id);
    if (referralBody) {
      try {
        await createReferral.mutateAsync({ body: referralBody });
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
        });
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
        });
      } catch (error) {
        referralError = getApiErrorMessage(
          error,
          "the referral could not be created",
        );
      }
    }

    // Orders are placed one at a time against the saved consult; the server
    // reserves stock for each. One it cannot cover does not affect the others
    // or the consult.
    const unfilled: string[] = [];
    for (const order of data.orders) {
      try {
        await createOrder.mutateAsync({
          body: {
            consultId: consult.id,
            medicationActiveIngredientId: order.activeIngredientId,
            quantity: order.quantity,
            dosageInstructions: order.dosageInstructions,
          },
        });
      } catch (error) {
        unfilled.push(
          `${order.activeIngredientName} (${getApiErrorMessage(error, "could not be placed")})`,
        );
      }
    }

    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryKey({
        path: { visitId },
      }),
    });
    if (data.orders.length > 0) {
      // The previous-consults cards list each consult's orders.
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsOrdersListGetEndpointQueryKey(),
      });
      // Placing an order reserves stock.
      queryClient.invalidateQueries({
        queryKey:
          saBaiAPIEndpointsMedicationStockByIngredientGetEndpointQueryKey(),
      });
      queryClient.invalidateQueries({
        queryKey:
          saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey(),
      });
    }

    if (unfilled.length > 0) {
      toast.error(
        `Consult saved, but ${unfilled.length} order(s) could not be filled: ${unfilled.join(", ")}. Please re-order from the pharmacy.`,
        { duration: 10000 },
      );
    } else {
      toast.success("Consult has been saved successfully!");
    }
    if (referralBody) {
      if (referralError) {
        toast.error(
          `Consult saved, but the referral could not be created: ${referralError}. Add it again with Add Referral on the consult below.`,
          { duration: 10000 },
        );
      } else {
        toast.success("Referral submitted!");
      }
    }

    methods.reset(BLANK_CONSULT);
    setIsSaving(false);
  };

  return (
    <FormProvider {...methods}>
      {orderModalIsOpen && (
        <OrderModal
          setOrderModalIsOpen={setOrderModalIsOpen}
          onSave={appendOrder}
          stagedOrders={orderFields}
          drugAllergy={drugAllergy}
        />
      )}
      <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-8">
        <h2 className="text-lg font-semibold text-slate-900">
          {isEditing ? "Edit Consult" : "Doctor's Consult Form"}
        </h2>

        <section className="space-y-4">
          <RHFTextArea
            name="pastMedicalHistory"
            label="Past Medical History"
            rows={3}
            placeholder="Type the patient's past medical history here..."
          />
          <RHFTextArea
            name="consultation"
            label="Consultation"
            rows={8}
            placeholder="Type your consultation here..."
          />
        </section>

        <section className="space-y-4">
          <div className="flex items-center gap-1">
            <h3 className="text-sm font-semibold text-slate-700">Diagnoses</h3>
            <IsRequiredStar isRequired />
          </div>

          <Button
            type="button"
            title="Add Diagnosis"
            colour="emerald"
            variant="filled"
            onClick={() => append({ details: "", category: "" })}
            className="w-full"
          />

          {fields.map((field, index) => (
            <div
              key={field.id}
              className="space-y-4 rounded-lg border border-slate-200 p-4"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-600">
                  Diagnosis {index + 1}
                </p>
                {fields.length > 1 && (
                  <button
                    type="button"
                    onClick={() => remove(index)}
                    title="Remove diagnosis"
                    className="inline-flex items-center gap-1 rounded p-1 text-sm text-red-600 transition hover:bg-red-50"
                  >
                    <HiOutlineTrash className="h-4 w-4" />
                    Remove
                  </button>
                )}
              </div>
              <RHFDropdown
                name={`diagnoses.${index}.category`}
                label="Category"
                dropdownOptions={DIAGNOSIS_CATEGORY_OPTIONS}
                isRequired
                placeholder="Choose a category"
              />
              <RHFTextArea
                name={`diagnoses.${index}.details`}
                label="Details"
                isRequired
                rows={2}
                placeholder="Describe the diagnosis..."
              />
            </div>
          ))}
        </section>

        {!isEditing && (
          <section className="space-y-4">
            <div className="flex items-center gap-1">
              <h3 className="text-sm font-semibold text-slate-700">Orders</h3>
            </div>

            <a
              href="https://docs.google.com/spreadsheets/d/1QHbI5tw2V5VpFIkWcP5I2NOmz6mrcm3Ugtv2IQVDlRM/edit?gid=930643437#gid=930643437"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-sm text-indigo-600 underline"
            >
              Current Drug Stock by Class (Google Sheets)
            </a>

            <Button
              type="button"
              title="Add Order"
              colour="emerald"
              variant="filled"
              onClick={() => setOrderModalIsOpen(true)}
              className="w-full"
            />

            {orderFields.map((field, index) => (
              <div
                key={field.id}
                className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-4"
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-700">
                    {field.activeIngredientName}
                  </p>
                  <p className="text-sm text-slate-600">
                    Quantity: {field.quantity} {field.unitOfMeasurement}
                  </p>
                  <p className="text-sm text-slate-600">
                    {field.dosageInstructions}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeOrder(index)}
                  title="Remove order"
                  className="inline-flex items-center gap-1 rounded p-1 text-sm text-red-600 transition hover:bg-red-50"
                >
                  <HiOutlineTrash className="h-4 w-4" />
                  Remove
                </button>
              </div>
            ))}
          </section>
        )}

        {(!isEditing || showReferralFields) && (
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-700">Referral</h3>
            {isEditing ? (
              <p className="text-sm text-slate-600">
                Referred for: {referredFor}
              </p>
            ) : (
              <RHFDropdown
                name="referredFor"
                label="Referred for"
                dropdownOptions={REFERRAL_CATEGORY_OPTIONS}
                placeholder="Not Referred"
              />
            )}
            {showReferralFields && (
              <>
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
                {!isEditing && <ReferralRunField />}
              </>
            )}
          </section>
        )}

        <section className="space-y-4">
          <RHFTextArea
            name="treatmentPlan"
            label="Plan"
            rows={3}
            placeholder="Type your plan here..."
          />
          <RHFTextArea
            name="remarks"
            label="Remarks"
            rows={2}
            placeholder="Type your remarks here..."
          />
        </section>

        <div className="flex flex-col gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-end">
          {isEditing && (
            <div className="w-full sm:w-44">
              <Button
                type="button"
                title="Cancel"
                colour="red"
                variant="outline"
                onClick={() => onCancelEdit?.()}
              />
            </div>
          )}
          <div className="w-full sm:w-44">
            <Button
              type="submit"
              title={isEditing ? "Save Changes" : "Save Consult"}
              colour="emerald"
              variant="filled"
              loading={isSaving || updateConsult.isPending}
            />
          </div>
        </div>
      </form>
    </FormProvider>
  );
}
