<script setup lang="ts">
import { FaSpinner } from '~/classic/icons'
import {
  type ButtonColour,
  type ButtonVariant,
  type ButtonSize,
  getButonTwClassName,
} from './buttonStyles'

/**
 * A customizable button component with support for multiple styles and variants.
 *
 * @param {() => void} [onClick] - Callback function triggered when the button is clicked
 * @param {string} [title] - The text label displayed on the button
 * @slot icon - An icon element to display within the button
 * @param {"button" | "submit" | "reset"} [type="button"] - The HTML button type attribute
 * @param {ButtonColour} [colour="white"] - The color scheme of the button
 * @param {ButtonVariant} [variant="filled"] - The visual style variant of the button @see ButtonVariant
 * @param {ButtonSize} [size="medium"] - The size of the button
 * @param {boolean} [loading=false] - Whether the button is in loading state; disables the button and shows a spinner
 * @param {string} [className] - The classNames of the component
 */
withDefaults(
  defineProps<{
    onClick?: () => void
    type?: 'button' | 'submit' | 'reset'
    title?: string
    colour?: ButtonColour
    variant?: ButtonVariant
    size?: ButtonSize
    loading?: boolean
    disabled?: boolean
    className?: string
  }>(),
  {
    onClick: undefined,
    type: 'button',
    title: undefined,
    colour: 'white',
    variant: 'filled',
    size: 'medium',
    loading: false,
    disabled: false,
    className: '',
  },
)
</script>

<template>
  <button
    :type="type"
    :title="title"
    :disabled="loading || disabled"
    :class="[getButonTwClassName(colour, variant, size), className]"
    @click="onClick"
  >
    <template v-if="loading">
      <FaSpinner class="animate-spin" />
      <p v-if="variant !== 'icon'" class="ml-2">{{ title }}</p>
    </template>
    <template v-else>
      <slot name="icon" />
      <p v-if="variant !== 'icon'">{{ title }}</p>
    </template>
  </button>
</template>
