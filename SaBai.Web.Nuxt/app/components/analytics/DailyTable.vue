<script setup lang="ts">
import { PhDownloadSimple } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const props = defineProps<{
  days: readonly DayStats[]
  totals: DayStats
  /** Totals of the compared days, when a comparison is on and loaded. */
  comparedTotals?: DayStats | null
  /** What the compared days are, e.g. "2 Dec – 8 Dec 2025". */
  comparedLabel?: string
}>()

// Newest day first, like the other lists; each day carries the day before it, for the day-to-day change.
const rows = computed(() => props.days.map((day, i) => ({ day, before: props.days[i - 1] ?? null })).reverse())
const STICKY = 'sticky left-0 z-[1] bg-card'
// The footer's own tint, made solid so scrolled numbers don't show through the pinned label.
const FOOT_STICKY = 'sticky left-0 z-[1] bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))]'

function downloadCsv() {
  const blob = new Blob([dailyStatsCsv(props.days, props.totals)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `sabai-daily-${props.days[0]?.date}-to-${props.days[props.days.length - 1]?.date}.csv`
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <AppPanel title="Day by day" description="The small figure under each number is the change from the day before. In the total, Patients seen counts each patient once, even if they came on several days." flush>
    <template #headerActions>
      <Button size="sm" variant="outline" @click="downloadCsv">
        <PhDownloadSimple aria-hidden="true" /> Download CSV
      </Button>
    </template>
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead :class="STICKY">
            Day
          </TableHead>
          <TableHead v-for="m in METRICS" :key="m.key" :title="m.hint" class="text-right">
            {{ m.label }}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="{ day, before } in rows" :key="day.date">
          <TableCell class="font-semibold whitespace-nowrap" :class="STICKY">
            <span class="max-sm:hidden">{{ longDayLabel(day.date) }}</span>
            <span class="sm:hidden">{{ shortDayLabel(day.date) }}</span>
          </TableCell>
          <TableCell
            v-for="m in METRICS"
            :key="m.key"
            class="text-right tabular-nums"
            :class="day[m.key] === 0 && 'text-muted-foreground/50'"
          >
            {{ day[m.key].toLocaleString('en-GB') }}
            <span v-if="before" class="block h-4 text-xs font-normal text-muted-foreground" data-day-change>
              {{ signedDiff(day[m.key] - before[m.key]) }}
            </span>
          </TableCell>
        </TableRow>
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell class="font-bold" :class="FOOT_STICKY">
            Total
          </TableCell>
          <TableCell v-for="m in METRICS" :key="m.key" class="text-right font-bold tabular-nums">
            {{ props.totals[m.key].toLocaleString('en-GB') }}
          </TableCell>
        </TableRow>
        <template v-if="props.comparedTotals">
          <TableRow data-compared-total>
            <TableCell class="font-semibold whitespace-nowrap" :class="FOOT_STICKY">
              <span class="sm:hidden">Compared</span>
              <span class="max-sm:hidden">{{ props.comparedLabel ?? 'Compared days' }}</span>
            </TableCell>
            <TableCell v-for="m in METRICS" :key="m.key" class="text-right tabular-nums">
              {{ props.comparedTotals[m.key].toLocaleString('en-GB') }}
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell class="font-semibold" :class="FOOT_STICKY">
              Change
            </TableCell>
            <TableCell v-for="m in METRICS" :key="m.key" class="text-right font-semibold tabular-nums">
              {{ signedDiff(props.totals[m.key] - props.comparedTotals[m.key]) || '0' }}
            </TableCell>
          </TableRow>
        </template>
      </TableFooter>
    </Table>
  </AppPanel>
</template>
