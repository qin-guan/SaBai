<script setup lang="ts">
import { PhCalendarPlus, PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ReferralRun } from '@/composables/useReferralRuns'
import { formatRunDate, formatRunLabel, formatRunTime, groupRunsByDay, missingDefaultTimes, todayIsoDate } from '@/utils/referralRun'

useHead({ title: "Referral Runs · Sa'Bai" })

const { data: runs, isLoading, isError, error } = useReferralRunsList()
const updateRun = useUpdateReferralRunDetails()
const deleteRun = useDeleteReferralRun()
const createDay = useCreateReferralRunDay()

const today = todayIsoDate()
const days = computed(() => groupRunsByDay(runs.value ?? []))

const mode = ref<'editing' | 'deleting' | 'adding-day' | null>(null)
const active = ref<ReferralRun | null>(null)

function openEdit(run: ReferralRun | null) {
  active.value = run
  mode.value = 'editing'
}

function openDelete(run: ReferralRun) {
  active.value = run
  mode.value = 'deleting'
}

function close() {
  mode.value = null
  active.value = null
}

const pendingToggle = ref<string | null>(null)

/** Stops a run taking new referrals (or opens it again); its referrals stay on it. */
async function toggleAccepting(run: ReferralRun) {
  if (pendingToggle.value)
    return
  pendingToggle.value = run.id
  try {
    notifySaved(
      await updateRun.mutateAsync({ id: run.id, date: run.date, time: run.time, isAcceptingNewReferrals: !run.isAcceptingNewReferrals }),
      run.isAcceptingNewReferrals ? 'Run closed to new referrals' : 'Run open to new referrals',
    )
  }
  catch (err) {
    toast.error(getApiErrorMessage(err, 'Unable to update the run.'))
  }
  finally {
    pendingToggle.value = null
  }
}

async function confirmDelete() {
  if (!active.value || deleteRun.isPending.value)
    return
  try {
    notifySaved(await deleteRun.mutateAsync(active.value.id), 'Referral run deleted')
    close()
  }
  catch (err) {
    toast.error(getApiErrorMessage(err, 'Unable to delete the run. If referrals are scheduled on it, stop it accepting new referrals instead.'))
  }
}

const dayDate = ref('')
const dayError = ref('')
const dayAlreadyFull = computed(() => !!dayDate.value && missingDefaultTimes(runs.value ?? [], dayDate.value).length === 0)

function openAddDay() {
  dayDate.value = ''
  dayError.value = ''
  mode.value = 'adding-day'
}

async function submitDay() {
  if (createDay.isPending.value)
    return
  dayError.value = ''
  if (!dayDate.value) {
    dayError.value = 'Choose the day.'
    return
  }
  if (dayDate.value < today) {
    dayError.value = 'A run cannot be on a day that has already passed.'
    return
  }
  try {
    const created = await createDay.mutateAsync(dayDate.value)
    toast.success(created.length === 1 ? 'Added 1 run' : `Added ${created.length} runs`)
    close()
  }
  catch (err) {
    // Adding a day needs a connection: the server picks the runs' ids.
    dayError.value = describeLoadError(err, 'Unable to add the day.')
  }
}
</script>

