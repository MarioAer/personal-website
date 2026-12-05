import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readdir, readFile } from 'node:fs/promises'
import { isRegistry } from '../scripts/lib/registry.ts'
import { specVersions } from '../scripts/lib/spec.ts'
import type { Registry, Variant } from '../scripts/lib/registry.ts'

const parsed: unknown = JSON.parse(await readFile(new URL('../variants.json', import.meta.url), 'utf8'))
if (!isRegistry(parsed)) throw new Error('variants.json is not a valid registry')
const registry: Registry = parsed
const found = registry.variants.find((variant) => variant.id === registry.default)
if (!found) throw new Error('variants.json names a default that is not registered')
const defaultEntry: Variant = found
const otherEntry = registry.variants.find((variant) => variant.id !== registry.default)

// The shell marks a variant stale against the site-level specVersion the build injects, which it takes
// from the newest file in spec/. Comparing variants with one another instead would report green when
// every variant has fallen behind the specification together.
const specsDir = new URL('../spec/', import.meta.url)
const siteSpecVersion = specVersions(await readdir(specsDir)).at(-1)
if (!siteSpecVersion) throw new Error(`no specification file in ${specsDir.pathname}`)
const staleEntry = registry.variants.find((variant) => variant.specVersion !== siteSpecVersion)

const shell = (page: Page) => page.locator('site-shell')
const control = (page: Page, id: string) => shell(page).locator(`[data-testid="${id}"]`)

// Finding 5: the model switcher is the site's distinctive feature, and a single-entry registry cannot exercise
// it. These helpers serve a two-entry registry from the network so the selected-option logic, both
// navigation directions and the stale notice are covered whatever the real registry holds.
const MOCK_ID = 'mock-variant'
const MOCK_ENTRY: Variant = {
  id: MOCK_ID,
  label: 'Mock Variant',
  tool: 'Claude Code',
  toolVersion: '0.0.0',
  modelId: 'mock-variant',
  generatedAt: '2026-09-01',
  specVersion: siteSpecVersion,
  attempts: 1,
}

async function serveTwoEntryRegistry(page: Page, defaultOverrides: Partial<Variant> = {}): Promise<void> {
  // The mock is listed first so that a switcher which merely marks the first entry as current fails.
  const body = JSON.stringify({
    default: defaultEntry.id,
    variants: [MOCK_ENTRY, { ...defaultEntry, ...defaultOverrides }],
    contact: registry.contact,
    repository: registry.repository,
    specVersion: siteSpecVersion,
  })
  await page.route('**/variants.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body }))
}

async function serveOneEntryRegistry(page: Page): Promise<void> {
  const body = JSON.stringify({
    default: defaultEntry.id,
    variants: [defaultEntry],
    contact: registry.contact,
    repository: registry.repository,
    specVersion: siteSpecVersion,
  })
  await page.route('**/variants.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body }))
}

const option = (page: Page, label: string) => control(page, 'shell-option').filter({ hasText: label })
const currentOption = (page: Page) => shell(page).locator('[data-testid="shell-option"][aria-current="page"]')
/** Below 720 px View spec and Legal sit in the More menu; opens it when it is shown. */
async function revealLinks(page: Page): Promise<void> {
  if (await control(page, 'shell-more').isVisible()) await control(page, 'shell-more').click()
}

// The width below which the bar switches to its compact layout; shell.js uses the same value.
const COMPACT_WIDTH = 720

const narrow = (page: Page): boolean => (page.viewportSize()?.width ?? Number.POSITIVE_INFINITY) < COMPACT_WIDTH

/**
 * Clicks the bar's own background, 2 px from its top edge: outside every shell control and above
 * every variant, so the click cannot navigate or toggle anything. Fails if the URL changes.
 */
async function clickInert(page: Page): Promise<void> {
  const before = page.url()
  const width = page.viewportSize()?.width ?? 0
  await page.mouse.click(Math.round(width / 2), 2)
  expect(page.url()).toBe(before)
}

const pathOf = (id: string): string => (id === registry.default ? '/personal-website/' : `/personal-website/${id}/`)

test('the bar appears on the default variant', async ({ page }) => {
  await page.goto('./')
  await expect(control(page, 'shell-picker')).toBeVisible()
  await expect(control(page, 'shell-prev')).toBeVisible()
  await expect(control(page, 'shell-next')).toBeVisible()
  await expect(control(page, 'shell-theme')).toBeVisible()
})

test('the picker names the current variant and lists every entry', async ({ page }) => {
  await page.goto(`${defaultEntry.id}/`)
  await expect(control(page, 'shell-picker')).toContainText(defaultEntry.label)
  await control(page, 'shell-picker').click()
  await expect(control(page, 'shell-picker')).toHaveAttribute('aria-expanded', 'true')
  await expect(control(page, 'shell-option')).toHaveCount(registry.variants.length)
  await expect(currentOption(page)).toHaveText(defaultEntry.label)
})

test('choosing a variant from the list navigates to its path', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  if (!otherEntry) return // unreachable: test.skip above has already ended the test
  await page.goto('./')
  await control(page, 'shell-picker').click()
  await option(page, otherEntry.label).click()
  await page.waitForURL(`**/personal-website/${otherEntry.id}/`)
  await expect(page.locator('meta[name="variant"]')).toHaveAttribute('content', otherEntry.id)
})

test('choosing the default variant from the list navigates to the site root', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  if (!otherEntry) return // unreachable: test.skip above has already ended the test
  await page.goto(`${otherEntry.id}/`)
  await control(page, 'shell-picker').click()
  await option(page, defaultEntry.label).click()
  await page.waitForURL((url) => url.pathname === '/personal-website/')
})

