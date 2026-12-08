<script setup lang="ts">
import { useQueryClient } from '@tanstack/vue-query'
import { endSession } from '~/classic/lib/api/session'
import {
  AiOutlineSetting,
  AiOutlineUser,
  BsEyeglasses,
  FaStethoscope,
  FaTooth,
  GiMedicines,
  GiNotebook,
  HiOutlineArrowTrendingUp,
  IoMdNotificationsOutline,
  LuScanFace,
  MdMonitorHeart,
  PiSignOutFill,
} from '~/classic/icons'
import { paths } from '~/classic/utils/paths'
import { getAppVersionLabel, getAppVersionTitle } from '~/classic/lib/appVersion'

/** The navigation of SidebarLayout (its desktop sidebar and its mobile menu). */
defineProps<{
  onNavigate?: () => void
}>()

const route = useRoute()
const router = useRouter()

const queryClient = useQueryClient()

const handleSignOut = async () => {
  await endSession()
  queryClient.clear()
  router.push(paths.login())
}

// Not in SaBai.Web: the way from the old design to the new one.
const { switchToNew } = useDesignPreference()

const navigation = [
  { name: 'Scan Face', href: paths.scanFace(), icon: LuScanFace },
  { name: 'Patient', href: paths.patient(), icon: AiOutlineUser },
  { name: 'Vitals', href: paths.vitals(), icon: MdMonitorHeart },
  { name: 'Vision', href: paths.vision(), icon: BsEyeglasses },
  { name: 'Consults', href: paths.consults(), icon: FaStethoscope },
  { name: 'Dental', href: paths.dental(), icon: FaTooth },
  {
    name: 'Referrals',
    href: paths.referrals(),
    icon: HiOutlineArrowTrendingUp,
  },
  {
    name: 'Medication Stock',
    href: paths.medicationStock(),
    icon: GiMedicines,
  },
  {
    name: 'Orders',
    href: paths.orders(),
    icon: GiNotebook,
  },
  {
    name: 'Notifications',
    href: paths.notifications(),
    icon: IoMdNotificationsOutline,
  },
  {
    name: 'Settings',
    href: paths.settings(),
    icon: AiOutlineSetting,
  },
]

const isSelected = (href: string) =>
  route.path == href || route.path.startsWith(`${href}/`)

const appVersionLabel = getAppVersionLabel()
const appVersionTitle = getAppVersionTitle()
</script>

<template>
  <div class="flex flex-1 flex-col">
    <div class="flex flex-1 flex-col gap-2">
      <NuxtLink
        v-for="item in navigation"
        :key="item.name"
        :to="item.href"
        :class="['group flex items-center gap-2 p-2 pl-4 rounded-md', isSelected(item.href) ? 'bg-secondary-50' : '', 'hover:bg-secondary-75 hover:shadow-md']"
        @click="onNavigate?.()"
      >
        <component :is="item.icon" class="h-5 w-5 text-gray-500 group-hover:text-gray-800" />
        <span class="text-gray-500 group-hover:text-gray-800">{{ item.name }}</span>
      </NuxtLink>
    </div>
    <button
      class="group flex items-center gap-2 p-4 rounded-md hover:cursor-pointer"
      @click="handleSignOut"
    >
      <PiSignOutFill class="h-5 w-5 text-gray-500 group-hover:text-gray-800" />
      <span class="text-gray-500 group-hover:text-gray-800">Sign out</span>
    </button>
    <p
      class="px-4 pb-2 text-[10px] leading-none text-gray-400/70 select-all"
      :title="appVersionTitle"
      data-testid="app-version"
    >
      {{ appVersionLabel }}
    </p>
    <button
      type="button"
      class="self-start px-4 pb-2 text-[10px] leading-none text-gray-400 hover:text-gray-500 hover:underline hover:cursor-pointer"
      data-testid="try-new-design"
      @click="switchToNew()"
    >
      Try the new design
    </button>
  </div>
</template>
