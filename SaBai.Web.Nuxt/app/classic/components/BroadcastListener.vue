<script lang="ts">
import { defineComponent } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { saBaiAPIEndpointsBroadcastsListGetEndpointQueryKey } from '#classic/sdk-hooks'
import { showBroadcastToast } from '~/classic/components/broadcastToast'
import { useBroadcastListener } from '~/classic/lib/hooks/useBroadcastListener'

/**
 * Shows a toast for each live broadcast, and refreshes the broadcast history
 * so /notifications stays current.
 */
export default defineComponent({
  name: 'BroadcastListener',
  setup() {
    const queryClient = useQueryClient()

    useBroadcastListener({
      onBroadcast: (broadcast) => {
        showBroadcastToast(broadcast)
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsBroadcastsListGetEndpointQueryKey(),
        })
      },
    })

    return () => null
  },
})
</script>
