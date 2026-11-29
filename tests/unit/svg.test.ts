// @vitest-environment jsdom
import { Blob as NodeBlob } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import cases from '../fixtures/svg-cases.json'
import { LogoError, readLogo } from '../../src/brand/logo'
import { isSafeCss, MAX_SVG_ELEMENTS, sanitizeSvg } from '../../src/brand/svg'

const wrap = (body: string, attrs = 'viewBox="0 0 200 50"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`
const clean = async (text: string) => {
  const r = await sanitizeSvg(text)
  if (!r.ok) throw new Error(r.reason)
  return r.svg
}

describe('SVG logo sanitizer: dangerous files are rejected', () => {
  it.each(Object.entries(cases.unsafeBodies))('%s', async (_name, body) => {
    expect(await sanitizeSvg(wrap(body))).toEqual({ ok: false, reason: 'unsafe' })
  })
  it.each(Object.entries(cases.unsafeFiles))('%s', async (_name, text) => {
    expect(await sanitizeSvg(text)).toEqual({ ok: false, reason: 'unsafe' })
  })
  it('too many elements', async () => {
    expect(await sanitizeSvg(wrap('<rect/>'.repeat(MAX_SVG_ELEMENTS + 1)))).toEqual({ ok: false, reason: 'unsafe' })
  })
  it.each(Object.entries(cases.brokenFiles))('broken: %s', async (_name, text) => {
    expect(await sanitizeSvg(text)).toEqual({ ok: false, reason: 'broken' })
  })
  it('reaches the upload form as an error code', async () => {
    const file = new NodeBlob([wrap('<script/>')]) as unknown as Blob
    await expect(readLogo(file)).rejects.toMatchObject(new LogoError('unsafe'))
  })
})

describe('SVG logo sanitizer: ordinary logos survive', () => {
  it.each(Object.entries(cases.safeFiles))('%s', async (_name, text) => {
    const out = await clean(text)
    expect(out).toMatch(/^<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    // geometry and proportions are untouched
    for (const attr of ['viewBox', 'width', 'height', 'preserveAspectRatio']) {
      const before = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement.getAttribute(attr)
      expect(new DOMParser().parseFromString(out, 'image/svg+xml').documentElement.getAttribute(attr), attr).toBe(before)
    }
    // every drawing element is still there, with its name spelled the same way
    const drawn = (s: string) => Array.from(new DOMParser().parseFromString(s, 'image/svg+xml').getElementsByTagName('*'))
      .filter((el) => el.namespaceURI === 'http://www.w3.org/2000/svg' && !['a', 'g', 'animate', 'metadata'].includes(el.localName) && !el.closest('metadata'))
      .map((el) => el.localName)
    expect(drawn(out)).toEqual(drawn(text))
    expect(await clean(out)).toBe(out) // stable: cleaning twice changes nothing
  })
  it('keeps ids, internal references and the style sheet', async () => {
    const a = await clean(cases.safeFiles['gradients and internal references'])
    for (const part of ['id="title"', 'url(#title)', 'gradientUnits="userSpaceOnUse"', 'gradientTransform="rotate(8)"', 'href="#dot"', 'xlink:href="#dot"', 'stop-opacity="0.5"']) expect(a).toContain(part)
    expect(await clean(cases.safeFiles['Illustrator style sheet and doctype'])).toContain('.st0{fill:#D94B59;}')
    expect(await clean(cases.safeFiles['embedded raster image'])).toContain('href="data:image/png;base64,')
  })
  it('drops editor data, comments, animation and link wrappers but keeps what they draw', async () => {
    const ink = await clean(cases.safeFiles['Inkscape editor data'])
    expect(ink).not.toMatch(/inkscape:label|namedview|metadata|creativecommons|nodetypes|<!--/)
    expect(ink).toContain('transform="translate(4,4)"')
    const linked = await clean(cases.safeFiles['harmless link and animation'])
    expect(linked).not.toMatch(/<a[\s>]|<animate/)
    expect(linked).toContain('transform="translate(5,5)"')
    expect(linked).toContain('fill="#4F46C8"')
  })
  it('the rebuild keeps only drawing elements and attributes (second layer)', async () => {
    const out = await clean(wrap('<rect width="5" height="5" ping="https://evil.example/" formaction="x"/><bogus x="1"/><view id="v"/>'))
    expect(out).toContain('<rect width="5" height="5"')
    expect(out).not.toMatch(/ping|formaction|evil|bogus/)
  })
  it('CSS rule: only references inside the file and embedded images or fonts', () => {
    for (const ok of ['fill:url(#a)', 'fill:url("#a")', "fill:url( '#a' ) ;stroke:url(#b)", '@font-face{font-family:x;src:url(data:application/x-font-woff;charset=utf-8;base64,AAAA) format("woff")}', 'background:url(data:image/png;base64,AAAA)', 'paint-order:stroke', 'rgb(0 0 0 / 50%)'])
      expect(isSafeCss(ok), ok).toBe(true)
    for (const bad of ['url(a.png)', 'url(//x)', 'url(https://x)', 'url(#a', '@charset "x";', '@namespace x url(#a);', 'behavior:url(#a)', '-moz-binding:url(#a)', 'x:image("a.png")', 'a\\62', '@font-facex{}'])
      expect(isSafeCss(bad), bad).toBe(false)
  })
})
