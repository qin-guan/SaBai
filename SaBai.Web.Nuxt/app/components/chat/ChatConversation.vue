<script setup lang="ts">
import {
  PhArrowsClockwise,
  PhBell,
  PhPaperPlaneRight,
  PhTrash,
  PhWarning,
  PhWarningCircle,
} from '@phosphor-icons/vue'
import type { Component } from 'vue'
import { toast } from 'vue-sonner'
import type { SaBaiAPIDomainBroadcastSeverityKey } from '@sabai/sdk/types'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { BroadcastItem } from '~/composables/useBroadcasts'

/**
 * The clinic conversation: every broadcast, oldest at the top, and a box to
 * send one. A message goes to every staff member, in the app and as a push
 * notification to their devices. Its severity colours it (and the toast and
 * notification staff get), so a critical message stands out.
 */
const { items, isOwn, markSeen, isLoading, isError: queryFailed, error, refetch } = useChatConversation()
const { isAdmin } = useCurrentUser()
const sendMutation = useSendBroadcast()
const publishMutation = usePublishBroadcast()
const deleteMutation = useDeleteBroadcast()

const days = computed(() => chatDays(items.value, isOwn))
const isError = computed(() => queryFailed.value && !items.value.length)

const SEVERITIES: { value: SaBaiAPIDomainBroadcastSeverityKey, label: string, hint: string, icon: Component, tone: string }[] = [
  { value: 'info', label: 'Info', hint: 'An ordinary message', icon: PhBell, tone: 'text-chrome' },
  { value: 'warning', label: 'Warning', hint: 'Needs attention soon', icon: PhWarning, tone: 'text-warning' },
  { value: 'critical', label: 'Critical', hint: 'Needs attention now', icon: PhWarningCircle, tone: 'text-destructive' },
]
const severityOf = (value: string) => SEVERITIES.find(s => s.value === value) ?? SEVERITIES[0]!

// Composer
const text = ref('')
const severity = ref<SaBaiAPIDomainBroadcastSeverityKey>('info')
const composer = ref<HTMLTextAreaElement>()
const composerId = useId()
const hintId = useId()
const tooLong = computed(() => text.value.trim().length > CHAT_BODY_MAX)
const canSend = computed(() => !!text.value.trim() && !tooLong.value && !sendMutation.isPending.value)