test('the list closes on Escape and returns focus to the picker', async ({ page }) => {
  await page.goto('./')
  await control(page, 'shell-picker').click()
  await expect(control(page, 'shell-list')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(control(page, 'shell-picker')).toHaveAttribute('aria-expanded', 'false')
  await expect(control(page, 'shell-list')).toBeHidden()
  await expect(control(page, 'shell-picker')).toBeFocused()
})

test('the list closes on a click elsewhere', async ({ page }) => {
  await page.goto('./')
  await control(page, 'shell-picker').click()
  await expect(control(page, 'shell-list')).toBeVisible()
  await clickInert(page)
  await expect(control(page, 'shell-picker')).toHaveAttribute('aria-expanded', 'false')
  await expect(control(page, 'shell-list')).toBeHidden()
})

test('the list header carries the colophon', async ({ page }) => {
  await page.goto('./')
  await control(page, 'shell-picker').click()
  await expect(control(page, 'shell-list-colophon')).toContainText(defaultEntry.label)
  await expect(control(page, 'shell-list-colophon')).toContainText(defaultEntry.generatedAt)
})

test('ArrowRight on the capsule goes to the next variant', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  const index = registry.variants.findIndex((variant) => variant.id === registry.default)
  const next = registry.variants[(index + 1) % registry.variants.length]
  if (!next) throw new Error('the registry has no next entry')
  await page.goto('./')
  await control(page, 'shell-picker').focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForURL((url) => url.pathname === pathOf(next.id))
})

test('the default variant is also served under its own id', async ({ page }) => {
  await page.goto(`${defaultEntry.id}/`)
  await expect(page.locator('meta[name="variant"]')).toHaveAttribute('content', defaultEntry.id)
  await expect(control(page, 'shell-github')).toBeVisible()
})

test('the theme toggle writes and persists the theme', async ({ page }) => {
  await page.goto('./')
  await control(page, 'shell-theme').click()
  const theme = await page.locator('html').getAttribute('data-theme')
  expect(['light', 'dark']).toContain(theme)
  if (theme === null) throw new Error('the theme toggle left no data-theme attribute')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
})

test('no theme is stored until the visitor uses the toggle', async ({ page }) => {
  await page.goto('./')
  await expect(control(page, 'shell-theme')).toBeVisible()
  expect(await page.evaluate(() => window.localStorage.getItem('theme'))).toBeNull()
  expect(await page.evaluate(() => window.localStorage.getItem('shell-hint'))).toBeNull()
  await expect(page.locator('html')).toHaveAttribute('data-theme', /^(light|dark)$/)
  await control(page, 'shell-theme').click()
  expect(await page.evaluate(() => window.localStorage.getItem('theme'))).toMatch(/^(light|dark)$/)
})

