<script setup lang="ts">
import { PhDownloadSimple, PhWarning } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

/**
 * Which active ingredients the pharmacy handed out on the selected days: a
 * ranked list (by units, orders, patients or orders placed) with the brands
 * they came from, the average on a day it was dispensed, and what can be
 * ordered now. Ingredients nobody ordered are hidden until asked for.
 */
const props = defineProps<{
  ingredients: readonly IngredientUsage[]
  /** First and last day shown, as `YYYY-MM-DD` (for the CSV's file name). */
  from: string
  to: string
  /** The compared days' figures, when a comparison is on and loaded. */
  compared?: readonly IngredientUsage[] | null
}>()

const before = computed(() => new Map((props.compared ?? []).map(i => [i.ingredientId, i])))
/** "was 30 tablets" for the compared days, or null with no comparison. */
function unitsBefore(item: IngredientUsage) {
  if (!props.compared)
    return null
  return `was ${formatQuantity(before.value.get(item.ingredientId)?.unitsDispensed ?? 0, item.unitOfMeasurement)}`
}

const rankBy = ref<UsageRankKey>('unitsDispensed')
const showUnused = ref(false)

const ranking = computed(() => USAGE_RANKINGS.find(r => r.key === rankBy.value)!)
const ranked = computed(() => rankIngredientUsage(props.ingredients, rankBy.value))
const used = computed(() => ranked.value.filter(hasUsage))
const unusedCount = computed(() => ranked.value.length - used.value.length)
const rows = computed(() => (showUnused.value ? ranked.value : used.value))
const max = computed(() => Math.max(0, ...rows.value.map(i => i[rankBy.value])))
const totals = computed(() => usageTotals(props.ingredients))
const top = computed(() => (used.value[0] && used.value[0][rankBy.value] > 0 ? used.value[0] : null))

const summary = computed(() => {
  const t = totals.value
  if (t.ordersPlaced === 0 && t.ordersDispensed === 0)
    return 'No medication was ordered or dispensed on these days.'
  const parts = [
    `${t.ordersDispensed} ${t.ordersDispensed === 1 ? 'order' : 'orders'} dispensed across ${t.ingredientsDispensed} ${t.ingredientsDispensed === 1 ? 'ingredient' : 'ingredients'}`,
  ]
  if (top.value)
    parts.push(`Most ${ranking.value.label.toLowerCase()}: ${top.value.name}`)
  return `${parts.join('. ')}.`
})

/** The ranked number as the row shows it (units carry the ingredient's unit). */
function rankedValue(item: IngredientUsage) {
  return rankBy.value === 'unitsDispensed' ? formatQuantity(item.unitsDispensed, item.unitOfMeasurement) : String(item[rankBy.value])
}

function perDay(item: IngredientUsage) {
  const rate = unitsPerDispensingDay(item)
  if (rate === null)
    return null
  return `${formatAverage(rate)} ${quantityUnit(item.unitOfMeasurement, rate)}`.trim()
}

function stockLeft(item: IngredientUsage) {
  const days = clinicDaysOfStockLeft(item)
  if (days === null)
    return null
  return days === 0 ? 'Less than 1 clinic day left' : `About ${days} clinic ${days === 1 ? 'day' : 'days'} left`
}

