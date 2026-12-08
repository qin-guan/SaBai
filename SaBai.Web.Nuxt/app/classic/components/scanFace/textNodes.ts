import { createTextVNode, type FunctionalComponent } from 'vue'

/**
 * Renders each part as its own text node, as React does for
 * `{a}{" "}{b}` (Vue templates merge adjacent text into one node).
 */
export const TextNodes: FunctionalComponent<{ parts: string[] }> = (props) =>
  props.parts.map((part) => createTextVNode(part))
TextNodes.props = ['parts']
