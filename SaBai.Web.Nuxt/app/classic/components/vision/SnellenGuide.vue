<script lang="ts">
import type { LowVisionAnswers } from '~/classic/lib/utils/lowVision'
import {
  CHART_LINES,
  formatReading,
  GUIDE_START,
  guideAdvance,
  guideProgress,
  modifierLimits,
  PINHOLE_THRESHOLD,
  pinholeResult,
  type ChartDirection,
  type GuideEvent,
  type GuideResults,
  type GuideState,
} from '~/classic/lib/utils/snellenGuide'

// SVG E points right; positive CSS rotations turn it clockwise.
const DIRECTION_ROTATION: Record<ChartDirection, number> = {
  right: 0,
  down: 90,
  left: 180,
  up: 270,
}
const SIZES = [60, 46, 36, 29, 23, 21, 18, 14, 12, 11]
const CHART_ROWS = CHART_LINES.map((line, row) => ({
  ...line,
  size: SIZES[row] as number,
  turns: line.directions.map((direction) => DIRECTION_ROTATION[direction]),
}))

const LOW_VISION = {
  fingers: {
    title: 'Counting fingers',
    todo: 'Hold up fingers 1 metre away from the patient and ask how many fingers are up.',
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

const REVIEW_ROWS = [
  { eye: 'right', label: 'Right eye' },
  { eye: 'left', label: 'Left eye' },
] as const

const keysFor = (eye: 'right' | 'left') =>
  ({
    acuity: `${eye}EyeDegree`,
    pinhole: `${eye}EyePinhole`,
  }) as const

/** Only eyes that were measured are written back; a skipped eye keeps what the form had. */
function measuredValues(results: GuideResults): Partial<GuideResults> {
  const values: Partial<GuideResults> = {}
  for (const { eye } of REVIEW_ROWS) {
    const keys = keysFor(eye)
    if (!results[keys.acuity]) continue
    values[keys.acuity] = results[keys.acuity]
    values[keys.pinhole] = results[keys.pinhole]
    values.lowVision = { ...values.lowVision, [eye]: results.lowVision?.[eye] ?? null }
  }
  return values
}
</script>

<script setup lang="ts">
import { computed, ref, shallowRef, useTemplateRef } from 'vue'
import { HiArrowLeft, HiCheck } from '~/classic/icons'
import Modal from '~/classic/components/interactive/Modal.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'

/**
 * Optional step-by-step visual acuity test. Walks the tester through the
 * right eye then the left (unaided reading, low-vision checks, pinhole when
 * needed) with a tappable chart, and hands the readings back to the eyesight
 * form. Nothing is saved here: the form stays editable and is saved as usual.
 */
const props = withDefaults(
  defineProps<{
    /** What the form holds now, to show what a reading would replace. */
    current: GuideResults
    /** Measure corrected acuity with the fitted glasses, without a pinhole step. */
    afterGlasses?: boolean
    onApply: (values: Partial<GuideResults>) => void
    onClose: () => void
  }>(),
  { afterGlasses: false },
)

const state = shallowRef<GuideState>(GUIDE_START)
const history = shallowRef<GuideState[]>([])
/** Chart line picked on the current step (not recorded until confirmed). */
const pickedLine = ref<number | null>(null)
/**
 * E indices tapped for the ±i fine-tune: misses on the picked line, or
 * extras read on the next line. Mutually exclusive.
 */
const adjust = shallowRef<{
  kind: 'miss' | 'plus'
  indices: number[]
} | null>(null)
const bodyRef = useTemplateRef<HTMLDivElement>('body')
const adjustRef = useTemplateRef<HTMLDivElement>('adjustEl')

const step = computed(() => state.value.step)
const eye = computed(() => ('eye' in step.value ? step.value.eye : null))
const eyeName = computed(() => (eye.value === 'left' ? 'Left' : 'Right'))
const otherEyeName = computed(() => (eye.value === 'left' ? 'right' : 'left'))
const progress = computed(() => guideProgress(step.value))
const unaided = computed(() =>
  eye.value ? state.value.results[keysFor(eye.value).acuity] : '',
)
const pickedIndex = computed(() =>
  pickedLine.value === null
    ? -1
    : CHART_LINES.findIndex((line) => line.denominator === pickedLine.value),
)
const nextLine = computed(() =>
  pickedIndex.value >= 0 ? (CHART_LINES[pickedIndex.value + 1] ?? null) : null,
)
const modifier = computed(() =>
  adjust.value == null
    ? 0
    : adjust.value.kind === 'miss'
      ? -adjust.value.indices.length
      : adjust.value.indices.length,
)
const markedIndices = computed(() => new Set(adjust.value?.indices ?? []))

/** Shows a step from its top: the dialog keeps its scroll position otherwise. */
function show(next: GuideState) {
  state.value = next
  pickedLine.value = null
  adjust.value = null
  requestAnimationFrame(() => bodyRef.value?.scrollTo?.({ top: 0 }))
}

function send(event: GuideEvent) {
  let next = guideAdvance(state.value, event)
  if (next === state.value) return
  if (props.afterGlasses && next.step.kind === 'pinhole')
    next = guideAdvance(next, { type: 'skip' })
  history.value = [...history.value, state.value]
  show(next)
}

function back() {
  const previous = history.value.at(-1)
  if (!previous) return
  history.value = history.value.slice(0, -1)
  show(previous)
}

function restart() {
  history.value = []
  show(GUIDE_START)
}

function pick(denominator: number) {
  pickedLine.value = denominator
  adjust.value = null
  // On a phone the reading status sits below the chart.
  requestAnimationFrame(() =>
    adjustRef.value?.scrollIntoView?.({ block: 'nearest' }),
  )
}

/** Toggle an E as a miss on the picked line or an extra on the next line. */
function toggleE(denominator: number, index: number) {
  const onNext =
    nextLine.value !== null && denominator === nextLine.value.denominator

  // A tap on any other line starts a new base reading from that line.
  if (pickedLine.value !== denominator && !onNext) {
    const { minus } = modifierLimits(denominator)
    pickedLine.value = denominator
    adjust.value = minus > 0 ? { kind: 'miss', indices: [index] } : null
    requestAnimationFrame(() =>
      adjustRef.value?.scrollIntoView?.({ block: 'nearest' }),
    )
    return
  }

  if (denominator === pickedLine.value) {
    const { minus } = modifierLimits(denominator)
    if (minus === 0) return
    const previous = adjust.value
    if (previous?.kind !== 'miss') {
      adjust.value = { kind: 'miss', indices: [index] }
    } else if (previous.indices.includes(index)) {
      const indices = previous.indices.filter((i) => i !== index)
      adjust.value = indices.length > 0 ? { kind: 'miss', indices } : null
    } else if (previous.indices.length < minus) {
      adjust.value = { kind: 'miss', indices: [...previous.indices, index] }
    }
    return
  }

  // Extras the patient got on the failed next line → +i.
  const { plus } = modifierLimits(pickedLine.value!)
  if (plus === 0) return
  const previous = adjust.value
  if (previous?.kind !== 'plus') {
    adjust.value = { kind: 'plus', indices: [index] }
  } else if (previous.indices.includes(index)) {
    const indices = previous.indices.filter((i) => i !== index)
    adjust.value = indices.length > 0 ? { kind: 'plus', indices } : null
  } else if (previous.indices.length < plus) {
    adjust.value = { kind: 'plus', indices: [...previous.indices, index] }
  }
}

/** The reading the picked line and adjustment describe, e.g. "6/9-1". */
const reading = computed(() =>
  pickedLine.value === null ? '' : formatReading(pickedLine.value, modifier.value),
)
/** What the pinhole step would record ("NI" when it is no better). */
const pinholeOutcome = computed(() =>
  reading.value ? pinholeResult(unaided.value, reading.value) : '',
)

const lowVision = computed(() =>
  step.value.kind === 'fingers' ||
  step.value.kind === 'hand' ||
  step.value.kind === 'light'
    ? LOW_VISION[step.value.kind]
    : null,
)

const toApply = computed(() => measuredValues(state.value.results))
const nothingMeasured = computed(() => Object.keys(toApply.value).length === 0)

/** The chart rows with everything the template derives per row. */
const chartRows = computed(() =>
  CHART_ROWS.map((row) => {
    const picked = pickedLine.value === row.denominator
    const isNext =
      nextLine.value !== null && row.denominator === nextLine.value.denominator
    const faded =
      pickedLine.value !== null && row.denominator < pickedLine.value && !isNext
    const markKind = picked ? 'miss' : isNext ? 'plus' : null
    return {
      ...row,
      picked,
      isNext,
      faded,
      markKind,
      es: row.turns.map((turn, i) => ({
        turn,
        marked:
          markKind !== null &&
          adjust.value?.kind === markKind &&
          markedIndices.value.has(i),
        label:
          markKind === 'miss'
            ? `Missed E ${i + 1} on line 6/${row.denominator}`
            : markKind === 'plus'
              ? `Extra E ${i + 1} on next line 6/${row.denominator}`
              : `E ${i + 1} on line 6/${row.denominator}`,
      })),
    }
  }),
)

const answerText = (value: boolean | null) =>
  value === null ? 'Not recorded' : value ? 'Yes' : 'No'
/** "CF: Yes · HM: No · LP: Not recorded" for an eye that went through the low-vision checks. */
const lowVisionReview = (answers?: LowVisionAnswers | null) =>
  answers
    ? `CF: ${answerText(answers.fingers)} · HM: ${answerText(answers.hand)} · LP: ${answerText(answers.light)}`
    : ''

/** The review table: per eye, the acuity and pinhole cells. */
const reviewRows = computed(() =>
  REVIEW_ROWS.map(({ eye: side, label }) => {
    const keys = keysFor(side)
    const measured = keys.acuity in toApply.value
    const cell = (key: Exclude<keyof GuideResults, 'lowVision'>, blank: string) => {
      const value = measured ? state.value.results[key] : (props.current[key] ?? '')
      const replaces =
        measured && props.current[key] && props.current[key] !== state.value.results[key]
          ? props.current[key]
          : ''
      return { key, blank, value, replaces }
    }
    return {
      side,
      label,
      measured,
      lowVision: lowVisionReview(state.value.results.lowVision?.[side]),
      cells: [cell(keys.acuity, '–'), cell(keys.pinhole, 'Not needed')],
    }
  }),
)
</script>

<template>
  <Modal
    :title="afterGlasses ? 'Guided vision test after glasses' : 'Guided vision test'"
    :onClose="onClose"
    maxWidthClassName="max-w-2xl"
  >
    <!-- Announces each new step to screen readers. -->
    <div
      ref="body"
      aria-live="polite"
      class="flex max-h-[60dvh] min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain text-sm text-slate-700"
    >
      <p class="text-xs text-slate-500">Step {{ progress.position }} of {{ progress.total }}: {{ progress.label }}</p>
      <template v-if="step.kind === 'setup'">
        <h3 class="text-base font-bold text-slate-900">Before you start</h3>
        <p v-if="afterGlasses" class="font-semibold">The patient must wear the fitted glasses throughout this test.
          Results go into the after-glasses fields.</p>
        <ol class="flex list-decimal flex-col gap-1.5 pl-5">
          <li>Seat or stand the patient <strong>3 metres</strong> from the
            tumbling-E chart, with the chart at eye level and well lit.</li>
          <li>Have something to cover one eye (an occluder or the
            patient&apos;s own palm)<template v-if="afterGlasses">.</template><template v-else>{{ ' ' }}and a <strong>pinhole</strong>.</template>
          </li>
          <li>Teach the task on the biggest E: the patient points their
            fingers the same way the legs of the E point (up, down, left or
            right).</li>
          <li>Test the <strong>right eye first</strong>, then the left. The
            covered eye stays open and is not pressed on.</li>
        </ol>
        <p class="text-xs text-slate-500">You will be asked what the patient could read; the readings are
          written into the form in the correct notation for you to check
          before saving.</p>
      </template>
      <template v-else-if="step.kind === 'acuity' || step.kind === 'pinhole'">
        <p class="border-2 border-emerald-600 bg-emerald-50 px-3 py-3 text-center text-2xl font-extrabold uppercase tracking-wide text-slate-900" data-testid="tested-eye">Testing the {{ eyeName }} eye</p>
        <h3 class="text-base font-bold text-slate-900">{{ eyeName }} eye: {{ step.kind === 'acuity' ? 'visual acuity' : 'pinhole' }}</h3>
        <ol class="flex list-decimal flex-col gap-1 pl-5">
          <template v-if="step.kind === 'acuity'">
            <li>Cover the patient&apos;s <strong>{{ otherEyeName }}</strong>
              eye.</li>
            <li>Point to each line from the top and let the patient show
              which way every E points.</li>
            <li>Stop at the first line where they get more than half wrong.</li>
          </template>
          <template v-else>
            <li>The {{ otherEyeName }} eye stays covered. This eye read
              <strong class="font-mono">{{ unaided }}</strong>, which is
              worse than {{ PINHOLE_THRESHOLD }}, so repeat the test through
              the <strong>pinhole</strong>.</li>
            <li>The patient holds the pinhole close to the
              {{ eyeName.toLowerCase() }} eye and reads the chart again from
              the top.</li>
          </template>
        </ol>
        <p class="border-l-4 border-emerald-600 bg-slate-100 px-3 py-2">
          <span class="block text-xs font-semibold text-slate-500">Say to the patient</span>{{
            step.kind === 'acuity'
              ? '“Show me with your hand which way the legs of each E are pointing.”'
              : '“Look through the small hole and show me the E’s again.”'
          }}</p>

        <div>
          <p :id="`chart-label-${step.kind}`" class="mb-1 font-semibold">Tap the lowest line the patient read half or more of. Then tap
            any E&apos;s they missed on that line, or any they got on the
            next line.</p>
          <div
            role="group"
            :aria-labelledby="`chart-label-${step.kind}`"
            class="border border-slate-200 bg-white"
          >
            <div
              v-for="row in chartRows"
              :key="row.denominator"
              :data-line="row.denominator"
              :class="[
                'flex min-h-11 w-full cursor-pointer items-center gap-2 border-b border-slate-200 px-2 py-1 last:border-b-0 hover:bg-slate-50 sm:gap-3 sm:px-3 sm:py-1.5',
                row.picked &&
                  'bg-emerald-50 outline-2 -outline-offset-2 outline-emerald-600 hover:bg-emerald-50',
                row.isNext && adjust?.kind === 'plus' && 'bg-slate-100',
              ]"
              @click="pick(row.denominator)"
            >
              <button
                type="button"
                :aria-pressed="row.picked"
                :aria-label="`Line 6/${row.denominator}`"
                :class="[
                  'flex min-h-11 w-14 shrink-0 cursor-pointer items-center justify-center rounded-md font-mono text-sm font-bold text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600',
                  row.picked && 'bg-emerald-100',
                ]"
                @click.stop="pick(row.denominator)"
              >6/{{ row.denominator }}</button>
              <span
                :class="[
                  'flex min-w-0 flex-1 flex-wrap items-center justify-center text-black transition-opacity motion-reduce:transition-none',
                  row.faded && 'opacity-25',
                ]"
                :style="{ gap: `${Math.max(4, row.size * 0.35)}px` }"
              >
                <button
                  v-for="(e, i) in row.es"
                  :key="`${row.denominator}-${i}-${e.turn}`"
                  type="button"
                  :aria-pressed="e.marked"
                  :aria-label="e.label"
                  :disabled="row.faded"
                  :class="[
                    'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md p-1 text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-default',
                    row.faded ? 'cursor-default' : 'cursor-pointer hover:bg-slate-100',
                    e.marked &&
                      row.markKind === 'miss' &&
                      'bg-red-100 text-red-700 outline-2 -outline-offset-2 outline-red-600',
                    e.marked &&
                      row.markKind === 'plus' &&
                      'bg-emerald-100 text-emerald-700 outline-2 -outline-offset-2 outline-emerald-600',
                  ]"
                  @click.stop="toggleE(row.denominator, i)"
                >
                  <svg
                    viewBox="0 0 5 5"
                    :width="row.size"
                    :height="row.size"
                    class="shrink-0"
                    :style="{ transform: `rotate(${e.turn}deg)` }"
                  >
                    <path d="M0 0H5V1H1V2H5V3H1V4H5V5H0Z" fill="currentColor" />
                  </svg>
                </button>
              </span>
              <HiCheck
                aria-hidden="true"
                :class="[
                  'size-4 shrink-0 text-emerald-600',
                  (pickedLine === null || row.faded || row.isNext) && 'invisible',
                ]"
              />
            </div>
          </div>
          <p class="mt-1 text-xs text-slate-500">Go by the line labels: the number of E&apos;s on each line of
            your printed chart may differ from this picture.</p>
        </div>

        <div v-if="pickedLine !== null" ref="adjustEl">
          <p role="status">
            <template v-if="step.kind === 'pinhole' && pinholeOutcome === 'NI'">
              <span class="font-mono font-bold">{{ reading }}</span> is
              no better than
              <span class="font-mono font-bold">{{ unaided }}</span>
              without the pinhole, so this is recorded as
              <span class="font-mono font-bold">NI</span> (no
              improvement).</template>
            <template v-else>Will record
              <span class="font-mono text-base font-bold text-slate-900">{{ reading }}</span><span v-if="adjust?.kind === 'miss'" class="text-slate-500">{{ ' ' }}({{ adjust.indices.length }} missed on this line)</span><span v-else-if="adjust?.kind === 'plus'" class="text-slate-500">{{ ' ' }}({{ adjust.indices.length }} on the next line)</span><span v-else class="text-slate-500">{{ ' ' }}(whole line)</span>
            </template>
          </p>
        </div>
      </template>
      <template v-else-if="lowVision">
        <p class="border-2 border-emerald-600 bg-emerald-50 px-3 py-3 text-center text-2xl font-extrabold uppercase tracking-wide text-slate-900" data-testid="tested-eye">Testing the {{ eyeName }} eye</p>
        <h3 class="text-base font-bold text-slate-900">{{ eyeName }} eye: {{ lowVision.title }}</h3>
        <p>The patient could not read the top line. Keep the {{ otherEyeName }}
          eye covered.</p>
        <p>{{ lowVision.todo }}</p>
        <p class="border-l-4 border-emerald-600 bg-slate-100 px-3 py-2">
          <span class="block text-xs font-semibold text-slate-500">Say to the patient</span>“{{ lowVision.say }}”</p>
        <p class="font-semibold">{{ lowVision.question }}</p>
        <div class="flex flex-wrap gap-2 max-sm:*:flex-1">
          <Button
            :title="lowVision.yes"
            colour="emerald"
            size="large"
            :onClick="() => send({ type: 'answer', yes: true })"
          />
          <Button
            :title="lowVision.no"
            variant="outline"
            size="large"
            :onClick="() => send({ type: 'answer', yes: false })"
          />
        </div>
      </template>
      <template v-else>
        <h3 class="text-base font-bold text-slate-900">Check the readings</h3>
        <table class="w-full border border-slate-200 text-left">
          <thead class="bg-slate-100 text-xs text-slate-500">
            <tr>
              <th scope="col" class="px-3 py-1.5 font-semibold">Eye</th>
              <th scope="col" class="px-3 py-1.5 font-semibold">Visual acuity</th>
              <th scope="col" class="px-3 py-1.5 font-semibold">Pinhole</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in reviewRows"
              :key="row.side"
              class="border-t border-slate-200 align-top"
            >
              <th scope="row" class="px-3 py-2 font-semibold">{{ row.label }}<span
                  v-if="row.lowVision"
                  class="block text-xs font-normal"
                >{{ row.lowVision }}</span><span
                  v-if="!row.measured"
                  class="block text-xs font-normal text-slate-500"
                >Skipped, form left as it is</span>
              </th>
              <td v-for="cell in row.cells" :key="cell.key" class="px-3 py-2">
                <span v-if="cell.value" class="font-mono text-base font-bold">{{ cell.value }}</span>
                <span v-else class="text-slate-500">{{ row.measured ? cell.blank : 'Not recorded' }}</span>
                <span v-if="cell.replaces" class="block text-xs text-warning">Replaces
                  <span class="font-mono">{{ cell.replaces }}</span> in the
                  form</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="text-xs text-slate-500">Filling the form does not save it. You can still edit every field,
          then press Save Records.</p>
      </template>
    </div>

    <div
      class="mt-4 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4"
    >
      <Button
        v-if="history.length > 0"
        title="Back"
        variant="outline"
        className="sm:mr-auto"
        :onClick="back"
      >
        <template #icon><HiArrowLeft aria-hidden="true" class="h-4 w-4" /></template>
      </Button>
      <Button
        v-if="step.kind === 'setup'"
        title="Start with the right eye"
        colour="emerald"
        :onClick="() => send({ type: 'start' })"
      />
      <!--
        One block for the three steps: React keeps the buttons of these steps
        by position (the first stays the first, …), so keyboard focus stays on
        a button when the step changes.
      -->
      <template
        v-else-if="step.kind === 'acuity' || step.kind === 'pinhole' || step.kind === 'review'"
      >
        <Button
          :title="
            step.kind === 'acuity'
              ? 'Skip this eye'
              : step.kind === 'pinhole'
                ? 'Skip pinhole'
                : 'Start over'
          "
          variant="outline"
          :onClick="step.kind === 'review' ? restart : () => send({ type: 'skip' })"
        />
        <Button
          :title="
            step.kind === 'acuity'
              ? 'Cannot read the top line'
              : step.kind === 'pinhole'
                ? 'No improvement (NI)'
                : 'Fill in the form'
          "
          :colour="step.kind === 'review' ? 'emerald' : 'white'"
          :variant="step.kind === 'review' ? 'filled' : 'outline'"
          :disabled="step.kind === 'review' ? nothingMeasured : false"
          :onClick="
            step.kind === 'review'
              ? () => onApply(toApply)
              : () => send({ type: step.kind === 'acuity' ? 'cannotRead' : 'noImprovement' })
          "
        >
          <template v-if="step.kind === 'review'" #icon>
            <HiCheck aria-hidden="true" class="h-4 w-4" />
          </template>
        </Button>
        <Button
          v-if="step.kind !== 'review'"
          :title="
            reading
              ? `Record ${step.kind === 'acuity' ? reading : pinholeOutcome}`
              : 'Pick a line'
          "
          colour="emerald"
          :disabled="!reading"
          :onClick="() => send({ type: 'read', value: reading })"
        />
      </template>
    </div>
  </Modal>
</template>
