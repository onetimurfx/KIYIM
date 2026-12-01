/* Phone checks for the photography, Liquid Glass, brand customization and Telegram launch. Used by demo.cjs. */
module.exports = async ({ browser, ctx, page, BASE, go, shot, check, wait, visible, photoRequests, standIn }) => {
  const blur = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter)
  const scrollThrough = () => page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)) }
    for (const rail of document.querySelectorAll('.rail, .overflow-x-auto')) {
      rail.scrollIntoView({ block: 'center' })
      for (let x = 0; x <= rail.scrollWidth; x += 200) { rail.scrollTo({ left: x, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 40)) }
    }
    for (const rail of document.querySelectorAll('.rail, .overflow-x-auto')) rail.scrollLeft = 0
    window.scrollTo(0, 0)
  })
  const imagesState = () => page.evaluate(() => {
    const imgs = [...document.querySelectorAll('img[src*="images.unsplash.com"]')]
    return { total: imgs.length, bad: imgs.filter((i) => !(i.complete && i.naturalWidth > 0)).length, noSize: imgs.filter((i) => !i.getAttribute('width') || !i.getAttribute('srcset')).length, placeholders: document.querySelectorAll('[data-testid="photo-placeholder"]').length }
  })

  // ---- photos load on every shop screen
  for (const path of ['/', '/katalog', '/mahsulot/s-dress-1', '/komplekt/o-classic', '/tezkor-buyurtma']) {
    await go(path); await scrollThrough(); await wait(400)
    const s = await imagesState()
    check(s.total > 0 && s.bad === 0 && s.noSize === 0 && s.placeholders === 0, `${path}: ${s.total} photos loaded (broken ${s.bad}, placeholders ${s.placeholders})`)
  }
  check(photoRequests.every((u) => /[?&]w=\d+/.test(u) && /auto=format/.test(u)), 'photos are requested resized and in modern formats')
  const widest = Math.max(...photoRequests.map((u) => +new URL(u).searchParams.get('w')))
  check(widest <= 1000, `largest photo requested: ${widest}px`)

  // ---- no horizontal overflow on small and normal phones
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 })
    const bad = []
    for (const path of ['/', '/katalog', '/mahsulot/s-hoodie-1', '/tezkor-buyurtma', '/savatcha', '/profil', '/admin', '/admin/brand']) {
      await go(path); await wait(250)
      if ((await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) > 0) bad.push(path)
    }
    check(bad.length === 0, `no horizontal overflow at ${width}px ${bad.join(' ')}`)
  }
  await page.setViewportSize({ width: 390, height: 844 })

  // ---- glass: blur on floating surfaces only
  await go('/')
  check(/blur/.test(await blur('header')), 'header is glass with background blur')
  check(/blur/.test(await blur('.glass-nav')), 'tab bar is glass with background blur')
  check((await blur('[data-testid="product-card"] > div')) === 'none', 'product cards are translucent without per-card blur')
  for (const sel of ['.glass-chip', 'header .glass', '[data-testid="category-card"] .glass-chip']) check((await blur(sel)) === 'none', `no blur on small repeated element ${sel}`)
  const blurredTotal = await page.evaluate(() => [...document.querySelectorAll('*')].filter((el) => /blur/.test(getComputedStyle(el).backdropFilter)).length)
  check(blurredTotal <= 5, `blurred elements on the whole Home page: ${blurredTotal} (header, tab bar, 3 banner captions)`)
  const blurred = await page.evaluate(() => [...document.querySelectorAll('*')].filter((el) => { const r = el.getBoundingClientRect(); const f = getComputedStyle(el).backdropFilter; return f && f !== 'none' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth }).length)
  check(blurred <= 5, `blurred surfaces visible on Home: ${blurred}`)
  await page.getByRole('button', { name: /Bildirishnoma/i }).click(); await wait(600)
  check(/blur/.test(await blur('[role="dialog"]')), 'popup sheet is glass')
  await shot('11-popup')
  await page.keyboard.press('Escape'); await wait(400)
  await go('/katalog')
  await shot('11-catalog-filters-closed')
  await page.getByRole('button', { name: /Filtr/i }).first().click(); await wait(600)
  check(/blur/.test(await blur('[role="dialog"]')), 'filter sheet is glass')
  await shot('11-filter')
  await page.keyboard.press('Escape'); await wait(400)
  await go('/mahsulot/s-hoodie-1')
  await page.getByRole('button', { name: /\(1\/2\)/ }).first().click(); await wait(500)
  check(await page.getByTestId('lightbox-counter').isVisible(), 'full-screen photo viewer opens')
  await shot('11-lightbox')
  await page.keyboard.press('Escape'); await wait(400)
  await shot('11-product')

  // ---- brand customization
  const files = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 300
    const g = c.getContext('2d'); g.fillStyle = '#0F7B5F'; g.beginPath(); g.arc(150, 150, 140, 0, 7); g.fill(); g.fillRect(340, 110, 520, 80)
    return { png: c.toDataURL('image/png').split(',')[1] }
  })
  await go('/profil')
  await page.getByTestId('brand-link').click()
  await page.getByTestId('brand-settings').waitFor()
  await shot('12-brand-default')
  await page.getByTestId('brand-name-input').fill('Atlas Moda')
  check((await page.title()) === 'Atlas Moda' && (await page.locator('[data-testid="brand-wordmark"]').first().innerText()) === 'Atlas Moda', 'new name applies immediately (title, header)')
  await page.getByTestId('brand-primary-hex').fill('#0F7B5F')
  await page.getByTestId('brand-secondary-hex').fill('#12302A')
  const vars = await page.evaluate(() => { const s = document.documentElement.style; return [s.getPropertyValue('--brand-primary'), s.getPropertyValue('--brand-secondary')] })
  check(vars[0] === '#0F7B5F' && vars[1] === '#12302A', 'colours apply immediately')
  const logoInput = page.getByTestId('brand-logo-input')
  await logoInput.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(files.png, 'base64') })
  await page.getByTestId('brand-logo').first().waitFor({ timeout: 4000 })
  const logo = () => page.getByTestId('brand-logo').first().evaluate(async (img) => {
    await img.decode()
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
    const g = c.getContext('2d'); g.drawImage(img, 0, 0)
    const box = img.getBoundingClientRect()
    // object-contain keeps proportions inside the box
    return { nw: img.naturalWidth, nh: img.naturalHeight, cornerAlpha: g.getImageData(c.width - 1, 0, 1, 1).data[3], bg: getComputedStyle(img).backgroundColor, fit: getComputedStyle(img).objectFit, h: box.height, w: box.width }
  })
  const a = await logo()
  check(a.nw === 640 && a.nh === 213, `large PNG logo resized with the same proportions (${a.nw}x${a.nh})`)
  check(a.cornerAlpha === 0 && a.bg === 'rgba(0, 0, 0, 0)', 'logo stays transparent, no background painted')
  check(a.fit === 'contain', 'logo is never stretched or cropped')
  await page.getByTestId('brand-show-name').uncheck()
  check((await page.locator('header [data-testid="brand-wordmark"]').count()) === 0, 'name can be hidden next to the logo')
  await logoInput.setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60"><circle cx="30" cy="30" r="28" fill="#0F7B5F"/><text x="68" y="42" font-family="sans-serif" font-size="34" font-weight="800" fill="#12302A">ATLAS</text></svg>') })
  await wait(500)
  const b = await logo()
  check(b.nw === 240 && b.nh === 60 && b.cornerAlpha === 0, `SVG logo accepted with its proportions (${b.nw}x${b.nh})`)
  check(Math.abs(b.w / b.h - 4) < 0.1, `SVG logo shown 4:1 (${Math.round(b.w)}x${Math.round(b.h)})`)
  await logoInput.setInputFiles({ name: 'bad.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') })
  check(await page.getByTestId('brand-logo-error').waitFor({ timeout: 3000 }).then(() => true, () => false), 'SVG with a script is refused')
  check(await page.getByTestId('brand-logo-error').evaluate((el) => getComputedStyle(el).color) === 'rgb(155, 44, 56)', 'error text stays red with another brand colour')
  check((await logo()).nw === 240, 'the previous logo is kept after a refused file')
  await shot('12-brand-custom')

  // ---- SVG security with the browser's own XML parser, through the real upload field
  const cases = require('../fixtures/svg-cases.json')
  const wrapSvg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50">${body}</svg>`
  const upload = (name, mimeType, data) => logoInput.setInputFiles({ name, mimeType, buffer: Buffer.from(data) })
  const storedLogo = () => page.evaluate(() => JSON.parse(localStorage.getItem('kiyim:brand:brend')).logo)
  const errorSays = (re) => page.waitForFunction((re) => new RegExp(re).test(document.querySelector('[data-testid="brand-logo-error"]')?.textContent || ''), re, { timeout: 4000 }).then(() => true, () => false)
  const outside = []; const dialogs = []
  const watch = (r) => { if (/evil\.example/.test(r.url())) outside.push(r.url()) }
  const onDialog = (d) => { dialogs.push(d.message()); void d.dismiss() }
  ctx.on('request', watch); page.on('dialog', onDialog)
  const before = (await storedLogo()).src
  const attacks = [...Object.entries(cases.unsafeBodies).map(([n, b]) => [n, wrapSvg(b), 'xavfli']), ...Object.entries(cases.unsafeFiles).map(([n, t]) => [n, t, 'xavfli']), ...Object.entries(cases.brokenFiles).map(([n, t]) => [n, t, "o'qib|PNG, SVG"])]
  const accepted = []
  for (const [name, text, message] of attacks) {
    await upload('x.txt', 'image/svg+xml', 'not a picture'); await errorSays('Faqat PNG')
    await upload('x.svg', 'image/svg+xml', text)
    if (!(await errorSays(message)) || (await storedLogo()).src !== before) accepted.push(name)
  }
  check(accepted.length === 0, `${attacks.length} dangerous or broken SVG files refused, previous logo kept ${accepted.join(', ')}`)
  const altered = []
  for (const [name, text] of Object.entries(cases.safeFiles)) {
    const old = (await storedLogo())?.src
    await upload('logo.svg', 'image/svg+xml', text)
    const ok = await page.waitForFunction((old) => { const l = JSON.parse(localStorage.getItem('kiyim:brand:brend')).logo; return l && l.src !== old }, old, { timeout: 4000 }).then(() => true, () => false)
    if (!ok) { altered.push(name + ' (refused)'); continue }
    const logo = await storedLogo()
    // the cleaned file must paint exactly what the uploaded one paints, transparency included
    const d = await page.evaluate(async ({ text, logo }) => {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml'); doc.documentElement.setAttribute('width', logo.width); doc.documentElement.setAttribute('height', logo.height)
      const original = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(doc))
      const paint = async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = logo.width * 3; c.height = logo.height * 3; const g = c.getContext('2d'); g.drawImage(i, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data }
      const a = await paint(original); const b = await paint(logo.src)
      let worst = 0, painted = 0, clear = 0
      for (let k = 0; k < a.length; k++) worst = Math.max(worst, Math.abs(a[k] - b[k]))
      for (let k = 3; k < b.length; k += 4) { if (b[k] > 0) painted++; if (b[k] === 0) clear++ }
      return { worst, painted, clear }
    }, { text, logo })
    if (d.worst > 2 || !d.painted || !d.clear) altered.push(`${name} ${JSON.stringify(d)}`)
  }
  check(altered.length === 0, `${Object.keys(cases.safeFiles).length} ordinary SVG logos look identical after cleaning, transparency kept ${altered.join(', ')}`)
  check(outside.length === 0 && dialogs.length === 0, `no outside request and no script dialog during SVG tests ${outside.concat(dialogs).slice(0, 3).join(' ')}`)
  ctx.off('request', watch); page.off('dialog', onDialog)
  const webp = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 100; const g = c.getContext('2d'); g.fillStyle = '#D94B59'; g.fillRect(20, 20, 200, 60); return c.toDataURL('image/webp').split(',')[1] })
  await logoInput.setInputFiles({ name: 'logo.webp', mimeType: 'image/webp', buffer: Buffer.from(webp, 'base64') })
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('kiyim:brand:brend')).logo.src.startsWith('data:image/webp'), null, { timeout: 4000 }).catch(() => {})
  await wait(300)
  const w = await logo()
  check((await storedLogo()).src.startsWith('data:image/webp') && w.nw === 300 && w.nh === 100 && w.cornerAlpha === 0, `WebP logo accepted, transparent, 3:1 (${w.nw}x${w.nh})`)
  await upload('logo.svg', 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60"><circle cx="30" cy="30" r="28" fill="#0F7B5F"/></svg>')
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('kiyim:brand:brend')).logo.src.startsWith('data:image/svg'), null, { timeout: 4000 }).catch(() => {})
  await page.getByRole('link', { name: /Do'konga qaytish|Orqaga/i }).first().click().catch(async () => go('/'))
  await go('/')
  check((await page.locator('header [data-testid="brand-logo"]').count()) === 1, 'logo is shown in the shop header')
  check(await visible('Atlas Moda Original'), 'brand name is used in shop texts and catalog')
  // the Uzbek word "brend" (a sample brand, "Namuna brend A") is shown in capitals by CSS, so compare the real text
  const leftovers = () => page.evaluate(() => [...document.body.textContent.matchAll(/.{0,20}BREND.{0,20}/g)].map((m) => m[0]))
  check((await leftovers()).length === 0, `no placeholder name left on Home ${(await leftovers()).join(' | ')}`)
  check((await page.locator('link[rel="icon"]').getAttribute('href')).startsWith('data:image/svg+xml;base64'), 'favicon follows the logo')
  await shot('12-home-custom')
  await go('/mahsulot/s-hoodie-1'); await shot('12-product-custom')
  await go('/profil'); check((await leftovers()).length === 0, 'no placeholder name left in Profile'); await shot('12-profile-custom')
  await go('/admin/brand')
  await page.getByTestId('brand-glass-solid').click(); await page.getByTestId('brand-backdrop-plain').click()
  check((await page.evaluate(() => document.documentElement.dataset.glass + document.documentElement.dataset.backdrop)) === 'solidplain', 'interface style applies')
  await page.reload({ waitUntil: 'networkidle' })
  check((await page.getByTestId('brand-name-input').inputValue()) === 'Atlas Moda', 'brand survives a reload')
  await page.getByTestId('brand-reset').click()
  check((await page.title()) === 'BREND' && (await page.getByTestId('brand-logo').count()) === 0, 'reset returns the BREND placeholder')

  // ---- photo CDN unreachable: neutral placeholders, shop still works
  const offline = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await offline.route('**/telegram.org/**', (r) => r.abort())
  await offline.route('https://images.unsplash.com/**', (r) => r.abort())
  const op = await offline.newPage()
  await op.goto(BASE + '/katalog', { waitUntil: 'networkidle' }); await wait(400)
  check((await op.getByTestId('photo-placeholder').count()) > 0 && (await op.getByTestId('product-card').count()) >= 20, 'without photos the catalog still works, with placeholders')
  await offline.close()

  // ---- Telegram Mini App launch (simulated Telegram.WebApp object, not the real client)
  const tg = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await tg.route('https://images.unsplash.com/**', (r) => r.fulfill(standIn(r.request().url())))
  await tg.route('**/telegram.org/**', (r) => r.fulfill({ contentType: 'application/javascript', body: `
    window.__tg = []; const log = (n) => (...a) => window.__tg.push([n, ...a.filter((x) => typeof x !== 'function')].join(':'))
    window.Telegram = { WebApp: { initData: 'query_id=test', initDataUnsafe: { user: { id: 1, first_name: 'Telegram', last_name: 'Sinov' } }, platform: 'ios', colorScheme: 'light', viewportStableHeight: 780,
      BackButton: { show: log('back.show'), hide: log('back.hide'), onClick: log('back.on'), offClick: log('back.off') }, HapticFeedback: { selectionChanged: log('haptic'), impactOccurred: log('haptic') },
      ready: log('ready'), expand: log('expand'), setHeaderColor: log('header'), setBackgroundColor: log('bg'), disableVerticalSwipes: log('noSwipe'), isVersionAtLeast: () => true, onEvent: log('event') } }
    document.documentElement.style.setProperty('--tg-content-safe-area-inset-top', '46px')` }))
  const tp = await tg.newPage()
  const tgErrors = []
  tp.on('pageerror', (e) => tgErrors.push(String(e)))
  await tp.goto(BASE + '/#tgWebAppData=query_id%3Dtest&tgWebAppVersion=8.0', { waitUntil: 'networkidle' })
  const calls = await tp.evaluate(() => window.__tg)
  check(['ready', 'expand', 'header:#F1EEE9', 'bg:#F1EEE9', 'noSwipe'].every((c) => calls.includes(c)), 'Telegram: ready, expand, colours, swipe lock')
  check((await tp.locator('header').first().evaluate((el) => parseFloat(getComputedStyle(el).paddingTop))) >= 46, 'Telegram: header respects the safe area')
  await tp.screenshot({ path: require('node:path').join(__dirname, 'shots', '13-telegram.png') })
  await tp.locator('a[href*="/mahsulot/"]').first().click(); await wait(500)
  check((await tp.evaluate(() => window.__tg)).includes('back.show'), 'Telegram: native Back button on inner screens')
  await tp.getByRole('link', { name: 'Profil' }).click(); await wait(500)
  check((await tp.locator('body').innerText()).includes('Telegram Sinov'), 'Telegram: user name shown in Profile')
  check(tgErrors.length === 0, `Telegram: no page errors ${tgErrors.join(' ')}`)
  await tg.close()

  // ---- long shop names never widen a page, very light colours stay visible, weak phones get the cheap blur
  const setBrand = (b) => page.evaluate((b) => localStorage.setItem('kiyim:brand:brend', JSON.stringify({ v: 1, ...b })), b)
  await go('/mahsulot/s-hoodie-1')
  await page.getByRole('radio').filter({ hasNot: page.locator('[disabled]') }).first().click()
  await page.getByTestId('add-to-cart').click(); await wait(300)
  const wideLogo = { src: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="100"><rect width="900" height="100"/></svg>').toString('base64'), width: 900, height: 100 }
  const routes = ['/', '/katalog', '/mahsulot/s-hoodie-1', '/komplekt/o-classic', '/tezkor-buyurtma', '/savatcha', '/savatcha/buyurtma', '/profil', '/admin', '/admin/orders', '/admin/pickup', '/admin/products', '/admin/products/s-tee-1', '/admin/categories', '/admin/inventory', '/admin/customers', '/admin/brand', '/admin/settings']
  for (const [label, brand] of [['24 wide letters', { name: 'W'.repeat(24) }], ['one long word', { name: 'SAMARQANDFASHIONHOUSE' }], ['wide logo only', { name: 'W'.repeat(24), logo: wideLogo, showName: false }], ['wide logo and name', { name: 'W'.repeat(24), logo: wideLogo, showName: true }]]) {
    await setBrand(brand)
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 })
      const bad = []
      const overflow = () => page.evaluate(() => {
        const out = []
        if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('page')
        // scroll boxes that are not meant to scroll sideways (rails are)
        for (const el of document.querySelectorAll('body *')) {
          const s = getComputedStyle(el)
          if (s.overflowY === 'auto' && el.scrollWidth > el.clientWidth + 1 && !el.matches('.rail, .overflow-x-auto')) out.push('box ' + el.className.toString().slice(0, 30))
        }
        // header controls stay fully on screen
        for (const el of document.querySelectorAll('header a, header button')) {
          if (el.closest('nav')) continue
          const r = el.getBoundingClientRect()
          if (r.width && (r.left < -0.5 || r.right > innerWidth + 0.5 || r.width < 36)) out.push('header control ' + Math.round(r.left) + '..' + Math.round(r.right))
        }
        return out
      })
      for (const path of routes) { await go(path); await wait(120); const o = await overflow(); if (o.length) bad.push(`${path} ${o.join(',')}`) }
      await go('/katalog'); await page.getByRole('button', { name: /Filtr/i }).first().click(); await wait(500)
      const inSheet = await overflow(); if (inSheet.length) bad.push('filter sheet ' + inSheet.join(','))
      check(bad.length === 0, `${label}: nothing scrolls sideways at ${width}px ${bad.slice(0, 4).join(' | ')}`)
      if (width === 320 && label === '24 wide letters') { await go('/admin'); await shot('14-long-admin'); await go('/'); await shot('14-long-home') }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })

  await setBrand({ name: 'Oq Do\'kon', primary: '#FFFFFF', secondary: '#FFF59D', nameColor: '#FFFFFF' })
  await go('/mahsulot/s-hoodie-1')
  const edge = (sel) => page.locator(sel).first().evaluate((el) => { const s = getComputedStyle(el); return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` })
  check(/^solid/.test(await edge('[data-testid="quick-order"]')) && /^solid/.test(await edge('[data-testid="add-to-cart"]')), `very light colours: buttons get a darker edge (${await edge('[data-testid="quick-order"]')})`)
  await shot('15-light-product')
  await go('/admin/brand')
  for (const id of ['primary', 'secondary', 'nameColor']) check(await page.getByTestId(`brand-warn-${id}`).isVisible(), `warning shown for a very light ${id}`)
  await shot('15-light-settings')
  await page.getByTestId('brand-reset').click(); await wait(300)
  check((await page.locator('[data-testid^="brand-warn-"]').count()) === 0 && (await page.evaluate(() => !document.documentElement.hasAttribute('data-weak-primary') && !document.documentElement.hasAttribute('data-weak-secondary'))), 'default colours: no warning, no extra edge')

  // ---- readable text and comfortable touch targets with the default brand
  const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => { const n = x / 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4 }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  await go('/mahsulot/s-hoodie-1')
  const buy = await page.getByTestId('quick-order').evaluate((el) => { const s = getComputedStyle(el); return { text: s.color, fill: s.backgroundColor } })
  check(ratio(buy.text, buy.fill) >= 4.5, `white text on the red button: ${ratio(buy.text, buy.fill).toFixed(2)}:1`)
  const small = []; const tiny = []; let controls = 0
  for (const path of ['/', '/katalog', '/mahsulot/s-hoodie-1', '/tezkor-buyurtma', '/savatcha', '/savatcha/buyurtma', '/profil', '/admin', '/admin/orders', '/admin/products/s-tee-1', '/admin/brand']) {
    await go(path); await wait(250)
    const m = await page.evaluate(async () => {
      for (const d of document.querySelectorAll('details')) d.open = true
      await new Promise((r) => setTimeout(r, 150))
      const out = []
      for (let el of document.querySelectorAll('a[href],button,input,select,textarea,summary,[role="button"],[role="radio"],[role="tab"],label.cursor-pointer')) {
        if (el.disabled || el.closest('[disabled],[aria-hidden="true"],[inert]') || el.type === 'hidden') continue
        if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) el = el.closest('label')
        const b0 = el.getBoundingClientRect(); const c = getComputedStyle(el)
        if (b0.width <= 2 || b0.height <= 2 || c.visibility === 'hidden' || +c.opacity === 0) continue
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
        const b = el.getClientRects()[0]; if (!b) continue
        const cx = b.left + Math.min(b.width / 2, innerWidth - b.left - 2), cy = b.top + b.height / 2
        const hit = (x, y) => { if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false; const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t) || [...(el.labels || [])].some((l) => l.contains(t))) }
        if (!hit(cx, cy)) continue
        const run = (dx, dy) => { let n = 0; while (n < 100 && hit(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n }
        const size = Math.min(run(-1, 0) + run(1, 0) + 1, run(0, -1) + run(0, 1) + 1)
        // a product name in the cart sits next to the product photo, a large link to the same page
        const twin = el.tagName === 'A' && el.closest('[data-testid="cart-line"]') && el.innerText.trim() !== ''
        out.push({ size, twin: !!twin, label: (el.getAttribute('aria-label') || el.innerText || el.tagName).trim().slice(0, 24) })
      }
      return out
    })
    controls += m.length
    for (const x of m) { if (x.size < 23 && !x.twin) tiny.push(`${path} ${x.label} ${x.size}`); if (x.size < 43 && !x.twin) small.push(`${path} ${x.label} ${x.size}`) }
  }
  check(tiny.length === 0, `${controls} controls: none smaller than 24px ${tiny.slice(0, 4).join(' | ')}`)
  check(small.length <= 2, `controls below 44px: ${small.length} ${small.slice(0, 4).join(' | ')}`)

  const weak = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 12) Mobile Telegram-Android/11.3.3 (Xiaomi Redmi9A; Android 12; SDK 31; LOW)' })
  await weak.route('**/telegram.org/**', (r) => r.abort())
  await weak.route('https://images.unsplash.com/**', (r) => r.fulfill(standIn(r.request().url())))
  const wp = await weak.newPage()
  await wp.goto(BASE + '/', { waitUntil: 'networkidle' })
  const lite = await wp.evaluate(() => ({ perf: document.documentElement.dataset.perf, header: getComputedStyle(document.querySelector('header')).backdropFilter, nav: getComputedStyle(document.querySelector('.glass-nav')).backdropFilter, caption: getComputedStyle(document.querySelector('.glass-photo')).backdropFilter, fill: getComputedStyle(document.querySelector('.glass-nav')).backgroundImage }))
  check(lite.perf === 'lite' && lite.header === 'blur(8px)' && lite.nav === 'blur(8px)' && lite.caption === 'none' && /rgba\(255, 255, 255, 0\./.test(lite.fill), `weak Android phone: still translucent, cheaper blur ${JSON.stringify([lite.header, lite.caption])}`)
  await wp.screenshot({ path: require('node:path').join(__dirname, 'shots', '16-lite-home.png') })
  await weak.close()
  check((await page.evaluate(() => document.documentElement.dataset.perf)) === undefined, 'normal phone keeps the full effect')
}
