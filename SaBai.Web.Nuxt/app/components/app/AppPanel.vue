<script setup lang="ts">
import { PhCaretRight } from '@phosphor-icons/vue'

/**
 * Bordered section with a blue header band — the basic building block of every
 * screen (EHR "activity section" style).
 *
 * `collapsible` panels hold reference or good-to-have content (history, photo,
 * growth chart, optional notes). The header becomes a toggle and the body is
 * hidden (not unmounted, so typed input survives) until opened; the header's
 * description stays visible as a one-line summary. With `collapseKey` the
 * choice is remembered on this device.
 */
const props = withDefaults(defineProps<{
  title?: string
  description?: string
  /** Optional step number shown before the title. */
  step?: number
  id?: string
  /** Remove body padding (for tables). */
  flush?: boolean
  collapsible?: boolean
  /** Whether a collapsible panel starts open. */
  defaultOpen?: boolean
  /** Force the panel open (e.g. when deep-linking to an item inside it), overriding stored preference without overwriting it. */
  forceOpen?: boolean
  /** Remember the open/closed choice on this device under this key. */
  collapseKey?: string
  /** Enable two-tier header layout (row 1: title + headerActions, row 2: description). */
  twoTier?: boolean
  /**
   * How much the panel asks for attention (see "Visual hierarchy" in the README):
   * - `primary`: the one place to work on this screen (the form being filled,
   *   the queue). Navy header like the app bar. At most one per screen.
   * - `default`: a section of the screen's work. Blue band header.
   * - `reference`: context to glance at (history, files, privacy, summaries).
   *   Grey header with a plain-weight title, so it steps back from the work.
   * - `warning`: something needs fixing before work goes on.
   */
  tone?: 'primary' | 'default' | 'reference' | 'warning'
}>(), { defaultOpen: false, forceOpen: false, tone: 'default' })

const toneClasses = computed(() => ({
  primary: {
    section: 'border-chrome',
    // Outline buttons in the header have a light fill, so they keep dark text; ghost buttons inherit the light header text.
    header: 'bg-chrome text-chrome-foreground [&_[data-variant=outline]]:text-foreground',
    headerOpen: 'border-b border-chrome',
    title: 'text-base font-bold text-white touch:text-lg',
    description: 'text-chrome-foreground/85',
    step: 'bg-white text-chrome',
  },
  default: {
    section: 'border-border',
    header: 'bg-band',
    headerOpen: 'border-b border-band-border',
    title: 'text-base font-bold text-chrome touch:text-lg',
    description: 'text-muted-foreground',
    step: 'bg-chrome text-white',
  },
  reference: {
    section: 'border-border',
    header: 'bg-muted',
    headerOpen: 'border-b border-border',
    // Same size as a section, but plain weight and colour on grey: it steps back without shrinking below the subsections inside it.
    title: 'text-base font-semibold text-foreground touch:text-lg',
    description: 'text-muted-foreground',
    step: 'bg-muted-foreground text-white',
  },
  warning: {
    section: 'border-warning-border border-l-4 border-l-warning',
    header: 'bg-warning-subtle',
    headerOpen: 'border-b border-warning-border',
    title: 'text-base font-bold text-warning touch:text-lg',
    description: 'text-foreground/80',
    step: 'bg-warning text-white',
  },
})[props.tone])

const autoId = useId()
const headingId = computed(() => `${props.id ?? `panel-${autoId}`}-title`)
const bodyId = computed(() => `${props.id ?? `panel-${autoId}`}-body`)

const storageKey = computed(() => (props.collapseKey ? `sabai.panel.${props.collapseKey}` : null))
function readStored(): boolean | null {
  if (!storageKey.value)
    return null
  try {
    const value = localStorage.getItem(storageKey.value)
    return value === null ? null : value === '1'
  }
  catch {
    return null
  }
}
const open = ref(!props.collapsible || props.forceOpen || (readStored() ?? props.defaultOpen))

// Content that arrives later (e.g. saved remarks) can ask a closed panel to open.
watch(() => props.defaultOpen, (value) => {
  if (value && props.collapsible && readStored() === null)
    open.value = true
})

watch(() => props.forceOpen, (value) => {
  if (value && props.collapsible)
    open.value = true
})

function toggle() {
  open.value = !open.value
  if (storageKey.value) {
    try {
      localStorage.setItem(storageKey.value, open.value ? '1' : '0')
    }
    catch {}
  }
}
</script>

