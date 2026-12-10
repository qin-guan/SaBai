import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsBroadcastsAttachmentsAddPostEndpoint,
  saBaiAPIEndpointsBroadcastsCreatePostEndpoint,
  saBaiAPIEndpointsBroadcastsDeleteDeleteEndpoint,
  saBaiAPIEndpointsBroadcastsListGetEndpoint,
  saBaiAPIEndpointsBroadcastsPublishPostEndpoint,
} from '@sabai/sdk/clients'
import type {
  SaBaiAPIDomainBroadcastSeverityKey,
  SaBaiAPIEndpointsBroadcastsListGetResponse,
} from '@sabai/sdk/types'

export type BroadcastItem = SaBaiAPIEndpointsBroadcastsListGetResponse

export interface SendBroadcastInput {
  title: string
  /** May be empty: a one-line chat message is all title. */
  body: string
  severity?: SaBaiAPIDomainBroadcastSeverityKey
  /** Files and images to send with it (PDF, JPEG, PNG or DOCX). */
  files?: File[]
}

/** The most a list request returns: the chat shows this many of the latest messages. */
const BROADCAST_HISTORY_LIMIT = 200

/**
 * Past broadcasts (the clinic chat's messages), newest first.
 */
export function useBroadcastsList() {
  return useQuery({
    queryKey: queryKeys.broadcasts(),
    queryFn: ({ signal }) =>
      saBaiAPIEndpointsBroadcastsListGetEndpoint({
        ...apiConfig,
        signal,
        query: { limit: BROADCAST_HISTORY_LIMIT },
      }).unwrap(),
  })
}

/**
 * Creates and immediately publishes a broadcast, sending Web Push notifications
 * to all subscribed staff devices when server push is configured.
 *
 * Files are uploaded between the two steps, because a broadcast takes them
 * only until it is published. When the upload fails the unpublished broadcast
 * is deleted again, so nothing half-sent is left behind and the message can
 * be sent again as a whole.
 */
export function useSendBroadcast() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: SendBroadcastInput) => {
      const created = await saBaiAPIEndpointsBroadcastsCreatePostEndpoint({
        ...apiConfig,
        body: {
          title: input.title.trim(),
          body: input.body.trim(),
          severity: input.severity ?? 'info',
        },
        throwOnError: true,
      }).unwrap()

      if (input.files?.length) {
        try {
          await saBaiAPIEndpointsBroadcastsAttachmentsAddPostEndpoint({
            ...apiConfig,
            path: { id: created.id },
            body: { files: input.files },
            throwOnError: true,
          }).unwrap()
        }
        catch (error) {
          await saBaiAPIEndpointsBroadcastsDeleteDeleteEndpoint({ ...apiConfig, path: { id: created.id } })
            .unwrap()
            .catch(() => {})
          throw error
        }
      }

      const published = await saBaiAPIEndpointsBroadcastsPublishPostEndpoint({
        ...apiConfig,
        path: { id: created.id },
        throwOnError: true,
      }).unwrap()

      return published
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.broadcasts() })
    },
  })
}

/**
 * Deletes a broadcast from history.
 */
export function useDeleteBroadcast() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      saBaiAPIEndpointsBroadcastsDeleteDeleteEndpoint({
        ...apiConfig,
        path: { id },
        throwOnError: true,
      }).unwrap(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.broadcasts() })
    },
  })
}

/**
 * Publishes an existing unpublished broadcast.
 */
export function usePublishBroadcast() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      saBaiAPIEndpointsBroadcastsPublishPostEndpoint({
        ...apiConfig,
        path: { id },
        throwOnError: true,
      }).unwrap(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.broadcasts() })
    },
  })
}
