<script setup lang="ts">
import { PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { ReferralPartner } from '@/composables/useReferralPartners'

useHead({ title: "Referral partners · Sa'Bai" })

const { data: partners, isLoading, isError, error } = useReferralPartnersList()
const deletePartner = useDeleteReferralPartner()

const mode = ref<'editing' | 'deleting' | null>(null)
const active = ref<ReferralPartner | null>(null)

function openEdit(partner: ReferralPartner | null) {
  active.value = partner
  mode.value = 'editing'
}

function openDelete(partner: ReferralPartner) {
  active.value = partner
  mode.value = 'deleting'
}

function close() {
  mode.value = null
  active.value = null
}

async function confirmDelete() {
  if (!active.value || deletePartner.isPending.value) return
  try {
    notifySaved(await deletePartner.mutateAsync(active.value.id), 'Referral partner deleted.')
    close()
  }
  catch (err) {
    toast.error(
      getApiErrorMessage(
        err,
        'Couldn\'t delete the referral partner. If any referrals use it, deactivate it instead.',
      ),
    )
  }
}
</script>

<template>
  <div>
    <PageHeader
      title="Referral partners"
      description="Clinics and hospitals you refer patients to."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: paths.settings() }, { label: 'Referral partners' }]"
    >
      <template #actions>
        <Button @click="openEdit(null)">
          <PhPlus aria-hidden="true" /> New referral partner
        </Button>
      </template>
    </PageHeader>

    <AppPanel title="Referral partners" flush>
      <StateMessage v-if="isLoading" kind="loading" message="Loading referral partners..." />
      <StateMessage v-else-if="isError && !partners" kind="error" :message="describeLoadError(error, 'Couldn\'t load referral partners.')" />
      <div v-else-if="!partners || partners.length === 0" class="px-3 py-10 text-center text-xs text-muted-foreground touch:text-sm" role="status">
        No referral partners yet. Add a clinic or hospital.
      </div>
      <Table v-else class="grid-table stack-table">
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Remarks</TableHead>
            <TableHead>Status</TableHead>
            <TableHead class="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="partner in partners" :key="partner.id">
            <TableCell data-label="Name" class="font-semibold">
              {{ partner.name }}
            </TableCell>
            <TableCell data-label="Remarks" class="max-w-xs whitespace-normal text-muted-foreground [overflow-wrap:anywhere]">
              {{ partner.remarks || '—' }}
            </TableCell>
            <TableCell data-label="Status">
              <Badge v-if="partner.isActive" variant="outline" class="border-success/40 bg-success-subtle text-success">
                Active
              </Badge>
              <Badge v-else variant="outline">
                Inactive
              </Badge>
            </TableCell>
            <TableCell data-stack="actions">
              <div class="flex justify-end gap-1">
                <Button variant="outline" size="sm" :aria-label="`Edit ${partner.name}`" @click="openEdit(partner)">
                  <PhPencilSimple aria-hidden="true" /> Edit
                </Button>
                <Button variant="destructive" size="sm" :aria-label="`Delete ${partner.name}`" @click="openDelete(partner)">
                  <PhTrash aria-hidden="true" /> Delete
                </Button>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </AppPanel>

    <ReferralPartnerDialog v-if="mode === 'editing'" :partner="active" @close="close" />

    <AppDialog
      v-if="mode === 'deleting' && active"
      title="Delete referral partner?"
      size="sm"
      @close="close"
    >
      <p class="text-sm text-foreground">
        Delete <strong>{{ active.name }}</strong>?
      </p>
      <p class="mt-2 text-xs text-muted-foreground">
        You can't delete a partner that referrals already use. Deactivate it instead.
      </p>
      <template #footer>
        <Button variant="outline" @click="close">Cancel</Button>
        <Button variant="destructive" :disabled="deletePartner.isPending.value" @click="confirmDelete">
          <PhTrash aria-hidden="true" /> {{ deletePartner.isPending.value ? 'Deleting...' : 'Delete partner' }}
        </Button>
      </template>
    </AppDialog>
  </div>
</template>
