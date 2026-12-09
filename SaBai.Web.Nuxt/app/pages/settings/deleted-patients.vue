<script setup lang="ts">
import { PhArrowCounterClockwise } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

definePageMeta({ requiresAdmin: true })
useHead({ title: "Deleted patients · Sa'Bai" })

const { data: patients, isPending, isError, error } = useDeletedPatients()
const restore = useRestorePatient()
const restoringId = ref<string | null>(null)

async function onRestore(id: string, name: string) {
  if (restore.isPending.value)
    return
  restoringId.value = id
  try {
    await restore.mutateAsync(id)
    toast.success(`${name} restored.`)
  }
  catch (err) {
    toast.error(getApiErrorMessage(err, 'Couldn\'t restore the patient. You need to be online to restore.'))
  }
  finally {
    restoringId.value = null
  }
}

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const formatTime = (value: string | null | undefined) => (value ? timeFormat.format(new Date(value)) : '')
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader
      title="Deleted patients"
      description="Restore a patient to bring back their record and all their visits."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: paths.settings() }, { label: 'Deleted patients' }]"
      class="mb-0!"
    />

    <!-- The page title already names the list, so it has no band title of its own. -->
    <section aria-label="Deleted patients" class="border border-border bg-card">
      <StateMessage v-if="!patients && isError" kind="error" :message="describeLoadError(error, 'Couldn\'t load deleted patients.')" />
      <StateMessage v-else-if="isPending" kind="loading" message="Loading deleted patients…" />
      <StateMessage v-else-if="!patients?.length" message="No deleted patients." />
      <Table v-else class="grid-table stack-table">
        <TableHeader>
          <TableRow>
            <TableHead>Patient</TableHead>
            <TableHead>ID</TableHead>
            <TableHead>Deleted</TableHead>
            <TableHead class="w-0">
              <span class="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="patient in patients" :key="patient.id">
            <TableCell data-stack="title" class="font-semibold">
              {{ patient.name }}
            </TableCell>
            <TableCell data-label="ID" class="tabular-nums">
              {{ patient.displayId }}
            </TableCell>
            <TableCell data-label="Deleted">
              {{ formatTime(patient.deletedAt) }}
            </TableCell>
            <TableCell data-stack="actions">
              <Button
                variant="outline"
                size="sm"
                :disabled="restore.isPending.value"
                @click="onRestore(patient.id, patient.name)"
              >
                <PhArrowCounterClockwise aria-hidden="true" />
                {{ restoringId === patient.id ? 'Restoring…' : 'Restore' }}
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </section>
  </div>
</template>
