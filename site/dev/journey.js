async (page) => {
  // Registers a virtual passkey with the one-time code, signs in, and uses every feature. Local servers only.
  const U = 'http://localhost:3000', out = [], errors = []
  const say = (k, v) => out.push(`${k}: ${v}`)
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))
  page.on('pageerror', (e) => errors.push('PAGE ' + e.message.slice(0, 200)))
  const code = globalThis.process?.env?.FT_CODE ?? CODE
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  const device = async (transport) => (await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport, hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })).authenticatorId
  const phone = await device('internal')

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(U + '/login')
  say('setup link while on', await page.getByText('Set up a key').count())
  await page.goto(U + '/setup')
  await page.fill('[name=code]', 'wrong-code-wrong-code'); await page.fill('[name=name]', 'iPhone'); await page.click('button')
  await page.waitForFunction(() => document.querySelector('#err').textContent)
  say('wrong code', await page.textContent('#err'))
  await page.fill('[name=code]', code); await page.click('button')
  await page.waitForURL(U + '/'); say('after setup', page.url())
  await page.getByText('Budget for').waitFor({ timeout: 60000 })
  say('figures', (await page.locator('.figs dd').allTextContents()).join(' | '))
  say('cookie', JSON.stringify((await page.context().cookies()).filter((c) => c.name.includes('ft')).map((c) => [c.name, c.httpOnly, c.secure, c.sameSite])))

  // the code works once
  const ctx2 = await page.context().browser().newContext(); const p2 = await ctx2.newPage()
  await p2.goto(U + '/login')
  say('code used again', await p2.evaluate(async (code) => (await fetch('/auth/register/options', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) })).status, code))
  await ctx2.close()

  // sign out and back in
  await page.getByRole('button', { name: 'Sign out' }).first().click(); await page.waitForURL(U + '/login')
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click(); await page.waitForURL(U + '/')
  await page.getByText('Budget for').waitFor(); say('signed in again', page.url())

  const toast = async () => { await page.waitForFunction(() => document.querySelector('#toast.on')); return page.textContent('#toast span') }
  const settled = () => page.waitForFunction(() => !document.querySelector('.status'), null, { timeout: 60000 })
  const peek = () => page.request.get('http://127.0.0.1:8787/peek').then((r) => r.json())
  const nav = (n) => page.locator('nav').getByRole('link', { name: n }).click()

  // budget, then an expense that reaches it
  await page.getByRole('button', { name: /Set budget|Change/ }).click(); await page.fill('[name=a]', '20,000'); await page.getByRole('button', { name: 'Save budget' }).click()
  say('budget', await toast()); await settled()
  say('mails', await page.request.get('http://127.0.0.1:8787/mails').then((r) => r.json()).then((m) => m.map((x) => x.subject).join()))

  await nav('Expenses'); await page.locator('#list .total').waitFor()
  say('expenses Dec', (await page.textContent('#list .total')))
  await page.getByRole('button', { name: 'Add expense' }).first().click()
  await page.getByRole('button', { name: 'Add expense' }).last().click(); say('empty form', await page.textContent('.err'))
  await page.fill('[name=a]', '1,250.50'); await page.fill('[name=n]', '=1+1 chai தேநீர்'); await page.selectOption('#dlg [name=type]', 'Credit card')
  say('credit cards only', (await page.locator('#dlg [name=card] option').allTextContents()).join()); await page.selectOption('#dlg [name=card]', { index: 1 })
  await page.locator('#dlg [name=emo]').first().click(); await page.locator('#dlg form .primary').click()
  say('add', await toast()); say('shown at once', await page.getByText('=1+1 chai').count()); await settled()
  say('sheet row', JSON.stringify((await peek()).last))
  // edit, move month, delete, undo
  await page.getByText('=1+1 chai').first().click(); await page.fill('[name=a]', '99'); await page.locator('#dlg form .primary').click(); say('edit', await toast()); await settled()
  say('sheet row', JSON.stringify((await peek()).last.slice(0, 3)))
  await page.getByText('=1+1 chai').first().click(); await page.getByRole('button', { name: 'Delete' }).click(); say('delete', await toast())
  await page.getByRole('button', { name: 'Undo' }).click(); await settled(); say('undo', await page.getByText('=1+1 chai').count())

  // search, sort, pages
  await page.locator('.period select').nth(1).selectOption('0'); await page.waitForFunction(() => /entries/.test(document.querySelector('#list .total')?.textContent))
  say('all months', await page.textContent('#list .total')); say('address', page.url())
  await page.selectOption('.per select', '30'); const seen = new Set()
  for (let i = 0; i < 40; i++) { (await page.locator('.ent tbody tr').allInnerTexts()).forEach((t, j) => seen.add(i + '-' + j)); const n = page.getByRole('button', { name: 'Next', exact: true }); if (await n.isDisabled()) break; await n.click() }
  say('rows over all pages', seen.size); say('last page', await page.textContent('.pages p'))
  await page.getByRole('searchbox').fill('petrol'); say('search', await page.textContent('#list .total'))
  await page.getByRole('button', { name: /^Amount/ }).click(); say('sort', (await page.locator('.ent tbody td.r').allTextContents()).slice(0, 3).join())
  await page.reload(); await page.locator('#list .total').waitFor(); say('remembers 30 rows', await page.inputValue('.per select'))

  // cards and tags
  await nav('Settings'); await page.getByText('My keys').waitFor()
  await page.fill('[placeholder="New card name"]', 'Axis Ace'); await page.getByRole('button', { name: 'Add card' }).click(); say('card', await toast()); await settled()
  await page.fill('[aria-label="New tag"]', 'Health insurance'); await page.getByRole('button', { name: 'Add tag' }).click(); await settled()
  const first = (await peek()).lists[0][0] // the first card in the sheet
  await page.locator('button', { hasText: first }).first().click(); await page.fill('#dlg [name=v]', 'Axis Plus'); await page.locator('#dlg form .primary').click(); await settled()
  say('renamed', await page.getByRole('button', { name: /^Axis Plus/ }).innerText())
  await page.getByRole('button', { name: 'Remove Bike' }).click(); await settled()
  const l = (await peek()).lists; say('sheet lists', [l.some((r) => r[0] === 'Axis Ace' && r[1] === 'Credit card'), l.some((r) => r[3] === 'Health insurance'), l.some((r) => r[0] === 'Axis Plus'), l.some((r) => r[5] === first && r[6] === 'Axis Plus'), !l.some((r) => r[3] === 'Bike')].join())
  await page.getByRole('button', { name: 'Undo' }).click(); await settled(); say('tag back', await page.getByRole('button', { name: 'Rename Bike' }).count())

  // keys
  say('only key', await (async () => { await page.getByRole('button', { name: /^iPhone/ }).click(); const d = await page.getByRole('button', { name: 'Remove' }).last().isDisabled(); await page.keyboard.press('Escape'); return 'remove disabled ' + d })())
  await page.waitForTimeout(600); await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: phone }); const key = await device('usb')
  await page.getByRole('link', { name: 'Add a key' }).click(); await page.waitForURL(U + '/setup')
  say('code asked when signed in', await page.locator('[name=code]').count()); await page.fill('[name=name]', 'Security key'); await page.click('button'); await page.waitForURL(U + '/settings')
  await page.getByRole('button', { name: /^Security key/ }).waitFor(); say('second key', (await page.getByRole('button', { name: /^Security key/ }).innerText()).replace(/\n/g, ' '))
  await page.getByRole('button', { name: 'Sign out' }).first().click(); await page.waitForURL(U + '/login'); await page.getByRole('button', { name: /passkey/ }).click(); await page.waitForURL(U + '/'); say('security key signs in', 'yes')
  say('csp blocks', errors.filter((e) => /Content Security/i.test(e)).length)

  // an agent token, made in Settings and shown once
  await nav('Settings'); await page.getByRole('button', { name: 'Connect an agent' }).click(); await page.getByPlaceholder('Claude Code on my laptop').fill('Laptop'); await page.getByRole('button', { name: 'Create token' }).click()
  await page.locator('.code').waitFor(); const command = await page.textContent('.code'); globalThis.TOKEN = /ft_[\w-]+/.exec(command)[0]
  say('agent command', command.replace(globalThis.TOKEN, 'TOKEN')); await page.getByRole('button', { name: 'Cursor' }).click(); say('cursor', (await page.textContent('.code')).replace(globalThis.TOKEN, 'TOKEN').replace(/\s+/g, ' ')); await page.getByRole('button', { name: 'Claude Desktop' }).click(); say('desktop', (await page.textContent('.code')).replace(globalThis.TOKEN, 'TOKEN').replace(/\s+/g, ' '))
  await page.waitForTimeout(400); await page.screenshot({ path: 'site/dev/data/token.png' }); await page.getByRole('button', { name: 'Done' }).click(); await page.waitForTimeout(600)

  // something typed straight into the sheet
  await page.request.get('http://127.0.0.1:8787/type'); await page.reload(); await nav('Expenses'); await page.getByText('typed in sheet').first().waitFor({ timeout: 30000 }); say('typed in the sheet shows up', 'yes')
  await page.goto(U + '/nothing'); await page.getByText('This page does not exist').waitFor(); say('unknown page', 'ok')
  await page.getByText('Go to Dashboard').click(); say('tab icon', await page.getAttribute('link[rel=icon]', 'href')); await page.getByRole('button', { name: /(Dark|Light) mode/ }).click(); await page.waitForTimeout(500); say('after switching mode', await page.getAttribute('link[rel=icon]', 'href') + ' ' + await page.getAttribute('.brand img', 'src')); await nav('Income'); await page.waitForFunction(() => /Income/.test(document.title)); say('title', await page.title() + ' ' + await page.getAttribute('link[rel=icon]', 'href'))
  say('errors', JSON.stringify([...new Set(errors)]))
  return out.join('\n')
}
