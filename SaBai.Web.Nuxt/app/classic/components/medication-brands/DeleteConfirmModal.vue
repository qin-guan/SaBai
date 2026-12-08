<script setup lang="ts">
import Modal from '~/classic/components/interactive/Modal.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import type { BrandRowProps } from './BrandRow.vue'

defineProps<{
  brand: BrandRowProps
  onConfirm: () => void
  onCancel: () => void
}>()
</script>

<template>
  <Modal title="Confirm Deletion?" :onClose="onCancel">
    <table>
      <tbody>
        <tr>
          <td>Brand:</td>
          <td>{{ brand.name }}</td>
        </tr>
        <tr>
          <td class="pr-4">Active Ingredient:</td>
          <td>{{ brand.activeIngredientName }}</td>
        </tr>
        <tr>
          <td>Unit:</td>
          <td>{{ brand.unitOfMeasurement }}</td>
        </tr>
        <tr>
          <td class="align-top">Remarks:</td>
          <td class="whitespace-normal break-words">{{ brand.remarks }}</td>
        </tr>
      </tbody>
    </table>

    <div class="flex flex-row gap-2">
      <Button :onClick="onCancel" colour="red" title="Cancel" className="w-full" />
      <Button :onClick="onConfirm" colour="emerald" title="Confirm" className="w-full" />
    </div>
  </Modal>
</template>