<template>
  <section :id="props.id" :aria-labelledby="headingId" class="scroll-mt-28 border bg-card" :class="toneClasses.section" :data-tone="props.tone">
    <header
      v-if="props.title || $slots.title || $slots.actions || $slots.headerActions"
      class="px-3 py-2 sm:px-4"
      :class="[toneClasses.header, open && toneClasses.headerOpen]"
    >
      <!-- Two-tier layout: used when twoTier prop is true or #headerActions slot is provided -->
      <div v-if="props.twoTier || $slots.headerActions" class="flex flex-col gap-1">
        <!-- A long title and its buttons share a row when they fit, and wrap on a narrow phone rather than push the page sideways. -->
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <h2
            v-if="props.title || $slots.title"
            :id="headingId"
            class="flex max-w-full min-w-0 shrink-0 items-center gap-2" :class="toneClasses.title"
          >
            <component
              :is="props.collapsible ? 'button' : 'span'"
              :type="props.collapsible ? 'button' : undefined"
              class="flex min-w-0 items-center gap-2 text-left"
              :class="props.collapsible && 'cursor-pointer hover:underline touch:min-h-11'"
              :aria-expanded="props.collapsible ? open : undefined"
              :aria-controls="props.collapsible ? bodyId : undefined"
              @click="props.collapsible && toggle()"
            >
              <PhCaretRight
                v-if="props.collapsible"
                weight="bold"
                class="size-3.5 shrink-0 transition-transform motion-reduce:transition-none"
                :class="open && 'rotate-90'"
                aria-hidden="true"
              />
              <span
                v-if="props.step"
                class="inline-flex size-6 shrink-0 items-center justify-center text-xs font-bold"
                :class="toneClasses.step"
                aria-hidden="true"
              >{{ props.step }}</span>
              <slot name="title">
                <span class="min-w-0 break-words">{{ props.title }}</span>
              </slot>
            </component>
          </h2>
          <div v-if="$slots.headerActions" class="flex shrink-0 items-center gap-2">
            <slot name="headerActions" />
          </div>
        </div>
        <div
          v-if="props.description || $slots.description"
          class="text-xs touch:text-sm"
          :class="[
            toneClasses.description,
            props.collapsible && 'cursor-pointer',
            props.collapsible ? 'pl-[22px]' : props.step ? 'pl-8' : 'pl-0'
          ]"
          @click="props.collapsible && toggle()"
        >
          <slot name="description">
            <p>{{ props.description }}</p>
          </slot>
        </div>
        <div v-if="$slots.actions && open" class="mt-1 flex flex-wrap items-center gap-2 max-sm:has-[>.w-full]:w-full">
          <slot name="actions" />
        </div>
      </div>

      <!-- Standard single-row / wrapping layout for standard panels -->
      <div v-else class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div v-if="props.title || $slots.title || props.description || $slots.description" class="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <h2
            v-if="props.title || $slots.title"
            :id="headingId"
            class="flex max-w-full min-w-0 shrink-0 items-center gap-2" :class="toneClasses.title"
          >
            <component
              :is="props.collapsible ? 'button' : 'span'"
              :type="props.collapsible ? 'button' : undefined"
              class="flex min-w-0 items-center gap-2 text-left"
              :class="props.collapsible && 'cursor-pointer hover:underline touch:min-h-11'"
              :aria-expanded="props.collapsible ? open : undefined"
              :aria-controls="props.collapsible ? bodyId : undefined"
              @click="props.collapsible && toggle()"
            >
              <PhCaretRight
                v-if="props.collapsible"
                weight="bold"
                class="size-3.5 shrink-0 transition-transform motion-reduce:transition-none"
                :class="open && 'rotate-90'"
                aria-hidden="true"
              />
              <span
                v-if="props.step"
                class="inline-flex size-6 shrink-0 items-center justify-center text-xs font-bold"
                :class="toneClasses.step"
                aria-hidden="true"
              >{{ props.step }}</span>
              <slot name="title">
                <span class="min-w-0 break-words">{{ props.title }}</span>
              </slot>
            </component>
          </h2>
          <div v-if="props.description || $slots.description" class="min-w-0 text-xs touch:text-sm" :class="toneClasses.description">
            <slot name="description">
              <p>{{ props.description }}</p>
            </slot>
          </div>
        </div>
        <div v-if="$slots.actions && open" class="flex flex-wrap items-center gap-2 max-sm:has-[>.w-full]:w-full">
          <slot name="actions" />
        </div>
      </div>
    </header>
    <div v-show="open" :id="bodyId" :class="props.flush ? '' : 'p-3 sm:p-4'">
      <slot />
    </div>
  </section>
</template>
