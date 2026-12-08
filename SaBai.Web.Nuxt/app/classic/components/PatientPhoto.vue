<script setup lang="ts">
import { computed, ref, useAttrs } from 'vue'
import { usePatientPhoto } from '~/classic/lib/api/patientPhoto'

/**
 * Displays a patient's photo, or a default image when they have none.
 * Defaults to a 128x128 pixel thumbnail, the standard size for patient list
 * views. Passing `className` (or `class`) replaces the default styling entirely.
 *
 * The photo is fetched through the authenticated API (see `usePatientPhoto`);
 * `hasPhoto` lets the component skip the request entirely when the patient
 * record says no photo exists.
 *
 * Other attributes (`alt`, `title`, `data-*`, …) go to the <img>, as the
 * image props did.
 */
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    patientId: string
    hasPhoto?: boolean
    className?: string
    height?: number | string
    width?: number | string
  }>(),
  {
    hasPhoto: false,
    className: undefined,
    height: 128,
    width: 128,
  },
)

const attrs = useAttrs()
// As next/image: the alt text is hidden until the image fails to load, and stays shown after.
const showAltText = ref(false)
const pictureUrl = usePatientPhoto(() => props.patientId, () => props.hasPhoto)

const imgAttrs = computed(() => {
  const { class: _class, ...rest } = attrs
  return rest
})
const imgClass = computed(
  () =>
    props.className
    ?? attrs.class
    ?? 'h-32 w-32 max-w-none shrink-0 rounded-lg border border-slate-200 object-cover',
)
</script>

<template>
  <img
    alt="Patient Photo"
    :loading="pictureUrl ? undefined : 'lazy'"
    :width="width"
    :height="height"
    decoding="async"
    data-nimg="1"
    v-bind="imgAttrs"
    :class="imgClass"
    :style="showAltText ? undefined : { color: 'transparent' }"
    @error="showAltText = true"
    :src="pictureUrl ?? '/default-profile.webp'"
  >
</template>
