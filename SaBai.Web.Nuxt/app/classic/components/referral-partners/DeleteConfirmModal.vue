<script setup lang="ts">
import Modal from '~/classic/components/interactive/Modal.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import type { ReferralPartner } from './types'

withDefaults(
  defineProps<{
    partner: Pick<ReferralPartner, 'name' | 'remarks' | 'isActive'>
    onConfirm: () => void
    onCancel: () => void
    isDeleting?: boolean
  }>(),
  { isDeleting: false },
)
</script>

<template>
  <Modal title="Confirm Deletion?" :onClose="onCancel">
    <table>
      <tbody>
        <tr>
          <td class="pr-4">Name:</td>
          <td>{{ partner.name }}</td>
        </tr>
        <tr>
          <td class="align-top">Remarks:</td>
          <td class="whitespace-normal break-words">{{ partner.remarks }}</td>
        </tr>
        <tr>
          <td>Active:</td>
          <td>{{ partner.isActive ? 'Yes' : 'No' }}</td>
        </tr>
      </tbody>
    </table>
    <div class="flex flex-row gap-2">
      <Button :onClick="onCancel" colour="red" title="Cancel" className="w-full" />
      <Button
        :onClick="onConfirm"
        colour="emerald"
        :disabled="isDeleting"
        :title="isDeleting ? 'Deleting...' : 'Confirm'"
        className="w-full"
      />
    </div>
  </Modal>
</template>
