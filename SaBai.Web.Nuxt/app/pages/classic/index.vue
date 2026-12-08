<script setup lang="ts">
import { onMounted } from 'vue'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic' })

const router = useRouter()

onMounted(() => {
  router.push(paths.patient())
})
</script>

<template>
  <!-- renders nothing -->
  <div v-if="false" />
</template>
