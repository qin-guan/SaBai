<script setup lang="ts">
/**
 * Wraps a station form: while `locked` (the visit was abandoned) every field
 * and button inside is disabled and the save shortcut is off. The server
 * refuses records on an abandoned visit, so anything typed would only be lost
 * on save. StationPage says why above the form.
 */
const props = defineProps<{ locked: boolean }>()
provide(visitFormLockKey, computed(() => props.locked))
</script>

<template>
  <!-- A disabled fieldset disables every control inside it at once, nested forms' included. -->
  <fieldset :disabled="props.locked" class="m-0 min-w-0 border-0 p-0" :data-locked="props.locked || undefined">
    <slot />
  </fieldset>
</template>
