import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { saBaiAPIEndpointsVisitsUpdatePatchEndpoint } from '@sabai/sdk/clients'

/*
 * Marking a visit abandoned closes it: the patient left before every station
 * saw them, so it stops counting in the patient list's station numbers. It is
 * final (the server refuses to reopen it or add records), and a return starts
 * a new visit. Needs a connection: unlike a clinical record it is never queued
 * offline, so two devices cannot disagree about whether a visit is still open.
 */
export function useAbandonVisit() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (visit: { id: string, patientId: string }) =>
      saBaiAPIEndpointsVisitsUpdatePatchEndpoint({
        ...apiConfig,
        path: { id: visit.id },
        body: { status: 'abandoned' },
      }).unwrap(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.patients() }),
  })
}
