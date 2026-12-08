<script setup lang="ts">
import Modal from '~/classic/components/interactive/Modal.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import type { SaBaiAPIEndpointsMedicationIngredientsListGetResponse } from '@sabai/sdk/types'

defineProps<{
  ingredient: SaBaiAPIEndpointsMedicationIngredientsListGetResponse
  onConfirm: () => void
  onCancel: () => void
}>()
</script>

<template>
  <Modal :onClose="onCancel">
    <h2 class="text-xl font-bold tracking-tight text-slate-900">
      Confirm Deletion?
    </h2>
    <table>
      <tbody>
        <tr>
          <td>Active Ingredient:</td>
          <td>{{ ingredient.name }}</td>
        </tr>
        <tr>
          <td>Unit:</td>
          <td>{{ ingredient.unitOfMeasurement }}</td>
        </tr>
        <tr>
          <td>Fall Below:</td>
          <td>{{ ingredient.fallBelow }}</td>
        </tr>
        <tr>
          <td>Remarks:</td>
          <td>{{ ingredient.remarks }}</td>
        </tr>
      </tbody>
    </table>
    <div class="flex flex-row gap-2">
      <Button :onClick="onCancel" colour="red" title="Cancel" className="w-full" />
      <Button :onClick="onConfirm" colour="emerald" title="Confirm" className="w-full" />
    </div>
  </Modal>
</template>
