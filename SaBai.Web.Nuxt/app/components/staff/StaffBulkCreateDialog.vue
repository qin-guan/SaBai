<script setup lang="ts">
import { PhCheck, PhCopy, PhDownloadSimple, PhFileArrowUp, PhUsersThree } from '@phosphor-icons/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { saBaiAPIEndpointsAuthUsersBulkCreatePostEndpoint } from '@sabai/sdk/clients'
import type { StaffImportRow } from '~/utils/staffImport'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

/**
 * Create many staff accounts from a pasted or uploaded sheet. Rows are checked
 * as they are typed; the server creates all of them or none. Afterwards the
 * sign-in details are shown once, to copy or download and hand out.
 */
const emit = defineEmits<{ close: [] }>()

const { data: roles } = useStaffRoles()

const text = ref('')
const defaultRoles = ref<string[]>(['member'])
const fileInput = ref<HTMLInputElement>()
/** Server-side rejections of the last attempt, by row index; cleared on any edit. */
const serverErrors = ref(new Map<number, string[]>())
const created = ref<StaffImportRow[] | null>(null)
const credentialsSaved = ref(false)
const closeBlocked = ref(false)

// A generated password stays the same for a username while the sheet is edited.
const generated = new Map<string, string>()
const parsed = computed(() => {
  const result = parseStaffImport(text.value, {
    knownRoles: roles.value ?? [],
    defaultRoles: defaultRoles.value,
  })
  for (const row of result.rows) {
    if (!row.passwordGenerated || !row.userName)
      continue
    const kept = generated.get(row.userName)
    if (kept)
      row.password = kept
    else
      generated.set(row.userName, row.password)
  }
  return result
})
const rows = computed(() =>
  parsed.value.rows.map((row, index) => ({
    ...row,
    errors: [...row.errors, ...(serverErrors.value.get(index) ?? [])],
  })),
)
const invalidCount = computed(() => rows.value.filter(x => x.errors.length > 0).length)
const rolesReady = computed(() => !!roles.value)
const canCreate = computed(
  () => rolesReady.value && rows.value.length > 0 && invalidCount.value === 0 && defaultRoles.value.length > 0,
)

watch([text, defaultRoles], () => {
  serverErrors.value = new Map()
})

function toggleDefaultRole(role: string, on: boolean) {
  defaultRoles.value = on
    ? [...new Set([...defaultRoles.value, role])]
    : defaultRoles.value.filter(x => x !== role)
}

async function readFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file)
    return
  try {
    text.value = (await file.text()).replace(/^﻿/, '')
  }
  catch {
    toast.error('Couldn\'t read that file.')
  }
  finally {
    // Only now: Safari may drop the picked file once the input is cleared.
    input.value = ''
  }
}

