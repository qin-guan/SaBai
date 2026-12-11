<script lang="ts" setup>
import type { ToasterProps } from 'vue-sonner'

import {
  PhCheckCircle,
  PhInfo,
  PhCircleNotch,
  PhXCircle,
  PhWarning,
  PhX,
} from '@phosphor-icons/vue'
import { reactiveOmit } from '@vueuse/core'
import { cn } from 'cn'
import { Toaster as Sonner } from 'vue-sonner'

const props = defineProps<ToasterProps>()
const delegatedProps = reactiveOmit(props, 'class', 'toastOptions')

const defaultToastOptions = {
  classes: {
    toast: 'rounded-none',
    // Always-visible close control; size bumped for touch in CSS below.
    closeButton: 'sabai-toast-close',
  },
}
</script>

<template>
  <!--
    pointer-events-auto: open dialogs set body { pointer-events: none }, which
    would leave toasts visible but untappable (e.g. full-screen vision guide).
  -->
  <Sonner
    :class="cn('toaster group pointer-events-auto', props.class)"
    :style="{
      '--normal-bg': 'var(--popover)',
      '--normal-text': 'var(--popover-foreground)',
      '--normal-border': 'var(--border)',
      '--border-radius': 'var(--radius)',
      '--gray2': 'hsl(var(--popover) / 0.9)',
      '--gray3': 'var(--border)',
      '--gray4': 'var(--border)',
      '--gray5': 'var(--border)',
      '--gray12': 'var(--popover-foreground)',
    }"
    :toast-options="props.toastOptions ?? defaultToastOptions"
    v-bind="delegatedProps"
  >
    <template #success-icon>
      <PhCheckCircle class="size-4" />
    </template>
    <template #info-icon>
      <PhInfo class="size-4" />
    </template>
    <template #warning-icon>
      <PhWarning class="size-4" />
    </template>
    <template #error-icon>
      <PhXCircle class="size-4" />
    </template>
    <template #loading-icon>
      <div>
        <PhCircleNotch class="size-4 animate-spin" />
      </div>
    </template>
    <template #close-icon>
      <PhX class="size-5 touch:size-6" />
    </template>
  </Sonner>
</template>

<style>
/*
 * Sonner's close control is 20×20 and sits half outside the toast — fine with a
 * mouse, hard to hit on a phone. On touch / narrow screens use a 44px target and
 * keep it fully on the toast so a thumb can dismiss without missing.
 */
@media (max-width: 639px), (pointer: coarse) {
  [data-sonner-toast][data-styled='true'] [data-close-button].sabai-toast-close {
    width: 2.75rem;
    height: 2.75rem;
    /* Override sonner's corner transform that hangs the button off-toast. */
    transform: none;
    top: 0.35rem;
    right: 0.35rem;
    left: auto;
    bottom: auto;
  }

  /* Room for the larger close control so the title is not covered. */
  [data-sonner-toast][data-styled='true']:has([data-close-button]) {
    padding-right: 3.25rem;
  }
}

/*
 * Popover top-layer host (classic native <dialog>, or when elevateToastsAboveModal
 * runs). Keep the toaster's fixed layout; only the toasts receive clicks.
 */
:where(.toaster)[popover]:popover-open,
[data-sonner-toaster][popover]:popover-open {
  inset: unset;
  margin: 0;
  border: none;
  padding: 0;
  background: transparent;
  overflow: visible;
  max-width: none;
  max-height: none;
}
</style>
