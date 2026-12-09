<script setup lang="ts">
import { PhCalendarPlus, PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import type { ReferralRun } from '@/composables/useReferralRuns'
import { formatRunDate, formatRunLabel, formatRunTime, groupRunsByDay, missingDefaultTimes, todayIsoDate } from '@/utils/referralRun'

useHead({ title: "Referral runs · Sa'Bai" })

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
      run.isAcceptingNewReferrals ? 'Run closed to new referrals.' : 'Run open to new referrals.',
    )
  }
  catch (err) {
    toast.error(getApiErrorMessage(err, 'Couldn\'t update the run.'))
  }
  finally {
    pendingToggle.value = null
  }
}

async function confirmDelete() {
  if (!active.value || deleteRun.isPending.value)
    return
  try {
    notifySaved(await deleteRun.mutateAsync(active.value.id), 'Referral run deleted.')
    close()
  }
  catch (err) {
    toast.error(getApiErrorMessage(err, 'Couldn\'t delete the run. If it has referrals, stop accepting new ones instead.'))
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
    dayError.value = 'Choose today or a later day.'
    return
  }
  try {
    const created = await createDay.mutateAsync(dayDate.value)
    toast.success(created.length === 1 ? '1 run added.' : `${created.length} runs added.`)
    close()
  }
  catch (err) {
    // Adding a day needs a connection: the server picks the runs' ids.
    dayError.value = describeLoadError(err, 'Couldn\'t add the day.')
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader
      title="Referral runs"
      description="Trips that take referred patients. Doctors and PNs put each referral on a run."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: paths.settings() }, { label: 'Referral runs' }]"
      class="mb-0!"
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

    <StateMessage v-if="isLoading" kind="loading" message="Loading referral runs…" class="border border-border bg-card" />
    <StateMessage v-else-if="isError && !runs" kind="error" :message="describeLoadError(error, 'Couldn\'t load referral runs.')" />
    <div v-else-if="days.length === 0" class="flex flex-col items-center gap-2 border border-border bg-card px-3 py-10 text-center" role="status">
      <p class="font-semibold">
        No referral runs yet
      </p>
      <p class="text-xs text-muted-foreground touch:text-sm">
        Add a day to create its 9:00 AM and 1:00 PM runs.
      </p>
      <Button size="sm" variant="outline" @click="openAddDay">
        <PhCalendarPlus aria-hidden="true" /> Add a day
      </Button>
    </div>
    <template v-else>
      <!-- Past days step back (reference tone, faded runs); today and the days ahead are the ones to plan. -->
      <AppPanel
        v-for="day in days"
        :key="day.date"
        :title="formatRunDate(day.date)"
        :description="day.date < today ? 'Past' : day.date === today ? 'Today' : undefined"
        :tone="day.date < today ? 'reference' : 'default'"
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
              <span class="text-xs text-muted-foreground tabular-nums touch:text-sm">
                {{ run.referralCount === 1 ? '1 referral' : `${run.referralCount} referrals` }}
              </span>
              <!-- Accepting is the ordinary state; only a closed run gets a chip. -->
              <StatusBadge v-if="!run.isAcceptingNewReferrals" tone="neutral">
                Closed to new referrals
              </StatusBadge>
            </div>
            <div class="flex flex-wrap items-center justify-end gap-1">
              <Button
                variant="ghost"
                size="sm"
                :disabled="pendingToggle === run.id"
                :aria-label="`${run.isAcceptingNewReferrals ? 'Stop accepting new referrals on' : 'Accept new referrals on'} ${formatRunLabel(run)}`"
                @click="toggleAccepting(run)"
              >
                {{ run.isAcceptingNewReferrals ? 'Stop accepting' : 'Accept again' }}
              </Button>
              <Button variant="ghost" size="sm" :aria-label="`Edit ${formatRunLabel(run)}`" @click="openEdit(run)">
                <PhPencilSimple aria-hidden="true" /> Edit
              </Button>
              <RowActionsMenu :label="`More actions for ${formatRunLabel(run)}`">
                <DropdownMenuItem
                  variant="destructive"
                  class="touch:min-h-11 touch:text-sm"
                  :disabled="run.referralCount > 0"
                  @select="openDelete(run)"
                >
                  <PhTrash aria-hidden="true" />
                  <span class="flex flex-col">
                    <span>Delete</span>
                    <span v-if="run.referralCount > 0" class="text-xs text-muted-foreground">Has referrals: stop accepting instead</span>
                  </span>
                </DropdownMenuItem>
              </RowActionsMenu>
            </div>
          </li>
        </ul>
      </AppPanel>
    </template>

    <ReferralRunDialog v-if="mode === 'editing'" :run="active" @close="close" />

    <AppDialog v-if="mode === 'adding-day'" title="Add a clinic day" size="sm" @close="close">
      <form id="referral-day-form" novalidate class="flex flex-col gap-3" @submit.prevent="submitDay">
        <FormField v-slot="{ id, describedby, invalid }" label="Day" required :error="dayError" hint="Adds runs at 9:00 AM and 1:00 PM, unless the day already has them.">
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
      title="Delete referral run?"
      size="sm"
      @close="close"
    >
      <p class="text-sm text-foreground">
        Delete the run on <strong>{{ formatRunLabel(active) }}</strong>?
      </p>
      <p class="mt-2 text-xs text-muted-foreground">
        You can't delete a run that has referrals. Stop accepting new referrals instead.
      </p>
      <template #footer>
        <Button variant="outline" @click="close">
          Cancel
        </Button>
        <Button variant="destructive" :disabled="deleteRun.isPending.value" @click="confirmDelete">
          <PhTrash aria-hidden="true" /> {{ deleteRun.isPending.value ? 'Deleting…' : 'Delete run' }}
        </Button>
      </template>
    </AppDialog>
  </div>
</template>
