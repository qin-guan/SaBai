<script setup lang="ts">
import Modal from '~/classic/components/interactive/Modal.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { formatRunDate, formatRunTime } from '~/classic/lib/utils/referralRun'
import type { ReferralRun } from './types'

withDefaults(
  defineProps<{
    run: Pick<ReferralRun, 'date' | 'time' | 'isAcceptingNewReferrals' | 'referralCount'>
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
          <td class="pr-4">Date:</td>
          <td>{{ formatRunDate(run.date) }}</td>
        </tr>
        <tr>
          <td>Time:</td>
          <td>{{ formatRunTime(run.time) }}</td>
        </tr>
        <tr>
          <td>Active:</td>
          <td>{{ run.isAcceptingNewReferrals ? 'Yes' : 'No' }}</td>
        </tr>
        <tr>
          <td>Referrals:</td>
          <td>{{ run.referralCount }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="run.referralCount > 0" class="mt-3 text-sm text-slate-600">
      A run with referrals scheduled on it cannot be deleted. Stop it accepting new referrals
      instead.
    </p>
    <div class="mt-6 flex flex-row gap-2">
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
