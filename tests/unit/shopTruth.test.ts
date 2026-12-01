// @vitest-environment jsdom
/** What the shop screens say must follow what really happened in the (demo) shop and what its owner set. */
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { backdropTint, contrast, mix, MUTED_TEXT, PAGE } from '../../src/brand/color'
import { DEFAULT_BRAND } from '../../src/brand/defaults'
import { themeVars } from '../../src/brand/theme'
import { activeProducts, getProduct, setCatalog, settings } from '../../src/data/catalog'
import { mapCatalog, mapSettings } from '../../src/data/serverCatalog'
import { createDemoBackend } from '../../src/demo/backend'
import { loadDb, mutate, resetDemo, setDemoAdmin } from '../../src/demo/db'
import { t } from '../../src/i18n'
import { orderNotices } from '../../src/lib/notices'
import { fromServerOrder, newAttemptId, type Order } from '../../src/lib/orders'
import { sanitizePickupOrder, type PickupOrder } from '../../src/lib/pickup'
import { addLine, lineLimit, MAX_LINES, sanitizeBasket, type QuickLine } from '../../src/lib/quickBasket'

const backend = createDemoBackend()
const refreshCatalog = async () => setCatalog(mapCatalog(await backend.catalog()), 'server')
const contact = { name: 'Sinov Mijoz', phone: '+998901112233', address: 'Toshkent, Chilonzor 9, 12-uy', comment: '' }
/** `n` different products that can be ordered now */
const lines = (n: number): QuickLine[] =>
  activeProducts()
    .flatMap((p) => { const v = p.variants.find((x) => x.qty > 0); return v ? [{ productId: p.id, size: v.size, color: v.color, qty: 1 }] : [] })
    .slice(0, n)
const myOrders = async () => (await backend.myOrders()).map(fromServerOrder).filter((o): o is Order => o !== null)
const myPickups = async () => (await backend.pickupOrders()).map(sanitizePickupOrder).filter((o): o is PickupOrder => o !== null)

beforeEach(async () => {
  resetDemo()
  setDemoAdmin(true)
  await refreshCatalog()
})

describe('store pickup settings reach the customer', () => {
  it('sends the address, hours, phone and line limit the owner entered', async () => {
    mutate((db) => Object.assign(db.settings.pickup, { storeAddress: 'Samarqand, 1-uy', storeHours: '09:00-18:00', storePhone: '+998 66 000 00 00', maxLines: 4 }))
    await refreshCatalog()
    expect(settings.pickup).toEqual({ maxLines: 4, storeAddress: 'Samarqand, 1-uy', storeHours: '09:00-18:00', storePhone: '+998 66 000 00 00' })
  })
  it('ignores an unusable line limit', () => {
    for (const maxLines of [0, 51, -1, 2.5, '3', null]) expect(mapSettings({ pickup: { maxLines } }).pickup?.maxLines, String(maxLines)).toBeNull()
    expect(mapSettings({}).pickup).toBeUndefined()
  })
  it("the basket stops at the shop's own limit, and at the default when none is set", async () => {
    mutate((db) => { db.settings.pickup.maxLines = 2 })
    await refreshCatalog()
    expect(lineLimit()).toBe(2)
    const [a, b, c] = lines(3)
    expect(addLine([a, b], c, getProduct)).toEqual({ ok: false, reason: 'lines', max: 2 })
    expect(sanitizeBasket([a, b, c], getProduct)).toHaveLength(2)
    setCatalog({ ...mapCatalog(await backend.catalog()), settings: mapSettings({}) }, 'server')
    expect(lineLimit()).toBe(MAX_LINES)
  })
  it('a limit above ten really allows more lines', async () => {
    mutate((db) => { db.settings.pickup.maxLines = 12 })
    await refreshCatalog()
    expect(sanitizeBasket(lines(12), getProduct)).toHaveLength(12)
  })
})