/** Grows with the text up to about six lines, then scrolls. */
function autosize() {
  const el = composer.value
  if (!el)
    return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`
}
watch(text, () => nextTick(autosize))

async function send() {
  if (!canSend.value)
    return
  const { title, body } = splitChatMessage(text.value)
  try {
    await sendMutation.mutateAsync({ title, body, severity: severity.value })
    text.value = ''
    severity.value = 'info'
    nextTick(() => scrollToEnd('smooth'))
  }
  catch (err) {
    toast.error(describeLoadError(err, 'Couldn\'t send the message.'))
    // Created but not published: it shows as "Not sent" with a retry.
    await refetch()
  }
}

function onComposerKeydown(event: KeyboardEvent) {
  const mod = event.ctrlKey || event.metaKey
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    // Keeps Ctrl+Enter from also saving the form on the page behind.
    event.stopPropagation()
    void send()
  }
  else if (mod && (event.key === 's' || event.key === 'S')) {
    event.preventDefault()
    event.stopPropagation()
  }
}

async function retry(item: BroadcastItem) {
  try {
    await publishMutation.mutateAsync(item.id)
  }
  catch (err) {
    toast.error(describeLoadError(err, 'Couldn\'t send the message.'))
  }
}

// Delete
const toDelete = ref<BroadcastItem | null>(null)
const canDelete = (item: BroadcastItem) => isOwn(item) || isAdmin.value

async function confirmDelete() {
  if (!toDelete.value)
    return
  try {
    await deleteMutation.mutateAsync(toDelete.value.id)
    toDelete.value = null
  }
  catch (err) {
    toast.error(describeLoadError(err, 'Couldn\'t delete the message.'))
  }
}

// Scrolling: start at the newest message, and follow new ones unless reading further up.
const scroller = ref<HTMLElement>()
let pinned = true

function scrollToEnd(behavior: ScrollBehavior = 'auto') {
  scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior })
}

function onScroll() {
  const el = scroller.value
  if (el)
    pinned = el.scrollHeight - el.scrollTop - el.clientHeight < 48
}

// Read out messages from others that arrive while the chat is open (there is no toast then).
const announcement = ref('')
let newestShown = newestId(items.value)
watch(items, (now) => {
  const newest = newestId(now)
  const arrived = now.filter(x => newestShown && newest && x.id > newestShown && x.publishedAt && !isOwn(x))
  if (arrived.length)
    announcement.value = arrived.map(x => `${chatSenderLabel(x)}: ${chatMessageParts(x).text}`).join('. ')
  newestShown = newest
  if (pinned)
    nextTick(() => scrollToEnd())
})

// On screen, so everything loaded is seen (also what arrives while it is open).
watch(items, () => markSeen(), { immediate: true })

onMounted(() => {
  scrollToEnd()
  autosize()
})

function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

function fullTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div
      ref="scroller"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background px-3 py-2"
      @scroll.passive="onScroll"
    >
      <StateMessage v-if="isLoading && !items.length" kind="loading" message="Loading messages…" />
      <div v-else-if="isError" class="flex flex-col items-center gap-2 py-6">
        <StateMessage kind="error" :message="describeLoadError(error, 'Couldn\'t load the messages.')" />
        <Button variant="outline" size="sm" @click="() => refetch()">
          <PhArrowsClockwise aria-hidden="true" /> Try again
        </Button>
      </div>
      <p v-else-if="!days.length" class="px-4 py-10 text-center text-sm text-muted-foreground">
        No messages yet. A message here goes to every staff member, on screen and as a notification on their devices.
      </p>

      <section v-for="day in days" :key="day.key" :aria-label="chatDayLabel(day.key)">
        <p class="my-2 flex justify-center" aria-hidden="true">
          <span class="border border-border bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground touch:text-xs">
            {{ chatDayLabel(day.key) }}
          </span>
        </p>
        <ol class="flex flex-col gap-2">
          <li
            v-for="item in day.items"
            :key="item.id"
            class="group flex flex-col"
            :class="isOwn(item) ? 'items-end' : 'items-start'"
          >
            <div class="flex max-w-[85%] items-baseline gap-1.5 px-0.5 text-[11px] text-muted-foreground touch:text-xs">
              <span v-if="!isOwn(item)" class="truncate font-semibold text-foreground">{{ chatSenderLabel(item) }}</span>
              <span v-else class="sr-only">You</span>
              <time :datetime="item.createdAt" :title="fullTime(item.createdAt)" class="shrink-0 tabular-nums">{{ timeOf(item.createdAt) }}</time>
            </div>
            <div class="flex max-w-[85%] items-start gap-1" :class="isOwn(item) && 'flex-row-reverse'">
              <div
                class="min-w-0 border px-2.5 py-1.5 text-sm break-words whitespace-pre-line"
                :class="[
                  item.severity === 'critical'
                    ? 'border-destructive bg-destructive-subtle text-destructive'
                    : item.severity === 'warning'
                      ? 'border-warning-border bg-warning-subtle text-warning'
                      : isOwn(item)
                        ? 'border-chrome bg-chrome text-white'
                        : 'border-border bg-card text-card-foreground',
                  !item.publishedAt && 'border-dashed opacity-80',
                ]"
              >
                <p
                  v-if="item.severity !== 'info'"
                  class="mb-0.5 flex items-center gap-1 text-[11px] font-bold tracking-wide uppercase touch:text-xs"
                >
                  <component :is="severityOf(item.severity).icon" class="size-3.5" aria-hidden="true" />
                  {{ severityOf(item.severity).label }}
                </p>
                <template v-for="parts in [chatMessageParts(item)]" :key="item.id">
                  <p v-if="parts.heading" class="font-semibold">
                    {{ parts.heading }}
                  </p>
                  <p>{{ parts.text }}</p>
                </template>
              </div>
              <button
                v-if="canDelete(item)"
                type="button"
                class="mt-0.5 flex size-7 shrink-0 items-center justify-center text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:text-destructive focus-visible:opacity-100 touch:size-11 touch:opacity-100"
                :aria-label="`Delete message: ${item.title}`"
                @click="toDelete = item"
              >
                <PhTrash class="size-4" aria-hidden="true" />
              </button>
            </div>
            <p v-if="!item.publishedAt" class="mt-0.5 flex items-center gap-2 text-[11px] text-destructive touch:text-xs">
              Not sent.
              <button
                type="button"
                class="font-semibold underline underline-offset-2 touch:min-h-11"
                :disabled="publishMutation.isPending.value"
                @click="retry(item)"
              >
                {{ publishMutation.isPending.value ? 'Sending…' : 'Send again' }}
              </button>
            </p>
          </li>
        </ol>
      </section>
    </div>

    <p class="sr-only" aria-live="polite">
      {{ announcement }}
    </p>

    <form
      class="shrink-0 border-t border-border bg-card p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      @submit.prevent="send"
    >
      <label :for="composerId" class="sr-only">Message to all staff</label>
      <div class="flex items-end gap-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button
              type="button"
              variant="outline"
              size="icon"
              class="shrink-0 touch:size-11"
              :class="severityOf(severity).tone"
              :aria-label="`Severity: ${severityOf(severity).label}. Change`"
              :title="`Severity: ${severityOf(severity).label}`"
            >
              <component :is="severityOf(severity).icon" :weight="severity === 'info' ? 'regular' : 'fill'" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" class="w-56">
            <DropdownMenuLabel>How urgent is it?</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup v-model="severity">
              <DropdownMenuRadioItem v-for="s in SEVERITIES" :key="s.value" :value="s.value">
                <component :is="s.icon" class="size-4" :class="s.tone" aria-hidden="true" />
                <span class="flex flex-col">
                  <span>{{ s.label }}</span>
                  <span class="text-xs text-muted-foreground">{{ s.hint }}</span>
                </span>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <textarea
          :id="composerId"
          ref="composer"
          v-model="text"
          rows="1"
          enterkeyhint="send"
          :aria-describedby="hintId"
          :aria-invalid="tooLong || undefined"
          placeholder="Message all staff…"
          class="max-h-40 min-h-9 min-w-0 flex-1 resize-none border border-input bg-background px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive touch:min-h-11 touch:py-2.5 touch:text-base"
          data-chat-autofocus
          @keydown="onComposerKeydown"
        />
        <Button
          type="submit"
          size="icon"
          class="shrink-0 touch:size-11"
          :disabled="!canSend"
          :aria-label="sendMutation.isPending.value ? 'Sending' : 'Send to all staff'"
          title="Send to all staff (Enter)"
        >
          <PhPaperPlaneRight :weight="canSend ? 'fill' : 'regular'" aria-hidden="true" />
        </Button>
      </div>
      <p :id="hintId" class="mt-1 px-0.5 text-[11px] text-muted-foreground touch:text-xs">
        <template v-if="tooLong">
          <span class="text-destructive">Too long: use {{ CHAT_BODY_MAX }} characters or fewer.</span>
        </template>
        <template v-else>
          Goes to every staff device.
          <span class="hidden kb:inline">Enter to send, Shift+Enter for a new line.</span>
        </template>
      </p>
    </form>

    <AppDialog
      v-if="toDelete"
      title="Delete message?"
      size="sm"
      @close="toDelete = null"
    >
      <p class="text-sm">
        Delete <strong>"{{ toDelete.title }}"</strong> for everyone? Notifications already on staff devices stay there.
      </p>
      <template #footer>
        <Button variant="outline" @click="toDelete = null">
          Cancel
        </Button>
        <Button variant="destructive" :disabled="deleteMutation.isPending.value" @click="confirmDelete">
          <PhTrash aria-hidden="true" />
          {{ deleteMutation.isPending.value ? 'Deleting…' : 'Delete message' }}
        </Button>
      </template>
    </AppDialog>
  </div>
</template>
