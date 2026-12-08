<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsAuthLoginPostEndpointMutationOptions,
  saBaiAPIEndpointsAuthLoginRecoveryCodePostEndpointMutationOptions,
  saBaiAPIEndpointsAuthLoginTwoFactorPostEndpointMutationOptions,
} from '#classic/sdk-hooks'
import type { SaBaiAPIEndpointsAuthSignInResponse } from '@sabai/sdk/types'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage, getApiErrorStatus } from '~/classic/lib/api/errors'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic-blank' })

type Step = 'password' | 'code' | 'recovery'

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const step = ref<Step>('password')
const userName = ref('')
const password = ref('')
const code = ref('')
const rememberMe = ref(false)
const rememberMachine = ref(false)
const error = ref<string | null>(null)

const login = useMutation(
  saBaiAPIEndpointsAuthLoginPostEndpointMutationOptions(apiConfig),
)
const twoFactor = useMutation(
  saBaiAPIEndpointsAuthLoginTwoFactorPostEndpointMutationOptions(apiConfig),
)
const recovery = useMutation(
  saBaiAPIEndpointsAuthLoginRecoveryCodePostEndpointMutationOptions(
    apiConfig,
  ),
)

const submit = (): Promise<SaBaiAPIEndpointsAuthSignInResponse> => {
  if (step.value === 'password') {
    return login.mutateAsync({
      body: {
        userName: userName.value,
        password: password.value,
        rememberMe: rememberMe.value,
      },
    })
  }
  if (step.value === 'recovery') {
    return recovery.mutateAsync({ body: { recoveryCode: code.value } })
  }
  return twoFactor.mutateAsync({
    body: {
      code: code.value,
      rememberMe: rememberMe.value,
      rememberMachine: rememberMachine.value,
    },
  })
}

const handleSubmit = async () => {
  error.value = null

  try {
    const result = await submit()
    if (result.requiresTwoFactor || !result.user) {
      // Password accepted; the account has two-factor on.
      step.value = 'code'
      code.value = ''
      return
    }

    queryClient.clear()
    const { redirectTo } = route.query
    router.push(
      typeof redirectTo === 'string' && redirectTo.startsWith('/')
        ? redirectTo
        : paths.home(),
    )
  }
  catch (err) {
    const status = getApiErrorStatus(err)
    if (step.value !== 'password' && status === 401) {
      error.value = 'That code is not valid.'
    }
    else if (status === 401) {
      error.value = 'Invalid username or password.'
    }
    else {
      error.value = getApiErrorMessage(err, 'Unable to sign in.')
    }
  }
}

const reset = () => {
  step.value = 'password'
  password.value = ''
  code.value = ''
  error.value = null
}

const loading = computed(
  () =>
    login.isPending.value
    || twoFactor.isPending.value
    || recovery.isPending.value,
)

const inputClass
  = 'block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-sm'

/** React's `autoFocus`: focus when the input appears. */
const vAutoFocus = { mounted: (el: HTMLInputElement) => el.focus() }

const valueOf = (event: Event) => (event.target as HTMLInputElement).value
const checkedOf = (event: Event) => (event.target as HTMLInputElement).checked
</script>

<template>
  <div class="relative flex min-h-screen items-center justify-center">
    <img
      alt="Angkor Wat, Cambodia"
      decoding="async"
      data-nimg="fill"
      class="object-cover"
      style="position: absolute; height: 100%; width: 100%; left: 0; top: 0; right: 0; bottom: 0; color: transparent"
      sizes="100vw"
      src="/classic/cambodia-image.webp"
    >
    <div class="absolute inset-0 bg-black/50" />

    <div class="relative z-10 w-full max-w-md px-4">
      <div class="rounded-2xl bg-white px-8 py-10 shadow-2xl">
        <!-- Header -->
        <div class="mb-4 text-center">
          <img
            alt="Sabai logo"
            loading="lazy"
            width="56"
            height="56"
            decoding="async"
            data-nimg="1"
            class="mx-auto mb-4"
            style="color: transparent"
            src="/classic/sabaiLogo.png"
          >
          <h2 class="text-2xl font-bold text-slate-900">Welcome</h2>
          <p class="mt-2 text-sm text-slate-500">
            {{
              step === 'password'
                ? 'Log in to Sabai.'
                : step === 'code'
                  ? 'Enter the 6-digit code from your authenticator app.'
                  : 'Enter one of your saved recovery codes.'
            }}
          </p>
        </div>

        <!-- Form -->
        <form class="space-y-4" @submit.prevent="handleSubmit">
          <template v-if="step === 'password'">
            <div>
              <label
                for="username"
                class="block text-sm font-medium text-slate-700 mb-1"
              >
                Username or email
              </label>
              <input
                id="username"
                name="username"
                autocomplete="username"
                autocapitalize="none"
                required
                :value="userName"
                :class="inputClass"
                @input="userName = valueOf($event)"
              >
            </div>

            <div>
              <label
                for="password"
                class="block text-sm font-medium text-slate-700 mb-1"
              >
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autocomplete="current-password"
                required
                :value="password"
                :class="inputClass"
                placeholder="••••••••"
                @input="password = valueOf($event)"
              >
            </div>

            <label class="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                :ref="(el) => { if (el) (el as HTMLInputElement).checked = rememberMe }"
                @change="rememberMe = checkedOf($event)"
              >
              Keep me signed in on this device
            </label>
          </template>
          <template v-else>
            <div>
              <label
                for="code"
                class="block text-sm font-medium text-slate-700 mb-1"
              >
                {{ step === 'code' ? 'Authentication code' : 'Recovery code' }}
              </label>
              <input
                id="code"
                v-auto-focus
                name="code"
                :inputmode="step === 'code' ? 'numeric' : 'text'"
                autocomplete="one-time-code"
                autocapitalize="none"
                required
                :value="code"
                :class="[inputClass, 'font-mono tracking-widest']"
                @input="code = valueOf($event)"
              >
            </div>
            <label
              v-if="step === 'code'"
              class="flex items-center gap-2 text-sm text-slate-700"
            >
              <input
                type="checkbox"
                :ref="(el) => { if (el) (el as HTMLInputElement).checked = rememberMachine }"
                @change="rememberMachine = checkedOf($event)"
              >
              Don't ask for a code on this device again
            </label>
          </template>

          <!-- ErrorBanner -->
          <div v-if="error" class="rounded-lg bg-red-50 p-3.5 border border-red-100">
            <div class="flex gap-2.5">
              <svg
                class="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fill-rule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clip-rule="evenodd"
                />
              </svg>
              <div>
                <p class="text-sm font-medium text-red-800">Login failed</p>
                <p class="mt-0.5 text-sm text-red-700">{{ error }}</p>
              </div>
            </div>
          </div>

          <button
            type="submit"
            :disabled="loading"
            class="flex w-full justify-center rounded-lg bg-violet-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200"
          >
            {{
              loading
                ? 'Signing in...'
                : step === 'password'
                  ? 'Continue'
                  : 'Verify'
            }}
          </button>

          <div v-if="step !== 'password'" class="flex justify-between text-sm">
            <button
              type="button"
              class="text-violet-700 hover:underline"
              @click="reset"
            >
              Back
            </button>
            <button
              type="button"
              class="text-violet-700 hover:underline"
              @click="code = ''; step = step === 'code' ? 'recovery' : 'code'"
            >
              {{
                step === 'code'
                  ? 'Use a recovery code'
                  : 'Use authenticator code'
              }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
