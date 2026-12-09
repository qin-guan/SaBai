<script setup lang="ts">
import { PhArrowsClockwise } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

definePageMeta({ requiresAdmin: true })
useHead({ title: "App feedback · Sa'Bai" })

const { data, isLoading, isError, error, isFetching, refetch } = useFeedbackList()
const onlyComments = ref(false)
const entries = computed(() => (data.value?.entries ?? []).filter(e => !onlyComments.value || e.comment))

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <div>
    <PageHeader
      title="App feedback"
      description="After saving, staff are asked how easy it was, from 1 (very hard) to 5 (very easy), and can add a comment. They can skip both."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: '/settings' }, { label: 'App feedback' }]"
    >
      <template #actions>
        <Button variant="outline" size="sm" :disabled="isFetching" @click="refetch()">
          <PhArrowsClockwise aria-hidden="true" /> Refresh
        </Button>
      </template>
    </PageHeader>

    <StateMessage v-if="isError && !data" kind="error" :message="describeLoadError(error, 'Couldn\'t load the feedback.')" />
    <StateMessage v-else-if="isLoading || !data" kind="loading" message="Loading feedback..." />
    <StateMessage v-else-if="data.total === 0" class="border border-border bg-card" message="No ratings yet. They'll show up here once staff answer the question that appears after saving." />
    <template v-else>
      <AppPanel title="By action" :description="`${data.total.toLocaleString('en-GB')} ${data.total === 1 ? 'rating' : 'ratings'}, hardest action first.`" class="mb-3" flush>
        <Table class="grid-table stack-table">
          <TableHeader>
            <TableRow>
              <TableHead>Action</TableHead>
              <TableHead class="text-right">
                Average
              </TableHead>
              <TableHead class="text-right">
                Ratings
              </TableHead>
              <TableHead class="w-[40%]">
                1 to 5
              </TableHead>
              <TableHead class="text-right">
                Comments
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="a in data.actions" :key="a.action" :data-feedback-action="a.action">
              <TableCell data-stack="title" class="font-semibold break-words whitespace-normal">
                {{ feedbackActionLabel(a.action) }}
              </TableCell>
              <TableCell data-label="Average" class="text-right font-bold tabular-nums">
                {{ formatAverageRating(a.average) }}
              </TableCell>
              <TableCell data-label="Ratings" class="text-right tabular-nums">
                {{ a.count.toLocaleString('en-GB') }}
              </TableCell>
              <TableCell data-label="1 to 5">
                <ol class="grid grid-cols-5 gap-1 text-center text-xs tabular-nums" :aria-label="`How many gave each rating, 1 to 5: ${a.byRating.join(', ')}`">
                  <li v-for="(n, i) in a.byRating" :key="i" aria-hidden="true" class="min-w-0">
                    <div class="flex h-8 items-end bg-muted">
                      <div class="w-full bg-chrome" :style="{ height: `${barPercent(n, Math.max(...a.byRating))}%` }" />
                    </div>
                    <span class="block text-muted-foreground">{{ i + 1 }}: <span class="font-semibold text-foreground">{{ n }}</span></span>
                  </li>
                </ol>
              </TableCell>
              <TableCell data-label="Comments" class="text-right tabular-nums">
                {{ a.comments }}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </AppPanel>

      <AppPanel title="Newest ratings" description="Showing the latest 200." flush>
        <div class="border-b border-border p-2">
          <label class="flex cursor-pointer items-center gap-2 text-xs font-semibold select-none touch:min-h-11 touch:text-sm">
            <input v-model="onlyComments" type="checkbox" class="size-4 accent-primary touch:size-5">
            Only show ratings with a comment
          </label>
        </div>
        <StateMessage v-if="entries.length === 0" message="No comments yet." />
        <ul v-else class="divide-y divide-border">
          <li v-for="e in entries" :key="e.id" class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-3 py-2">
            <span class="flex size-8 items-center justify-center border border-band-border bg-band text-sm font-bold tabular-nums text-chrome" :aria-label="`Rated ${e.rating} out of 5`">{{ e.rating }}</span>
            <div class="min-w-0">
              <p class="text-xs font-semibold break-words touch:text-sm">
                {{ feedbackActionLabel(e.action) }}
                <span class="font-normal text-muted-foreground">· {{ e.createdBy ?? 'Unknown' }} · {{ when(e.createdAt) }}</span>
              </p>
              <p v-if="e.comment" class="mt-0.5 text-sm break-words whitespace-pre-wrap">
                {{ e.comment }}
              </p>
            </div>
          </li>
        </ul>
      </AppPanel>
    </template>
  </div>
</template>
