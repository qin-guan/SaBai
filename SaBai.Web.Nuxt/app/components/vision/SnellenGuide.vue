<script setup lang="ts">
import { PhArrowLeft, PhArrowRight, PhCheck } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'

/**
 * Optional step-by-step visual acuity test. Walks the tester through the right
 * eye then the left (unaided reading, low-vision checks, pinhole when needed),
 * with a tappable chart, and hands the readings back to the eyesight form.
 * Nothing is saved here — the form stays editable and is saved as usual.
 */
const props = defineProps<{ current: GuideResults }>()
const emit = defineEmits<{ apply: [values: Partial<GuideResults>], close: [] }>()

const state = ref<GuideState>(GUIDE_START)
const history = ref<GuideState[]>([])
/** Chart line picked on the current step (not recorded until confirmed). */
const pickedLine = ref<number | null>(null)
const modifier = ref('0')

const step = computed(() => state.value.step)
const eye = computed(() => ('eye' in step.value ? step.value.eye : null))
const eyeName = computed(() => (eye.value === 'left' ? 'Left' : 'Right'))
const otherEyeName = computed(() => (eye.value === 'left' ? 'right' : 'left'))
const progress = computed(() => guideProgress(step.value))
const unaided = computed(() => (eye.value ? state.value.results[`${eye.value}EyeDegree`] : ''))

const bodyEl = ref<HTMLElement>()
const adjustEl = ref<HTMLElement>()

/** Shows a step from its top: the dialog body keeps its scroll position otherwise. */
function show(next: GuideState) {
  state.value = next
  pickedLine.value = null
  modifier.value = '0'
  nextTick(() => bodyEl.value?.parentElement?.scrollTo({ top: 0 }))
}

function send(event: GuideEvent) {
  const next = guideAdvance(state.value, event)
  if (next === state.value)
    return
  history.value.push(state.value)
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

function pick(denominator: number) {
  pickedLine.value = denominator
  modifier.value = '0'
  // On a phone the fine-tune row and the reading sit below the chart.
  nextTick(() => adjustEl.value?.scrollIntoView({ block: 'nearest' }))
}

const modifierOptions = computed(() => {
  if (pickedLine.value === null)
    return []
  const { minus, plus } = modifierLimits(pickedLine.value)
  const options = [{ value: '0', label: 'Whole line read' }]
  for (let n = 1; n <= minus; n++)
    options.unshift({ value: `${-n}`, label: `Missed ${n}` })
  for (let n = 1; n <= plus; n++)
    options.push({ value: `${n}`, label: `+${n} on next line` })
  return options
})

/** The reading the picked line and adjustment describe, e.g. "6/9-1". */
const reading = computed(() =>
  pickedLine.value === null ? '' : formatReading(pickedLine.value, Number(modifier.value || 0)))

/** What the pinhole step would record for the picked reading ("NI" when it is no better). */
const pinholeOutcome = computed(() => (reading.value ? pinholeResult(unaided.value, reading.value) : ''))

// Each E is drawn pointing right; the chart turns it. Directions are fixed per
// position so the picture does not reshuffle while the tester is using it.
const SIZES = [60, 46, 36, 29, 23, 18, 14, 11]
const chartRows = CHART_LINES.map((line, row) => ({
  ...line,
  size: SIZES[row]!,
  turns: Array.from({ length: line.letters }, (_, i) => ((row * 7 + i * 3 + ((row + i) % 2)) % 4) * 90),
}))

const LOW_VISION = {
  fingers: {
    title: 'Counting fingers',
    todo: 'Stand about 1 metre in front of the patient and hold up 1 to 4 fingers. Try three times with a different number each time.',
    say: 'How many fingers am I holding up?',
    question: 'Did the patient count the fingers correctly?',
    yes: 'Yes — record CF',
    no: 'No',
  },
  hand: {
    title: 'Hand movement',
    todo: 'Wave your hand slowly about 30 cm in front of the eye, then hold it still. Repeat a few times.',
    say: 'Is my hand moving or still?',
    question: 'Can the patient tell when the hand is moving?',
    yes: 'Yes — record HM',
    no: 'No',
  },
  light: {
    title: 'Light perception',
    todo: 'Shine a torch into the eye from close by, switching it on and off. Make sure the other eye is fully covered.',
    say: 'Tell me when the light is on.',
    question: 'Can the patient tell when the light is on?',
    yes: 'Yes — record LP',
    no: 'No — record NLP',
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
  }
  return values
})

const review = computed(() => REVIEW_ROWS.map(({ eye: side, label }) => {
  const measured = `${side}EyeDegree` in toApply.value
  const cell = (key: keyof GuideResults, blank: string) => ({
    value: measured ? state.value.results[key] : props.current[key],
    blank: measured ? blank : 'Not recorded',
    replaces: measured && props.current[key] && props.current[key] !== state.value.results[key] ? props.current[key] : '',
  })
  return {
    label,
    measured,
    acuity: cell(`${side}EyeDegree`, '—'),
    pinhole: cell(`${side}EyePinhole`, 'Not needed'),
  }
}))

const nothingMeasured = computed(() => Object.keys(toApply.value).length === 0)
</script>

