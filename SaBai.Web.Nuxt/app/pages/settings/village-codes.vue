<script setup lang="ts">
import { PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { deleteVillageCode } from '~/offline/mutations/villageCodes'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

useHead({ title: "Village codes · Sa'Bai" })

const showHidden = ref(false)
const { data, isPending, isError, error } = useVillageCodesList(showHidden)
const codes = computed(() => data.value?.villageCodes ?? [])

const mode = ref<'editing' | 'deleting' | null>(null)
const active = ref<VillageCode | null>(null)

function openEdit(code: VillageCode | null) {
  active.value = code
  mode.value = 'editing'
}
function openDelete(code: VillageCode) {
  active.value = code
  mode.value = 'deleting'
}
function close() {
  mode.value = null
  active.value = null
}

const remove = useOfflineMutation(deleteVillageCode)
async function confirmDelete(village: VillageCode) {
  if (remove.isPending.value)
    return
  try {
    const outcome = await remove.mutateAsync({ id: village.id, code: village.code, name: village.name })
    close()
    notifySaved(outcome, 'Village code deleted.')
  }
  catch (err) {
    console.error(err)
    toast.error(getApiErrorMessage(err, 'Couldn\'t delete the village code. If any visits use it, hide it instead.'))
  }
}
</script>

<template>
  <div>
    <PageHeader
      title="Village codes"
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: paths.settings() }, { label: 'Village codes' }]"
    >
      <template #actions>
        <div class="flex items-center gap-2">
          <Checkbox id="show-hidden" v-model="showHidden" />
          <Label for="show-hidden">Show hidden</Label>
        </div>
        <Button @click="openEdit(null)">
          <PhPlus aria-hidden="true" /> New village code
        </Button>
      </template>
    </PageHeader>

    <AppPanel title="Village codes" flush>
      <StateMessage v-if="!data && isError" kind="error" :message="describeLoadError(error, 'Couldn\'t load village codes.')" />
      <StateMessage v-else-if="!data && isPending" kind="loading" message="Loading village codes..." />
      <Table v-else class="grid-table stack-table">
        <TableHeader>
          <TableRow>
            <TableHead>Code</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Color</TableHead>
            <TableHead>Status</TableHead>
            <TableHead class="text-right">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="code in codes" :key="code.id">
            <TableCell data-label="Code" class="font-mono font-semibold">
              {{ code.code }}
            </TableCell>
            <TableCell data-label="Name">{{ code.name }}</TableCell>
            <TableCell data-label="Color">
              <span class="inline-flex items-center gap-2">
                <span class="size-3.5 border border-border" :style="{ backgroundColor: code.colorHex }" aria-hidden="true" />
                <span class="font-mono text-muted-foreground">{{ code.colorHex }}</span>
              </span>
            </TableCell>
            <TableCell data-label="Status">
              <Badge v-if="code.isVisible" variant="outline" class="border-success/40 bg-success-subtle text-success">
                Active
              </Badge>
              <Badge v-else variant="outline">
                Hidden
              </Badge>
            </TableCell>
            <TableCell data-stack="actions">
              <div class="flex justify-end gap-1">
                <Button size="sm" variant="outline" :aria-label="`Edit ${code.name}`" @click="openEdit(code)">
                  <PhPencilSimple aria-hidden="true" /> Edit
                </Button>
                <Button size="sm" variant="destructive" :aria-label="`Delete ${code.name}`" @click="openDelete(code)">
                  <PhTrash aria-hidden="true" /> Delete
                </Button>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </AppPanel>

    <VillageCodeDialog v-if="mode === 'editing'" :village="active" @close="close" />
    <AppDialog v-if="mode === 'deleting' && active" title="Delete village code?" size="sm" @close="close">
      <p>Code: <span class="font-mono font-semibold">{{ active.code }}</span></p>
      <p>Name: {{ active.name }}</p>
      <template #footer>
        <Button variant="outline" @click="close">
          Cancel
        </Button>
        <Button variant="destructive" :disabled="remove.isPending.value" @click="confirmDelete(active)">
          <PhTrash aria-hidden="true" /> {{ remove.isPending.value ? 'Deleting...' : 'Delete village code' }}
        </Button>
      </template>
    </AppDialog>
  </div>
</template>