test('the theme toggle still works when storage throws', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new Error('storage is blocked') },
    })
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('./')
  await expect(control(page, 'shell-theme')).toBeVisible()
  await control(page, 'shell-theme').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', /light|dark/)
  expect(errors).toEqual([])
})

for (const stored of ['light', 'dark'] as const) {
  test(`a stored ${stored} theme is applied before the shell loads`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: stored === 'dark' ? 'light' : 'dark' })
    await page.addInitScript((theme) => window.localStorage.setItem('theme', theme), stored)
    await page.route('**/shell/shell.js', (route) => route.abort())
    await page.goto('./')
    await expect(page.locator('html')).toHaveAttribute('data-theme', stored)
  })
}

const specUrl = (version: string): string => `${registry.repository}/blob/main/spec/${version}.md`

test('the specification link opens the version the variant was built from', async ({ page }) => {
  await page.goto('./')
  await expect(control(page, 'shell-spec')).toHaveAttribute('href', specUrl(defaultEntry.specVersion))
})

test('the specification link on a page that is not a variant opens the current version', async ({ page }) => {
  await page.goto('no-such-page')
  await expect(control(page, 'shell-spec')).toHaveAttribute('href', specUrl(siteSpecVersion))
})

// The 404 page is not a variant, so no registered option matches it. Without a placeholder, the
// browser would select the first registered variant and misreport it as current.
test('the 404 page picker reads "Select a version" and has no arrows', async ({ page }) => {
  await page.goto('no-such-page')
  await expect(control(page, 'shell-picker')).toHaveText('Select a version')
  await expect(control(page, 'shell-prev')).toHaveCount(0)
  await expect(control(page, 'shell-next')).toHaveCount(0)
  await control(page, 'shell-picker').click()
  await expect(currentOption(page)).toHaveCount(0)
})

test('the colophon names the model and the generation date', async ({ page }) => {
  await page.goto('./')
  await expect(control(page, 'shell-colophon')).toContainText(defaultEntry.label)
  await expect(control(page, 'shell-colophon')).toContainText(defaultEntry.generatedAt)
})

test('the colophon marks a variant built from an older specification', async ({ page }) => {
  test.skip(!staleEntry, 'every registered variant matches the current specification')
  if (!staleEntry) return // unreachable: test.skip above has already ended the test
  await page.goto(`${staleEntry.id}/`)
  await expect(control(page, 'shell-colophon')).toContainText(staleEntry.specVersion)
  await expect(control(page, 'shell-colophon')).toContainText('older specification')
})

