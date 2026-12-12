<script setup lang="ts">
import { PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { deleteVillageCode } from '~/offline/mutations/villageCodes'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

useHead({ title: "Village codes · Sa'Bai" })

const { isAdmin } = useCurrentUser()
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
  <div class="flex flex-col gap-4">
    <PageHeader
      title="Village codes"
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: paths.settings() }, { label: 'Village codes' }]"
    >
      <template #actions>
        <Button @click="openEdit(null)">
          <PhPlus aria-hidden="true" /> New village code
        </Button>
      </template>
    </PageHeader>

    <FixedVillageSettings v-if="isAdmin" />

    <!-- The page title already names the list: the strip on top holds its one filter and how many there are. -->
    <div>
      <FilterBar>
        <div class="flex items-center gap-2 touch:min-h-11">
          <Checkbox id="show-hidden" v-model="showHidden" />
          <Label for="show-hidden">Show hidden</Label>
        </div>
        <template v-if="data" #count>
          <span role="status">{{ codes.length }} {{ codes.length === 1 ? 'village' : 'villages' }}</span>
        </template>
      </FilterBar>

      <section aria-label="Village codes" class="border border-border bg-card">
        <StateMessage v-if="!data && isError" kind="error" :message="describeLoadError(error, 'Couldn\'t load village codes.')" />
        <StateMessage v-else-if="!data && isPending" kind="loading" message="Loading village codes…" />
        <Table v-else class="grid-table stack-table">
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Color</TableHead>
              <TableHead>Status</TableHead>
              <TableHead class="text-right">
                <span class="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="code in codes" :key="code.id">
              <TableCell data-stack="title" class="font-mono font-semibold">
                {{ code.code }}
              </TableCell>
              <TableCell data-label="Name">
                {{ code.name }}
              </TableCell>
              <TableCell data-label="Color">
                <span class="inline-flex items-center gap-2">
                  <span class="size-3.5 border border-border" :style="{ backgroundColor: code.colorHex }" aria-hidden="true" />
                  <span class="font-mono text-muted-foreground">{{ code.colorHex }}</span>
                </span>
              </TableCell>
              <!-- A visible code is the ordinary state (plain text); a hidden one is the exception (a chip). -->
              <TableCell data-label="Status">
                <span v-if="code.isVisible" class="text-xs text-muted-foreground touch:text-sm">Active</span>
                <StatusBadge v-else tone="neutral">
                  Hidden
                </StatusBadge>
              </TableCell>
              <TableCell data-stack="actions">
                <div class="flex items-center justify-end gap-1">
                  <Button size="sm" variant="ghost" :aria-label="`Edit ${code.name}`" @click="openEdit(code)">
                    <PhPencilSimple aria-hidden="true" /> Edit
                  </Button>
                  <RowActionsMenu :label="`More actions for ${code.name}`">
                    <DropdownMenuItem variant="destructive" class="touch:min-h-11 touch:text-sm" @select="openDelete(code)">
                      <PhTrash aria-hidden="true" /> Delete
                    </DropdownMenuItem>
                  </RowActionsMenu>
                </div>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </section>
    </div>

    <VillageCodeDialog v-if="mode === 'editing'" :village="active" @close="close" />
    <AppDialog v-if="mode === 'deleting' && active" title="Delete village code?" size="sm" @close="close">
      <p>Code: <span class="font-mono font-semibold">{{ active.code }}</span></p>
      <p>Name: {{ active.name }}</p>
      <template #footer>
        <Button variant="outline" @click="close">
          Cancel
        </Button>
        <Button variant="destructive" :disabled="remove.isPending.value" @click="confirmDelete(active)">
          <PhTrash aria-hidden="true" /> {{ remove.isPending.value ? 'Deleting…' : 'Delete village code' }}
        </Button>
      </template>
    </AppDialog>
  </div>
</template>