function download(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

const queryClient = useQueryClient()
const create = useMutation({
  mutationFn: (batch: StaffImportRow[]) =>
    saBaiAPIEndpointsAuthUsersBulkCreatePostEndpoint({
      ...apiConfig,
      body: {
        users: batch.map(row => ({
          userName: row.userName,
          nickname: row.nickname || undefined,
          email: row.email || undefined,
          password: row.password,
          roles: row.roles,
          tags: row.tags,
        })),
      },
      throwOnError: true,
    }).unwrap(),
  onSuccess: (_, batch) => {
    queryClient.invalidateQueries({ queryKey: queryKeys.staffUsers() })
    queryClient.invalidateQueries({ queryKey: queryKeys.tags() })
    created.value = batch
    toast.success(`${batch.length} staff ${batch.length === 1 ? 'user' : 'users'} created.`)
  },
  onError: (err) => {
    const rowErrors = readBulkCreateRowErrors(err)
    if (rowErrors.size > 0) {
      serverErrors.value = rowErrors
      toast.error('No accounts created. Fix the marked rows and try again.')
    }
    else {
      toast.error(getApiErrorMessage(err, 'Couldn\'t create the staff users.'))
    }
  },
})

function submit() {
  if (canCreate.value && !create.isPending.value)
    create.mutate(parsed.value.rows)
}

async function copyCredentials() {
  try {
    await navigator.clipboard.writeText(
      created.value!.map(x => `${x.userName}\t${x.password}`).join('\n'),
    )
    credentialsSaved.value = true
    toast.success('Usernames and passwords copied.')
  }
  catch {
    toast.error('Couldn\'t copy. Download the file instead.')
  }
}

function downloadCredentials() {
  download(`sabai-new-staff-${new Date().toISOString().slice(0, 10)}.csv`, buildStaffCredentialsCsv(created.value!))
  credentialsSaved.value = true
}

/** The passwords exist only in this dialog, so the first close without saving them is stopped. */
function close() {
  if (created.value && !credentialsSaved.value && !closeBlocked.value) {
    closeBlocked.value = true
    return
  }
  emit('close')
}
</script>

<template>
  <AppDialog
    :title="created ? 'Staff users created' : 'Add many staff users'"
    size="xl"
    @close="close"
  >
    <div v-if="created" class="flex flex-col gap-3">
      <StateMessage
        :kind="closeBlocked && !credentialsSaved ? 'error' : 'warning'"
        :message="closeBlocked && !credentialsSaved
          ? 'You haven\'t copied or downloaded the passwords, and they can\'t be shown again. Save them now, or close again to leave without them.'
          : 'Copy or download these sign-in details now and hand them out. You won\'t see the passwords again. Each person can change theirs in My account.'"
      />
      <div class="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" @click="copyCredentials">
          <PhCopy aria-hidden="true" /> Copy
        </Button>
        <Button size="sm" variant="outline" @click="downloadCredentials">
          <PhDownloadSimple aria-hidden="true" /> Download CSV
        </Button>
      </div>
      <Table class="grid-table stack-table border border-border">
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Username</TableHead>
            <TableHead>Password</TableHead>
            <TableHead>Roles</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="row in created" :key="row.userName">
            <TableCell data-label="Name" class="font-semibold">
              {{ row.nickname || row.userName }}
            </TableCell>
            <TableCell data-label="Username" class="font-mono">
              {{ row.userName }}
            </TableCell>
            <TableCell data-label="Password" class="font-mono select-all">
              {{ row.password }}
            </TableCell>
            <TableCell data-label="Roles">
              {{ row.roles.join(', ') }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>

    <form v-else id="staff-bulk-form" novalidate class="flex flex-col gap-3" @submit.prevent="submit">
      <p>
        One person per line. Paste from a spreadsheet or type values separated by commas. Columns, in order:
        <span class="font-mono">{{ STAFF_IMPORT_COLUMNS.join(', ') }}</span>.
        Only the username is required. Separate several roles or tags with <span class="font-mono">;</span>.
        Leave the password empty to get a random one. You'll see it after the accounts are created.
      </p>
      <div class="flex flex-wrap gap-2">
        <input ref="fileInput" type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" class="sr-only" tabindex="-1" aria-hidden="true" @change="readFile">
        <Button type="button" size="sm" variant="outline" @click="fileInput?.click()">
          <PhFileArrowUp aria-hidden="true" /> Choose CSV file
        </Button>
        <Button type="button" size="sm" variant="outline" @click="download('sabai-staff-template.csv', buildStaffImportTemplate())">
          <PhDownloadSimple aria-hidden="true" /> Download template
        </Button>
      </div>
      <FormField v-slot="{ id, describedby, invalid }" label="Staff list" required :error="parsed.error">
        <Textarea
          :id="id"
          v-model="text"
          :rows="6"
          class="max-h-60 font-mono"
          spellcheck="false"
          autocapitalize="none"
          autocomplete="off"
          placeholder="sokha.nurse, Sokha, sokha@example.org, , nurse;registration, Khmer-speaking"
          :aria-describedby="describedby"
          :aria-invalid="invalid || undefined"
        />
      </FormField>

      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-sm font-semibold">
          Roles for rows without any
        </legend>
        <div class="flex flex-wrap gap-x-4 gap-y-2">
          <div v-for="role in roles ?? []" :key="role" class="flex items-center gap-2">
            <Checkbox
              :id="`bulk-role-${role}`"
              :model-value="defaultRoles.includes(role)"
              @update:model-value="(on) => toggleDefaultRole(role, on === true)"
            />
            <Label :for="`bulk-role-${role}`" :title="ROLE_DESCRIPTIONS[role]">{{ role }}</Label>
          </div>
        </div>
        <p v-if="defaultRoles.length === 0" class="text-xs font-medium text-destructive touch:text-sm" role="alert">
          Choose at least one role.
        </p>
      </fieldset>

      <template v-if="rows.length > 0">
        <p class="text-xs touch:text-sm" :class="invalidCount > 0 ? 'font-medium text-destructive' : 'text-muted-foreground'" role="status">
          {{ rows.length }} {{ rows.length === 1 ? 'row' : 'rows' }}<template v-if="invalidCount > 0">,
            {{ invalidCount }} with problems. Nothing is created until every row is valid.</template><template v-else>,
            ready to create.</template>
        </p>
        <Table class="grid-table stack-table border border-border">
          <TableHeader>
            <TableRow>
              <TableHead>Line</TableHead>
              <TableHead>Username</TableHead>
              <TableHead>Display name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Password</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead>Tags</TableHead>
              <TableHead>Check</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="row in rows" :key="row.line">
              <TableCell data-label="Line" class="tabular-nums text-muted-foreground">
                {{ row.line }}
              </TableCell>
              <TableCell data-label="Username" class="font-mono">
                {{ row.userName || '—' }}
              </TableCell>
              <TableCell data-label="Display name">
                {{ row.nickname || row.userName || '—' }}
              </TableCell>
              <TableCell data-label="Email">
                {{ row.email || '—' }}
              </TableCell>
              <TableCell data-label="Password">
                {{ row.passwordGenerated ? 'Random' : 'From sheet' }}
              </TableCell>
              <TableCell data-label="Roles">
                <span class="flex flex-wrap gap-1">
                  <Badge v-for="role in row.roles" :key="role" variant="outline">{{ role }}</Badge>
                </span>
              </TableCell>
              <TableCell data-label="Tags">
                {{ row.tags.join(', ') || '—' }}
              </TableCell>
              <TableCell data-label="Check" class="whitespace-normal">
                <span v-if="row.errors.length === 0" class="inline-flex items-center gap-1 text-success">
                  <PhCheck aria-hidden="true" /> OK
                </span>
                <ul v-else class="font-medium text-destructive">
                  <li v-for="problem in row.errors" :key="problem">
                    {{ problem }}
                  </li>
                </ul>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </template>
    </form>

    <template #footer>
      <Button v-if="created" @click="close">
        Done
      </Button>
      <template v-else>
        <Button variant="outline" @click="emit('close')">
          Cancel
        </Button>
        <Button type="submit" form="staff-bulk-form" variant="success" :disabled="!canCreate || create.isPending.value">
          <PhUsersThree aria-hidden="true" />
          {{ rows.length > 0 ? `Create ${rows.length} ${rows.length === 1 ? 'user' : 'users'}` : 'Create users' }}
        </Button>
      </template>
    </template>
  </AppDialog>
</template>