test('the bar works when the registry cannot be loaded', async ({ page }) => {
  await page.route('**/variants.json', (route) => route.abort())
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('./')
  await expect(control(page, 'shell-capsule')).toHaveCount(0)
  await expect(control(page, 'shell-spec')).toHaveCount(0)
  await revealLinks(page)
  await expect(control(page, 'shell-legal')).toBeVisible()
  await expect(control(page, 'shell-theme')).toBeVisible()
  await expect(control(page, 'shell-github')).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('with a two-entry registry served from the network', () => {
  test('the list marks the current variant, not the first', async ({ page }) => {
    await serveTwoEntryRegistry(page)
    await page.goto(`${defaultEntry.id}/`)
    await control(page, 'shell-picker').click()
    await expect(control(page, 'shell-option')).toHaveCount(2)
    await expect(control(page, 'shell-option').first()).toHaveText(MOCK_ENTRY.label)
    await expect(currentOption(page)).toHaveText(defaultEntry.label)
  })

  test('next from the last entry wraps to the first', async ({ page }) => {
    await serveTwoEntryRegistry(page)
    await page.goto(`${defaultEntry.id}/`)
    await control(page, 'shell-next').click()
    await page.waitForURL(`**/personal-website/${MOCK_ID}/`)
  })

  test('the colophon marks a variant built from an older specification', async ({ page }) => {
    await serveTwoEntryRegistry(page, { specVersion: '2026-09-01' })
    await page.goto(`${defaultEntry.id}/`)
    await expect(control(page, 'shell-colophon')).toContainText('2026-09-01')
    await expect(control(page, 'shell-colophon')).toContainText('older specification')
    await expect(control(page, 'shell-spec')).toHaveAttribute('href', specUrl('2026-09-01'))
  })
})

// The mock id has no page of its own (it is served the 404 page), so stepping away from the first
// entry needs a real variant there: the registry is served as [otherEntry, defaultEntry].
test.describe('with a real non-default variant listed first', () => {
  async function serveOtherFirst(page: Page, other: Variant): Promise<void> {
    const body = JSON.stringify({
      default: defaultEntry.id,
      variants: [other, defaultEntry],
      contact: registry.contact,
      repository: registry.repository,
      specVersion: siteSpecVersion,
    })
    await page.route('**/variants.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body }))
  }

  test('previous from the first entry wraps to the default at the root', async ({ page }) => {
    test.skip(!otherEntry, 'the registry holds a single variant')
    if (!otherEntry) return // unreachable: test.skip above has already ended the test
    await serveOtherFirst(page, otherEntry)
    await page.goto(`${otherEntry.id}/`)
    await control(page, 'shell-prev').click()
    await page.waitForURL((url) => url.pathname === '/personal-website/')
  })

  test('the arrows link the neighbours', async ({ page }) => {
    test.skip(!otherEntry, 'the registry holds a single variant')
    if (!otherEntry) return // unreachable: test.skip above has already ended the test
    await serveOtherFirst(page, otherEntry)
    await page.goto(`${otherEntry.id}/`)
    await expect(control(page, 'shell-prev')).toHaveAttribute('href', /\/personal-website\/$/)
    await expect(control(page, 'shell-next')).toHaveAttribute('href', /\/personal-website\/$/)
  })

})

test('with one entry both arrows link the page itself', async ({ page }) => {
  await serveOneEntryRegistry(page)
  await page.goto('./')
  await expect(control(page, 'shell-prev')).toHaveAttribute('href', /\/personal-website\/$/)
  await expect(control(page, 'shell-next')).toHaveAttribute('href', /\/personal-website\/$/)
  await expect(control(page, 'shell-picker')).toContainText(defaultEntry.label)
  await expect(control(page, 'shell-hint')).toHaveCount(0)
})

const hintSeen = (page: Page) => page.evaluate(() => window.localStorage.getItem('shell-hint'))

test('the hint shows on the first visit', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  await page.goto('./')
  await expect(control(page, 'shell-hint')).toBeVisible()
  await expect(control(page, 'shell-hint')).toContainText('another model')
})

test('closing the hint stores it as seen and it stays gone', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  await page.goto('./')
  await control(page, 'shell-hint-close').click()
  await expect(control(page, 'shell-hint')).toBeHidden()
  expect(await hintSeen(page)).toBe('seen')
  await page.reload()
  await expect(control(page, 'shell-picker')).toBeVisible()
  await expect(control(page, 'shell-hint')).toHaveCount(0)
})

test('stepping stores the hint as seen', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  await page.goto('./')
  await expect(control(page, 'shell-hint')).toBeVisible()
  await control(page, 'shell-next').click()
  await page.waitForURL((url) => url.pathname !== '/personal-website/')
  expect(await hintSeen(page)).toBe('seen')
  await expect(control(page, 'shell-picker')).toBeVisible()
  await expect(control(page, 'shell-hint')).toHaveCount(0)
})

test('choosing from the list stores the hint as seen', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  if (!otherEntry) return // unreachable: test.skip above has already ended the test
  await page.goto('./')
  await control(page, 'shell-picker').click()
  await option(page, otherEntry.label).click()
  await page.waitForURL(`**/personal-website/${otherEntry.id}/`)
  expect(await hintSeen(page)).toBe('seen')
})

test('no hint when it was seen before', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('shell-hint', 'seen'))
  await page.goto('./')
  await expect(control(page, 'shell-picker')).toBeVisible()
  await expect(control(page, 'shell-hint')).toHaveCount(0)
})

test('no hint on the 404 page', async ({ page }) => {
  await page.goto('no-such-page')
  await expect(control(page, 'shell-picker')).toBeVisible()
  await expect(control(page, 'shell-hint')).toHaveCount(0)
})

test('the hint can be closed when storage throws', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new Error('storage is blocked') },
    })
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('./')
  await control(page, 'shell-hint-close').click()
  await expect(control(page, 'shell-hint')).toBeHidden()
  expect(errors).toEqual([])
})

test('the hint lies inside the viewport', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  await page.goto('./')
  await expect(control(page, 'shell-hint')).toBeVisible()
  await expectInsideViewport(page, ['shell-hint', 'shell-hint-close'])
})

