import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrast, fillFor, mix, onColor, TEXT_SURFACE } from '../../src/brand/color'
import { DEFAULT_BRAND, PRESETS } from '../../src/brand/defaults'
import { themeVars } from '../../src/brand/theme'

const css = readFileSync('src/index.css', 'utf8')
const token = (name: string) => new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1].toUpperCase()
// 6 x 6 x 6 colour cube plus the presets
const steps = ['00', '33', '66', '99', 'CC', 'FF']
const colors = [...steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`))), ...PRESETS.flatMap((p) => [p.primary, p.secondary])]

describe('WCAG AA for any brand colour', () => {
  it('text on a filled button reaches 4.5:1', () => {
    for (const c of colors) expect(contrast(onColor(c), fillFor(c)), c).toBeGreaterThanOrEqual(4.5)
  })
  it('keeps 4.5:1 under the light reflex where the label starts', () => {
    // reflex: 14% white at the top fading out at 42% of the height; text begins about 30% down, so about 4% white
    for (const c of colors) if (onColor(c) === '#FFFFFF') expect(contrast('#FFFFFF', mix(fillFor(c), '#FFFFFF', 0.04)), c).toBeGreaterThanOrEqual(4.5)
  })
  it('changes the fill only as much as needed', () => {
    expect(fillFor('#172B3A')).toBe('#172B3A')
    expect(fillFor('#FFF59D')).toBe('#FFF59D') // light colour: dark text instead
    expect(contrast('#FFFFFF', fillFor(DEFAULT_BRAND.primary))).toBeLessThan(5.2)
  })
  it('brand-coloured text and muted grey text are readable on the darkest part of the backdrop', () => {
    for (const c of colors) expect(contrast(themeVars({ ...DEFAULT_BRAND, primary: c })['--brand-primary-ink'], TEXT_SURFACE), c).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token('--color-stone'), TEXT_SURFACE)).toBeGreaterThanOrEqual(4.5)
  })
  it('the stylesheet defaults equal the computed default theme', () => {
    for (const [name, value] of Object.entries(themeVars(DEFAULT_BRAND))) if (name !== '--brand-primary-edge' && name !== '--brand-secondary-edge') expect(token(name), name).toBe(value.toUpperCase())
  })
})
