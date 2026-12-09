<script setup lang="ts">
import { PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

/**
 * The optional "How easy was …?" card shown among the toasts after a main
 * action. Choosing a number sends the rating at once; the comment box that
 * follows is optional too. Left alone, the card goes away by itself.
 */
const props = defineProps<{ action: FeedbackAction }>()
const emit = defineEmits<{
  rate: [rating: number, comment?: string]
  close: []
  stop: []
}>()

const rating = ref<number | null>(null)
const comment = ref('')
const sent = ref(false)
const commentId = useId()

// Goes away by itself unless someone starts using it.
let timer: number | undefined = window.setTimeout(() => emit('close'), FEEDBACK_VISIBLE_MS)
function keepOpen() {
  window.clearTimeout(timer)
  timer = undefined
}
onBeforeUnmount(keepOpen)

function rate(value: number) {
  keepOpen()
  rating.value = value
  emit('rate', value)
}

function sendComment() {
  const text = comment.value.trim()
  if (rating.value !== null && text)
    emit('rate', rating.value, text)
  sent.value = true
  timer = window.setTimeout(() => emit('close'), 1500)
}
</script>

<template>
  <section
    aria-label="Rate the app"
    class="w-full border border-border bg-popover p-3 text-popover-foreground shadow-lg"
    data-feedback-prompt
    @focusin="keepOpen"
    @pointerdown="keepOpen"
  >
    <div class="flex items-start justify-between gap-2">
      <p class="min-w-0 text-sm font-semibold break-words">
        <template v-if="sent">
          Thank you.
        </template>
        <template v-else-if="rating === null">
          How easy was {{ FEEDBACK_ACTIONS[props.action] }}?
        </template>
        <template v-else>
          Thanks. Anything to add?
        </template>
      </p>
      <button type="button" class="-m-1 flex size-7 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground touch:size-11 touch:-m-2.5" @click="emit('close')">
        <PhX class="size-4" aria-hidden="true" /><span class="sr-only">Close</span>
      </button>
    </div>

    <template v-if="!sent && rating === null">
      <p class="text-xs text-muted-foreground">
        You can skip this. Your answer helps us improve the app.
      </p>
      <div role="group" aria-label="Rating from 1 (very hard) to 5 (very easy)" class="mt-2 grid grid-cols-5 gap-1.5">
        <button
          v-for="r in FEEDBACK_RATINGS"
          :key="r.value"
          type="button"
          class="h-9 border border-band-border bg-card text-sm font-bold tabular-nums text-chrome hover:bg-accent touch:h-11"
          :aria-label="`${r.value}, ${r.label}`"
          :title="r.label"
          :data-feedback-rating="r.value"
          @click="rate(r.value)"
        >
          {{ r.value }}
        </button>
      </div>
      <div aria-hidden="true" class="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>Very hard</span><span>Very easy</span>
      </div>
      <button type="button" class="mt-2 text-xs text-muted-foreground underline hover:text-foreground touch:min-h-11 touch:text-sm" data-feedback-stop @click="emit('stop')">
        Don't ask me again
      </button>
    </template>

    <form v-else-if="!sent" class="mt-2 grid gap-2" @submit.prevent="sendComment">
      <p class="text-xs text-muted-foreground">
        You gave it {{ rating }} out of 5. Add a comment if you like, but please leave out patient details.
      </p>
      <label :for="commentId" class="sr-only">Comment (optional)</label>
      <Textarea :id="commentId" v-model="comment" rows="2" :maxlength="FEEDBACK_COMMENT_MAX" placeholder="What made it easy or hard? (optional)" data-feedback-comment />
      <div class="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" @click="emit('close')">
          Skip
        </Button>
        <Button type="submit" size="sm" :disabled="!comment.trim()">
          Send
        </Button>
      </div>
    </form>
  </section>
</template>
