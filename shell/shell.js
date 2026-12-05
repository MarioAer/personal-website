/**
 * The registry as the shell reads it. The build writes the top-level specVersion; the repository
 * copy does not carry one. See scripts/lib/registry.ts for the shape the build validates.
 *
 * @typedef {{
 *   id: string, label: string, tool: string, toolVersion: string, modelId: string,
 *   generatedAt: string, specVersion: string, attempts: number
 * }} RegistryVariant
 * @typedef {{
 *   default: string, variants: RegistryVariant[],
 *   contact?: { linkedin?: string, github?: string }, repository?: string, specVersion?: string
 * }} ShellRegistry
 */

const BASE = new URL('..', import.meta.url)
const VARIANT_ID = /** @type {HTMLMetaElement | null} */ (document.querySelector('meta[name="variant"]'))?.content ?? ''
const STORAGE_KEY = 'theme'
// Set to HINT_SEEN once the visitor closes the first-visit hint or uses the switcher; see the legal page's privacy section.
const HINT_STORAGE_KEY = 'shell-hint'
const HINT_SEEN = 'seen'

// The registry (variants.json) is the single place a contact URL is changed. These are used only
// when the registry cannot be loaded, and must always match registry.contact exactly; see
// tests/fallback-contact.test.ts.
const FALLBACK_CONTACT = {
  linkedin: 'https://www.linkedin.com/in/marioaer',
  github: 'https://github.com/MarioAer',
}

const storage = {
  /**
   * @param {string} key
   * @returns {string | null}
   */
  read(key) {
    try { return window.localStorage.getItem(key) } catch { return null }
  },
  /**
   * @param {string} key
   * @param {string} value
   */
  write(key, value) {
    try { window.localStorage.setItem(key, value) } catch { /* storage unavailable */ }
  },
}

/** @returns {'light' | 'dark'} */
function currentTheme() {
  const stored = storage.read(STORAGE_KEY)
  if (stored === 'light' || stored === 'dark') return stored
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** @param {string} theme */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme
}

// Single source of truth for the bar's height: both the stylesheet below and the --shell-height
// custom property (used by pages to offset their content) are derived from this constant.
const BAR_HEIGHT_PX = 56

