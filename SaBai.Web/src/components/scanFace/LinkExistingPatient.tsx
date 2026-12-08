import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryKey,
} from "@sabai/sdk/hooks";
import {
  saBaiAPIEndpointsVisitsCreatePostEndpoint,
  saBaiAPIEndpointsVisitsHasRecentGetEndpoint,
} from "@sabai/sdk/clients";
import SearchInput from "@/components/interactive/inputs/SearchInput";
import { Button } from "@/components/interactive/Button/Button";
import { PatientPhoto } from "@/components/PatientPhoto";
import Modal from "@/components/interactive/Modal";
import { Mode } from "@/types/scan";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import { replacePatientPhotoAndFace } from "@/lib/api/patientEnrollment";
import { patientPhotoQueryKey } from "@/lib/api/patientPhoto";
import { useVillageCode } from "@/lib/context/VillageCodeContext";
import useDebounce from "@/hooks/useDebounce";
import { createPatientSearch } from "@/lib/utils/patient-search";
import {
  REGISTRATION_REMARKS_MAX_LENGTH,
  normalizeRegistrationRemarks,
} from "@/lib/constants/registration";
import { RegistrationRemarksField } from "./RegistrationRemarksField";
import { formatPatientNameWithId } from "@/lib/utils/patient";

/**
 * Fallback when face matching does not find a returning patient: search for
 * them by name or ID, replace their photo and enrolled face with the captured
 * picture, and open a visit.
 */
