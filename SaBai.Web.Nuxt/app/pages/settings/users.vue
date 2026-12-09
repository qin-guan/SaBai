<script setup lang="ts">
import {
  PhClockCounterClockwise,
  PhKey,
  PhLock,
  PhLockOpen,
  PhPencilSimple,
  PhPlus,
  PhShieldCheck,
  PhShieldSlash,
  PhUsersThree,
} from '@phosphor-icons/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import {
  saBaiAPIEndpointsAuthUsersLockPostEndpoint,
  saBaiAPIEndpointsAuthUsersResetTwoFactorPostEndpoint,
  saBaiAPIEndpointsAuthUsersUnlockPostEndpoint,
} from '@sabai/sdk/clients'
import type { StaffUserStatus } from '~/composables/useStaffUsers'
import type { TagMatchMode } from '~/utils/patient'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

definePageMeta({ requiresAdmin: true })
useHead({ title: "Staff users · Sa'Bai" })

const { data, isLoading, isError: queryFailed, error: loadError } = useStaffUsersList()
const isError = computed(() => queryFailed.value && !data.value)
const { user: me } = useCurrentUser()

const filter = ref('')
const selectedTags = ref<string[]>([])
const tagMatchMode = ref<TagMatchMode>('any')
const selectedStatuses = ref<StaffUserStatus[]>([])

const availableStaffTags = computed(() =>
  collectUniqueTags((data.value ?? []).map(u => u.tags)),
)

const hasActiveFilters = computed(
  () =>
    !!filter.value ||
    selectedTags.value.length > 0 ||
    selectedStatuses.value.length > 0,
)

function clearFilters() {
  filter.value = ''
  selectedTags.value = []
  selectedStatuses.value = []
}

const users = computed(() => {
  const q = cleanKhmerText(filter.value)
  const all = (data.value ?? []).filter(
    u =>
      matchesTags(u.tags, selectedTags.value, tagMatchMode.value) &&
      matchesStaffUserStatus(u, selectedStatuses.value),
  )
  if (!q)
    return all
  return all.filter(u =>
    [u.nickname, u.userName, u.email ?? '', ...u.roles, ...(u.tags ?? [])].some(x => matchesSearchText(x, q)),
  )
})

type Mode = 'edit' | 'bulk' | 'password' | 'lock' | 'unlock' | 'reset-2fa'
const mode = ref<Mode | null>(null)
const active = ref<StaffUser | null>(null)
function open(next: Mode, user: StaffUser | null) {
  active.value = user
  mode.value = next
}
function close() {
  mode.value = null
  active.value = null
}

const queryClient = useQueryClient()
function action(run: (id: string) => Promise<unknown>, success: (u: StaffUser) => string, failure: string) {
  return useMutation({
    mutationFn: (user: StaffUser) => run(user.id),
    onSuccess: (_, user) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.staffUsers() })
      toast.success(success(user))
      close()
    },
    onError: err => toast.error(describeLoadError(err, failure)),
  })
}
const lock = action(
  id => saBaiAPIEndpointsAuthUsersLockPostEndpoint({ ...apiConfig, path: { id }, throwOnError: true }),
  u => `${u.nickname} locked and signed out.`,
  'Couldn\'t lock the account.',
)
const unlock = action(
  id => saBaiAPIEndpointsAuthUsersUnlockPostEndpoint({ ...apiConfig, path: { id }, throwOnError: true }),
  u => `${u.nickname} can sign in again.`,
  'Couldn\'t unlock the account.',
)
const resetTwoFactor = action(
  id => saBaiAPIEndpointsAuthUsersResetTwoFactorPostEndpoint({ ...apiConfig, path: { id }, throwOnError: true }),
  u => `Two-factor turned off for ${u.nickname}.`,
  'Couldn\'t reset two-factor.',
)

