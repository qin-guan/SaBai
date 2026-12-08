import { cloneVNode, h, isVNode, type CSSProperties, type Component, type VNodeChild } from 'vue'
import type { Renderable, Toast } from './types'

export const genId = (() => {
  let count = 0
  return () => {
    return (++count).toString()
  }
})()

export const prefersReducedMotion = (() => {
  // Cache result
  let shouldReduceMotion: boolean | undefined = undefined

  return () => {
    if (shouldReduceMotion === undefined && typeof window !== 'undefined') {
      const mediaQuery = matchMedia('(prefers-reduced-motion: reduce)')
      shouldReduceMotion = !mediaQuery || mediaQuery.matches
    }
    return shouldReduceMotion
  }
})()

/**
 * Turns toast content into something Vue can render: text and VNodes as they
 * are, a component as `<Component :toast="toast" />`.
 */
export const renderValue = (value: Renderable | undefined, toast: Toast): VNodeChild => {
  if (value === null || value === undefined || typeof value === 'boolean') return null
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  // The same VNode is rendered again each time the toaster updates.
  if (isVNode(value)) return cloneVNode(value)
  return h(value as Component, { toast })
}

// The CSS properties React leaves without a unit when given a number.
const UNITLESS = new Set([
  'animationIterationCount', 'aspectRatio', 'borderImageOutset', 'borderImageSlice',
  'borderImageWidth', 'boxFlex', 'boxFlexGroup', 'boxOrdinalGroup', 'columnCount', 'columns',
  'flex', 'flexGrow', 'flexPositive', 'flexShrink', 'flexNegative', 'flexOrder', 'gridArea',
  'gridRow', 'gridRowEnd', 'gridRowSpan', 'gridRowStart', 'gridColumn', 'gridColumnEnd',
  'gridColumnSpan', 'gridColumnStart', 'fontWeight', 'lineClamp', 'lineHeight', 'opacity',
  'order', 'orphans', 'scale', 'tabSize', 'widows', 'zIndex', 'zoom', 'fillOpacity',
  'floodOpacity', 'stopOpacity', 'strokeDasharray', 'strokeDashoffset', 'strokeMiterlimit',
  'strokeOpacity', 'strokeWidth',
])

/**
 * React adds `px` to numeric style values (`{ top: 16 }`); Vue does not. Style
 * objects written the React way keep working through this.
 */
export const withUnits = (style: CSSProperties | undefined): CSSProperties => {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(style ?? {})) {
    result[key] =
      typeof value === 'number' && value !== 0 && !UNITLESS.has(key) && !key.startsWith('--')
        ? `${value}px`
        : value
  }
  return result as CSSProperties
}
