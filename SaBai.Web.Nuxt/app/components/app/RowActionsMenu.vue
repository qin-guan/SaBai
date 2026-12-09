<script setup lang="ts">
import { PhDotsThree } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

/**
 * The "⋯" menu at the end of a table or list row. It holds the row's rare and
 * destructive actions (Delete, Lock, Reset…), so the row shows at most its
 * workflow step and a ghost Edit, and actions do not compete with the data.
 * The items go in the default slot as `DropdownMenuItem`s (use
 * `variant="destructive"` for deleting); the trigger is a real button, so the
 * menu opens with Enter/Space and its items are reached with the arrow keys.
 * Other attributes (test ids) go on the trigger.
 */
defineOptions({ inheritAttrs: false })
const props = defineProps<{
  /** Accessible name of the trigger; name the row ("More actions for Paracetamol"). */
  label: string
}>()
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <!-- Phones: a full 44px square that does not stretch with the row's other buttons in a stacked card. -->
      <Button variant="ghost" size="icon-sm" class="touch:size-11 max-md:flex-none!" :aria-label="props.label" data-row-menu v-bind="$attrs">
        <PhDotsThree weight="bold" aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-auto min-w-44">
      <slot />
    </DropdownMenuContent>
  </DropdownMenu>
</template>
