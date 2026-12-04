<script setup lang="ts">
import { PhArrowsClockwise, PhCheckCircle, PhWarning } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

definePageMeta({ requiresAdmin: true })
useHead({ title: "Face Index · Sa'Bai" })

const { data: status, isPending, isError, error } = useFaceReindexStatus()
const start = useStartFaceReindex()

const running = computed(() => status.value?.state === 'Running')
const percent = computed(() => (status.value ? faceReindexPercent(status.value) : 0))
const notEnrolled = computed(() => (status.value ? status.value.noFace + status.value.failed : 0))
const unlistedFailures = computed(() => Math.max(0, notEnrolled.value - (status.value?.failures.length ?? 0)))

async function onStart() {
  if (start.isPending.value || running.value)
    return
  try {
    await start.mutateAsync()
  }
  catch (err) {
    console.error(err)
    toast.error(getApiErrorMessage(err, 'Could not start the re-index. Try again.'))
  }
}

// Say so when a run this page was watching ends.
watch(() => status.value?.state, (state, previous) => {
  if (previous !== 'Running' || !status.value)
    return
  if (state === 'Completed')
    toast.success(`Re-index finished: ${status.value.enrolled} face(s) enrolled.`)
  else if (state === 'Failed')
    toast.error('The re-index stopped before the end.')
})

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const formatTime = (value: string | null | undefined) => (value ? timeFormat.format(new Date(value)) : '')
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader
      title="Face Index"
      description="Enrol stored patient photos in face search."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: paths.settings() }, { label: 'Face Index' }]"
    />

    <AppPanel title="Re-index faces">
      <div class="flex flex-col gap-3">
        <p class="text-sm">
          The server goes through every patient photo it has stored and enrols the face in face search, so the patient can be found from Scan Face. Use it after importing patients, or after the face search database was replaced.
        </p>
        <ul class="list-disc space-y-1 pl-5 text-xs text-muted-foreground touch:text-sm">
          <li>Only patients with face recognition consent on record are enrolled.</li>
          <li>Patients who already have an enrolled face are left as they are, so it is safe to run again.</li>
          <li>It runs on the server: you can leave this page and come back.</li>
        </ul>

        <StateMessage v-if="!status && isError" kind="error" :message="describeLoadError(error, 'Unable to load the re-index status.')" />
        <StateMessage v-else-if="!status && isPending" kind="loading" message="Loading status..." />
        <template v-else-if="status">
          <div v-if="running" class="flex flex-col gap-1" role="status" data-testid="reindex-progress">
            <div class="h-2 w-full overflow-hidden border border-border bg-muted" aria-hidden="true">
              <div class="h-full bg-primary transition-[width]" :style="{ width: `${percent}%` }" />
            </div>
            <span class="text-xs text-muted-foreground touch:text-sm">
              <template v-if="status.total > 0">Re-indexing… {{ status.processed }} of {{ status.total }} photos</template>
              <template v-else>Starting…</template>
            </span>
          </div>

          <div
            v-else-if="status.state === 'Failed'"
            class="flex items-start gap-2 border border-destructive/40 bg-destructive-subtle p-3 text-sm text-destructive"
            role="alert"
          >
            <PhWarning class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p class="font-semibold">
                The last re-index stopped before the end.
              </p>
              <p>{{ status.error }}</p>
              <p>Faces enrolled before it stopped are kept. Run it again to continue.</p>
            </div>
          </div>

          <div>
            <Button :disabled="running || start.isPending.value" @click="onStart">
              <PhArrowsClockwise :class="running && 'animate-spin motion-reduce:animate-none'" aria-hidden="true" />
              {{ running ? 'Re-indexing…' : 'Re-index faces' }}
            </Button>
          </div>
        </template>
      </div>
    </AppPanel>

    <AppPanel v-if="status && status.state !== 'Idle'" :title="running ? 'This run' : 'Last run'">
      <div class="flex flex-col gap-3">
        <p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Badge v-if="running" variant="outline">
            Running
          </Badge>
          <Badge v-else-if="status.state === 'Completed'" variant="outline" class="border-success/40 bg-success-subtle text-success">
            <PhCheckCircle aria-hidden="true" /> Finished
          </Badge>
          <Badge v-else variant="outline" class="border-destructive/40 bg-destructive-subtle text-destructive">
            Stopped
          </Badge>
          <span class="text-xs text-muted-foreground touch:text-sm">
            Started {{ formatTime(status.startedAt) }}<template v-if="status.startedBy"> by {{ status.startedBy }}</template><template v-if="status.finishedAt"> · ended {{ formatTime(status.finishedAt) }}</template>
          </span>
        </p>
        <dl class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-5" data-testid="reindex-counts">
          <div>
            <dt class="text-xs text-muted-foreground touch:text-sm">
              Photos
            </dt>
            <dd class="font-semibold tabular-nums">
              {{ status.total }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground touch:text-sm">
              Newly enrolled
            </dt>
            <dd class="font-semibold tabular-nums">
              {{ status.enrolled }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground touch:text-sm">
              Already enrolled
            </dt>
            <dd class="font-semibold tabular-nums">
              {{ status.alreadyIndexed }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground touch:text-sm">
              No consent on record
            </dt>
            <dd class="font-semibold tabular-nums">
              {{ status.noConsent }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground touch:text-sm">
              Could not be enrolled
            </dt>
            <dd class="font-semibold tabular-nums" :class="notEnrolled > 0 && 'text-warning'">
              {{ notEnrolled }}
            </dd>
          </div>
        </dl>
        <p v-if="status.noConsent > 0" class="text-xs text-muted-foreground touch:text-sm">
          Patients without consent are skipped. Record their face recognition consent on the patient page, then run this again.
        </p>
      </div>
    </AppPanel>

    <AppPanel v-if="status && status.failures.length > 0" :title="`Could not be enrolled (${notEnrolled})`" flush>
      <Table class="grid-table stack-table">
        <TableHeader>
          <TableRow>
            <TableHead>Patient</TableHead>
            <TableHead>Reason</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="failure in status.failures" :key="failure.patientId">
            <TableCell data-label="Patient">
              <NuxtLink :to="paths.patientDetail(failure.patientId)" class="font-semibold underline underline-offset-2">
                Open patient
              </NuxtLink>
            </TableCell>
            <TableCell data-label="Reason">
              {{ failure.reason }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <p v-if="unlistedFailures > 0" class="border-t border-border px-3 py-2 text-xs text-muted-foreground touch:text-sm">
        And {{ unlistedFailures }} more not listed here.
      </p>
      <p class="border-t border-border px-3 py-2 text-xs text-muted-foreground touch:text-sm">
        Take a new, closer and well-lit photo of the patient from their page, then run this again.
      </p>
    </AppPanel>
  </div>
</template>
