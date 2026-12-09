<script setup lang="ts">
import { PhNotePencil, PhUser } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import type { SaBaiAPIEndpointsPatientsSearchByFacePostPatientFaceMatch as FaceMatch } from '@sabai/sdk/types'
import { buttonVariants } from '@/components/ui/button'
import type { PatientWithLatestVisitItem } from '~/composables/usePatientData'
import { addPatientFace } from '~/utils/patientEnrollment'
import { describeVisitHistory, matchPercent, splitLatinKhmerName } from '~/utils/scanFace'

/**
 * The best face match, side by side with the photo just taken, so staff can
 * confirm it is the same person. "Confirm & start visit" adds the new photo to
 * the patient's face record (best effort, online only) and starts the visit.
 */
const props = defineProps<{
  match: FaceMatch
  /** The photo just taken (data URL). */
  image: string
  /** The same patient from the synced patient list, for age, sex and last visit. */
  patient?: PatientWithLatestVisitItem
  villageName?: string | null
  /** "Best match", or "Selected match" once staff pick another from the list. */
  title?: string
  /** Smaller card (thumbnails, normal-size buttons): used when the match is weak or the only one. */
  compact?: boolean
}>()
const remarks = defineModel<string>('remarks', { required: true })

const name = computed(() => splitLatinKhmerName(props.match.name))
const storedPhoto = usePatientPhoto(() => props.match.id, () => props.match.hasPhoto)
const { data: visitsData } = usePatientVisits(() => props.match.id)
const visitCount = computed(() => visitsData.value?.visits.length ?? null)
const history = computed(() => describeVisitHistory(props.patient?.lastVisitDate, visitCount.value))
const { isOnline } = useSyncState()
const showRemarks = ref(false)

// TODO(face-scan): the API keeps no date for the profile photo, so "On file" has no
// month. Add the photo's upload time to the patient list/detail responses (e.g.
// `photoUpdatedAt`) and show it here as `On file · ${formatMonthYear(photoUpdatedAt)}`.
const storedPhotoCaption = 'On file'

function linkPhoto() {
  // The face index lives on the server; offline the visit still starts and the photo is skipped.
  if (!isOnline.value)
    return
  const patientId = props.match.id
  addPatientFace(patientId, props.image)
    .then((result) => {
      if (!result.enrolled)
        console.warn('Face not added on confirm:', result.reason)
    })
    .catch((error) => {
      console.error('Error adding the confirmed face:', error)
      toast.warning('Visit started, but the new photo wasn\'t added to their face record.')
    })
}
</script>

<template>
  <section
    class="flex flex-col rounded-lg bg-card"
    :class="props.compact ? 'gap-2 border border-border p-3' : 'gap-3 border-2 border-primary p-4 sm:p-5'"
    aria-labelledby="best-match-title"
  >
    <header class="flex items-center justify-between gap-2">
      <h2 id="best-match-title" class="text-base font-bold">
        {{ props.title ?? 'Best match' }}
      </h2>
      <span
        class="rounded-full px-2.5 py-0.5 text-sm font-semibold"
        :class="matchPercent(props.match.similarity) >= 70 ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning'"
      >
        {{ matchPercent(props.match.similarity) }}% match
      </span>
    </header>

    <div class="grid grid-cols-2" :class="props.compact ? 'max-w-72 gap-2' : 'gap-3'">
      <figure class="flex flex-col gap-1">
        <img :src="props.image" alt="Photo just taken" class="aspect-[4/3] w-full rounded-md bg-accent object-cover">
        <figcaption class="text-center text-xs font-semibold text-muted-foreground touch:text-sm">
          Photo just taken
        </figcaption>
      </figure>
      <figure class="flex flex-col gap-1">
        <img
          v-if="storedPhoto"
          :src="storedPhoto"
          :alt="`Photo on file for ${props.match.name}`"
          class="aspect-[4/3] w-full rounded-md bg-warning-subtle object-cover"
        >
        <span
          v-else
          role="img"
          :aria-label="props.match.hasPhoto ? 'Loading the photo on file' : 'No photo on file'"
          class="flex aspect-[4/3] w-full items-center justify-center rounded-md bg-warning-subtle text-muted-foreground"
        >
          <PhUser class="size-1/4" aria-hidden="true" />
        </span>
        <figcaption class="text-center text-xs font-semibold text-muted-foreground touch:text-sm">
          {{ props.match.hasPhoto ? storedPhotoCaption : 'No photo on file' }}
        </figcaption>
      </figure>
    </div>

    <div class="min-w-0">
      <p class="leading-tight font-bold break-words" :class="props.compact ? 'text-lg' : 'text-2xl'">
        {{ name.primary }}
        <span v-if="name.khmer" lang="km" class="font-normal">{{ name.khmer }}</span>
      </p>
      <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
        <PatientCode
          :id="props.match.id"
          :display-id="props.match.displayId"
          :village-code="props.match.villageCode ?? null"
          :village-color-hex="props.match.villageColorHex"
          class="font-semibold text-foreground"
        />
        <span v-if="props.patient">
          {{ calculateAge(props.patient.dateOfBirth) }} y · <span class="capitalize">{{ props.patient.gender }}</span>
        </span>
        <span v-if="props.villageName ?? props.match.villageCode">{{ props.villageName ?? props.match.villageCode }}</span>
        <span>{{ history }}</span>
      </p>
    </div>

    <div v-if="showRemarks || remarks">
      <RegistrationRemarksField v-model="remarks" :rows="2" />
    </div>
    <button
      v-else
      type="button"
      class="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-primary hover:underline"
      @click="showRemarks = true"
    >
      <PhNotePencil aria-hidden="true" class="size-4" /> Add registration remarks
    </button>

    <div class="flex flex-wrap gap-3">
      <StartVisitButton
        :patient-id="props.match.id"
        :name="props.match.name"
        :remarks="remarks"
        label="Confirm & start visit"
        variant="default"
        size="lg"
        :button-class="props.compact ? 'h-10 min-w-44 flex-1' : 'h-12 min-w-48 flex-1'"
        @start="linkPhoto"
      />
      <NuxtLink
        :to="paths.patientDetail(props.match.id)"
        :class="[buttonVariants({ variant: 'outline', size: 'lg' }), props.compact ? 'h-10' : 'h-12']"
      >
        Open record
      </NuxtLink>
    </div>
  </section>
</template>