function downloadCsv() {
  const blob = new Blob([medicationUsageCsv(rows.value)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `sabai-medication-${props.from}-to-${props.to}.csv`
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <AppPanel title="Medication dispensed" :description="summary" class="mb-3" flush data-medication-usage>
    <template #headerActions>
      <Button size="sm" variant="outline" :disabled="rows.length === 0" @click="downloadCsv">
        <PhDownloadSimple aria-hidden="true" /> Download CSV
      </Button>
    </template>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border p-2">
      <div role="group" aria-label="Rank by" class="flex flex-wrap items-center gap-1.5">
        <span class="text-xs font-semibold text-muted-foreground touch:text-sm">Rank by</span>
        <button
          v-for="r in USAGE_RANKINGS"
          :key="r.key"
          type="button"
          class="h-7 border px-2.5 text-xs font-semibold touch:h-11 touch:px-3 touch:text-sm"
          :class="rankBy === r.key ? 'border-chrome bg-chrome text-white' : 'border-band-border bg-card text-chrome hover:bg-accent'"
          :aria-pressed="rankBy === r.key"
          :title="r.hint"
          :data-usage-rank="r.key"
          @click="rankBy = r.key"
        >
          {{ r.label }}
        </button>
      </div>
      <label v-if="unusedCount > 0" class="flex cursor-pointer items-center gap-2 text-xs font-semibold select-none sm:ml-auto touch:min-h-11 touch:text-sm">
        <input v-model="showUnused" type="checkbox" class="size-4 accent-primary touch:size-5">
        Also show {{ unusedCount }} with no orders on these days
      </label>
    </div>

    <StateMessage v-if="rows.length === 0" :message="props.ingredients.length === 0 ? 'No active ingredients yet.' : 'No medication was ordered or dispensed on these days.'" />
    <Table v-else class="grid-table stack-table">
      <TableHeader>
        <TableRow>
          <TableHead class="w-10 text-right">
            <span aria-hidden="true">#</span><span class="sr-only">Rank</span>
          </TableHead>
          <TableHead>Active ingredient</TableHead>
          <TableHead class="w-[18%] min-w-28 max-lg:hidden">
            <span class="sr-only">{{ ranking.label }}, compared with the highest</span>
          </TableHead>
          <TableHead class="text-right">
            Units dispensed
          </TableHead>
          <TableHead class="text-right">
            Orders
          </TableHead>
          <TableHead class="text-right">
            Patients
          </TableHead>
          <TableHead class="text-right" title="Average per day, counting only the days it was dispensed">
            Per dispensing day
          </TableHead>
          <TableHead class="text-right" title="Stock in active batches that hasn't expired and isn't set aside for pending orders">
            Can be ordered now
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="(item, index) in rows" :key="item.ingredientId" :data-usage-ingredient="item.name" :class="!hasUsage(item) && 'text-muted-foreground'">
          <TableCell data-label="Rank" class="text-right tabular-nums text-muted-foreground max-md:hidden!">
            {{ index + 1 }}
          </TableCell>
          <TableCell data-stack="title" class="min-w-40 break-words whitespace-normal">
            <span class="font-semibold"><span class="font-normal text-muted-foreground md:hidden">{{ index + 1 }}. </span>{{ item.name }}</span>
            <span v-if="item.brands.length > 0" class="block text-xs font-normal text-muted-foreground">
              <template v-for="(brand, b) in item.brands" :key="brand.brandName">
                <template v-if="b > 0">
                  ·
                </template>{{ brand.brandName }}<template v-if="item.brands.length > 1">
                  ({{ brand.unitsDispensed }})
                </template>
              </template>
            </span>
          </TableCell>
          <!-- The ranked number is in its own column (in bold), so the bar is hidden from screen readers and left out below desktop width. -->
          <TableCell aria-hidden="true" class="max-lg:hidden!">
            <div class="h-2.5 min-w-10 bg-muted" :title="`${ranking.label}: ${rankedValue(item)}`">
              <div class="h-2.5 bg-chrome" :style="{ width: `${barPercent(item[rankBy], max)}%` }" />
            </div>
          </TableCell>
          <TableCell data-label="Units dispensed" class="text-right tabular-nums md:whitespace-normal">
            <div>
              <span class="whitespace-nowrap" :class="rankBy === 'unitsDispensed' && 'font-bold'">{{ formatQuantity(item.unitsDispensed, item.unitOfMeasurement) }}</span>
              <span v-if="unitsBefore(item)" class="block text-xs whitespace-nowrap text-muted-foreground" data-units-before>{{ unitsBefore(item) }}</span>
            </div>
          </TableCell>
          <TableCell data-label="Orders" class="text-right tabular-nums md:whitespace-normal">
            <div>
              <span class="whitespace-nowrap" :class="rankBy === 'ordersDispensed' && 'font-bold'">{{ item.ordersDispensed }} dispensed</span>
              <span class="block text-xs text-muted-foreground" :class="rankBy === 'ordersPlaced' && 'font-bold text-foreground'">
                <span class="whitespace-nowrap">{{ item.ordersPlaced }} placed</span><template v-if="item.ordersCancelled > 0">
                  · <span class="whitespace-nowrap">{{ item.ordersCancelled }} cancelled</span>
                </template>
              </span>
            </div>
          </TableCell>
          <TableCell data-label="Patients" class="text-right tabular-nums" :class="rankBy === 'patientsDispensedTo' && 'font-bold'">
            {{ item.patientsDispensedTo }}
          </TableCell>
          <TableCell data-label="Per dispensing day" class="text-right tabular-nums md:whitespace-normal" :class="!perDay(item) && 'max-md:hidden!'">
            <div v-if="perDay(item)">
              <span class="whitespace-nowrap">{{ perDay(item) }}</span>
              <span class="block text-xs whitespace-nowrap text-muted-foreground">over {{ item.daysDispensed }} {{ item.daysDispensed === 1 ? 'day' : 'days' }}</span>
            </div>
            <span v-else class="text-muted-foreground"><span aria-hidden="true">–</span><span class="sr-only">Not dispensed</span></span>
          </TableCell>
          <TableCell data-label="Can be ordered now" class="text-right tabular-nums md:whitespace-normal">
            <div>
              <span class="inline-flex flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5">
                <span class="font-semibold whitespace-nowrap" :class="item.isLowStock && 'text-destructive'">{{ formatQuantity(item.availableNow, item.unitOfMeasurement) }}</span>
                <span
                  v-if="item.isLowStock"
                  class="inline-flex items-center gap-1 border border-destructive/40 bg-destructive-subtle px-1.5 py-0.5 text-[0.875rem] font-semibold whitespace-nowrap text-destructive"
                >
                  <PhWarning class="size-3" weight="fill" aria-hidden="true" />
                  {{ item.availableNow <= 0 ? 'Out' : 'Low' }}
                </span>
              </span>
              <span v-if="stockLeft(item)" class="block text-xs text-muted-foreground" title="If it keeps going out at the same daily rate as on these days">{{ stockLeft(item) }}</span>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </AppPanel>
</template>
