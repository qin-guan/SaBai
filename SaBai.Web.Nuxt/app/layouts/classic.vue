<script setup lang="ts">
/**
 * Old design: SaBai.Web's default layout (`withDefaultLayout` and what `_app`
 * renders around the page): village and patient providers, sidebar, the
 * toaster next to the page, and the broadcast listener.
 */
import { cloneVNode, Fragment, isVNode, type FunctionalComponent, type VNode } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { useClassicDesign } from '~/classic/composables/useClassicDesign'
import { provideVillageCode } from '~/classic/lib/context/VillageCodeContext'
import { providePatients } from '~/classic/lib/context/PatientsContext'
import SidebarLayout from '~/classic/components/layouts/SidebarLayout.vue'
import BroadcastListener from '~/classic/components/BroadcastListener.vue'
import { Toaster } from '~/classic/lib/toast'
import { paths } from '~/classic/utils/paths'

useClassicDesign()
provideVillageCode()
providePatients()

/**
 * Force remounts only for patient routes to avoid stale-detail flashes when
 * navigating between dynamic patient pages (e.g. /patient/1 -> /patient/2):
 * there the page's key is the whole URL (`key={router.asPath}` in `_app`).
 * Every other page is keyed by its route pattern, so it stays mounted (and
 * keeps its state) when only a parameter changes, as a Next.js page does.
 */
const pageKey = (route: RouteLocationNormalizedLoaded) =>
  route.path.startsWith(paths.patient()) ? route.fullPath : (route.matched.at(-1)?.path ?? route.path)

/** The layout's slot (app.vue's <NuxtPage>), with that key; adds no element. */
const withPageKey = (vnodes: VNode[]): VNode[] =>
  vnodes.flatMap((vnode) => {
    if (vnode.type === Fragment && Array.isArray(vnode.children))
      return withPageKey(vnode.children.filter(isVNode))
    return typeof vnode.type === 'object' ? cloneVNode(vnode, { pageKey }) : vnode
  })
const ClassicPage: FunctionalComponent = (_props, { slots }) => withPageKey(slots.default?.() ?? [])
</script>

<template>
  <SidebarLayout>
    <ClassicPage><slot /></ClassicPage>
    <Toaster />
  </SidebarLayout>
  <BroadcastListener />
</template>
