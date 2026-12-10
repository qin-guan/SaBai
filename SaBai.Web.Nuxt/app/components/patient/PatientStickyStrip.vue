<script setup lang="ts">
import { useCssVar, useIntersectionObserver, useResizeObserver } from '@vueuse/core'
import type { PatientDetail } from '~/composables/usePatientData'

/**
 * The patient banner's pinned stand-in (Epic's "Storyboard"): once the full
 * banner has scrolled under the app bar, a one-line strip with the photo, name,
 * ID, age/sex, visit and drug allergy appears pinned beneath the app bar, so
 * whoever is charting near the bottom of a long form still sees who it is for.
 *
 * It is teleported into the layout's `#patient-strip` slot (absolutely placed
 * under the app bar), so it never takes space in the page. It only repeats the
 * banner, so it is `aria-hidden` and its link is out of the tab order; the
 * banner stays the accessible source.
 *
 * While mounted it publishes its height as `--patient-strip-h` (whether shown
 * or not), so sticky bars below the app bar (`top: calc(var(--app-header-h) +
 * var(--patient-strip-h, 0px))`) and anchor jumps (`scroll-padding-top`) clear
 * it. A sticky bar further down the page only sticks once the banner is gone,
 * i.e. while the strip is showing, so reserving its height is always right.
 */
const props = defineProps<{
  patient: PatientDetail
  /** The banner it stands in for; the strip shows once this is out of view. */
  banner: HTMLElement | null | undefined
  /** Link the name here (as on the banner). */
  to?: string
  /** e.g. "Visit #3 · 10 Dec 2026" (station screens). */
  visit?: string
}>()

const root = typeof document === 'undefined' ? undefined : document.documentElement
const appHeaderH = useCssVar('--app-header-h', root, { observe: true })

/** Past the banner: it has scrolled up behind the app bar (not merely below the fold). */
const shown = ref(false)
useIntersectionObserver(
  () => props.banner,
  ([entry]) => {
    if (!entry) return
    shown.value = !entry.isIntersecting && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0) + 1
  },
  { rootMargin: () => `-${Number.parseFloat(appHeaderH.value ?? '') || 48}px 0px 0px 0px` },
)

const target = ref<HTMLElement | null>(null)
onMounted(() => {
  target.value = document.getElementById('patient-strip')
})

const strip = ref<HTMLElement>()
useResizeObserver(strip, ([entry]) => {
  const height = (entry?.target as HTMLElement | undefined)?.offsetHeight ?? 0
  root?.style.setProperty('--patient-strip-h', `${height}px`)
})
onBeforeUnmount(() => root?.style.removeProperty('--patient-strip-h'))
</script>

<template>
  <Teleport v-if="target" :to="target">
    <div
      ref="strip"
      aria-hidden="true"
      data-testid="patient-sticky-strip"
      :inert="!shown || undefined"
      class="flex h-10 min-w-0 items-center gap-x-2 border-b border-band-border bg-banner px-3 text-sm shadow-sm sm:gap-x-3 transition-[opacity,translate,visibility] duration-150 ease-out motion-reduce:transition-none touch:h-11 sm:px-4"
      :class="shown ? 'pointer-events-auto visible translate-y-0 opacity-100' : 'invisible -translate-y-1 opacity-0'"
    >
      <span class="shrink-0 max-sm:hidden">
        <PatientPhoto :patient-id="props.patient.id" :has-photo="props.patient.hasPhoto" :size="28" alt="" />
      </span>
      <NuxtLink v-if="props.to" :to="props.to" tabindex="-1" class="min-w-0 truncate text-base font-bold hover:text-primary hover:underline">
        {{ props.patient.name }}
      </NuxtLink>
      <span v-else class="min-w-0 truncate text-base font-bold">{{ props.patient.name }}</span>
      <span class="shrink-0 font-mono font-semibold">{{ props.patient.displayId }}</span>
      <span class="shrink-0 whitespace-nowrap max-sm:hidden">
        {{ calculateAge(props.patient.dateOfBirth) }} y · <span class="capitalize">{{ props.patient.gender }}</span>
      </span>
      <span v-if="props.visit" class="shrink-0 whitespace-nowrap text-muted-foreground max-lg:hidden">{{ props.visit }}</span>
      <!-- The name wins the space on phones; the allergy tag truncates. -->
      <span class="ml-auto flex max-w-[40%] min-w-0 shrink-0 justify-end sm:max-w-80">
        <AllergyFlag :allergy="props.patient.drugAllergy" status />
      </span>
    </div>
  </Teleport>
</template>
