/**
 * SVG logo sanitizer. The file is read with the same XML parser the browser uses to draw it, then goes through two
 * independent layers:
 *  1. policy: anything active or external REJECTS the file (scripts, event handlers, foreign content, remote or script
 *     URLs, CSS that can load something, DTD entities, stylesheet instructions, "bomb" reference chains);
 *  2. rebuild: what passes is reduced to drawing elements and attributes (DOMPurify's SVG allowlist) and serialized
 *     again. Only that new text is ever stored, never the uploaded one.
 * Browser only (DOMParser). A server that accepts logos from many shops must run its own check as well.
 */
const SVG_NS = 'http://www.w3.org/2000/svg'
const XHTML_NS = 'http://www.w3.org/1999/xhtml'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
const XML_NS = 'http://www.w3.org/XML/1998/namespace'
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/'

export const MAX_SVG_ELEMENTS = 5000
/** elements drawn once every <use> is expanded */
const MAX_SVG_EXPANDED = 20_000

export type SvgResult = { ok: true; svg: string } | { ok: false; reason: 'unsafe' | 'broken' }

const ACTIVE_ELEMENTS = new Set(['script', 'foreignobject', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal', 'audio', 'video', 'handler', 'listener', 'meta', 'link', 'base', 'form'])
const ANIMATION_ELEMENTS = new Set(['animate', 'animatecolor', 'animatemotion', 'animatetransform', 'set', 'discard'])

const INTERNAL_REF = /^\s*#[^\s"'<>]*\s*$/
const RASTER_DATA = /^\s*data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]*$/i
/** the only url() forms allowed in CSS: a reference inside the file, or an embedded raster image or font */
const SAFE_CSS_URL = /^url\(\s*(["']?)\s*(?:#[^"'()\s]+|data:(?:image\/(?:png|jpe?g|webp|gif)|font\/(?:woff2?|ttf|otf)|application\/(?:x-)?font-(?:woff2?|ttf|otf|truetype|opentype));(?:charset=[\w-]+;)?base64,[a-z0-9+/=\s]*)\s*\1\s*\)/i

export function isSafeCss(css: string): boolean {
  if (css.includes('\\')) return false // escapes can spell any of the words below
  if (/@(?!(?:font-face|media|supports|(?:-webkit-)?keyframes)(?![\w-]))/i.test(css)) return false
  if (/expression\s*\(|-moz-binding|behavior\s*:|(?:java|vb)script\s*:|(?:image-set|image|cross-fade|element|paint|src)\s*\(/i.test(css)) return false
  for (const m of css.matchAll(/url\s*\(/gi)) if (!SAFE_CSS_URL.test(css.slice(m.index))) return false
  return true
}

const parse = (text: string): Document | null => {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (!root || doc.getElementsByTagName('parsererror').length) return null
  return root.localName === 'svg' && root.namespaceURI === SVG_NS ? doc : null
}

const hrefOf = (el: Element) => el.getAttribute('href') ?? el.getAttributeNS(XLINK_NS, 'href')

/** true when expanding every <use> stays small and never refers back to itself */
function referencesAreBounded(root: Element, elements: Element[]): boolean {
  const byId = new Map<string, Element>()
  for (const el of elements) {
    const id = el.getAttribute('id')
    if (id && !byId.has(id)) byId.set(id, el)
  }
  const cost = new Map<Element, number>()
  const open = new Set<Element>()
  const measure = (el: Element, depth: number): number => {
    const known = cost.get(el)
    if (known !== undefined) return known
    if (open.has(el) || depth > 200) return Infinity
    open.add(el)
    let n = 1
    for (const child of Array.from(el.children)) n += measure(child, depth + 1)
    if (el.localName === 'use') {
      const target = byId.get((hrefOf(el) ?? '').trim().slice(1))
      if (target) n += measure(target, depth + 1)
    }
    open.delete(el)
    cost.set(el, n)
    return n
  }
  return measure(root, 0) <= MAX_SVG_EXPANDED
}

/** Layer 1: true when nothing in the document is active, external or abusive. */
function passesPolicy(doc: Document): boolean {
  for (const node of Array.from(doc.childNodes)) if (node.nodeType === 7 && /^xml-stylesheet$/i.test(node.nodeName)) return false
  const root = doc.documentElement
  const elements = [root, ...Array.from(root.getElementsByTagName('*'))]
  if (elements.length > MAX_SVG_ELEMENTS) return false

  for (const el of elements) {
    const name = el.localName.toLowerCase()
    if (el.namespaceURI === XHTML_NS || ACTIVE_ELEMENTS.has(name)) return false
    if (ANIMATION_ELEMENTS.has(name) && /href|^\s*on/i.test(el.getAttribute('attributeName') ?? '')) return false
    if (name === 'style' && !isSafeCss(el.textContent ?? '')) return false

    for (const attr of Array.from(el.attributes)) {
      if (attr.namespaceURI === XMLNS_NS) continue
      const key = attr.localName.toLowerCase()
      if (key.startsWith('on')) return false // event handlers, in any namespace
      if (key === 'base' && attr.namespaceURI === XML_NS) return false
      if (key === 'href' || key === 'src') {
        const raster = (name === 'image' || name === 'feimage') && RASTER_DATA.test(attr.value)
        if (attr.value.trim() && !INTERNAL_REF.test(attr.value) && !raster) return false
        continue
      }
      // editor notes in other namespaces (inkscape:…, sodipodi:…) are dropped by the rebuild; descriptive text is not CSS
      if ((attr.namespaceURI && attr.namespaceURI !== XML_NS && attr.namespaceURI !== XLINK_NS) || key === 'aria-label' || key.startsWith('data-')) continue
      if (!isSafeCss(attr.value) || /(?:java|vb)script:|data:text\/html/i.test(attr.value.replace(/[\u0000- ]+/g, ''))) return false
    }
  }
  return referencesAreBounded(root, elements)
}

/** Layer 2a: removes what is harmless but does not belong in a logo (editor data, animation), and unwraps links. */
function simplify(root: Element) {
  for (const el of Array.from(root.getElementsByTagName('*'))) {
    const name = el.localName.toLowerCase()
    if (el.namespaceURI !== SVG_NS || name === 'metadata' || ANIMATION_ELEMENTS.has(name)) el.remove()
  }
  for (const link of Array.from(root.getElementsByTagName('*')).filter((el) => el.localName === 'a')) {
    const group = root.ownerDocument.createElementNS(SVG_NS, 'g')
    for (const attr of Array.from(link.attributes)) if (!attr.namespaceURI && attr.name !== 'href') group.setAttribute(attr.name, attr.value)
    group.append(...Array.from(link.childNodes))
    link.replaceWith(group)
  }
}

export async function sanitizeSvg(text: string): Promise<SvgResult> {
  const unsafe: SvgResult = { ok: false, reason: 'unsafe' }
  const broken: SvgResult = { ok: false, reason: 'broken' }
  // before parsing: no entity definitions and no internal DTD subset
  if (/<!ENTITY/i.test(text) || /<!DOCTYPE[^>]*\[/i.test(text)) return unsafe
  try {
    const doc = parse(text)
    if (!doc) return broken
    if (!passesPolicy(doc)) return unsafe

    const root = doc.documentElement
    simplify(root)
    const { default: createDOMPurify } = await import('dompurify')
    const purify = createDOMPurify(window)
    if (!purify.isSupported) return broken // never store a file that could not be cleaned
    purify.sanitize(root, {
      IN_PLACE: true,
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_TAGS: ['use'], // references are limited to this file by the policy above
      SANITIZE_DOM: false, // ids such as "title" are normal in artwork and url(#…) needs them
    })

    const svg = new XMLSerializer().serializeToString(root)
    // the result must still be a well-formed SVG that passes the same policy
    const again = parse(svg)
    if (!again) return broken
    return passesPolicy(again) ? { ok: true, svg } : unsafe
  } catch {
    return broken
  }
}
