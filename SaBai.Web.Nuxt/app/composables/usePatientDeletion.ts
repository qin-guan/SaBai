import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import {
  saBaiAPIEndpointsPatientsDeleteDeleteEndpoint,
  saBaiAPIEndpointsPatientsListDeletedGetEndpoint,
  saBaiAPIEndpointsPatientsRestorePostEndpoint,
} from "@sabai/sdk/clients";

/*
 * Deleting a patient is a soft delete: the patient and their visits disappear
 * from every list and search, but nothing is erased, and an admin can restore
 * them from Settings → Deleted patients. Both need a connection: unlike a
 * clinical record, they are never queued while offline.
 */

/** Patients that were deleted, most recently deleted first. */
export function useDeletedPatients() {
  return useQuery({
    queryKey: queryKeys.deletedPatients(),
    // Not kept on the device: a deleted patient should not linger in the offline cache.
    meta: { persist: false },
    queryFn: ({ signal }) =>
      saBaiAPIEndpointsPatientsListDeletedGetEndpoint({ ...apiConfig, signal })
        .unwrap()
        .then((x) => x.patients),
  });
}

export function useDeletePatient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patientId: string) =>
      saBaiAPIEndpointsPatientsDeleteDeleteEndpoint({ ...apiConfig, path: { id: patientId } }).unwrap(),
    onSuccess: async (_, patientId) => {
      // Drop what is cached about the patient (and the visit lists, worklists and orders around them).
      queryClient.removeQueries({ queryKey: queryKeys.patient(patientId) });
      queryClient.removeQueries({ queryKey: queryKeys.patientVisits(patientId) });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.patients() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.deletedPatients() }),
      ]);
    },
  });
}

export function useRestorePatient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patientId: string) =>
      saBaiAPIEndpointsPatientsRestorePostEndpoint({ ...apiConfig, path: { id: patientId } }).unwrap(),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.patients() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.deletedPatients() }),
      ]),
  });
}
