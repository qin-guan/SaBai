<script setup lang="ts">
import { PhCaretRight, PhNewspaper, PhSignOut, PhUserCircle } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { createClickBurst, versionWhisperFor } from '~/utils/easterEggs'

const route = useRoute()

const { isMobile, setOpenMobile, state } = useSidebar()
const { user, isAdmin } = useCurrentUser()

/** The pages nested under an entry that this user may open. */
const childrenOf = (item: NavItem) => (item.children ?? []).filter(child => !child.adminOnly || isAdmin.value)

// Nested pages are hidden while the desktop sidebar is collapsed to icons; the
// parent's icon then stands for its whole section.
const iconsOnly = computed(() => !isMobile.value && state.value === 'collapsed')
const isParentActive = (item: NavItem) =>
  iconsOnly.value || !childrenOf(item).length ? isInNavSection(item, route) : route.path === item.href

// A section opens when you are in it, and can be opened or closed by hand.
const openSections = ref(new Set<string>())
watch(() => route.path, () => {
  for (const item of ALL_NAV_ITEMS) {
    if (item.children && isInNavSection(item, route))
      openSections.value.add(item.href)
  }
}, { immediate: true })
function toggleSection(item: NavItem) {
  if (!openSections.value.delete(item.href))
    openSections.value.add(item.href)
}
const subMenuId = (item: NavItem) => `nav-sub-${item.href.replace(/\W+/g, '-')}`

// Close the mobile drawer after navigating.
watch(() => route.fullPath, () => {
  if (isMobile.value)
    setOpenMobile(false)
})

const signOut = useSignOut()

const versionConfig = useRuntimeConfig().public

// Quiet easter eggs: brand taps whisper "សបាយ"; version taps thank the volunteer.
const showSabaiWhisper = ref(false)
let sabaiWhisperTimer: ReturnType<typeof setTimeout> | undefined
const brandBurst = createClickBurst(7, 2500)
const versionBurst = createClickBurst(5, 2500)

function onBrandClick() {
  if (!brandBurst()) return
  showSabaiWhisper.value = true
  clearTimeout(sabaiWhisperTimer)
  sabaiWhisperTimer = setTimeout(() => {
    showSabaiWhisper.value = false
  }, 3200)
}

function onVersionClick() {
  if (!versionBurst()) return
  toast.message(versionWhisperFor(), { duration: 3500 })
}

onBeforeUnmount(() => clearTimeout(sabaiWhisperTimer))
</script>

<template>
  <Sidebar collapsible="icon">
    <SidebarHeader class="border-b border-sidebar-border">
      <NuxtLink
        :to="paths.home()"
        class="flex items-center gap-2 px-1 py-1 font-bold group-data-[collapsible=icon]:justify-center"
        data-testid="sidebar-brand"
        @click="onBrandClick"
      >
        <img src="/favicon.ico" alt="" class="size-7 shrink-0 bg-chrome p-1">
        <span class="min-w-0 truncate text-sm group-data-[collapsible=icon]:hidden">
          Project Sa'bai
          <span
            v-if="showSabaiWhisper"
            class="mt-0.5 block truncate text-[10px] font-normal tracking-wide text-muted-foreground"
            data-testid="sabai-whisper"
            aria-hidden="true"
          >សបាយ · take it easy</span>
        </span>
      </NuxtLink>
    </SidebarHeader>
    <SidebarContent>
      <SidebarGroup v-for="group in NAV_GROUPS" :key="group.label">
        <SidebarGroupLabel>{{ group.label }}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem v-for="item in group.items" :key="item.href">
              <SidebarMenuButton
                as-child
                :is-active="isParentActive(item)"
                :tooltip="navLabelOf(item)"
              >
                <NuxtLink
                  :to="item.href"
                  :aria-current="isParentActive(item) ? 'page' : undefined"
                >
                  <component :is="item.icon" aria-hidden="true" />
                  <span class="flex-1">{{ navLabelOf(item) }}</span>
                </NuxtLink>
              </SidebarMenuButton>
              <template v-if="childrenOf(item).length">
                <SidebarMenuAction
                  :aria-expanded="openSections.has(item.href)"
                  :aria-controls="subMenuId(item)"
                  :aria-label="`${openSections.has(item.href) ? 'Hide' : 'Show'} pages under ${navLabelOf(item)}`"
                  @click="toggleSection(item)"
                >
                  <PhCaretRight
                    weight="bold"
                    class="transition-transform motion-reduce:transition-none"
                    :class="openSections.has(item.href) && 'rotate-90'"
                    aria-hidden="true"
                  />
                </SidebarMenuAction>
                <SidebarMenuSub v-show="openSections.has(item.href)" :id="subMenuId(item)">
                  <SidebarMenuSubItem v-for="child in childrenOf(item)" :key="child.href">
                    <SidebarMenuSubButton as-child :is-active="isNavItemActive(child, route)">
                      <NuxtLink
                        :to="child.href"
                        :aria-current="isNavItemActive(child, route) ? 'page' : undefined"
                      >
                        <component :is="child.icon" aria-hidden="true" />
                        <span>{{ navLabelOf(child) }}</span>
                      </NuxtLink>
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                </SidebarMenuSub>
              </template>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
    <SidebarFooter class="border-t border-sidebar-border">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            as-child
            :is-active="route.path === paths.changelog()"
            tooltip="Changelog"
          >
            <NuxtLink
              :to="paths.changelog()"
              :aria-current="route.path === paths.changelog() ? 'page' : undefined"
            >
              <PhNewspaper aria-hidden="true" />
              <span>Changelog</span>
            </NuxtLink>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <SidebarMenuButton
            as-child
            :is-active="route.path === paths.account()"
            :tooltip="user ? `My account (${user.nickname})` : 'My account'"
            class="h-auto min-h-8 py-1"
          >
            <NuxtLink :to="paths.account()">
              <PhUserCircle aria-hidden="true" />
              <span class="flex min-w-0 flex-1 flex-col leading-tight">
                <span class="truncate">{{ user?.nickname ?? 'My account' }}</span>
                <span v-if="user" class="truncate text-xs text-muted-foreground">{{ user.userName }}</span>
              </span>
            </NuxtLink>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <SidebarMenuButton tooltip="Sign out" @click="signOut">
            <PhSignOut aria-hidden="true" />
            <span>Sign out</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
      <p
        class="px-2 pb-1 text-xs leading-none text-muted-foreground select-all group-data-[collapsible=icon]:hidden"
        :title="appVersionTitle(versionConfig)"
        data-testid="app-version"
        @click="onVersionClick"
      >
        {{ appVersionLabel(versionConfig) }}
      </p>
    </SidebarFooter>
  </Sidebar>
</template>
