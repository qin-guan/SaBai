<script setup lang="ts">
import { PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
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
  <div class="flex flex-col gap-4">
    <PageHeader
      title="Referral partners"
      description="Clinics and hospitals you refer patients to."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: paths.settings() }, { label: 'Referral partners' }]"
      class="mb-0!"
    >
      <template #actions>
        <Button @click="openEdit(null)">
          <PhPlus aria-hidden="true" /> New referral partner
        </Button>
      </template>
    </PageHeader>

    <!-- The page title already names the list, so it has no band title of its own. -->
    <section aria-label="Referral partners" class="border border-border bg-card">
      <StateMessage v-if="isLoading" kind="loading" message="Loading referral partners…" />
      <StateMessage v-else-if="isError && !partners" kind="error" :message="describeLoadError(error, 'Couldn\'t load referral partners.')" />
      <div v-else-if="!partners || partners.length === 0" class="flex flex-col items-center gap-2 px-3 py-10 text-center" role="status">
        <p class="font-semibold">
          No referral partners yet
        </p>
        <p class="text-xs text-muted-foreground touch:text-sm">
          Add a clinic or hospital.
        </p>
        <Button size="sm" @click="openEdit(null)">
          <PhPlus aria-hidden="true" /> New referral partner
        </Button>
      </div>
      <Table v-else class="grid-table stack-table">
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Remarks</TableHead>
            <TableHead>Status</TableHead>
            <TableHead class="text-right">
              <span class="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="partner in partners" :key="partner.id">
            <TableCell data-stack="title" class="font-semibold">
              {{ partner.name }}
            </TableCell>
            <TableCell data-label="Remarks" class="max-w-xs whitespace-normal text-muted-foreground [overflow-wrap:anywhere]">
              {{ partner.remarks || '—' }}
            </TableCell>
            <!-- Active is the ordinary state (plain text); an inactive partner is the exception (a chip). -->
            <TableCell data-label="Status">
              <span v-if="partner.isActive" class="text-xs text-muted-foreground touch:text-sm">Active</span>
              <StatusBadge v-else tone="neutral">
                Inactive
              </StatusBadge>
            </TableCell>
            <TableCell data-stack="actions">
              <div class="flex items-center justify-end gap-1">
                <Button variant="ghost" size="sm" :aria-label="`Edit ${partner.name}`" @click="openEdit(partner)">
                  <PhPencilSimple aria-hidden="true" /> Edit
                </Button>
                <RowActionsMenu :label="`More actions for ${partner.name}`">
                  <DropdownMenuItem variant="destructive" class="touch:min-h-11 touch:text-sm" @select="openDelete(partner)">
                    <PhTrash aria-hidden="true" /> Delete
                  </DropdownMenuItem>
                </RowActionsMenu>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </section>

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
          <PhTrash aria-hidden="true" /> {{ deletePartner.isPending.value ? 'Deleting…' : 'Delete partner' }}
        </Button>
      </template>
    </AppDialog>
  </div>
</template>
