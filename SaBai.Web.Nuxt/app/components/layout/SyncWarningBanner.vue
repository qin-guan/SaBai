<script setup lang="ts">
import { PhArrowsClockwise, PhCloudSlash, PhWarning } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'

/**
 * Stays under the app bar for as long as the device has no connection or a
 * change of the user's is not on the server (see `offline/syncWarning.ts`).
 * Reading saved data offline gets the calm tone; unsent or refused changes
 * get the loud one. An announced server update gets a neutral notice (a
 * polite `status`, not an `alert`) with nothing to click: it resolves itself.
 */
const { warning, replaying, syncNow } = useSyncState()
const route = useRoute()

const checking = ref(false)
async function retry() {
  checking.value = true
  try {
    if (!(await syncNow())) toast.warning('Still no connection to the server.')
  }
  finally {
    checking.value = false
  }
}
</script>

<template>
  <div
    v-if="warning"
    :role="warning.tone === 'info' ? 'status' : 'alert'"
    class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b px-3 py-2 text-sm"
    :class="{
      danger: 'border-red-800 bg-red-700 text-white',
      caution: 'border-amber-500 bg-amber-300 text-slate-950',
      info: 'border-sky-300 bg-sky-100 text-sky-950',
    }[warning.tone]"
    :data-kind="warning.kind"
    data-testid="sync-warning"
  >
    <p class="flex min-w-0 flex-1 basis-64 items-start gap-2">
      <PhWarning v-if="warning.kind === 'failed' || warning.kind === 'stalled'" class="mt-0.5 size-4 shrink-0" weight="fill" aria-hidden="true" />
      <PhArrowsClockwise v-else-if="warning.kind === 'updating'" class="mt-0.5 size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      <PhCloudSlash v-else class="mt-0.5 size-4 shrink-0" weight="fill" aria-hidden="true" />
      <span>
        <strong class="font-semibold">{{ warning.title }}.</strong>
        {{ warning.detail }}
      </span>
    </p>
    <div class="flex shrink-0 items-center gap-2">
      <Button
        v-if="warning.kind !== 'failed' && warning.kind !== 'updating'"
        size="sm"
        variant="outline"
        class="border-current bg-transparent text-current hover:bg-black/10 hover:text-current"
        :disabled="checking || replaying"
        @click="retry"
      >
        <PhArrowsClockwise :class="(checking || replaying) && 'animate-spin motion-reduce:animate-none'" aria-hidden="true" />
        {{ checking ? 'Checking…' : 'Try again' }}
      </Button>
      <Button
        v-if="warning.kind !== 'offline' && warning.kind !== 'updating' && route.path !== paths.settingsSync()"
        as-child
        size="sm"
        variant="outline"
        class="border-current bg-transparent text-current hover:bg-black/10 hover:text-current"
      >
        <NuxtLink :to="paths.settingsSync()">
          {{ warning.kind === 'failed' ? 'Review' : 'See unsent changes' }}
        </NuxtLink>
      </Button>
    </div>
  </div>
</template>