describe('order status told to the customer', () => {
  it("carries the shop's cancellation reason and the time of the change", async () => {
    const placed = fromServerOrder((await backend.placeOrder({ idempotencyKey: newAttemptId(), source: 'cart', contact, items: lines(1) })).order)!
    expect(placed.cancelReason).toBeUndefined()
    await backend.adminPost('order', { action: 'set_status', id: placed.id, status: 'cancelled', note: 'Omborda nuqson aniqlandi' })
    const after = (await myOrders()).find((o) => o.id === placed.id)!
    expect(after.status).toBe('cancelled')
    expect(after.cancelReason).toBe('Omborda nuqson aniqlandi')
    expect(Date.parse(after.updatedAt!)).toBeGreaterThanOrEqual(Date.parse(after.createdAt))
  })
  it('a reason is never attached to an order that is not cancelled', () => {
    const raw = { id: '3f2b8f1e-6c3a-4c9a-9a39-0f1f6d9b2a11', orderNumber: 'BRD-1', status: 'new', source: 'cart', createdAt: '2026-11-06T10:00:00Z', contact, subtotal: 1, deliveryFee: null, deliveryPending: true, total: 1, items: [{ productId: 'p', name: 'x', size: 'M', color: 'c', colorHex: '#000000', qty: 1, unitPrice: 1 }], cancelReason: 'x', updatedAt: 'not a date' }
    const o = fromServerOrder(raw)!
    expect(o.cancelReason).toBeUndefined()
    expect(o.updatedAt).toBeUndefined()
  })
  it('has its own headline for every status', () => {
    const headlines = (['new', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled'] as const).map((s) => t(`order.headline.${s}`))
    expect(new Set(headlines).size).toBe(6)
    for (const h of headlines) expect(h).not.toMatch(/order\.headline/)
  })
})

describe('notifications come from the real orders only', () => {
  it('is empty without orders', () => expect(orderNotices([], [])).toEqual([]))
  it('lists both kinds, newest change first, each linking to its own order', async () => {
    const placed = fromServerOrder((await backend.placeOrder({ idempotencyKey: newAttemptId(), source: 'cart', contact, items: lines(1) })).order)!
    const orders = await myOrders()
    const pickups = await myPickups()
    const notices = orderNotices(orders, pickups)
    expect(notices).toHaveLength(orders.length + pickups.length)
    expect(notices[0]).toMatchObject({ id: placed.id, kind: 'cart', to: `/buyurtma/${placed.id}`, title: 'order.headline.new' })
    expect(notices.map((n) => Date.parse(n.at))).toEqual([...notices.map((n) => Date.parse(n.at))].sort((a, b) => b - a))
    for (const n of notices) expect(n.to).toBe(`${n.kind === 'cart' ? '/buyurtma' : '/tezkor-buyurtma'}/${n.id}`)
  })
  it('never shows a draft that was not sent to the shop', async () => {
    const [o] = await myOrders()
    expect(orderNotices([{ ...o, sync: 'local_only' }], [])).toEqual([])
  })
})

describe('demo admin', () => {
  it('finds a product by SKU', async () => {
    const product = loadDb().products.find((p) => p.variants.some((v) => v.sku))!
    const sku = product.variants.find((v) => v.sku)!.sku!
    const res = (await backend.adminGet('products', { q: sku })) as { products: { id: string }[] }
    expect(res.products.map((p) => p.id)).toContain(product.id)
  })
  it('keeps the reason of a stock correction and shows it in the inventory', async () => {
    const v = loadDb().products[0].variants[0]
    const to = v.quantity + 5
    await backend.adminPost('inventory', { action: 'adjust', variantId: v.id, mode: 'add', value: 5, reason: 'Yangi partiya' })
    const res = (await backend.adminGet('inventory', { q: loadDb().products[0].name, limit: 200 })) as { items: { variantId: string; quantity: number; lastChange: unknown }[] }
    expect(res.items.find((r) => r.variantId === v.id)).toMatchObject({ quantity: to, lastChange: { from: v.quantity, to, reason: 'Yangi partiya' } })
  })
})

describe('the backdrop stays light enough for text with any brand colour', () => {
  const css = readFileSync('src/index.css', 'utf8')
  const steps = ['00', '33', '66', '99', 'CC', 'FF']
  const colors = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)))
  it('uses the same page and text colours as the stylesheet', () => {
    expect(css).toContain(`--color-stone: ${MUTED_TEXT.toLowerCase()}`)
    expect(css).toContain(`background: ${PAGE.toLowerCase()};`)
  })
  it('keeps the default backdrop exactly as designed', () => {
    const v = themeVars(DEFAULT_BRAND)
    expect(v['--brand-primary-glow']).toBe(DEFAULT_BRAND.primary)
    expect(v['--brand-secondary-glow']).toBe(DEFAULT_BRAND.secondary)
  })
  it('keeps muted text at 4.5:1 on the strongest tint of any colour', () => {
    for (const c of colors) {
      const v = themeVars({ ...DEFAULT_BRAND, primary: c, secondary: c })
      expect(contrast(MUTED_TEXT, mix(PAGE, v['--brand-primary-glow'], 0.34)), c).toBeGreaterThanOrEqual(4.5)
      expect(contrast(MUTED_TEXT, mix(PAGE, v['--brand-secondary-glow'], 0.24)), c).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('does not touch a colour that is already light', () => expect(backdropTint('#FFF59D', 0.34)).toBe('#FFF59D'))
})