const STYLE = `
:host { all: initial; }
.bar { position: fixed; inset: 0 0 auto 0; z-index: 2147483000; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 0.75rem;
  height: ${BAR_HEIGHT_PX}px; padding: 0 1rem; box-sizing: border-box; background: var(--bar-bg); color: var(--bar-fg);
  border-bottom: 1px solid var(--bar-rule); font: 14px/1.4 ui-sans-serif, system-ui, -apple-system, sans-serif; }
:host { --bar-bg: #fbfaf8; --bar-fg: #1b1b1a; --bar-rule: #e2e0da; --bar-strong: #cfccc4; --bar-hover: #efede7; --bar-muted: #5d5d58; }
:host([data-theme="dark"]) { --bar-bg: #14140f; --bar-fg: #eceadf; --bar-rule: #2d2d26; --bar-strong: #45443b; --bar-hover: #23231d; --bar-muted: #a3a099; }
[hidden] { display: none !important; }
a, button { font: inherit; color: inherit; }
.start { display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
.end { grid-column: 3; display: flex; align-items: center; justify-content: flex-end; gap: 0.4rem; }
.name { font-weight: 600; text-decoration: none; white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.group { display: flex; align-items: center; gap: 0.4rem; }
button, .link { background: transparent; border: 1px solid var(--bar-rule); border-radius: 6px;
  padding: 0.3rem 0.5rem; cursor: pointer; text-decoration: none; }
button:focus-visible, a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.colophon { color: var(--bar-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 22rem; }
.stale { color: #b4441f; }
:host([data-theme="dark"]) .stale { color: #f08a5d; }
.switcher { grid-column: 2; position: relative; display: flex; justify-content: center; min-width: 0; }
.capsule { display: flex; align-items: stretch; height: 38px; max-width: 100%; min-width: 0; box-sizing: border-box;
  border: 1px solid var(--bar-strong); border-radius: 999px; overflow: hidden; background: var(--bar-bg); }
.capsule a, .capsule button { display: flex; align-items: center; justify-content: center; border: 0; border-radius: 0; padding: 0;
  background: transparent; text-decoration: none; cursor: pointer; transition: background-color 0.15s; }
.capsule a:hover, .capsule button:hover, .capsule [aria-expanded="true"] { background: var(--bar-hover); }
.capsule :focus-visible { outline-offset: -3px; }
.step { width: 40px; flex: none; }
.capsule .picker { gap: 0.5rem; min-width: 0; padding: 0 0.9rem; font-weight: 600;
  border-left: 1px solid var(--bar-rule); border-right: 1px solid var(--bar-rule); }
.current { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 16rem; }
.list { position: absolute; top: 46px; left: 50%; transform: translateX(-50%); min-width: 16rem; max-width: calc(100vw - 1rem);
  max-height: calc(100vh - 72px); overflow: auto; box-sizing: border-box; padding: 6px; border-radius: 12px;
  background: var(--bar-bg); border: 1px solid var(--bar-rule); box-shadow: 0 18px 40px -16px rgba(0, 0, 0, 0.35), 0 2px 6px rgba(0, 0, 0, 0.08); }
.list { z-index: 2; }
.hint { position: absolute; top: 48px; right: 0; z-index: 1; display: flex; align-items: center; gap: 8px; padding: 7px 6px 7px 12px;
  border-radius: 10px; background: var(--bar-fg); color: var(--bar-bg); font-size: 13px; white-space: nowrap;
  box-shadow: 0 12px 28px -12px rgba(0, 0, 0, 0.5); }
.hint::before { content: ""; position: absolute; top: -5px; right: 15px; width: 10px; height: 10px; background: inherit; transform: rotate(45deg); }
.hint kbd { font: 600 11px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 0 5px; border: 1px solid currentColor; border-radius: 4px; }
.hint button { display: grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px; }
.hint button:hover { background: rgba(127, 127, 127, 0.3); }
.hint svg { width: 14px; height: 14px; }
@media (prefers-reduced-motion: no-preference) {
  .hint { animation: hint-in 0.5s 0.3s cubic-bezier(0.16, 1, 0.3, 1) backwards; }
  .hinting [data-testid="shell-next"] svg { animation: beckon 1.8s 1s cubic-bezier(0.45, 0, 0.2, 1) 3; }
  @keyframes hint-in { from { opacity: 0; transform: translateY(-6px); } }
  @keyframes beckon { 0%, 60%, 100% { transform: none; } 30% { transform: translateX(4px); } }
}
.list-colophon { margin: 0 0 4px; padding: 6px 10px 8px; font-size: 12px; color: var(--bar-muted); border-bottom: 1px solid var(--bar-rule); }
.list ul { list-style: none; margin: 0; padding: 0; }
.list a { display: grid; grid-template-columns: 16px 1fr; align-items: center; gap: 8px; padding: 7px 10px; border-radius: 8px;
  text-decoration: none; white-space: nowrap; }
.list a:hover { background: var(--bar-hover); }
.list a[aria-current="page"] { font-weight: 600; }
.list a:focus-visible { outline-offset: -2px; }
.more { display: flex; align-items: center; }
.more-toggle { display: none; }
.links { display: flex; align-items: center; gap: 0.4rem; }
@media (max-width: 860px) { .colophon { display: none; } }
.narrow { display: none; }
/* Compact layout below 720 px: the full right-hand group and the capsule do not fit beside the site name. */
@media (max-width: 719.98px) {
  .bar { display: flex; gap: 0.4rem; padding: 0 0.5rem; }
  .start { display: none; }
  .switcher { position: static; flex: 1 1 auto; }
  .list { left: 0.5rem; right: 0.5rem; top: 52px; transform: none; min-width: 0; max-width: none; }
  .current { max-width: none; }
  .end { gap: 0.25rem; }
  .step { width: 32px; }
  .capsule .picker { padding: 0 0.6rem; gap: 0.35rem; }
  .vendor { display: none; }
  .more-toggle { display: inline-grid; place-items: center; }
  .hint { top: 54px; right: 0.5rem; }
  .hint::before { display: none; }
  .links { z-index: 2; display: none; position: absolute; top: 52px; right: 0.5rem; flex-direction: column; align-items: stretch; gap: 2px;
    min-width: 11rem; padding: 6px; border-radius: 12px; background: var(--bar-bg); border: 1px solid var(--bar-rule);
    box-shadow: 0 18px 40px -16px rgba(0, 0, 0, 0.35), 0 2px 6px rgba(0, 0, 0, 0.08); }
  .more.open .links { display: flex; }
  .links .link { border: 0; border-radius: 8px; padding: 8px 10px; }
  .links .link:hover { background: var(--bar-hover); }
  .wide { display: none; }
  .narrow { display: inline; }
}
svg { display: block; width: 18px; height: 18px; fill: currentColor; }
svg.stroke { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.picker svg { width: 12px; height: 12px; }
.list svg { width: 14px; height: 14px; }
`.trim()

