<script setup lang="ts">
import { ref } from 'vue'
import { IoMdMenu } from '~/classic/icons'
import LogoTitle from '~/classic/components/LogoTitle.vue'
import SabaiLogo from '~/classic/components/SabaiLogo.vue'
import VillageSelector from '~/classic/components/VillageSelector.vue'
import { useClickOutside } from '~/classic/hooks/useClickOutside'
import SidebarNavButtons from './SidebarNavButtons.vue'

const mobileSidebarOpen = ref(false)
const dropdownRef = useClickOutside<HTMLDivElement>(() => {
  mobileSidebarOpen.value = false
})
</script>

<template>
  <div class="flex h-screen flex-col lg:flex-row">
    <!-- mobile sidebar -->
    <div ref="dropdownRef" class="lg:hidden relative">
      <div class="grid grid-cols-3 w-full p-2 items-center bg-[var(--color-navbar)]">
        <SabaiLogo />
        <div class="flex justify-center">
          <VillageSelector />
        </div>
        <div class="flex justify-end">
          <button
            class="group flex items-center gap-2 p-2 pl-4 rounded-md hover:cursor-pointer"
            @click="mobileSidebarOpen = !mobileSidebarOpen"
          >
            <IoMdMenu class="h-7 w-7 text-white" />
          </button>
        </div>
      </div>
      <div
        data-testid="mobile-sidebar-menu"
        :class="[mobileSidebarOpen ? 'flex' : 'hidden', 'flex-col absolute z-2 w-full p-2 top-full max-h-[70dvh] overflow-y-auto bg-neutral-50 shadow-2xl']"
      >
        <SidebarNavButtons :on-navigate="() => { mobileSidebarOpen = false }" />
      </div>
    </div>
    <!-- desktop sidebar -->
    <div class="hidden lg:flex flex-col min-w-64 shrink-0 overflow-y-auto p-2 gap-6 bg-[var(--color-navbar)]">
      <LogoTitle class-name="m-2" />
      <div class="px-2">
        <VillageSelector />
      </div>
      <SidebarNavButtons />
    </div>
    <!-- Main Content -->
    <main class="w-full overflow-y-auto bg-neutral-75">
      <slot />
    </main>
  </div>
</template>
