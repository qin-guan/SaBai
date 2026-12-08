<script setup lang="ts">
import Modal from '~/classic/components/interactive/Modal.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'

/**
 * Asks the pharmacist to confirm rejecting an order before its reserved stock
 * is returned to the shelf.
 */
withDefaults(
  defineProps<{
    medication: string
    /** e.g. "30 tablets". */
    quantity: string
    dosageInstructions: string
    onConfirm: () => void
    onCancel: () => void
    isRejecting?: boolean
  }>(),
  { isRejecting: false },
)
</script>

<template>
  <Modal title="Confirm Rejection?" :onClose="onCancel">
    <table>
      <tbody>
        <tr>
          <td class="pr-4 align-top">Medication:</td>
          <td>{{ medication }}</td>
        </tr>
        <tr>
          <td class="pr-4 align-top">Quantity:</td>
          <td>{{ quantity }}</td>
        </tr>
        <tr>
          <td class="pr-4 align-top">Dosage:</td>
          <td class="whitespace-normal">{{ dosageInstructions }}</td>
        </tr>
      </tbody>
    </table>
    <div class="flex flex-row gap-2 mt-4">
      <Button
        :onClick="onCancel"
        colour="red"
        title="Cancel"
        className="w-full"
      />
      <Button
        :onClick="onConfirm"
        colour="emerald"
        :disabled="isRejecting"
:title="isRejecting ? 'Rejecting...' : 'Confirm'"
        className="w-full"
      />
    </div>
  </Modal>
</template>