const ICONS = {
  linkedin: '<path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9h4v12H3V9Zm7 0h3.8v1.7h.05c.53-1 1.82-2.05 3.75-2.05 4 0 4.4 2.5 4.4 5.8V21h-4v-5.6c0-1.3-.02-3-1.9-3-1.9 0-2.2 1.4-2.2 2.9V21h-4V9Z"/>',
  github: '<path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48l-.01-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.95 0-1.1.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.03a9.5 9.5 0 0 1 5 0c1.91-1.3 2.75-1.03 2.75-1.03.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.69 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.86l-.01 2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/>',
}

/** Drawn stroke icons for the capsule; decorative, the controls carry their own names. */
const GLYPHS = {
  previous: '<svg class="stroke" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6"/></svg>',
  next: '<svg class="stroke" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>',
  open: '<svg class="stroke" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  close: '<svg class="stroke" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  check: '<svg class="stroke" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>',
}

/**
 * @param {'linkedin' | 'github'} name
 * @param {string} title
 * @returns {string}
 */
const icon = (name, title) =>
  `<svg viewBox="0 0 24 24" role="img" aria-label="${title}"><title>${title}</title>${ICONS[name]}</svg>`

/**
 * Escape that closes a shell menu ends there: it is caught on window in the capture phase, before
 * any variant listener, and stopped, so a variant's own Escape handler does not also fire.
 * @param {KeyboardEvent} event
 */
function consumeEscape(event) {
  event.preventDefault()
  event.stopPropagation()
}