<template>
  <div>
    <PageHeader
      title="Referral Runs"
      description="The trips patients are referred on. Doctors and PNs schedule each referral on one."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: paths.settings() }, { label: 'Referral Runs' }]"
    >
      <template #actions>
        <Button variant="outline" @click="openAddDay">
          <PhCalendarPlus aria-hidden="true" /> Add a day
        </Button>
        <Button @click="openEdit(null)">
          <PhPlus aria-hidden="true" /> New run
        </Button>
      </template>
    </PageHeader>

    <StateMessage v-if="isLoading" kind="loading" message="Loading referral runs..." />
    <StateMessage v-else-if="isError && !runs" kind="error" :message="describeLoadError(error, 'Failed to load referral runs.')" />
    <div v-else-if="days.length === 0" class="border border-border bg-card px-3 py-10 text-center text-xs text-muted-foreground touch:text-sm" role="status">
      No referral runs yet. Add a day to create its 9:00 AM and 1:00 PM runs.
    </div>
    <div v-else class="flex flex-col gap-3">
      <AppPanel
        v-for="day in days"
        :key="day.date"
        :title="formatRunDate(day.date)"
        :description="day.date < today ? 'Past' : day.date === today ? 'Today' : undefined"
        flush
      >
        <ul class="divide-y divide-border">
          <li
            v-for="run in day.runs"
            :key="run.id"
            class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2"
            :class="day.date < today && 'opacity-70'"
          >
            <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <span class="text-sm font-bold tabular-nums">{{ formatRunTime(run.time) }}</span>
              <Badge v-if="run.isAcceptingNewReferrals" variant="outline" class="border-success/40 bg-success-subtle text-success">
                Accepting referrals
              </Badge>
              <Badge v-else variant="outline">
                Closed to new referrals
              </Badge>
              <span class="text-xs text-muted-foreground tabular-nums touch:text-sm">
                {{ run.referralCount === 1 ? '1 referral' : `${run.referralCount} referrals` }}
              </span>
            </div>
            <div class="flex flex-wrap justify-end gap-1">
              <Button
                variant="outline"
                size="sm"
                :disabled="pendingToggle === run.id"
                :aria-label="`${run.isAcceptingNewReferrals ? 'Stop accepting new referrals on' : 'Accept new referrals on'} ${formatRunLabel(run)}`"
                @click="toggleAccepting(run)"
              >
                {{ run.isAcceptingNewReferrals ? 'Stop accepting' : 'Accept again' }}
              </Button>
              <Button variant="outline" size="sm" :aria-label="`Edit ${formatRunLabel(run)}`" @click="openEdit(run)">
                <PhPencilSimple aria-hidden="true" /> Edit
              </Button>
              <Button
                variant="destructive"
                size="sm"
                :disabled="run.referralCount > 0"
                :title="run.referralCount > 0 ? 'A run with referrals cannot be deleted. Stop it accepting new referrals instead.' : undefined"
                :aria-label="`Delete ${formatRunLabel(run)}`"
                @click="openDelete(run)"
              >
                <PhTrash aria-hidden="true" /> Delete
              </Button>
            </div>
          </li>
        </ul>
      </AppPanel>
    </div>

    <ReferralRunDialog v-if="mode === 'editing'" :run="active" @close="close" />

    <AppDialog v-if="mode === 'adding-day'" title="Add a clinic day" size="sm" @close="close">
      <form id="referral-day-form" novalidate class="flex flex-col gap-3" @submit.prevent="submitDay">
        <FormField v-slot="{ id, describedby, invalid }" label="Day" required :error="dayError" hint="Adds a run at 9:00 AM and one at 1:00 PM. Times that already have a run are skipped.">
          <Input
            :id="id"
            v-model="dayDate"
            type="date"
            :aria-describedby="describedby"
            :aria-invalid="invalid || undefined"
          />
        </FormField>
        <p v-if="dayAlreadyFull" class="text-xs font-medium text-warning touch:text-sm" role="status">
          This day already has both runs.
        </p>
      </form>
      <template #footer>
        <Button variant="outline" @click="close">
          Cancel
        </Button>
        <Button type="submit" form="referral-day-form" variant="success" :disabled="createDay.isPending.value || dayAlreadyFull">
          <PhCalendarPlus aria-hidden="true" /> {{ createDay.isPending.value ? 'Adding…' : 'Add day' }}
        </Button>
      </template>
    </AppDialog>

    <AppDialog
      v-if="mode === 'deleting' && active"
      title="Confirm Deletion"
      size="sm"
      @close="close"
    >
      <p class="text-sm text-foreground">
        Are you sure you want to delete the run on <strong>{{ formatRunLabel(active) }}</strong>?
      </p>
      <p class="mt-2 text-xs text-muted-foreground">
        A run with referrals scheduled on it cannot be deleted. Stop it accepting new referrals instead.
      </p>
      <template #footer>
        <Button variant="outline" @click="close">
          Cancel
        </Button>
        <Button variant="destructive" :disabled="deleteRun.isPending.value" @click="confirmDelete">
          <PhTrash aria-hidden="true" /> {{ deleteRun.isPending.value ? 'Deleting...' : 'Confirm' }}
        </Button>
      </template>
    </AppDialog>
  </div>
</template>
