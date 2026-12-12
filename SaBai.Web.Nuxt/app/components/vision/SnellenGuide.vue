<script setup lang="ts">
import { PhArrowLeft, PhArrowRight, PhCheck } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'

/**
 * Optional step-by-step visual acuity test. Walks the tester through the right
 * eye then the left (unaided reading, low-vision checks, pinhole when needed),
 * with a tappable chart, and hands the readings back to the eyesight form.
 * Nothing is saved here — the form stays editable and is saved as usual.
 */
const props = defineProps<{
  /** What the form holds now, to show what a reading would replace. */
  current: GuideResults
  /** Measure corrected acuity with the fitted glasses, without a pinhole step. */
  afterGlasses?: boolean
}>()
const emit = defineEmits<{ apply: [values: Partial<GuideResults>], close: [] }>()

const state = ref<GuideState>(GUIDE_START)
const history = ref<GuideState[]>([])
/** Chart line picked on the current step (not recorded until confirmed). */
const pickedLine = ref<number | null>(null)
/**
 * E's tapped for the ±i fine-tune: misses on the picked line, or extras read on
 * the next line. The two never mix.
 */
const adjust = ref<{ kind: 'miss' | 'plus', indices: number[] } | null>(null)

const step = computed(() => state.value.step)
const eye = computed(() => ('eye' in step.value ? step.value.eye : null))
const eyeName = computed(() => (eye.value === 'left' ? 'Left' : 'Right'))
const otherEyeName = computed(() => (eye.value === 'left' ? 'right' : 'left'))
const progress = computed(() => guideProgress(step.value))
const unaided = computed(() => (eye.value ? state.value.results[`${eye.value}EyeDegree`] : ''))

const bodyEl = ref<HTMLElement>()
const adjustEl = ref<HTMLElement>()

const nextLine = computed(() => {
  const index = CHART_LINES.findIndex(line => line.denominator === pickedLine.value)
  return index >= 0 ? CHART_LINES[index + 1] ?? null : null
})
const modifier = computed(() => {
  if (!adjust.value)
    return 0
  return adjust.value.kind === 'miss' ? -adjust.value.indices.length : adjust.value.indices.length
})
const markedIndices = computed(() => new Set(adjust.value?.indices ?? []))

/** Shows a step from its top: the dialog body keeps its scroll position otherwise. */
function show(next: GuideState) {
  state.value = next
  pickedLine.value = null
  adjust.value = null
  nextTick(() => bodyEl.value?.parentElement?.scrollTo({ top: 0 }))
}

function send(event: GuideEvent) {
  const previous = state.value
  let next = guideAdvance(previous, event)
  if (next === previous)
    return
  if (props.afterGlasses && next.step.kind === 'pinhole')
    next = guideAdvance(next, { type: 'skip' })
  history.value.push(previous)
  show(next)
}

function back() {
  const previous = history.value.pop()
  if (previous)
    show(previous)
}

function restart() {
  history.value = []
  show(GUIDE_START)
}

function scrollToReading() {
  // On a phone the reading sits below the chart.
  nextTick(() => adjustEl.value?.scrollIntoView({ block: 'nearest' }))
}

function pick(denominator: number) {
  pickedLine.value = denominator
  adjust.value = null
  scrollToReading()
}

/** Adds or removes `index`, up to `limit` marks; the set empties back to no adjustment. */
function toggleMark(kind: 'miss' | 'plus', index: number, limit: number) {
  const previous = adjust.value
  if (previous?.kind !== kind) {
    adjust.value = { kind, indices: [index] }
    return
  }
  if (previous.indices.includes(index)) {
    const indices = previous.indices.filter(i => i !== index)
    adjust.value = indices.length > 0 ? { kind, indices } : null
    return
  }
  if (previous.indices.length < limit)
    adjust.value = { kind, indices: [...previous.indices, index] }
}

/** Marks an E as a miss on the picked line or an extra read on the next line. */
function toggleE(denominator: number, index: number) {
  const onNext = nextLine.value !== null && denominator === nextLine.value.denominator
  // A tap on any other line starts a new base reading from that line.
  if (pickedLine.value !== denominator && !onNext) {
    const { minus } = modifierLimits(denominator)
    pickedLine.value = denominator
    adjust.value = minus > 0 ? { kind: 'miss', indices: [index] } : null
    scrollToReading()
    return
  }
  if (denominator === pickedLine.value) {
    const { minus } = modifierLimits(denominator)
    if (minus > 0)
      toggleMark('miss', index, minus)
    return
  }
  const { plus } = modifierLimits(pickedLine.value!)
  if (plus > 0)
    toggleMark('plus', index, plus)
}