/** @returns {{ host: HTMLElement, root: ShadowRoot }} */
function mount() {
  const host = document.createElement('site-shell')
  host.dataset.theme = currentTheme()
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${STYLE}</style>
<nav class="bar" aria-label="Site">
  <span class="start">
    <a class="name" href="${BASE.pathname}">Mario Erazo</a>
    <span class="colophon" data-testid="shell-colophon"></span>
  </span>
  <span class="switcher" data-testid="shell-capsule" hidden>
    <span class="capsule">
      <a class="step" data-testid="shell-prev">${GLYPHS.previous}</a>
      <button type="button" class="picker" data-testid="shell-picker" aria-expanded="false" aria-controls="shell-list"><span class="current">Select a version</span>${GLYPHS.open}</button>
      <a class="step" data-testid="shell-next">${GLYPHS.next}</a>
    </span>
    <div class="list" id="shell-list" data-testid="shell-list" hidden>
      <p class="list-colophon" data-testid="shell-list-colophon" hidden></p>
      <ul></ul>
    </div>
  </span>
  <span class="end">
  <button type="button" data-testid="shell-theme" aria-label="Switch colour theme"><span class="wide">Theme</span><span class="narrow" aria-hidden="true">◐</span></button>
  <span class="more">
    <button type="button" class="more-toggle" data-testid="shell-more" aria-expanded="false" aria-controls="shell-more-menu" aria-label="More links">${GLYPHS.more}</button>
    <span class="links" id="shell-more-menu" data-testid="shell-more-menu">
      <a class="link" data-testid="shell-legal" href="${BASE.pathname}legal.html" aria-label="Legal notice and privacy">Legal</a>
      <a class="link" data-testid="shell-spec" hidden>View spec</a>
    </span>
  </span>
  <span class="group contact"></span>
  </span>
</nav>`

  document.body.prepend(host)
  document.documentElement.style.setProperty('--shell-height', `${BAR_HEIGHT_PX}px`)
  applyTheme(currentTheme())

  const themeButton = /** @type {HTMLButtonElement} */ (root.querySelector('[data-testid="shell-theme"]'))
  themeButton.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
    applyTheme(next)
    storage.write(STORAGE_KEY, next)
    host.dataset.theme = next
  })

  // Below 720 px View spec and Legal sit in a menu; it works without the registry, so it is wired here.
  const more = /** @type {HTMLElement} */ (root.querySelector('.more'))
  const moreToggle = /** @type {HTMLButtonElement} */ (root.querySelector('[data-testid="shell-more"]'))
  /** @param {boolean} open */
  const setMoreOpen = (open) => {
    more.classList.toggle('open', open)
    moreToggle.setAttribute('aria-expanded', String(open))
  }
  moreToggle.addEventListener('click', () => setMoreOpen(!more.classList.contains('open')))
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !more.classList.contains('open')) return
    consumeEscape(event)
    setMoreOpen(false)
    moreToggle.focus()
  }, { capture: true })
  document.addEventListener('click', (event) => {
    if (more.classList.contains('open') && !event.composedPath().includes(more)) setMoreOpen(false)
  })

  return { host, root }
}

/**
 * @param {Element} contact
 * @param {'linkedin' | 'github'} key
 * @param {string} title
 * @param {string | undefined} href
 */
function appendContactLink(contact, key, title, href) {
  if (!href) return
  const anchor = document.createElement('a')
  anchor.className = 'link'
  anchor.dataset.testid = `shell-${key}`
  anchor.href = href
  anchor.rel = 'me noopener'
  anchor.setAttribute('aria-label', title)
  anchor.innerHTML = icon(key, title)
  contact.append(anchor)
}

/**
 * @param {ShadowRoot} root
 * @returns {Promise<void>}
 */
async function loadRegistry(root) {
  const response = await fetch(new URL('variants.json', BASE), { cache: 'no-cache' })
  if (!response.ok) throw new Error(`variants.json responded with ${response.status}`)
  const registry = /** @type {ShellRegistry} */ (await response.json())

  const contact = /** @type {Element} */ (root.querySelector('.contact'))
  /** @type {[ 'linkedin' | 'github', string, string | undefined ][]} */
  const links = [
    ['linkedin', 'LinkedIn', registry.contact?.linkedin],
    ['github', 'GitHub', registry.contact?.github],
  ]
  for (const [key, title, href] of links) appendContactLink(contact, key, title, href)

  const entry = registry.variants.find((variant) => variant.id === VARIANT_ID)
  if (entry) {
    const stale = entry.specVersion !== registry.specVersion
    const text = colophonText(entry, stale)
    for (const id of ['shell-colophon', 'shell-list-colophon']) {
      const colophon = /** @type {HTMLElement} */ (root.querySelector(`[data-testid="${id}"]`))
      colophon.textContent = text
      colophon.hidden = false
      if (stale) colophon.classList.add('stale')
    }
  }

  // Each variant links the specification version it was built from; other pages link the current one.
  const specVersion = entry?.specVersion ?? registry.specVersion
  const specLink = /** @type {HTMLAnchorElement} */ (root.querySelector('[data-testid="shell-spec"]'))
  if (registry.repository && specVersion) {
    specLink.href = `${registry.repository}/blob/main/spec/${specVersion}.md`
    specLink.hidden = false
  }

  renderSwitcher(root, registry)
}

/**
 * @param {RegistryVariant} entry
 * @param {boolean} stale
 * @returns {string}
 */
const colophonText = (entry, stale) =>
  `Built with ${entry.label}, ${entry.generatedAt}, spec ${entry.specVersion}${stale ? ' (older specification)' : ''}`

// Every label so far starts with the vendor; below 720 px the picker hides it so the model name fits.
const VENDOR_PREFIX = 'Claude '

/**
 * Writes a label as text, wrapping a leading vendor name in a span the narrow layout hides.
 * @param {HTMLElement} target
 * @param {string} label
 */
function renderLabel(target, label) {
  target.replaceChildren()
  if (label.startsWith(VENDOR_PREFIX) && label.length > VENDOR_PREFIX.length) {
    const vendor = document.createElement('span')
    vendor.className = 'vendor'
    vendor.textContent = VENDOR_PREFIX
    target.append(vendor, label.slice(VENDOR_PREFIX.length))
  } else {
    target.textContent = label
  }
}

/**
 * Where a variant is served: the default at the site base, every other one under its id.
 * @param {string} id
 * @param {ShellRegistry} registry
 * @returns {URL}
 */
const variantUrl = (id, registry) => (id === registry.default ? BASE : new URL(`${id}/`, BASE))

/**
 * The entries before and after `id` in registry order, wrapping at both ends; null when `id` is not registered.
 * @param {ShellRegistry} registry
 * @param {string} id
 * @returns {{ prev: RegistryVariant, next: RegistryVariant } | null}
 */
function neighbours(registry, id) {
  const index = registry.variants.findIndex((variant) => variant.id === id)
  if (index === -1) return null
  const count = registry.variants.length
  const prev = registry.variants[(index - 1 + count) % count]
  const next = registry.variants[(index + 1) % count]
  return prev && next ? { prev, next } : null
}

/**
 * Shows the first-visit hint under the next arrow and returns it.
 * @param {HTMLElement} switcher
 * @returns {HTMLElement}
 */
function showHint(switcher) {
  const hint = document.createElement('div')
  hint.className = 'hint'
  hint.dataset.testid = 'shell-hint'
  hint.setAttribute('role', 'status')
  hint.innerHTML = `<span></span><kbd aria-hidden="true">→</kbd>
<button type="button" data-testid="shell-hint-close" aria-label="Dismiss hint">${GLYPHS.close}</button>`
  switcher.append(hint)
  // A live region announces a change of content, not content it was inserted with; fill it a moment later.
  const message = /** @type {HTMLElement} */ (hint.querySelector('span'))
  window.setTimeout(() => { message.textContent = 'Same page, built by another model' }, 150)
  switcher.classList.add('hinting')
  return hint
}

/**
 * @param {ShadowRoot} root
 * @param {boolean} open
 */
function setListOpen(root, open) {
  const list = /** @type {HTMLElement} */ (root.querySelector('[data-testid="shell-list"]'))
  const picker = /** @type {HTMLButtonElement} */ (root.querySelector('[data-testid="shell-picker"]'))
  list.hidden = !open
  picker.setAttribute('aria-expanded', String(open))
}

/**
 * Fills the capsule (previous, current, next) and the list of every model, then shows it.
 * @param {ShadowRoot} root
 * @param {ShellRegistry} registry
 */
function renderSwitcher(root, registry) {
  const switcher = /** @type {HTMLElement} */ (root.querySelector('[data-testid="shell-capsule"]'))
  const picker = /** @type {HTMLButtonElement} */ (root.querySelector('[data-testid="shell-picker"]'))
  const list = /** @type {HTMLElement} */ (root.querySelector('[data-testid="shell-list"]'))
  const items = /** @type {HTMLUListElement} */ (list.querySelector('ul'))
  const prevLink = /** @type {HTMLAnchorElement} */ (root.querySelector('[data-testid="shell-prev"]'))
  const nextLink = /** @type {HTMLAnchorElement} */ (root.querySelector('[data-testid="shell-next"]'))

  const around = neighbours(registry, VARIANT_ID)
  const current = registry.variants.find((variant) => variant.id === VARIANT_ID)
  if (around && current) {
    /** @type {[HTMLAnchorElement, string, RegistryVariant][]} */
    const steps = [[prevLink, 'Previous', around.prev], [nextLink, 'Next', around.next]]
    for (const [link, word, target] of steps) {
      link.href = variantUrl(target.id, registry).href
      link.setAttribute('aria-label', `${word} model: ${target.label}`)
      link.title = `${word}: ${target.label}`
    }
    renderLabel(/** @type {HTMLElement} */ (picker.querySelector('.current')), current.label)
    picker.setAttribute('aria-label', `${current.label}, choose another model`)
  } else {
    // A page that is not a variant (the 404 page) has no neighbours; the picker keeps its placeholder.
    prevLink.remove()
    nextLink.remove()
  }

  for (const variant of registry.variants) {
    const link = document.createElement('a')
    link.dataset.testid = 'shell-option'
    link.href = variantUrl(variant.id, registry).href
    const mark = document.createElement('span')
    if (variant.id === VARIANT_ID) {
      link.setAttribute('aria-current', 'page')
      mark.innerHTML = GLYPHS.check
    }
    const label = document.createElement('span')
    label.textContent = variant.label
    link.append(mark, label)
    const item = document.createElement('li')
    item.append(link)
    items.append(item)
  }

  const hint = around && registry.variants.length > 1 && storage.read(HINT_STORAGE_KEY) !== HINT_SEEN ? showHint(switcher) : null
  const markHintSeen = () => {
    storage.write(HINT_STORAGE_KEY, HINT_SEEN)
    hint?.remove()
    switcher.classList.remove('hinting')
  }
  for (const link of [prevLink, nextLink, ...items.querySelectorAll('a')]) link.addEventListener('click', markHintSeen)
  hint?.querySelector('button')?.addEventListener('click', markHintSeen)

  picker.addEventListener('click', () => {
    const open = list.hidden === true
    if (open) markHintSeen()
    setListOpen(root, open)
    if (open) /** @type {HTMLElement | null} */ (list.querySelector('[aria-current="page"]') ?? list.querySelector('a'))?.focus()
  })
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || list.hidden) return
    consumeEscape(event)
    setListOpen(root, false)
    picker.focus()
  }, { capture: true })
  // The hint is not modal, so its Escape is not consumed: a variant may still act on the same key.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && hint?.isConnected) markHintSeen()
  })
  switcher.addEventListener('focusout', (event) => {
    const next = event.relatedTarget
    if (!list.hidden && !(next instanceof Node && switcher.contains(next))) setListOpen(root, false)
  })
  document.addEventListener('click', (event) => {
    if (!list.hidden && !event.composedPath().includes(switcher)) setListOpen(root, false)
  })
  const capsule = /** @type {HTMLElement} */ (switcher.querySelector('.capsule'))
  capsule.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const link = event.key === 'ArrowLeft' ? prevLink : event.key === 'ArrowRight' ? nextLink : null
    if (!link?.isConnected || !link.href) return
    event.preventDefault()
    markHintSeen()
    window.location.assign(link.href)
  })
  switcher.hidden = false
}

const { root } = mount()
loadRegistry(root).catch(() => {
  root.querySelector('[data-testid="shell-capsule"]')?.remove()
  root.querySelector('[data-testid="shell-spec"]')?.remove()
  const contact = /** @type {Element} */ (root.querySelector('.contact'))
  if (contact.children.length === 0) {
    appendContactLink(contact, 'linkedin', 'LinkedIn', FALLBACK_CONTACT.linkedin)
    appendContactLink(contact, 'github', 'GitHub', FALLBACK_CONTACT.github)
  }
})
