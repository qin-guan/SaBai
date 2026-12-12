<script setup lang="ts">
import { PhFloppyDisk } from '@phosphor-icons/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { saBaiAPIEndpointsClinicSettingsUpdatePutEndpoint } from '@sabai/sdk/clients'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

/**
 * Admin only. Sets one village for the whole site: while it is on, every new
 * registration and visit uses it and staff are not asked to choose. Turning it
 * off gives back the per-device choice. Needs a connection (the API enforces it).
 */
const queryClient = useQueryClient()
const { data: settings, isPending, isError, error } = useClinicSettings()
const { data: villages } = useVillageCodesList(false)

const enabled = ref(false)
const villageId = ref('')
const dirty = ref(false)

watch(settings, (s) => {
  if (!s || dirty.value) return
  enabled.value = s.fixedVillageEnabled
  villageId.value = s.fixedVillageCodeId ?? ''
}, { immediate: true })

const options = computed(() => {
  const list = villages.value?.villageCodes ?? []
  const current = settings.value
  // The saved village stays selectable even if it were hidden since.
  if (current?.fixedVillageCodeId && !list.some(v => v.id === current.fixedVillageCodeId)) {
    return [...list, { id: current.fixedVillageCodeId, code: current.fixedVillageCode ?? '', name: current.fixedVillageName ?? '' }]
  }
  return list
})

const missingVillage = computed(() => enabled.value && !villageId.value)

const save = useMutation({
  mutationFn: () =>
    saBaiAPIEndpointsClinicSettingsUpdatePutEndpoint({
      ...apiConfig,
      body: { fixedVillageEnabled: enabled.value, fixedVillageCodeId: villageId.value || null },
      throwOnError: true,
    }),
  onSuccess: async () => {
    dirty.value = false
    await queryClient.invalidateQueries({ queryKey: queryKeys.clinicSettings() })
    toast.success(enabled.value ? 'All new registrations will use this village.' : 'Staff can choose the village again.')
  },
  onError: err => toast.error(describeLoadError(err, 'Couldn\'t save the setting. It needs a connection.')),
})

function markDirty() {
  dirty.value = true
}
</script>

<template>
  <AppPanel title="Village for new registrations" description="Use one village for every new patient and visit instead of letting staff choose.">
    <StateMessage v-if="!settings && isError" kind="error" :message="describeLoadError(error, 'Couldn\'t load the setting.')" />
    <StateMessage v-else-if="!settings && isPending" kind="loading" message="Loading…" />
    <form v-else class="flex flex-col gap-3" @submit.prevent="save.mutate()">
      <div class="flex items-center gap-2 touch:min-h-11">
        <Checkbox id="fixed-village-enabled" v-model="enabled" @update:model-value="markDirty" />
        <Label for="fixed-village-enabled">Use the same village for everyone</Label>
      </div>
      <div class="flex max-w-sm flex-col gap-1.5">
        <Label for="fixed-village">Village</Label>
        <NativeSelect id="fixed-village" v-model="villageId" @update:model-value="markDirty">
          <NativeSelectOption value="">
            Choose a village…
          </NativeSelectOption>
          <NativeSelectOption v-for="village in options" :key="village.id" :value="village.id">
            {{ village.name }} ({{ village.code }})
          </NativeSelectOption>
        </NativeSelect>
        <p v-if="missingVillage" class="text-sm text-destructive" role="alert">
          Choose the village to use.
        </p>
        <p v-else-if="!enabled" class="text-xs text-muted-foreground">
          Off: staff choose the village themselves.
        </p>
      </div>
      <div>
        <Button type="submit" :disabled="save.isPending.value || missingVillage || !dirty">
          <PhFloppyDisk aria-hidden="true" /> {{ save.isPending.value ? 'Saving…' : 'Save' }}
        </Button>
      </div>
    </form>
  </AppPanel>
</template>