export default function LinkExistingPatient({
  imgDetails,
  setImgDetails,
  setMode,
}: {
  imgDetails: string;
  setImgDetails: React.Dispatch<React.SetStateAction<string | null>>;
  setMode: React.Dispatch<React.SetStateAction<Mode>>;
}) {
  const [searchText, setSearchText] = useState("");
  const [registrationRemarks, setRegistrationRemarks] = useState("");
  const debouncedSearchText = useDebounce(searchText, 300);
  const [duplicateVisitConfirmation, setDuplicateVisitConfirmation] = useState<{
    patientId: string;
    existingVisitDate: Date | null;
  } | null>(null);
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false);

  const { selectedVillageCodeId } = useVillageCode();
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery(
    saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryOptions(apiConfig),
  );
  const patients = data?.patients;

  const updateFace = useMutation({
    mutationFn: async (patientId: string) => {
      if (!selectedVillageCodeId) {
        throw new Error("Please select a village code before submitting.");
      }
      const remarks = normalizeRegistrationRemarks(registrationRemarks);
      if (remarks && remarks.length > REGISTRATION_REMARKS_MAX_LENGTH) {
        throw new Error(
          `Registration Remarks must be at most ${REGISTRATION_REMARKS_MAX_LENGTH} characters.`,
        );
      }
      // Faces first: a photo without a usable face (or without biometric
      // consent) is rejected before anything is replaced or a visit opened.
      await replacePatientPhotoAndFace(patientId, imgDetails);
      await saBaiAPIEndpointsVisitsCreatePostEndpoint({
        ...apiConfig,
        body: {
          patientId,
          villageCodeId: selectedVillageCodeId,
          ...(remarks && { registrationRemarks: remarks }),
        },
        throwOnError: true,
      }).unwrap();
      return patientId;
    },
  });

  const isBusy = isCheckingDuplicate || updateFace.isPending;

  const searchPatients = useMemo(
    () => createPatientSearch(patients ?? []),
    [patients],
  );
  const filteredPatients = useMemo(
    () => searchPatients(debouncedSearchText),
    [searchPatients, debouncedSearchText],
  );

  async function handleUpdateFace(patientId: string) {
    if (isBusy) return;

    if (!selectedVillageCodeId) {
      toast.error("Please select a village code before submitting.");
      return;
    }

    setIsCheckingDuplicate(true);
    try {
      const recent = await saBaiAPIEndpointsVisitsHasRecentGetEndpoint({
        ...apiConfig,
        query: { patientId },
        throwOnError: true,
      }).unwrap();
      if (recent.hasRecentVisit) {
        setDuplicateVisitConfirmation({
          patientId,
          existingVisitDate: recent.existingVisitDate
            ? new Date(recent.existingVisitDate)
            : null,
        });
        return;
      }
    } catch {
      // The duplicate check is a guard, not a gate. Continue when it fails
      // so a network error does not block registration.
    } finally {
      setIsCheckingDuplicate(false);
    }

    submitUpdateFace(patientId);
  }

  function submitUpdateFace(patientId: string) {
    if (updateFace.isPending) return;

    updateFace.mutate(patientId, {
      onSuccess() {
        toast.success("Face updated and visit created successfully!");
        void queryClient.invalidateQueries({
          queryKey:
            saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryKey(),
        });
        void queryClient.invalidateQueries({
          queryKey: patientPhotoQueryKey(patientId),
        });
        setDuplicateVisitConfirmation(null);
        setRegistrationRemarks("");
        setImgDetails(null);
        setMode(Mode.MATCHING);
      },
      onError(error) {
        console.error("Error updating patient face:", error);
        setDuplicateVisitConfirmation(null);
        // The API explains a missing face (retake) or missing consent.
        toast.error(
          getApiErrorMessage(error, "Failed to update face. Please try again."),
        );
      },
    });
  }

  function renderResults() {
    const query = debouncedSearchText.trim();
    if (!query) {
      return null;
    }

    if (isLoading) {
      return <p className="mt-4 text-sm text-slate-500">Loading patients...</p>;
    }

    if (isError) {
      return (
        <p className="mt-4 text-sm text-red-600">
          Could not load patients. Please try again.
        </p>
      );
    }

    if (filteredPatients.length === 0) {
      return (
        <p className="mt-4 text-sm text-slate-500">
          No matching patients found.
        </p>
      );
    }

    return (
      <ul className="mt-4 flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
        {filteredPatients.map((patient) => (
          <li
            key={patient.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
          >
            <div className="flex min-w-0 items-center gap-3">
              <PatientPhoto
                patientId={patient.id}
                hasPhoto={patient.hasPhoto}
                height={48}
                width={48}
                className="h-12 w-12 rounded-lg border border-slate-200 object-cover"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">
                  {formatPatientNameWithId(patient.displayId, patient.name)}
                </p>
                <p className="text-xs text-slate-500">
                  {`ID: ${patient.displayId}${
                    patient.identificationNumber
                      ? ` • ${patient.identificationNumber}`
                      : ""
                  }`}
                </p>
              </div>
            </div>
            <Button
              colour="emerald"
              title={updateFace.isPending ? "Updating..." : "Update face"}
              disabled={isBusy}
              onClick={() => handleUpdateFace(patient.id)}
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="mt-8">
      <h2 className="mb-2 text-xl font-bold text-slate-900">
        Link existing patient
      </h2>
      <p className="mb-4 text-sm text-slate-500">
        Search by patient name or ID. Updating a face replaces their photo and
        creates a visit.
      </p>
      <div className="max-w-xl space-y-4">
        <SearchInput
          searchText={searchText}
          setSearchText={setSearchText}
          placeholder="Search by name or ID"
          className="w-full"
          inputClassName="w-full px-3 py-2"
        />
        <RegistrationRemarksField
          value={registrationRemarks}
          onChange={setRegistrationRemarks}
          disabled={isBusy}
        />
      </div>
      {renderResults()}
      <div className="mt-6 flex gap-3">
        <Button
          colour="indigo"
          title="Match Instead"
          disabled={isBusy}
          onClick={() => setMode(Mode.MATCHING)}
        />
      </div>
      {duplicateVisitConfirmation !== null && (
        <Modal
          title="Duplicate Visit"
          onClose={() => {
            if (!updateFace.isPending) {
              setDuplicateVisitConfirmation(null);
            }
          }}
        >
          <p className="mb-6 text-slate-700">
            A visit already exists for this patient
            {duplicateVisitConfirmation.existingVisitDate && (
              <>
                {" "}
                at{" "}
                {duplicateVisitConfirmation.existingVisitDate.toLocaleTimeString()}
              </>
            )}
            . Updating their face will also create another visit. Are you sure?
          </p>
          <div className="flex justify-end gap-3">
            <Button
              colour="red"
              title="Cancel"
              disabled={updateFace.isPending}
              onClick={() => setDuplicateVisitConfirmation(null)}
            />
            <Button
              colour="emerald"
              title={updateFace.isPending ? "Updating..." : "Confirm"}
              disabled={updateFace.isPending}
              onClick={() =>
                submitUpdateFace(duplicateVisitConfirmation.patientId)
              }
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
