<script setup lang="ts">
import { PhDownloadSimple } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const props = defineProps<{ days: readonly DayStats[], totals: DayStats }>()

// Newest day first, like the other lists.
const rows = computed(() => [...props.days].reverse())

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
  <AppPanel title="Day by day" description="In the total, Patients seen counts each patient once, even if they came on several days." flush>
    <template #headerActions>
      <Button size="sm" variant="outline" @click="downloadCsv">
        <PhDownloadSimple aria-hidden="true" /> Download CSV
      </Button>
    </template>
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Day</TableHead>
          <TableHead v-for="m in METRICS" :key="m.key" :title="m.hint" class="text-right">
            {{ m.label }}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="day in rows" :key="day.date">
          <TableCell class="font-semibold whitespace-nowrap">
            {{ longDayLabel(day.date) }}
          </TableCell>
          <TableCell
            v-for="m in METRICS"
            :key="m.key"
            class="text-right tabular-nums"
            :class="day[m.key] === 0 && 'text-muted-foreground/50'"
          >
            {{ day[m.key] }}
          </TableCell>
        </TableRow>
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell class="font-bold">
            Total
          </TableCell>
          <TableCell v-for="m in METRICS" :key="m.key" class="text-right font-bold tabular-nums">
            {{ props.totals[m.key] }}
          </TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  </AppPanel>
</template>
