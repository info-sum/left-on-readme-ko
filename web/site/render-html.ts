import type { ComponentChildren, VNode } from 'preact'

type Props = Record<string, unknown> & {
  children?: ComponentChildren
  dangerouslySetInnerHTML?: { __html: string }
}

const EMPTY_TAGS = new Set(['br', 'img', 'input', 'link', 'meta', 'path', 'rect', 'stop'])

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')

/**
 * Turns components without state into HTML while we build, so the website shows
 * everything before any script runs.
 * It knows only what the website uses: no hooks, no events, and no style objects.
 */
export function renderHtml(node: ComponentChildren): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (Array.isArray(node)) return node.map(renderHtml).join('')
  if (typeof node !== 'object') return escapeHtml(String(node))

  const { type, props } = node as VNode<Props>
  if (typeof type === 'function') {
    return renderHtml((type as (props: Props) => ComponentChildren)(props))
  }

  const { children, dangerouslySetInnerHTML: raw, ...attributes } = props
  const tag = type + attributesOf(attributes)

  // SVG needs the slash, and HTML ignores it.
  if (EMPTY_TAGS.has(type)) return `<${tag}/>`

  return `<${tag}>${raw ? raw.__html : renderHtml(children)}</${type}>`
}

const attributesOf = (attributes: Record<string, unknown>) =>
  Object.entries(attributes)
    .filter(([, value]) => value !== undefined && value !== null && value !== false)
    .map(([name, value]) =>
      value === true ? ` ${name}` : ` ${name}="${escapeHtml(String(value))}"`,
    )
    .join('')