/** The reading the picked line and adjustment describe, e.g. "6/9-1" or "6/9+1". */
const reading = computed(() =>
  pickedLine.value === null ? '' : formatReading(pickedLine.value, modifier.value))

const isNext = (denominator: number) => nextLine.value !== null && denominator === nextLine.value.denominator
/** Lines above the picked one are dimmed and not tappable, except the next line. */
const isFaded = (denominator: number) =>
  pickedLine.value !== null && denominator < pickedLine.value && !isNext(denominator)
const isMarked = (denominator: number, index: number) => {
  const kind = denominator === pickedLine.value ? 'miss' : isNext(denominator) ? 'plus' : null
  return kind !== null && adjust.value?.kind === kind && markedIndices.value.has(index)
}
function eLabel(denominator: number, index: number) {
  if (denominator === pickedLine.value)
    return `Missed E ${index + 1} on line 6/${denominator}`
  if (isNext(denominator))
    return `Extra E ${index + 1} on next line 6/${denominator}`
  return `E ${index + 1} on line 6/${denominator}`
}

/** What the pinhole step would record for the picked reading ("NI" when it is no better). */
const pinholeOutcome = computed(() => (reading.value ? pinholeResult(unaided.value, reading.value) : ''))

// The E is drawn pointing right; positive CSS rotations turn it clockwise.
const DIRECTION_ROTATION: Record<ChartDirection, number> = { right: 0, down: 90, left: 180, up: 270 }
const SIZES = [60, 46, 36, 29, 23, 21, 18, 14, 12, 11]
const chartRows = CHART_LINES.map((line, row) => ({
  ...line,
  size: SIZES[row]!,
  turns: line.directions.map(direction => DIRECTION_ROTATION[direction]),
}))

const LOW_VISION = {
  fingers: {
    title: 'Counting fingers',
    todo: 'Hold up some fingers 1 metre from the patient and ask how many there are.',
    say: 'How many fingers am I holding up?',
    question: 'Did the patient count the fingers correctly?',
    yes: 'Yes, check hand movement',
    no: 'No, check hand movement',
  },
  hand: {
    title: 'Hand movement',
    todo: 'Move your hand in front of the eye being tested and ask whether the patient can see movement.',
    say: 'Is my hand moving or still?',
    question: 'Can the patient tell when the hand is moving?',
    yes: 'Yes, check light perception',
    no: 'No, check light perception',
  },
  light: {
    title: 'Light perception',
    todo: 'Use a pen torch to shine light into the eye being tested. Keep the other eye covered.',
    say: 'Tell me when the light is on.',
    question: 'Can the patient tell when the light is on?',
    yes: 'Yes, light perceived',
    no: 'No, light not perceived',
  },
} as const

const lowVision = computed(() =>
  step.value.kind === 'fingers' || step.value.kind === 'hand' || step.value.kind === 'light'
    ? LOW_VISION[step.value.kind]
    : null)

const REVIEW_ROWS = [
  { eye: 'right', label: 'Right eye' },
  { eye: 'left', label: 'Left eye' },
] as const

/** Only eyes that were measured are written back; a skipped eye keeps what the form had. */
const toApply = computed(() => {
  const values: Partial<GuideResults> = {}
  for (const { eye: side } of REVIEW_ROWS) {
    const acuity = state.value.results[`${side}EyeDegree`]
    if (!acuity)
      continue
    values[`${side}EyeDegree`] = acuity
    values[`${side}EyePinhole`] = state.value.results[`${side}EyePinhole`]
    values.lowVision = { ...values.lowVision, [side]: state.value.results.lowVision?.[side] ?? null }
  }
  return values
})

const answerText = (value: boolean | null) => (value === null ? 'Not recorded' : value ? 'Yes' : 'No')
/** "CF: Yes · HM: No · LP: Not recorded" for an eye that went through the low-vision checks. */
const lowVisionReview = (answers?: LowVisionAnswers | null) =>
  answers ? LOW_VISION_CHECKS.map(({ key, short }) => `${short}: ${answerText(answers[key])}`).join(' · ') : ''

