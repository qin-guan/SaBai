import { useForm, FormProvider } from "react-hook-form";
import toast from "react-hot-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  saBaiAPIEndpointsPatientsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsPatientsListGetEndpointQueryKey,
  saBaiAPIEndpointsPatientsUpdatePatchEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import { setPatientPhotoAndFace } from "@/lib/api/patientEnrollment";
import { RHFInput } from "@/components/interactive/RHF/RHFInput";
import { RHFDropdown } from "@/components/interactive/RHF/RHFDropdown";
import { RHFTextArea } from "@/components/interactive/RHF/RHFTextArea";
import {
  REGISTRATION_REMARKS_MAX_LENGTH,
  normalizeRegistrationRemarks,
} from "@/lib/constants/registration";
import { Mode } from "@/types/scan";
import { useVillageCode } from "@/lib/context/VillageCodeContext";
import { Button } from "@/components/interactive/Button/Button";
import { isFutureDate } from "@/lib/utils/date";
import {
  ChildRegistrationFields,
  isPediatricDob,
} from "@/components/patient/PatientRegistrationFields";
import {
  blankRegistrationFormValues,
  toRegistrationPatch,
  type RegistrationFormValues,
} from "@/lib/mappers/patient.mapper";

export type PatientForm = {
  name: string;
  identificationNumber: string;
  contactNo: string;
  gender: "male" | "female";
  drugAllergy: string;
  dateOfBirth: string;
  hasPoorCard: boolean;
  hasBS2Card: boolean;
  hasSabaiCard: boolean;
} & RegistrationFormValues;

export default function RegistrationPage({
  imgDetails,
  setImgDetails,
  setMode,
}: {
  imgDetails: string | null;
  setImgDetails: React.Dispatch<React.SetStateAction<string | null>>;
  setMode: React.Dispatch<React.SetStateAction<Mode>>;
}) {
  const form = useForm<PatientForm>({
    defaultValues: blankRegistrationFormValues(),
  });

  const queryClient = useQueryClient();
  const createMutation = useMutation(
    saBaiAPIEndpointsPatientsCreatePostEndpointMutationOptions(apiConfig),
  );
  const updateMutation = useMutation(
    saBaiAPIEndpointsPatientsUpdatePatchEndpointMutationOptions(apiConfig),
  );

  const { selectedVillageCodeId } = useVillageCode();
  const handleSubmit = async (data: PatientForm) => {
    if (!imgDetails) {
      toast.error("Please capture a face image before submitting.");
      return;
    }

    if (!selectedVillageCodeId) {
      toast.error("Please select a village code before submitting.");
      return;
    }

    const remarks = normalizeRegistrationRemarks(data.registrationRemarks);
    let patient;
    try {
      patient = await createMutation.mutateAsync({
        body: {
          name: data.name,
          identificationNumber: data.identificationNumber.trim() || undefined,
          contactNo: data.contactNo,
          gender: data.gender,
          dateOfBirth: new Date(data.dateOfBirth).toISOString(),
          drugAllergy: data.drugAllergy,
          hasPoorCard: data.hasPoorCard,
          hasBS2Card: data.hasBS2Card,
          hasSabaiCard: data.hasSabaiCard,
          toGetReport: false,
          villageCodeId: selectedVillageCodeId,
          ...(remarks && { registrationRemarks: remarks }),
        },
      });
    } catch (error) {
      console.error("Error creating patient:", error);
      toast.error(
        getApiErrorMessage(
          error,
          "Failed to create patient. Please try again.",
        ),
      );
      return;
    }

    // The child assessment and puberty go on the visit the registration opened
    // (the remarks were sent with the registration itself).
    const childPatch = toRegistrationPatch(
      data,
      blankRegistrationFormValues(),
      { gender: data.gender, pediatric: isPediatricDob(data.dateOfBirth) },
    );
    delete childPatch.registrationRemarks;
    if (Object.keys(childPatch).length > 0) {
      try {
        await updateMutation.mutateAsync({
          path: { id: patient.id },
          body: childPatch,
        });
      } catch (error) {
        console.error("Error saving child assessment:", error);
        toast.error(
          "Patient created, but the child assessment and puberty answers could not be saved. You can add them from the patient page.",
        );
      }
    }

    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsPatientsListGetEndpointQueryKey({}),
    });

    // Store the captured photo and enroll the face. These are best-effort: the
    // patient already exists, so failures shouldn't discard the registration.
    try {
      await setPatientPhotoAndFace(patient.id, imgDetails);
    } catch (error) {
      console.error("Error saving patient photo/face:", error);
      toast.error(
        "Patient created, but the photo or face could not be saved. You can retry from the patient page.",
      );
    }

    toast.success("Patient created successfully!");
    setImgDetails(null);
    form.reset(blankRegistrationFormValues());
  };

  return (
    <>
      <FormProvider {...form}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit(handleSubmit)(e);
          }}
          className="space-y-4"
        >
          <RHFInput name="name" label="Name" type="text" isRequired />
          <RHFInput
            name="identificationNumber" digitsOnly placeholder="eg. 100123456"
            label="Identification Number"
            type="text"
          />
          <RHFInput
            name="contactNo" digitsOnly placeholder="eg 088234567"
            label="Contact Number"
            type="text"
          />
          <RHFDropdown
            name="gender"
            label="Gender"
            dropdownOptions={[
              { label: "Male", value: "male" },
              { label: "Female", value: "female" },
            ]}
            isRequired
          />
          <RHFInput
            name="drugAllergy"
            label="Drug Allergy"
            type="text"
            isRequired
          />
          <RHFInput
            name="dateOfBirth"
            label="Date of Birth"
            type="date"
            isRequired
            registerOptions={{
              validate: (value: string) =>
                !isFutureDate(value) || "Date of Birth cannot be in the future",
            }}
          />
          <RHFTextArea
            name="registrationRemarks"
            label="Registration Remarks"
            rows={3}
            placeholder="Optional notes from registration"
            registerOptions={{
              validate: (value?: string) =>
                (value ?? "").trim().length <=
                  REGISTRATION_REMARKS_MAX_LENGTH ||
                `Registration Remarks must be at most ${REGISTRATION_REMARKS_MAX_LENGTH} characters`,
            }}
          />
          <ChildRegistrationFields />
          <div className="rounded-lg border border-gray-200 bg-gray-50 divide-y divide-gray-200">
            <RHFInput
              name="hasPoorCard"
              label="Has POOR Card?"
              type="checkbox"
            />
            <RHFInput name="hasBS2Card" label="Has BS2 Card?" type="checkbox" />
            <RHFInput
              name="hasSabaiCard"
              label="Has Sabai Card?"
              type="checkbox"
            />
          </div>

          {/* Submit Button */}
          <div className="flex gap-3 mt-6 justify-center">
            <Button
              type="submit"
              disabled={createMutation.isPending}
              colour="emerald"
              title={
                createMutation.isPending
                  ? "Creating new patient..."
                  : "Create New Patient"
              }
            />
          </div>
        </form>
      </FormProvider>
      <div className="flex gap-3 mt-6 justify-center">
        <Button
          onClick={() => setMode(Mode.MATCHING)}
          colour="indigo"
          title="Match Instead"
        />
      </div>
    </>
  );
}