<template>
  <AppDialog
    title="Guided vision test"
    :description="`Step ${progress.position} of ${progress.total} · ${progress.label}`"
    size="lg"
    @close="emit('close')"
  >
    <!-- Announces each new step to screen readers. -->
    <div ref="bodyEl" aria-live="polite" class="flex flex-col gap-3">
      <!-- 1. Set up -->
      <template v-if="step.kind === 'setup'">
        <h3 class="text-base font-bold text-chrome">
          Before you start
        </h3>
        <ol class="flex list-decimal flex-col gap-1.5 pl-5">
          <li>Seat or stand the patient <strong>6 metres</strong> from the tumbling-E chart, with the chart at eye level and well lit.</li>
          <li>Have something to cover one eye (an occluder or the patient's own palm) and a <strong>pinhole</strong>.</li>
          <li>Teach the task on the biggest E: the patient points their fingers the same way the legs of the E point (up, down, left or right).</li>
          <li>Test the <strong>right eye first</strong>, then the left. The covered eye stays open and is not pressed on.</li>
        </ol>
        <p class="text-xs text-muted-foreground touch:text-sm">
          You will be asked what the patient could read; the readings are written into the form in the correct notation for you to check before saving.
        </p>
      </template>

      <!-- 2. Chart reading: unaided, or through the pinhole -->
      <template v-else-if="step.kind === 'acuity' || step.kind === 'pinhole'">
        <h3 class="text-base font-bold text-chrome">
          {{ eyeName }} eye · {{ step.kind === 'acuity' ? 'visual acuity' : 'pinhole' }}
        </h3>
        <ol class="flex list-decimal flex-col gap-1 pl-5">
          <template v-if="step.kind === 'acuity'">
            <li>Cover the patient's <strong>{{ otherEyeName }}</strong> eye.</li>
            <li>Point to each line from the top and let the patient show which way every E points.</li>
            <li>Stop at the first line where they get half or more wrong.</li>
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
            Tap the lowest line the patient read more than half of
          </p>
          <div role="group" :aria-labelledby="`chart-label-${step.kind}`" class="border border-border bg-white">
            <button
              v-for="row in chartRows"
              :key="row.denominator"
              type="button"
              :aria-pressed="pickedLine === row.denominator"
              :aria-label="`Line 6/${row.denominator}`"
              class="flex min-h-11 w-full cursor-pointer items-center gap-3 border-b border-border px-3 py-1.5 text-left last:border-b-0 hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              :class="pickedLine === row.denominator && 'bg-primary/10 outline-2 -outline-offset-2 outline-primary'"
              @click="pick(row.denominator)"
            >
              <span class="w-14 shrink-0 font-mono text-sm font-bold text-chrome">6/{{ row.denominator }}</span>
              <span
                class="flex min-w-0 flex-1 items-center justify-center text-black transition-opacity motion-reduce:transition-none"
                :class="pickedLine !== null && row.denominator < pickedLine && 'opacity-25'"
                :style="{ gap: `${Math.max(6, row.size * 0.6)}px` }"
                aria-hidden="true"
              >
                <svg
                  v-for="(turn, i) in row.turns"
                  :key="i"
                  viewBox="0 0 5 5"
                  :width="row.size"
                  :height="row.size"
                  class="shrink-0"
                  :style="{ transform: `rotate(${turn}deg)` }"
                >
                  <path d="M0 0H5V1H1V2H5V3H1V4H5V5H0Z" fill="currentColor" />
                </svg>
              </span>
              <PhCheck
                weight="bold"
                class="size-4 shrink-0 text-primary"
                :class="pickedLine === null || row.denominator < pickedLine ? 'invisible' : ''"
                aria-hidden="true"
              />
            </button>
          </div>
          <p class="mt-1 text-xs text-muted-foreground touch:text-sm">
            Go by the line labels: the number of E's on each line of your printed chart may differ from this picture.
          </p>
        </div>

        <div v-if="pickedLine !== null" ref="adjustEl" class="flex flex-col gap-1">
          <span :id="`adjust-label-${step.kind}`" class="font-semibold">Fine-tune the 6/{{ pickedLine }} line</span>
          <ChoiceGroup
            :model-value="modifier"
            :labelledby="`adjust-label-${step.kind}`"
            :options="modifierOptions"
            size="default"
            @update:model-value="modifier = $event || '0'"
          />
          <p class="mt-1" role="status">
            <template v-if="step.kind === 'pinhole' && pinholeOutcome === 'NI'">
              <span class="font-mono font-bold">{{ reading }}</span> is no better than
              <span class="font-mono font-bold">{{ unaided }}</span> without the pinhole, so this is recorded as
              <span class="font-mono font-bold">NI</span> (no improvement).
            </template>
            <template v-else>
              Will record <span class="font-mono text-base font-bold text-chrome">{{ reading }}</span>
            </template>
          </p>
        </div>
      </template>

      <!-- 3. Low vision: counting fingers → hand movement → light perception -->
      <template v-else-if="lowVision">
        <h3 class="text-base font-bold text-chrome">
          {{ eyeName }} eye · {{ lowVision.title }}
        </h3>
        <p>
          The patient could not read the top line. Keep the {{ otherEyeName }} eye covered.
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
        <h3 class="text-base font-bold text-chrome">
          Check the readings
        </h3>
        <table class="w-full border border-border text-left">
          <thead class="bg-stripe text-xs text-muted-foreground touch:text-sm">
            <tr>
              <th scope="col" class="px-3 py-1.5 font-semibold">
                Eye
              </th>
              <th scope="col" class="px-3 py-1.5 font-semibold">
                Visual acuity
              </th>
              <th scope="col" class="px-3 py-1.5 font-semibold">
                Pinhole
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in review" :key="row.label" class="border-t border-border align-top">
              <th scope="row" class="px-3 py-2 font-semibold">
                {{ row.label }}
                <span v-if="!row.measured" class="block text-xs font-normal text-muted-foreground touch:text-sm">Skipped — form left as it is</span>
              </th>
              <td v-for="(cell, i) in [row.acuity, row.pinhole]" :key="i" class="px-3 py-2">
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
          Filling the form does not save it. You can still edit every field, then press Save Records.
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
          Cannot read the top line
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