const review = computed(() => REVIEW_ROWS.map(({ eye: side, label }) => {
  const measured = `${side}EyeDegree` in toApply.value
  const cell = (key: Exclude<keyof GuideResults, 'lowVision'>, blank: string) => ({
    value: measured ? state.value.results[key] : props.current[key],
    blank: measured ? blank : 'Not recorded',
    replaces: measured && props.current[key] && props.current[key] !== state.value.results[key] ? props.current[key] : '',
  })
  return {
    label,
    measured,
    lowVision: measured ? lowVisionReview(state.value.results.lowVision?.[side]) : '',
    acuity: cell(`${side}EyeDegree`, '—'),
    pinhole: cell(`${side}EyePinhole`, 'Not needed'),
  }
}))

const nothingMeasured = computed(() => Object.keys(toApply.value).length === 0)
</script>

<template>
  <AppDialog
    :title="afterGlasses ? 'Guided vision test after glasses' : 'Guided vision test'"
    :description="`Step ${progress.position} of ${progress.total} · ${progress.label}`"
    size="lg"
    @close="emit('close')"
  >
    <!-- Announces each new step to screen readers. -->
    <div ref="bodyEl" aria-live="polite" class="flex flex-col gap-3">
      <!-- 1. Set up -->
      <template v-if="step.kind === 'setup'">
        <h3 class="text-sm font-bold text-foreground">
          Before you start
        </h3>
        <p v-if="afterGlasses" class="font-semibold">
          The patient must wear the fitted glasses throughout this test. Results go into the after-glasses fields.
        </p>
        <ol class="flex list-decimal flex-col gap-1.5 pl-5">
          <li>Seat or stand the patient <strong>3 metres</strong> from the tumbling-E chart, with the chart at eye level and well lit.</li>
          <li>Have something to cover one eye (an occluder or the patient's own palm)<template v-if="!afterGlasses"> and a <strong>pinhole</strong></template>.</li>
          <li>Teach the task on the biggest E: the patient points their fingers the same way the legs of the E point (up, down, left or right).</li>
          <li>Test the <strong>right eye first</strong>, then the left. Keep the covered eye open and don't press on it.</li>
        </ol>
        <p class="text-xs text-muted-foreground touch:text-sm">
          You tap what the patient read, and the app writes it into the form in the right notation. Check it before you save.
        </p>
      </template>

      <!-- 2. Chart reading: unaided, or through the pinhole -->
      <template v-else-if="step.kind === 'acuity' || step.kind === 'pinhole'">
        <p class="border-2 border-primary bg-primary/10 px-3 py-3 text-center text-2xl font-extrabold uppercase tracking-wide text-foreground" data-testid="tested-eye">
          Testing the {{ eyeName }} eye
        </p>
        <h3 class="text-sm font-bold text-foreground">
          {{ eyeName }} eye · {{ step.kind === 'acuity' ? 'visual acuity' : 'pinhole' }}
        </h3>
        <ol class="flex list-decimal flex-col gap-1 pl-5">
          <template v-if="step.kind === 'acuity'">
            <li>Cover the patient's <strong>{{ otherEyeName }}</strong> eye.</li>
            <li>Point to each line from the top and let the patient show which way every E points.</li>
            <li>Stop at the first line where they get more than half wrong.</li>
          </template>
          <template v-else>
            <li>
              The {{ otherEyeName }} eye stays covered. This eye read <strong class="font-mono">{{ unaided }}</strong>,
              which is worse than {{ PINHOLE_THRESHOLD }}, so repeat the test through the <strong>pinhole</strong>.
            </li>
            <li>The patient holds the pinhole close to the {{ eyeName.toLowerCase() }} eye and reads the chart again from the top.</li>
          </template>
        </ol>
        <p class="border-l-4 border-primary bg-stripe px-3 py-2">
          <span class="block text-xs font-semibold text-muted-foreground touch:text-sm">Say to the patient</span>
          {{ step.kind === 'acuity'
            ? '"Show me with your hand which way the legs of each E are pointing."'
            : '"Look through the small hole and show me the E\'s again."' }}
        </p>

        <div>
          <p :id="`chart-label-${step.kind}`" class="mb-1 font-semibold">
            Tap the lowest line the patient read half or more of. Then tap any E's they missed on that line, or any they got on the next line.
          </p>
          <div role="group" :aria-labelledby="`chart-label-${step.kind}`" class="border border-border bg-white">
            <div
              v-for="row in chartRows"
              :key="row.denominator"
              :data-line="row.denominator"
              class="flex min-h-11 w-full cursor-pointer items-center gap-2 border-b border-border px-2 py-1 last:border-b-0 hover:bg-accent/40 sm:gap-3 sm:px-3 sm:py-1.5"
              :class="[
                pickedLine === row.denominator && 'bg-primary/10 outline-2 -outline-offset-2 outline-primary hover:bg-primary/10',
                isNext(row.denominator) && adjust?.kind === 'plus' && 'bg-accent/60',
              ]"
              @click="pick(row.denominator)"
            >
              <button
                type="button"
                :aria-pressed="pickedLine === row.denominator"
                :aria-label="`Line 6/${row.denominator}`"
                class="flex min-h-11 w-14 shrink-0 cursor-pointer items-center justify-center font-mono text-sm font-bold text-chrome hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                :class="pickedLine === row.denominator && 'bg-primary/15'"
                @click.stop="pick(row.denominator)"
              >
                6/{{ row.denominator }}
              </button>
              <span
                class="flex min-w-0 flex-1 flex-wrap items-center justify-center text-black transition-opacity motion-reduce:transition-none"
                :class="isFaded(row.denominator) && 'opacity-25'"
                :style="{ gap: `${Math.max(4, row.size * 0.35)}px` }"
              >
                <button
                  v-for="(turn, i) in row.turns"
                  :key="`${row.denominator}-${i}-${turn}`"
                  type="button"
                  :aria-pressed="isMarked(row.denominator, i)"
                  :aria-label="eLabel(row.denominator, i)"
                  :disabled="isFaded(row.denominator)"
                  class="inline-flex min-h-11 min-w-11 items-center justify-center p-1 text-black focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default"
                  :class="[
                    isFaded(row.denominator) ? 'cursor-default' : 'cursor-pointer hover:bg-accent',
                    isMarked(row.denominator, i) && adjust?.kind === 'miss' && 'bg-destructive/15 text-destructive outline-2 -outline-offset-2 outline-destructive',
                    isMarked(row.denominator, i) && adjust?.kind === 'plus' && 'bg-primary/20 text-primary outline-2 -outline-offset-2 outline-primary',
                  ]"
                  @click.stop="toggleE(row.denominator, i)"
                >
                  <svg
                    viewBox="0 0 5 5"
                    :width="row.size"
                    :height="row.size"
                    class="shrink-0"
                    :style="{ transform: `rotate(${turn}deg)` }"
                    aria-hidden="true"
                  >
                    <path d="M0 0H5V1H1V2H5V3H1V4H5V5H0Z" fill="currentColor" />
                  </svg>
                </button>
              </span>
              <PhCheck
                weight="bold"
                class="size-4 shrink-0 text-primary"
                :class="pickedLine === null || isFaded(row.denominator) || isNext(row.denominator) ? 'invisible' : ''"
                aria-hidden="true"
              />
            </div>
          </div>
          <p class="mt-1 text-xs text-muted-foreground touch:text-sm">
            Go by the line labels. Your printed chart may have a different number of E's on each line.
          </p>
        </div>

        <div v-if="pickedLine !== null" ref="adjustEl">
          <p role="status">
            <template v-if="step.kind === 'pinhole' && pinholeOutcome === 'NI'">
              <span class="font-mono font-bold">{{ reading }}</span> is no better than
              <span class="font-mono font-bold">{{ unaided }}</span> without the pinhole, so this is recorded as
              <span class="font-mono font-bold">NI</span> (no improvement).
            </template>
            <template v-else>
              Will record <span class="font-mono text-base font-bold text-chrome">{{ reading }}</span>
              <span class="text-muted-foreground">
                {{ adjust?.kind === 'miss' ? `(${adjust.indices.length} missed on this line)`
                  : adjust?.kind === 'plus' ? `(${adjust.indices.length} on the next line)` : '(whole line)' }}
              </span>
            </template>
          </p>
        </div>
      </template>

      <!-- 3. Low vision: counting fingers → hand movement → light perception -->
      <template v-else-if="lowVision">
        <p class="border-2 border-primary bg-primary/10 px-3 py-3 text-center text-2xl font-extrabold uppercase tracking-wide text-foreground" data-testid="tested-eye">
          Testing the {{ eyeName }} eye
        </p>
        <h3 class="text-sm font-bold text-foreground">
          {{ eyeName }} eye · {{ lowVision.title }}
        </h3>
        <p v-if="needsLowVisionChecks(unaided)">
          A reading of <strong class="font-mono">{{ unaided }}</strong> needs all three checks: counting fingers, hand movement and light perception. Keep the {{ otherEyeName }} eye covered.
        </p>
        <p v-else>
          The patient couldn't read the top line. Go through all three checks, one by one. Keep the {{ otherEyeName }} eye covered.
        </p>
        <p>{{ lowVision.todo }}</p>
        <p class="border-l-4 border-primary bg-stripe px-3 py-2">
          <span class="block text-xs font-semibold text-muted-foreground touch:text-sm">Say to the patient</span>
          "{{ lowVision.say }}"
        </p>
        <p class="font-semibold">
          {{ lowVision.question }}
        </p>
        <div class="flex flex-wrap gap-2">
          <Button size="lg" @click="send({ type: 'answer', yes: true })">
            {{ lowVision.yes }}
          </Button>
          <Button size="lg" variant="outline" @click="send({ type: 'answer', yes: false })">
            {{ lowVision.no }}
          </Button>
        </div>
      </template>

      <!-- 4. Review -->
      <template v-else>
        <h3 class="text-sm font-bold text-foreground">
          Check the readings
        </h3>
        <table class="w-full border border-border text-left">
          <thead class="bg-stripe text-xs text-muted-foreground touch:text-sm">
            <tr>
              <th scope="col" class="px-3 py-1.5 font-semibold">
                Eye
              </th>
              <th scope="col" class="px-3 py-1.5 font-semibold">
                {{ afterGlasses ? 'Visual acuity after glasses' : 'Visual acuity' }}
              </th>
              <th v-if="!afterGlasses" scope="col" class="px-3 py-1.5 font-semibold">
                Pinhole
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in review" :key="row.label" class="border-t border-border align-top">
              <th scope="row" class="px-3 py-2 font-semibold">
                {{ row.label }}
                <span v-if="row.lowVision" class="block text-xs font-normal" data-testid="low-vision-review">{{ row.lowVision }}</span>
                <span v-if="!row.measured" class="block text-xs font-normal text-muted-foreground touch:text-sm">Skipped. Form not changed.</span>
              </th>
              <td v-for="(cell, i) in (afterGlasses ? [row.acuity] : [row.acuity, row.pinhole])" :key="i" class="px-3 py-2">
                <span v-if="cell.value" class="font-mono text-base font-bold">{{ cell.value }}</span>
                <span v-else class="text-muted-foreground">{{ cell.blank }}</span>
                <span v-if="cell.replaces" class="block text-xs text-warning touch:text-sm">
                  Replaces <span class="font-mono">{{ cell.replaces }}</span> in the form
                </span>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="text-xs text-muted-foreground touch:text-sm">
          This fills in the form but doesn't save it. You can still edit every field, then press Save vision record.
        </p>
      </template>
    </div>

    <template #footer>
      <Button v-if="history.length" variant="outline" class="mr-auto" @click="back">
        <PhArrowLeft aria-hidden="true" /> Back
      </Button>
      <template v-if="step.kind === 'setup'">
        <Button @click="send({ type: 'start' })">
          Start with the right eye <PhArrowRight aria-hidden="true" />
        </Button>
      </template>
      <template v-else-if="step.kind === 'acuity'">
        <Button variant="outline" @click="send({ type: 'skip' })">
          Skip this eye
        </Button>
        <Button variant="outline" @click="send({ type: 'cannotRead' })">
          Can't read the top line
        </Button>
        <Button :disabled="!reading" @click="send({ type: 'read', value: reading })">
          {{ reading ? `Record ${reading}` : 'Pick a line' }} <PhArrowRight aria-hidden="true" />
        </Button>
      </template>
      <template v-else-if="step.kind === 'pinhole'">
        <Button variant="outline" @click="send({ type: 'skip' })">
          Skip pinhole
        </Button>
        <Button variant="outline" @click="send({ type: 'noImprovement' })">
          No improvement (NI)
        </Button>
        <Button :disabled="!reading" @click="send({ type: 'read', value: reading })">
          {{ reading ? `Record ${pinholeOutcome}` : 'Pick a line' }} <PhArrowRight aria-hidden="true" />
        </Button>
      </template>
      <template v-else-if="step.kind === 'review'">
        <Button variant="outline" @click="restart">
          Start over
        </Button>
        <Button variant="success" :disabled="nothingMeasured" @click="emit('apply', toApply)">
          <PhCheck aria-hidden="true" /> Fill in the form
        </Button>
      </template>
    </template>
  </AppDialog>
</template>