test('the legal link opens the legal page from a variant', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  if (!otherEntry) return // unreachable: test.skip above has already ended the test
  await page.goto(`${otherEntry.id}/`)
  await revealLinks(page)
  await control(page, 'shell-legal').click()
  await expect(page).toHaveURL(/\/personal-website\/legal\.html$/)
  await expect(page.locator('h1')).toHaveText('Legal notice and privacy')
  await expect(page.locator('#privacy')).toHaveCount(1)
  await expect(page.locator('#legal-notice')).toHaveCount(registry.legal.address ? 1 : 0)
})

async function expectInsideViewport(page: Page, ids: string[]): Promise<void> {
  const width = page.viewportSize()?.width
  if (!width) throw new Error('the viewport has no size')
  for (const id of ids) {
    const box = await control(page, id).boundingBox()
    if (!box) throw new Error(`${id} has no bounding box`)
    expect(box.x, `${id} starts left of the viewport`).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, `${id} ends right of the viewport`).toBeLessThanOrEqual(width)
  }
}

const BAR_CONTROLS = ['shell-picker', 'shell-prev', 'shell-next', 'shell-theme', 'shell-linkedin', 'shell-github']

test('every bar control lies inside the viewport', async ({ page }) => {
  await page.goto('./')
  await expect(control(page, 'shell-picker')).toBeVisible()
  await expectInsideViewport(page, BAR_CONTROLS)
  await revealLinks(page)
  await expectInsideViewport(page, ['shell-legal', 'shell-spec'])
})

test('a long model label stays inside the viewport', async ({ page }) => {
  await serveTwoEntryRegistry(page, { label: 'Claude Extremely Long Hypothetical Model Name Version 99.9 Pro' })
  await page.goto('./')
  const visibleLabel = await shell(page).locator('.current').evaluate((element) => (element instanceof HTMLElement ? element.innerText : ''))
  expect(visibleLabel).toContain('Extremely Long')
  const labelBox = await shell(page).locator('.current').boundingBox()
  expect(labelBox?.width ?? 0, 'the truncated label is visible').toBeGreaterThan(40)
  await expectInsideViewport(page, BAR_CONTROLS)
  await revealLinks(page)
  await expectInsideViewport(page, ['shell-legal', 'shell-spec'])
})

test('below 720 px Legal and View spec sit in the More menu and LinkedIn and GitHub stay on the bar', async ({ page }) => {
  test.skip(!narrow(page), 'the More menu exists below 720 px only')
  await page.goto('./')
  await expect(control(page, 'shell-linkedin')).toBeVisible()
  await expect(control(page, 'shell-github')).toBeVisible()
  await expect(control(page, 'shell-legal')).toBeHidden()
  await control(page, 'shell-more').click()
  await expect(control(page, 'shell-more')).toHaveAttribute('aria-expanded', 'true')
  await expect(control(page, 'shell-legal')).toBeVisible()
  await expect(control(page, 'shell-spec')).toBeVisible()
})

test('from 720 px Legal and View spec are on the bar and there is no More button', async ({ page }) => {
  test.skip(narrow(page), 'the More menu exists below 720 px only')
  await page.goto('./')
  await expect(control(page, 'shell-legal')).toBeVisible()
  await expect(control(page, 'shell-spec')).toBeVisible()
  await expect(control(page, 'shell-more')).toBeHidden()
})

