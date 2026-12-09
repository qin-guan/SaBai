import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import {
  saBaiAPIEndpointsDentalAttachmentsAddPostEndpoint,
  saBaiAPIEndpointsDentalAttachmentsListGetEndpoint,
  saBaiAPIEndpointsDentalAttachmentsRemoveDeleteEndpoint,
  saBaiAPIEndpointsFilesCreatePostEndpoint,
  saBaiAPIEndpointsFilesDeleteDeleteEndpoint,
} from '@sabai/sdk/clients'
import type { SaBaiAPIEndpointsDentalAttachmentsAttachmentResponse } from '@sabai/sdk/types'
import { apiConfig, queryKeys } from '~/utils/api'
import { getApiErrorStatus } from '~/utils/apiErrors'
import { imageFileError, uploadFileError } from '~/utils/attachments'

export type DentalAttachment = SaBaiAPIEndpointsDentalAttachmentsAttachmentResponse

/** Where a file's bytes are served (the API sends it as an attachment). */
export const fileContentUrl = (fileId: string) => `/api/files/${fileId}/content`

/**
 * The files attached to a visit's dental consultation, newest first. The API
 * answers 404 until the consultation is saved: that is an empty list here.
 * Served from the cache (also offline) and refreshed from the API.
 */
export function useDentalAttachments(visitId: MaybeRefOrGetter<string>, options: { enabled?: MaybeRefOrGetter<boolean> } = {}) {
  return useQuery({
    queryKey: computed(() => queryKeys.dentalAttachments(toValue(visitId))),
    enabled: computed(() => !!toValue(visitId) && (toValue(options.enabled) ?? true)),
    retry: false,
    queryFn: async ({ signal }): Promise<DentalAttachment[]> => {
      try {
        return await saBaiAPIEndpointsDentalAttachmentsListGetEndpoint({ ...apiConfig, path: { visitId: toValue(visitId) }, signal }).unwrap()
      }
      catch (error) {
        if (getApiErrorStatus(error) === 404) return []
        throw error
      }
    },
  })
}

export interface AttachDentalFileInput {
  file: File
  /** What the file shows ("Panoramic X-ray"); stored as the file's description. */
  description?: string
}

/**
 * Uploads a file for the patient (`POST /files`) and links it to the visit's
 * dental consultation. Both steps need a connection: file bytes are not queued.
 * When the link is refused (e.g. the consultation was not saved yet), the
 * uploaded file is deleted again so it does not linger unattached.
 */
export function useAttachDentalFile(visitId: MaybeRefOrGetter<string>, patientId: MaybeRefOrGetter<string | undefined>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, description }: AttachDentalFileInput): Promise<DentalAttachment> => {
      const problem = uploadFileError(file)
      if (problem) throw new Error(problem)
      const patient = toValue(patientId)
      if (!patient) throw new Error("The patient hasn't loaded yet. Reload the page and try again.")

      const [uploaded] = await saBaiAPIEndpointsFilesCreatePostEndpoint({
        ...apiConfig,
        body: { patientId: patient, files: [file], descriptions: [description?.trim() ?? ''] },
      }).unwrap()
      if (!uploaded) throw new Error("Couldn't upload the file. Try again.")
      try {
        return await saBaiAPIEndpointsDentalAttachmentsAddPostEndpoint({
          ...apiConfig,
          path: { visitId: toValue(visitId) },
          body: { fileId: uploaded.id },
        }).unwrap()
      }
      catch (error) {
        await saBaiAPIEndpointsFilesDeleteDeleteEndpoint({ ...apiConfig, path: { id: uploaded.id } }).unwrap().catch(() => {})
        throw error
      }
    },
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.dentalAttachments(toValue(visitId)) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.patientFiles(toValue(patientId) ?? '') }),
    ]),
  })
}

/** Detaches a file from the consultation. The file itself is kept by the API. */
export function useRemoveDentalAttachment(visitId: MaybeRefOrGetter<string>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (fileId: string) => {
      await saBaiAPIEndpointsDentalAttachmentsRemoveDeleteEndpoint({ ...apiConfig, path: { visitId: toValue(visitId), fileId } }).unwrap()
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.dentalAttachments(toValue(visitId)) }),
  })
}

export interface UploadedImage {
  id: string
  fileName: string
}

/**
 * Uploads a JPEG/PNG for the patient (`POST /files`) and returns its id, for a
 * form to link on save (the dental mouth photo). Needs a connection: file bytes
 * are not queued.
 */
export function useUploadPatientImage(patientId: MaybeRefOrGetter<string | undefined>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, description }: AttachDentalFileInput): Promise<UploadedImage> => {
      const problem = imageFileError(file)
      if (problem) throw new Error(problem)
      const patient = toValue(patientId)
      if (!patient) throw new Error("The patient hasn't loaded yet. Reload the page and try again.")
      const [uploaded] = await saBaiAPIEndpointsFilesCreatePostEndpoint({
        ...apiConfig,
        body: { patientId: patient, files: [file], descriptions: [description?.trim() ?? ''] },
      }).unwrap()
      if (!uploaded) throw new Error("Couldn't upload the file. Try again.")
      return { id: uploaded.id, fileName: file.name }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.patientFiles(toValue(patientId) ?? '') }),
  })
}
