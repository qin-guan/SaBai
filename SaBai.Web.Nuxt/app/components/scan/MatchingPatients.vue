<script setup lang="ts">
import { PhUserFocus } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { matchPercent, splitLatinKhmerName } from '~/utils/scanFace'

/**
 * Searches the face index for patients matching the captured photo. The best
 * match is shown side by side with the photo (BestMatchCard); the rest are
 * listed below as "Other possible matches", and choosing one moves it into
 * the card. "Not them? Register new patient" closes the list.
 *
 * The N shortcut (register) is registered by the page.
 */
const props = defineProps<{ image: string }>()
const emit = defineEmits<{ register: [] }>()

const registrationRemarks = ref('')
const search = useFaceSearch(() => props.image)
const matches = computed(() => search.data.value ?? [])

const selectedId = ref<string | null>(null)
const selected = computed(() => matches.value.find(m => m.id === selectedId.value) ?? matches.value[0])
const others = computed(() => matches.value.filter(m => m.id !== selected.value?.id))

// Age, sex, last visit and village names come from the synced patient and village lists.
const { data: patientData } = usePatientsWithLatestVisit()
const patientsById = computed(() => new Map((patientData.value?.patients ?? []).map(p => [String(p.id), p])))
const { villageCodes } = useVillageCode()
function villageName(code: string | null | undefined) {
  if (!code)
    return null
  return villageCodes.value?.find(v => v.code === code)?.name ?? code
}

function initials(name: string) {
  const words = splitLatinKhmerName(name).primary.split(/\s+/).filter(Boolean)
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words.at(-1)![0] : '')).toUpperCase() || '?'
}
// Soft avatar backgrounds, picked by patient so the same person keeps the same colour.
const AVATAR_TINTS = ['bg-success-subtle text-success', 'bg-accent text-primary', 'bg-muted text-foreground']
function avatarTint(id: string) {
  let hash = 0
  for (const ch of id)
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_TINTS[hash % AVATAR_TINTS.length]
}

// A weak best match is as likely to be someone new: make registering stand out then.
const WEAK_MATCH = 0.7
const weakMatch = computed(() => (matches.value[0]?.similarity ?? 0) < WEAK_MATCH)
// One match or a weak one: the patient may well be new, so the match card shrinks and registering grows.
const likelyNew = computed(() => weakMatch.value || matches.value.length === 1)

function select(id: string) {
  selectedId.value = id
}
</script>

<template>
  <div
    v-if="search.isLoading.value"
    class="rounded-lg border border-border bg-card"
  >
    <StateMessage kind="loading" message="Searching for matches…" />
  </div>
  <div v-else-if="search.isError.value" class="flex flex-col items-start gap-2 rounded-lg border border-border bg-card p-3">
    <StateMessage
      kind="error"
      class="w-full"
      :message="describeLoadError(search.error.value, 'Couldn\'t search by face. Try again, or register the patient by hand.')"
    />
    <!-- Retries with the same photo; searching by name and registering stay available beside this. -->
    <Button variant="outline" size="sm" :disabled="search.isFetching.value" @click="search.refetch()">
      Try again
    </Button>
  </div>
  <template v-else-if="!selected">
    <div class="flex flex-col items-center gap-2 rounded-lg border border-border bg-card py-8 text-center">
      <PhUserFocus class="size-12 text-muted-foreground/50" aria-hidden="true" />
      <p class="text-sm text-muted-foreground" role="status">
        No matching patients found.
      </p>
    </div>
    <RegisterNewPatientCard prominent title="Register new patient" @register="emit('register')" />
  </template>
  <template v-else>
    <BestMatchCard
      :key="selected.id"
      v-model:remarks="registrationRemarks"
      :match="selected"
      :image="props.image"
      :patient="patientsById.get(selected.id)"
      :village-name="villageName(selected.villageCode)"
      :title="selected.id === matches[0]?.id ? (matches.length === 1 ? 'Possible match' : 'Best match') : 'Selected match'"
      :compact="likelyNew"
    />

    <section
      v-if="others.length"
      class="overflow-hidden rounded-lg border border-border bg-card"
      aria-labelledby="other-matches-title"
    >
      <h2 id="other-matches-title" class="border-b border-border px-4 py-2.5 text-xs font-bold tracking-wide text-muted-foreground uppercase">
        Other possible matches
      </h2>
      <ol class="divide-y divide-border">
        <li v-for="match in others" :key="match.id">
          <button
            type="button"
            class="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
            :aria-label="`Show ${match.name}, ${matchPercent(match.similarity)}% match`"
            @click="select(match.id)"
          >
            <span
              class="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-sm font-bold"
              :class="avatarTint(match.id)"
              aria-hidden="true"
            >
              {{ initials(match.name) }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-semibold">{{ splitLatinKhmerName(match.name).primary }}</span>
              <span class="block truncate text-xs text-muted-foreground touch:text-sm">
                <span class="font-semibold text-foreground">{{ match.displayId }}</span>
                <template v-if="patientsById.get(match.id)">
                  · {{ calculateAge(patientsById.get(match.id)!.dateOfBirth) }} y
                  · <span class="capitalize">{{ patientsById.get(match.id)!.gender }}</span>
                </template>
                <template v-if="villageName(match.villageCode)">
                  · {{ villageName(match.villageCode) }}
                </template>
              </span>
            </span>
            <span class="shrink-0 text-sm font-bold text-warning">{{ matchPercent(match.similarity) }}%</span>
          </button>
        </li>
      </ol>
    </section>

    <RegisterNewPatientCard :prominent="likelyNew" @register="emit('register')" />
  </template>
</template>