function lockedLabel(user: StaffUser) {
  if (isLockedByAdmin(user))
    return 'Locked'
  const until = user.lockoutEnd ? new Date(user.lockoutEnd) : null
  return until ? `Locked until ${until.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Locked'
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader
      title="Staff users"
      description="Everyone who can sign in to the app."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Settings', to: paths.settings() }, { label: 'Staff users' }]"
      class="mb-0!"
    >
      <template #actions>
        <Button variant="outline" @click="open('bulk', null)">
          <PhUsersThree aria-hidden="true" /> Add many
        </Button>
        <Button @click="open('edit', null)">
          <PhPlus aria-hidden="true" /> New staff user
        </Button>
      </template>
    </PageHeader>

    <!-- One set of filters, on top of the table they filter (the column headings stay plain). -->
    <div>
      <FilterBar>
        <Input v-model="filter" type="search" placeholder="Filter by name, username, role, tag…" aria-label="Filter staff users" class="w-full bg-card sm:w-64" />
        <TagFilter
          v-model="selectedTags"
          v-model:match-mode="tagMatchMode"
          :available-tags="availableStaffTags"
        />
        <StatusFilter
          v-model="selectedStatuses"
          :options="STAFF_USER_STATUS_OPTIONS"
          label="Status"
        />
        <Button
          v-if="hasActiveFilters"
          variant="ghost"
          size="sm"
          class="text-xs touch:h-10"
          @click="clearFilters"
        >
          Reset
        </Button>
        <template v-if="data" #count>
          <span role="status">{{ users.length }} {{ users.length === 1 ? 'user' : 'users' }}</span>
        </template>
      </FilterBar>

      <section aria-label="Staff" class="border border-border bg-card">
        <StateMessage v-if="isLoading" kind="loading" message="Loading staff users…" />
        <StateMessage v-else-if="isError" kind="error" :message="describeLoadError(loadError, 'Couldn\'t load staff users.')" />
        <template v-else>
          <Table class="grid-table stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Username</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>Tags</TableHead>
                <TableHead>Status</TableHead>
                <TableHead class="text-right">
                  <span class="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody v-if="users.length > 0">
              <TableRow v-for="user in users" :key="user.id">
                <TableCell data-stack="title" class="font-semibold">
                  {{ user.nickname }}
                  <span v-if="user.id === me?.id" class="font-normal text-muted-foreground">(you)</span>
                </TableCell>
                <TableCell data-label="Username" class="font-mono">
                  {{ user.userName }}
                </TableCell>
                <TableCell data-label="Email">
                  {{ user.email ?? '—' }}
                </TableCell>
                <TableCell data-label="Roles">
                  <span class="flex flex-wrap gap-1">
                    <StatusBadge
                      v-for="role in user.roles"
                      :key="role"
                      :tone="role === ADMIN_ROLE ? 'info' : 'neutral'"
                    >
                      {{ role }}
                    </StatusBadge>
                  </span>
                </TableCell>
                <TableCell data-label="Tags">
                  <PatientTagBadges
                    v-model:selected-tags="selectedTags"
                    :tags="user.tags"
                    show-empty
                  />
                </TableCell>
                <!-- Only the exceptions are chips (locked, needs a password); an active account is plain text. -->
                <TableCell data-label="Status">
                  <span class="flex flex-wrap items-center gap-1">
                    <StatusBadge v-if="user.isLocked" tone="danger">
                      <PhLock class="size-3.5" aria-hidden="true" /> {{ lockedLabel(user) }}
                    </StatusBadge>
                    <StatusBadge v-else-if="!user.hasPassword" tone="warning">
                      Needs password
                    </StatusBadge>
                    <span v-else class="text-xs text-muted-foreground touch:text-sm">Active</span>
                    <StatusBadge v-if="user.twoFactorEnabled" tone="neutral" title="Two-factor authentication is on">
                      <PhShieldCheck class="size-3.5" aria-hidden="true" /> 2FA
                    </StatusBadge>
                  </span>
                </TableCell>
                <!--
                  Edit, plus the account's next step when it has one (unlock it, give it a password). Everything else,
                  and locking, is in the "⋯" menu, so a column of rows is not a wall of buttons.
                -->
                <TableCell data-stack="actions">
                  <div class="flex items-center justify-end gap-1">
                    <Button
                      v-if="user.isLocked"
                      size="sm"
                      variant="outline"
                      :aria-label="`Unlock ${user.nickname}`"
                      @click="open('unlock', user)"
                    >
                      <PhLockOpen aria-hidden="true" /> Unlock
                    </Button>
                    <Button
                      v-else-if="!user.hasPassword"
                      size="sm"
                      variant="outline"
                      :aria-label="`Set password for ${user.nickname}`"
                      @click="open('password', user)"
                    >
                      <PhKey aria-hidden="true" /> Set password
                    </Button>
                    <Button size="sm" variant="ghost" :aria-label="`Edit ${user.nickname}`" @click="open('edit', user)">
                      <PhPencilSimple aria-hidden="true" /> Edit
                    </Button>
                    <RowActionsMenu :label="`More actions for ${user.nickname}`">
                      <DropdownMenuItem as-child class="touch:min-h-11 touch:text-sm">
                        <NuxtLink :to="paths.settingsAuditLog({ userId: user.id })">
                          <PhClockCounterClockwise aria-hidden="true" /> Audit log
                        </NuxtLink>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        v-if="user.isLocked || user.hasPassword"
                        class="touch:min-h-11 touch:text-sm"
                        @select="open('password', user)"
                      >
                        <PhKey aria-hidden="true" /> Set password
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        v-if="user.twoFactorEnabled"
                        variant="destructive"
                        class="touch:min-h-11 touch:text-sm"
                        @select="open('reset-2fa', user)"
                      >
                        <PhShieldSlash aria-hidden="true" /> Reset two-factor
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        v-if="!user.isLocked && user.id !== me?.id"
                        variant="destructive"
                        class="touch:min-h-11 touch:text-sm"
                        @select="open('lock', user)"
                      >
                        <PhLock aria-hidden="true" /> Lock account
                      </DropdownMenuItem>
                    </RowActionsMenu>
                  </div>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <div v-if="users.length === 0" class="flex flex-col items-center gap-2 px-3 py-10 text-center">
            <p class="text-xs text-muted-foreground touch:text-sm" role="status">
              No staff users match.
            </p>
            <Button v-if="hasActiveFilters" size="sm" variant="outline" @click="clearFilters">
              Clear filters
            </Button>
          </div>
        </template>
      </section>
    </div>

    <StaffUserDialog v-if="mode === 'edit'" :user="active" @close="close" />
    <StaffBulkCreateDialog v-if="mode === 'bulk'" @close="close" />
    <SetPasswordDialog v-if="mode === 'password' && active" :user="active" @close="close" />

    <AppDialog v-if="mode === 'lock' && active" :title="`Lock ${active.nickname}?`" size="sm" @close="close">
      <p>
        <strong>{{ active.userName }}</strong> won't be able to sign in, and any open sessions end within a minute.
        Their records stay as they are. You can unlock the account at any time.
      </p>
      <template #footer>
        <Button variant="outline" @click="close">
          Cancel
        </Button>
        <Button variant="destructive" :disabled="lock.isPending.value" @click="lock.mutate(active)">
          <PhLock aria-hidden="true" /> Lock account
        </Button>
      </template>
    </AppDialog>

    <AppDialog v-if="mode === 'unlock' && active" :title="`Unlock ${active.nickname}?`" size="sm" @close="close">
      <p v-if="isLockedByAdmin(active)">
        <strong>{{ active.userName }}</strong> will be able to sign in again.
      </p>
      <p v-else>
        <strong>{{ active.userName }}</strong> was locked out after too many wrong passwords. Unlocking lets them try again now.
      </p>
      <template #footer>
        <Button variant="outline" @click="close">
          Cancel
        </Button>
        <Button variant="success" :disabled="unlock.isPending.value" @click="unlock.mutate(active)">
          <PhLockOpen aria-hidden="true" /> Unlock
        </Button>
      </template>
    </AppDialog>

    <AppDialog v-if="mode === 'reset-2fa' && active" :title="`Reset two-factor for ${active.nickname}?`" size="sm" @close="close">
      <p>
        For a lost or replaced phone. <strong>{{ active.userName }}</strong> will sign in with only their password and
        can set up a new authenticator in My account.
      </p>
      <template #footer>
        <Button variant="outline" @click="close">
          Cancel
        </Button>
        <Button variant="destructive" :disabled="resetTwoFactor.isPending.value" @click="resetTwoFactor.mutate(active)">
          <PhShieldSlash aria-hidden="true" /> Reset two-factor
        </Button>
      </template>
    </AppDialog>
  </div>
</template>
