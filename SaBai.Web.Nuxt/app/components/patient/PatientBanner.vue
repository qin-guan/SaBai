<script setup lang="ts">
import { PhCaretDown } from '@phosphor-icons/vue'
import type { PatientDetail } from '~/composables/usePatientData'
import { Badge } from '@/components/ui/badge'

/**
 * Patient banner ("storyboard"): who you are charting on, always at the top of
 * a patient's screens. Kept to what identifies the patient at a glance —
 * photo, name, ID, age/sex and the drug allergy flagged in red; "More" shows
 * the date of birth, identification number and cards (remembered on this device).
 *
 * The name is the biggest text on the screen; the ID and age/sex step down to
 * one meta line (tags at its end), so the eye lands on the name first. The
 * banner has no outer margin: the page's `gap-4` spaces it. A `#below` slot
 * attaches a strip to its bottom edge (the station screens' visit picker), so
 * "who" and "which visit" read as one block.
 *
 * Once the banner scrolls away, `PatientStickyStrip` pins a one-line copy
 * (name, ID, age/sex, visit, allergy) under the app bar, like Epic's
 * Storyboard, so the patient's identity never leaves the screen.
 */
const props = defineProps<{
  patient: PatientDetail
  /** Link the name here (the patient record, from station screens). */
  to?: string
  /** The visit being charted, for the pinned strip (e.g. "Visit #3 · 10 Dec 2026"). */
  visit?: string
}>()
const banner = ref<HTMLElement>()

const cards = computed(() =>
  [
    props.patient.hasPoorCard && 'POOR',
    props.patient.hasBS2Card && 'BS2',
    props.patient.hasSabaiCard && 'Sabai',
  ].filter(Boolean) as string[],
)
const detailsId = useId()
const { open: showDetails, toggle: toggleDetails } = usePersistedToggle('patient-banner-details', false)
</script>

<template>
  <section ref="banner" aria-label="Patient" class="border border-band-border bg-banner">
    <div class="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
      <div class="flex min-w-0 items-center gap-3 sm:flex-1">
        <PatientPhoto :patient-id="props.patient.id" :has-photo="props.patient.hasPhoto" :size="56" alt="" zoomable :name="props.patient.name" />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <p class="text-xl font-bold leading-snug break-words sm:text-2xl">
              <NuxtLink v-if="props.to" :to="props.to" class="hover:text-primary hover:underline" :title="`Open ${props.patient.name}'s record`">
                {{ props.patient.name }}
              </NuxtLink>
              <template v-else>
                {{ props.patient.name }}
              </template>
            </p>
          </div>
          <div class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <dl class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-base">
              <div class="flex gap-1">
                <dt class="sr-only">
                  ID
                </dt>
                <dd class="font-mono font-semibold">
                  {{ props.patient.displayId }}
                </dd>
              </div>
              <div class="flex gap-1">
                <dt class="sr-only">
                  Age and sex
                </dt>
                <dd>
                  {{ calculateAge(props.patient.dateOfBirth) }} y · <span class="capitalize">{{ props.patient.gender }}</span>
                </dd>
              </div>
            </dl>
            <span v-if="props.patient.tags?.length" class="flex max-w-full min-w-0 flex-wrap items-center gap-1">
              <span class="sr-only">Tags:</span>
              <Badge v-for="tag in props.patient.tags" :key="tag" variant="secondary" class="max-w-full min-w-0" :title="tag">
                <span class="truncate">{{ tag }}</span>
              </Badge>
            </span>
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:underline touch:min-h-11"
              :aria-expanded="showDetails"
              :aria-controls="detailsId"
              @click="toggleDetails"
            >
              {{ showDetails ? 'Less' : 'More' }}
              <PhCaretDown class="size-3.5 transition-transform motion-reduce:transition-none" :class="showDetails && 'rotate-180'" aria-hidden="true" />
            </button>
          </div>
          <dl v-show="showDetails" :id="detailsId" class="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
            <div class="flex gap-1">
              <dt class="text-muted-foreground">
                Born
              </dt>
              <dd>{{ new Date(props.patient.dateOfBirth).toLocaleDateString() }}</dd>
            </div>
            <div class="flex gap-1">
              <dt class="text-muted-foreground">
                ID No.
              </dt>
              <dd>{{ props.patient.identificationNumber || '—' }}</dd>
            </div>
            <div class="flex gap-1">
              <dt class="text-muted-foreground">
                Cards
              </dt>
              <dd>{{ cards.length ? cards.join(', ') : 'None' }}</dd>
            </div>
          </dl>
        </div>
      </div>
      <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2 max-sm:[&>*]:flex-1">
        <slot name="actions" />
      </div>
    </div>
    <!-- Like a red allergy wristband: always attached to the patient, full width. -->
    <AllergyFlag :allergy="props.patient.drugAllergy" variant="full" />
    <slot name="below" />
    <PatientStickyStrip :patient="props.patient" :banner="banner" :to="props.to" :visit="props.visit" />
  </section>
</template>
