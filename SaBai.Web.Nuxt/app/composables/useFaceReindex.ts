import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import {
  saBaiAPIEndpointsFacesReindexGetEndpoint,
  saBaiAPIEndpointsFacesReindexPostEndpoint,
} from "@sabai/sdk/clients";
import type { SaBaiAPIEndpointsFacesReindexFaceReindexStatus } from "@sabai/sdk/types";

export type FaceReindexStatus = SaBaiAPIEndpointsFacesReindexFaceReindexStatus;

/** How often the page asks for progress while a run is going. */
const POLL_MS = 1500;

/**
 * The face re-index the server is running, or the result of its last one (admin only).
 * Polls while a run is in progress, so the page follows a run started from anywhere.
 */
export function useFaceReindexStatus() {
  return useQuery({
    queryKey: queryKeys.faceReindex(),
    // Lists patients whose photo could not be enrolled: not kept on the device.
    meta: { persist: false },
    queryFn: ({ signal }) =>
      saBaiAPIEndpointsFacesReindexGetEndpoint({ ...apiConfig, signal }).unwrap(),
    refetchInterval: (query) => (query.state.data?.state === "Running" ? POLL_MS : false),
  });
}

/** Asks the server to enrol every stored patient photo that has no face in face search yet. */
export function useStartFaceReindex() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => saBaiAPIEndpointsFacesReindexPostEndpoint({ ...apiConfig }).unwrap(),
    onSuccess: (status) => queryClient.setQueryData(queryKeys.faceReindex(), status),
  });
}

/** Share of the photos looked at so far, 0 to 100. */
export function faceReindexPercent(status: Pick<FaceReindexStatus, "total" | "processed">): number {
  return status.total > 0 ? Math.min(100, Math.round((status.processed / status.total) * 100)) : 0;
}
