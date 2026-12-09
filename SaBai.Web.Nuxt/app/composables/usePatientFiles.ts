import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import { saBaiAPIEndpointsFilesCreatePostEndpoint, saBaiAPIEndpointsFilesListGetEndpoint } from '@sabai/sdk/clients'
import type { SaBaiAPIEndpointsFilesCreatePostResponse, SaBaiAPIEndpointsFilesListGetResponse } from '@sabai/sdk/types'
import { apiConfig, queryKeys } from '~/utils/api'
import { uploadFileError } from '~/utils/attachments'

export type PatientFile = SaBaiAPIEndpointsFilesListGetResponse

/** Every file uploaded for the patient (documents, photos, X-rays). Served from the cache offline. */
export function usePatientFiles(patientId: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.patientFiles(toValue(patientId))),
    enabled: computed(() => !!toValue(patientId)),
    queryFn: ({ signal }): Promise<PatientFile[]> =>
      saBaiAPIEndpointsFilesListGetEndpoint({ ...apiConfig, query: { patientId: toValue(patientId) }, signal }).unwrap(),
  })
}

export interface UploadPatientFileInput {
  file: File
  /** What the file is ("Hospital discharge letter"); stored as the file's description. */
  description?: string
}

/**
 * Uploads one document (PDF, JPEG, PNG or DOCX) for the patient (`POST /files`)
 * and refreshes their file list. Needs a connection: file bytes are not queued.
 */
export function useUploadPatientFile(patientId: MaybeRefOrGetter<string | undefined>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, description }: UploadPatientFileInput): Promise<SaBaiAPIEndpointsFilesCreatePostResponse> => {
      const problem = uploadFileError(file)
      if (problem) throw new Error(problem)
      const patient = toValue(patientId)
      if (!patient) throw new Error("The patient hasn't loaded yet. Reload the page and try again.")
      const [uploaded] = await saBaiAPIEndpointsFilesCreatePostEndpoint({
        ...apiConfig,
        body: { patientId: patient, files: [file], descriptions: [description?.trim() ?? ''] },
      }).unwrap()
      if (!uploaded) throw new Error("Couldn't upload the file. Try again.")
      return uploaded
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.patientFiles(toValue(patientId) ?? '') }),
  })
}
