<script setup lang="ts">
useHead({ title: "My account · Sa'Bai" })

const { user } = useCurrentUser()
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader
      title="My account"
      description="Your sign-in details. Ask an admin to change your name, username or roles."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'My account' }]"
      class="mb-0!"
    />

    <AppPanel title="Profile">
      <!-- Labels quiet, values read: the same definition-list look as everywhere. -->
      <dl v-if="user" class="grid grid-cols-[max-content_1fr] items-baseline gap-x-4 gap-y-1.5 text-sm">
        <dt class="text-xs font-semibold text-muted-foreground touch:text-sm">
          Name
        </dt>
        <dd class="font-semibold">
          {{ user.nickname }}
        </dd>
        <dt class="text-xs font-semibold text-muted-foreground touch:text-sm">
          Username
        </dt>
        <dd class="font-mono font-semibold">
          {{ user.userName }}
        </dd>
        <dt class="text-xs font-semibold text-muted-foreground touch:text-sm">
          Email
        </dt>
        <dd class="font-semibold">
          {{ user.email ?? '—' }}
        </dd>
        <dt class="text-xs font-semibold text-muted-foreground touch:text-sm">
          Roles
        </dt>
        <dd class="flex flex-wrap gap-1">
          <StatusBadge v-for="role in user.roles" :key="role" tone="neutral">
            {{ role }}
          </StatusBadge>
        </dd>
      </dl>
    </AppPanel>

    <AppPanel title="Password">
      <ChangePasswordForm />
    </AppPanel>

    <AppPanel title="Two-factor authentication">
      <TwoFactorSettings />
    </AppPanel>

    <AppPanel title="Notifications">
      <NotificationSettings />
    </AppPanel>
  </div>
</template>