test('the More menu closes on Escape', async ({ page }) => {
  test.skip(!narrow(page), 'the More menu exists below 720 px only')
  await page.goto('./')
  await control(page, 'shell-more').click()
  await expect(control(page, 'shell-legal')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(control(page, 'shell-more')).toHaveAttribute('aria-expanded', 'false')
  await expect(control(page, 'shell-legal')).toBeHidden()
  await expect(control(page, 'shell-more')).toBeFocused()
})

test('the More menu closes on a click elsewhere', async ({ page }) => {
  test.skip(!narrow(page), 'the More menu exists below 720 px only')
  await page.goto('./')
  await control(page, 'shell-more').click()
  await expect(control(page, 'shell-legal')).toBeVisible()
  await clickInert(page)
  await expect(control(page, 'shell-legal')).toBeHidden()
})

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

type Box = { x: number, y: number, width: number, height: number }

for (const width of [481, 600, 719, 720, 760]) {
  test(`at ${width} px the bar controls do not overlap and the model name shows`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.addInitScript(() => window.localStorage.setItem('shell-hint', 'seen'))
    await page.goto('./')
    await expect(control(page, 'shell-picker')).toBeVisible()
    const ids = ['shell-prev', 'shell-picker', 'shell-next', 'shell-theme', 'shell-more', 'shell-legal', 'shell-spec', 'shell-linkedin', 'shell-github']
    const boxes: [string, Box][] = []
    const name = await shell(page).locator('.name').boundingBox()
    if (name && name.width > 0) boxes.push(['site name', name])
    for (const id of ids) {
      if (!(await control(page, id).isVisible())) continue
      const box = await control(page, id).boundingBox()
      if (box) boxes.push([id, box])
    }
    for (const [i, [a, boxA]] of boxes.entries()) {
      for (const [b, boxB] of boxes.slice(i + 1)) expect(overlaps(boxA, boxB), `${a} overlaps ${b}`).toBe(false)
    }
    await expectInsideViewport(page, boxes.map(([id]) => id).filter((id) => id !== 'site name'))
    const label = await shell(page).locator('.current').boundingBox()
    expect(label?.width ?? 0, 'the model name is visible').toBeGreaterThan(40)
  })
}

test('opening the list focuses the current model, not the first', async ({ page }) => {
  await serveTwoEntryRegistry(page)
  await page.goto(`${defaultEntry.id}/`)
  await control(page, 'shell-picker').click()
  await expect(currentOption(page)).toBeFocused()
})

test('Alt+ArrowRight on the capsule does not switch models', async ({ page }) => {
  await serveTwoEntryRegistry(page)
  await page.goto(`${defaultEntry.id}/`)
  await control(page, 'shell-picker').focus()
  const before = page.url()
  await page.keyboard.press('Alt+ArrowRight')
  await page.waitForTimeout(500)
  expect(page.url()).toBe(before)
})

test('Escape dismisses the hint and stores it as seen', async ({ page }) => {
  test.skip(!otherEntry, 'the registry holds a single variant')
  await page.goto('./')
  await expect(control(page, 'shell-hint')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(control(page, 'shell-hint')).toHaveCount(0)
  expect(await page.evaluate(() => window.localStorage.getItem('shell-hint'))).toBe('seen')
})

test('an Escape that closes the list does not reach the page', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('shell-hint', 'seen')
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') document.documentElement.dataset.escapes = String(Number(document.documentElement.dataset.escapes ?? 0) + 1)
    })
  })
  await page.goto('./')
  await control(page, 'shell-picker').click()
  await expect(control(page, 'shell-list')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(control(page, 'shell-list')).toBeHidden()
  await expect(page.locator('html')).not.toHaveAttribute('data-escapes', /.+/)
})

test('an Escape the page already handled leaves the list open', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('shell-hint', 'seen')
    window.addEventListener('keydown', (event) => { if (event.key === 'Escape') event.preventDefault() }, { capture: true })
  })
  await page.goto('./')
  await control(page, 'shell-picker').click()
  await page.keyboard.press('Escape')
  await expect(control(page, 'shell-list')).toBeVisible()
})

test('the list closes when focus leaves the switcher', async ({ page }) => {
  await page.goto('./')
  await control(page, 'shell-picker').click()
  await expect(control(page, 'shell-list')).toBeVisible()
  await control(page, 'shell-theme').focus()
  await expect(control(page, 'shell-list')).toBeHidden()
  await expect(control(page, 'shell-picker')).toHaveAttribute('aria-expanded', 'false')
})

test('the picker is named for what it does', async ({ page }) => {
  await page.goto('./')
  await expect(control(page, 'shell-picker')).toHaveAccessibleName(`${defaultEntry.label}, choose another model`)
})

test('the 404 page carries the bar', async ({ page }) => {
  const response = await page.goto('no-such-page')
  if (!response) throw new Error('navigating to no-such-page produced no response')
  expect(response.status()).toBe(404)
  await expect(page.locator('h1')).toHaveText('Page not found')
  await expect(control(page, 'shell-linkedin')).toBeVisible()
  await expect(control(page, 'shell-github')).toBeVisible()
})
