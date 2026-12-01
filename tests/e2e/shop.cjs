/* Phone checks that every screen tells the truth and every overlay behaves: admin changes reach the shop, order status,
   notifications, store information, the shop's own limits, sheets / photo viewer, Telegram Back, touch targets.
   Used by demo.cjs; runs in its own browser contexts so it never disturbs the other checks. */
module.exports = async ({ browser, BASE, check, wait, standIn }) => {
  const phone = async (init) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
    await ctx.route('https://images.unsplash.com/**', (r) => r.fulfill(standIn(r.request().url())))
    await ctx.route('**/telegram.org/**', (r) => (init ? r.fulfill({ contentType: 'application/javascript', body: init }) : r.abort()))
    await ctx.addInitScript(() => localStorage.setItem('kiyim:demo-admin', '1'))
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    return { ctx, page, errors }
  }
  const { ctx, page, errors } = await phone()
  const go = async (p) => { await page.goto(BASE + p, { waitUntil: 'networkidle' }); await wait(200) }
  /* in-app navigation: no reload, exactly like tapping through the app */
  const nav = async (p) => { await page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }, new URL(BASE).pathname + p); await wait(600) }
  const text = () => page.locator('body').innerText()
  const id = (x) => page.getByTestId(x)
  const dialog = () => page.getByRole('dialog')
  const addToCart = async (product) => {
    await go('/mahsulot/' + product)
    await page.getByRole('radio').filter({ hasNot: page.locator('[disabled]') }).first().click()
    await id('add-to-cart').click(); await wait(200)
  }

  // ---- a price changed in the admin reaches the shop at once
  await go('/mahsulot/s-hoodie-1')
  await nav('/admin/products/s-hoodie-1')
  await id('p-price').fill('123000'); await id('p-save').click(); await wait(500)
  await page.getByRole('link', { name: "Do'konga qaytish" }).first().click(); await wait(500)
  await nav('/mahsulot/s-hoodie-1'); await wait(300)
  check((await text()).includes("123 000 so'm"), 'admin price change shows in the shop without a reload')

  // ---- admin search and dashboard tiles
  await go('/admin/products'); await page.getByLabel('Qidirish').fill('HOODIE-1'); await wait(900)
  check((await id('product-row').count()) >= 1, 'admin product search finds a SKU')
  for (const [tile, tab] of [['Tugagan', 'Tugagan'], ['Kam', 'Kam']]) {
    await go('/admin'); await page.locator('a', { hasText: tile }).first().click(); await wait(600)
    check((await page.locator('[role=tab][aria-selected=true]').innerText()).startsWith(tab), `dashboard tile "${tile}" opens the inventory with that filter`)
  }
  await page.getByRole('tab', { name: 'Hammasi' }).click(); await wait(500)
  check(!page.url().includes('filter='), 'inventory filter follows the chosen tab')
  const productName = (await id('inv-row').first().locator('p').first().innerText()).trim()
  await id('inv-row').first().click(); await wait(400)
  await id('inv-value').fill('7')
  await page.getByLabel('Sabab (ixtiyoriy)').pressSequentially('Yangi partiya')
  check((await page.getByLabel('Sabab (ixtiyoriy)').inputValue()) === 'Yangi partiya', 'typing in a sheet keeps the focus in the field')
  await id('inv-save').click(); await wait(700)
  // the corrected variant moves down the list (sorted by what is available), so look the product up
  await page.getByLabel('Qidirish').fill(productName); await wait(900)
  check(/→ 7 · Yangi partiya/.test((await id('inv-change').allInnerTexts()).join(' ')), 'the stock correction reason is saved and shown')

  // ---- a cancelled order says so, with the shop's reason; notifications lead to it
  await addToCart('s-tee-1'); await go('/savatcha/buyurtma')
  await id('f-name').fill('Sinov Mijoz'); await id('f-phone').fill('901112233'); await id('f-address').fill('Toshkent, Chilonzor 9, 12-uy')
  await id('submit-order').click(); await page.waitForURL(/\/buyurtma\/[0-9a-f-]{36}/); await wait(300)
  const orderPath = new URL(page.url()).pathname.replace(new URL(BASE).pathname, '')
  const ref = (await id('order-ref').innerText()).trim()
  check((await id('order-confirmed').innerText()).includes('Buyurtma qabul qilindi'), 'new order: accepted')
  await go('/admin/orders'); await page.locator('[data-testid=order-row]', { hasText: ref }).click(); await id('to-cancelled').click()
  await id('cancel-reason').pressSequentially('Omborda nuqson aniqlandi'); await id('cancel-confirm').click(); await wait(600)
  await go(orderPath)
  const banner = await id('order-confirmed').innerText()
  check(banner.includes('Buyurtma bekor qilindi') && banner.includes('Omborda nuqson aniqlandi') && !banner.includes('qabul qilindi'), 'cancelled order: says cancelled and shows the reason')
  await shot('17-cancelled')
  await go('/')
  await page.getByRole('button', { name: 'Bildirishnomalar' }).click(); await wait(500)
  const first = id('notice').first()
  check((await first.innerText()).includes(ref) && (await first.innerText()).includes('bekor qilindi'), 'notifications: the latest change is listed first')
  await shot('17-notifications')
  await first.click(); await wait(500)
  check(page.url().endsWith(orderPath) && (await dialog().count()) === 0, 'a notification opens its order and closes the sheet')

  // ---- the shop's store information and line limit
  await go('/admin/settings'); await page.getByLabel('Buyurtmadagi qatorlar').fill('2'); await id('s-pickup-save').click(); await wait(500)
  await go('/tezkor-buyurtma')
  check(/Namuna ko'chasi 1/.test(await id('store-info').innerText()) && /10:00/.test(await id('store-info').innerText()), 'quick order shows the store address and hours')
  for (const i of [0, 1, 2]) {
    await id('quick-pick').nth(i).click()
    if (await id('quick-size').count()) await id('quick-size').first().click()
    await id('quick-add').click({ timeout: 2000 }).catch(() => {}); await wait(250)
  }
  check((await id('quick-line').count()) === 2 && (await text()).includes('2 / 2 xil mahsulot'), "quick order stops at the shop's line limit")
  await go('/profil'); await page.locator('[data-testid=pickup-history-item][data-status=ready_for_pickup]').first().click(); await wait(600)
  check((await id('store-info').count()) === 1, 'an order waiting for collection shows where to come')
  const stepFill = await page.locator('[data-testid=pickup-steps] [data-state=now] span.rounded-full').evaluate((el) => getComputedStyle(el).backgroundColor)
  check(stepFill === 'rgb(255, 255, 255)', 'the current step number is not crossed by the progress line')
  await go('/profil'); await page.locator('[data-testid=pickup-history-item][data-status=completed]').first().click(); await wait(600)
  check((await id('store-info').count()) === 0, 'a collected order no longer shows the store card')

  // ---- a transparent photo uploaded in the admin keeps a white background
  await go('/admin/products/s-tee-1')
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 80; c.getContext('2d').fillRect(20, 30, 20, 20); return c.toDataURL('image/png').split(',')[1] })
  await id('image-input').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await id('image-tile').first().waitFor({ timeout: 5000 }).catch(() => {}); await wait(300)
  const corner = await page.evaluate(async () => {
    const key = Object.keys(localStorage).find((k) => k.includes('demo-img:'))
    if (!key) return null
    const img = new Image(); img.src = localStorage.getItem(key); await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0)
    return [...g.getImageData(1, 1, 1, 1).data]
  })
  check(!!corner && corner[0] > 245 && corner[1] > 245 && corner[2] > 245, `uploaded transparent photo has a white background ${corner}`)

  // ---- sheets and the photo viewer keep the keyboard inside, Escape closes them and focus returns
  const inside = () => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))
  for (const [label, path, open] of [
    ['filter sheet', '/katalog', () => page.getByRole('button', { name: /Filtr/i }).first()],
    ['photo viewer', '/mahsulot/s-hoodie-1', () => page.getByRole('button', { name: /\(1\/2\)/ }).first()],
  ]) {
    await go(path); await open().focus(); await page.keyboard.press('Enter'); await wait(500)
    let kept = await inside()
    for (let i = 0; i < 45 && kept; i++) { await page.keyboard.press(i % 9 === 8 ? 'Shift+Tab' : 'Tab'); kept = await inside() }
    for (let i = 0; i < 6 && kept; i++) { await page.keyboard.press('Shift+Tab'); kept = await inside() }
    check(kept, `${label}: Tab stays inside`)
    await page.keyboard.press('Escape'); await wait(500)
    check((await dialog().count()) === 0 && (await open().evaluate((el) => el === document.activeElement)), `${label}: Escape closes it and focus returns`)
  }

  // ---- 44px touch targets where they were too small
  const smallTargets = (root) => page.evaluate((root) => {
    const out = []
    for (const el of document.querySelector(root).querySelectorAll('a[href], button')) {
      if (el.disabled || el.tabIndex < 0) continue
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      const b = el.getBoundingClientRect(); if (b.width < 3) continue
      const cx = b.left + b.width / 2, cy = b.top + b.height / 2
      const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && el.contains(t) }
      const run = (dx, dy) => { let n = 0; while (n < 60 && hit(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n }
      const size = Math.min(run(-1, 0) + run(1, 0) + 1, run(0, -1) + run(0, 1) + 1)
      if (size < 43) out.push(`${(el.getAttribute('aria-label') || el.innerText).trim().slice(0, 24)} ${size}`)
    }
    return out
  }, root)
  await go('/katalog'); await page.getByRole('button', { name: /Filtr/i }).first().click(); await wait(600)
  const inFilter = await smallTargets('[role="dialog"]')
  check(inFilter.length === 0, `filter sheet: every control at least 44px ${inFilter.slice(0, 4).join(' | ')}`)
  await page.keyboard.press('Escape'); await wait(300)
  await addToCart('s-hoodie-1')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 }); await go('/savatcha')
    const inCart = await smallTargets('[data-testid="cart-line"]')
    check(inCart.length === 0, `cart line at ${width}px: every control at least 44px ${inCart.join(' | ')}`)
    // an eight-digit sum is the widest the panel has to show
    const panel = await page.evaluate(() => {
      const sum = document.querySelector('[data-testid="panel-total"]'); const real = sum.textContent
      const fits = () => { const a = sum.getBoundingClientRect(), b = document.querySelector('[data-testid="checkout"]').getBoundingClientRect(); return sum.scrollWidth <= sum.clientWidth && a.height < 30 && (a.right <= b.left + 0.5 || a.bottom <= b.top + 0.5) && b.right <= innerWidth }
      const now = fits(); sum.textContent = "88 888 000 so'm"; const long = fits(); sum.textContent = real
      return { real, now, long }
    })
    check(panel.now && panel.long, `cart total at ${width}px is shown whole, also with a very long sum ${JSON.stringify(panel)}`)
  }
  await shot('17-cart')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 }); await go('/profil')
    await id('pickup-history-item').first().click(); await wait(600)
    const seen = await page.evaluate(() => {
      const whole = (el) => !!el && el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth
      const ref = document.querySelector('[data-testid="pickup-ref"]'); const title = document.querySelector('header h1')
      const prices = [...document.querySelectorAll('[data-testid="pickup-order"] span')].filter((e) => !e.children.length && /so'm$/.test(e.textContent))
      // count the text's own line boxes: a flex item can be taller than its single line of text
      const lines = (e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size }
      return { ref: ref?.textContent, refWhole: whole(ref), titleWhole: whole(title), prices: prices.length, lines: Math.max(...prices.map(lines)) }
    })
    check(/^BRP-\d{6}-\d{5}$/.test(seen.ref ?? '') && seen.refWhole && seen.titleWhole, `pickup order at ${width}px shows its whole number ${JSON.stringify(seen)}`)
    check(seen.prices > 0 && seen.lines === 1, `pickup order at ${width}px: no price breaks onto two lines`)
  }
  await shot('17-pickup-number')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 }); await go('/profil')
    await id('pickup-history-item').filter({ hasText: /tayyor/i }).first().click(); await wait(600)
    const code = await id('pickup-code').evaluate((el) => {
      const real = el.textContent
      // the widest letters the code alphabet has
      const fits = () => { const r = document.createRange(); r.selectNodeContents(el); const rows = new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; return rows === 1 && el.scrollWidth <= el.clientWidth }
      const now = fits(); el.textContent = 'WWWWMMMM'; const wide = fits(); el.textContent = real
      return { real, now, wide }
    })
    check(code.now && code.wide, `pickup code at ${width}px stays on one line ${JSON.stringify(code)}`)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.setViewportSize({ width: 390, height: 844 })

  // ---- nothing to report without orders
  await page.evaluate(() => { const db = JSON.parse(localStorage.getItem('kiyim:demo-db')); db.orders = []; db.pickups = []; localStorage.setItem('kiyim:demo-db', JSON.stringify(db)) })
  await go('/'); await page.getByRole('button', { name: 'Bildirishnomalar' }).click(); await wait(500)
  check((await id('notice').count()) === 0 && (await dialog().innerText()).includes("yo'q"), 'notifications: honest empty state without orders')
  check(errors.length === 0, `shop checks: no page errors ${errors.slice(0, 2).join(' ')}`)
  await ctx.close()
  function shot(n) { return page.screenshot({ path: require('node:path').join(__dirname, 'shots', n + '.png') }) }

  // ---- Telegram's native Back button (simulated Telegram.WebApp object, not the real client)
  const tg = await phone(`
    window.__bb = { shown: false, handlers: [] }
    const noop = () => {}
    window.Telegram = { WebApp: { initData: 'query_id=test', initDataUnsafe: {}, platform: 'android', colorScheme: 'light', viewportStableHeight: 844,
      BackButton: { show: () => (window.__bb.shown = true), hide: () => (window.__bb.shown = false), onClick: (f) => window.__bb.handlers.push(f), offClick: (f) => (window.__bb.handlers = window.__bb.handlers.filter((x) => x !== f)) },
      ready: noop, expand: noop, setHeaderColor: noop, setBackgroundColor: noop, isVersionAtLeast: () => false, onEvent: noop } }`)
  const p = tg.page
  const state = () => p.evaluate(() => ({ shown: window.__bb.shown, handlers: window.__bb.handlers.length, path: location.pathname }))
  const back = async () => { await p.evaluate(() => window.__bb.handlers.forEach((f) => f())); await wait(600) }
  await p.goto(BASE + '/#tgWebAppData=query_id%3Dtest&tgWebAppVersion=8.0', { waitUntil: 'networkidle' }); await wait(300)
  check((await state()).shown === false, 'Telegram: no Back button on the Home tab')
  await p.getByRole('button', { name: 'Bildirishnomalar' }).click(); await wait(500)
  check((await state()).shown && (await state()).handlers === 1, 'Telegram: Back button appears with an open sheet')
  await back()
  check((await p.getByRole('dialog').count()) === 0 && (await state()).shown === false && (await state()).path.endsWith('/KIYIM/'), 'Telegram: Back closes the sheet and stays on the screen')
  await p.locator('a[href*="/mahsulot/"]').first().click(); await wait(600)
  await p.getByRole('button', { name: /\(1\/2\)/ }).first().click(); await wait(500)
  const product = (await state()).path
  await back()
  check((await p.getByRole('dialog').count()) === 0 && (await state()).path === product, 'Telegram: Back closes the photo viewer first')
  await back()
  check((await state()).path.endsWith('/KIYIM/') && (await state()).shown === false && (await state()).handlers === 0, 'Telegram: the next Back returns to the previous screen')
  check(tg.errors.length === 0, `Telegram Back: no page errors ${tg.errors.join(' ')}`)
  await tg.ctx.close()
}
