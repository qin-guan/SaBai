import { onMounted, onUnmounted } from "vue";
import { useQueryClient } from "@tanstack/vue-query";
import { saBaiAPIEndpointsBroadcastsListGetEndpointQueryOptions } from "#classic/sdk-hooks";
import { apiConfig } from "~/classic/lib/api/config";
import { BROADCAST_STREAM_PATH } from "~/classic/lib/constants/broadcasts";
import type { BroadcastNotification } from "~/classic/lib/validation/broadcasts";
import { connectBroadcastStream } from "./broadcastStream";

/**
 * Subscribes to the broadcast server-sent events stream while mounted and
 * closes it on unmount. The session cookie is same-origin (the API is reached
 * through the /api rewrite), so no token handling is needed.
 */
export function useBroadcastListener({
  onBroadcast,
}: {
  /** Called for every valid published broadcast. */
  onBroadcast: (broadcast: BroadcastNotification) => void;
}) {
  const queryClient = useQueryClient();
  let disconnect: (() => void) | undefined;

  onMounted(() => {
    if (typeof EventSource === "undefined") return;
    disconnect = connectBroadcastStream({
      url: `${apiConfig.baseURL}${BROADCAST_STREAM_PATH}`,
      onBroadcast: (broadcast) => onBroadcast(broadcast),
      fetchSince: (sinceId) =>
        queryClient.fetchQuery({
          ...saBaiAPIEndpointsBroadcastsListGetEndpointQueryOptions(
            { query: { since: sinceId } },
            apiConfig,
          ),
          staleTime: 0,
        }),
    });
  });

  onUnmounted(() => {
    disconnect?.();
  });
}
