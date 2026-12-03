# Shell Capsule Stepper Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the bar's native variant `<select>` with a capsule stepper (previous · current model ▾ · next) that visitors recognise as "flip to another model", plus a one-time hint and a narrow-width More menu.

**Architecture:** All change is in `shell/shell.js` (shadow-root markup, styles, behaviour), its browser suite `e2e/shell.spec.ts`, one paragraph of the legal page and `AGENTS.md`. Previous, next and every list entry are real `<a href>` links computed from the registry, so navigation, middle-click and screen readers work without script handlers; the list is a disclosure (button with `aria-expanded` controlling a list of links), not an ARIA listbox. No variant folder is touched.

**Tech Stack:** Plain JavaScript with JSDoc in `shell/shell.js` (type-checked by `tsc`, `checkJs`), Playwright (CI only), Node's test runner, Node 24.

**Spec:** No design document exists. The design was agreed in the session of 2026-12-03 against the mock `shell-bar-stepper.html` (option 08, "Capsule", counter removed) and is recorded under "Design" below; the owner confirms it by approving this plan.

## Design

1. Capsule, centred in the bar: `‹` link · button with the current model's label and a chevron · `›` link. One pill with hairline dividers; arrows are 40 px wide, the capsule is 38 px high.
2. No position counter anywhere.
3. Previous and next wrap around: next on the last registry entry goes to the first, previous on the first goes to the last. The registry's array order is the order.
4. The middle button opens a list of every model, names only, the current one marked with a drawn check and `aria-current="page"`. The list's first line is the colophon text (model, date, spec, older-spec notice), so it is reachable at every width.
5. The existing colophon next to the site name stays as it is (visible from 860 px).
6. At widths below 480 px, View spec and Legal move into a More menu (`⋯` button). **LinkedIn and GitHub stay inline at every width:** spec 2026-10-14 requires them "in one click via persistent navigation" and "persistent and visible from every viewport", so they cannot go behind a menu. The theme button also stays inline.
7. ← and → while focus is on a capsule control navigate to previous / next.
8. One-time hint under the next arrow: "Same page, built by another model", a `→` key hint and a close button. It shows only when the registry loaded, the page is a variant and the registry has at least two entries. Closing it or using the capsule (step or list) stores `seen` under `localStorage` key `shell-hint`; it never shows again. The next arrow nudges sideways three times while the hint shows, only under `prefers-reduced-motion: no-preference`.
9. On a page that is not a variant (404, legal), there are no arrows and the button reads "Select a version"; the hint never shows.
10. When `variants.json` fails to load, the capsule and View spec are removed (as the select is today); Legal, theme and contact remain.

## Global Constraints

- Bar height stays 56 px; `--shell-height: 56px` unchanged.
- At 360 px every inline control and every More-menu item (once the menu is open) lies inside the viewport.
- `shell/shell.js` stays one file, no dependency, JSDoc types, no `any`, no `as` outside JSDoc casts already used in the file.
- No regular expression that contains `<`, `@import` or `url(` (lint rule `lint/markup-regex.grit`).
- Contrast ≥ 4.5:1 for bar text in both themes; visible `:focus-visible` on every control.
- Storage access stays inside the existing `try/catch` wrapper pattern; a throwing `localStorage` must not break the bar.
- Commit types: only `chore`, `ci`, `docs`; lowercase, imperative, no trailing period, ≤ 250 characters.
- Playwright is never run locally; the e2e suite runs in CI on the pull request.

## Review Focus

1. **Registry with one entry:** previous and next both point to the page itself; expect no hint (fewer than two entries) and links that do not break. Test in Task 1.
2. **Default variant reached by stepping:** a step landing on `registry.default` must go to the site root, not `/<default-id>/`. Test in Task 1 (two-entry registry, next from the mock).
3. **Storage blocked:** with `localStorage` throwing, the hint may show but closing it must hide it for the page and log no error. Test in Task 3.
4. **Escape and outside click:** an open list or More menu closes on Escape (focus returns to its button) and on a click outside the shadow root. Test in Task 1 (list) and Task 2 (menu).
5. **Long future labels:** a label longer than the capsule truncates with an ellipsis instead of pushing controls out of the viewport at 360 px. Test in Task 2 (registry served with a 60-character label).

---

### Task 1: Capsule stepper and model list replace the select

**Files:**
- Modify: `shell/shell.js` (STYLE, `mount()` markup, `loadRegistry()`, failure handler)
- Test: `e2e/shell.spec.ts` (replace every `shell-select` test)

**Interfaces:**
- Consumes: `registry.variants`, `registry.default`, `VARIANT_ID`, `BASE` (existing).
- Produces (test ids used by Tasks 2–3): `shell-capsule` (wrapper), `shell-prev`, `shell-next` (`<a>`), `shell-picker` (`<button aria-expanded>`), `shell-list` (the list container), `shell-option` (each `<a>`, current one `aria-current="page"`), `shell-list-colophon`.
- Produces (functions in `shell.js`): `variantUrl(id: string, registry: ShellRegistry): URL` (root for the default, `<base><id>/` otherwise); `neighbours(registry: ShellRegistry, id: string): { prev: RegistryVariant, next: RegistryVariant } | null` (wrapping; `null` when `id` is not registered); `setListOpen(root: ShadowRoot, open: boolean): void`.

- [ ] **Step 1: Branch**

Run: `git switch main && git pull && git switch -c chore/shell-capsule-stepper`
Expected: on the new branch, clean tree.

- [ ] **Step 2: Replace the select tests in `e2e/shell.spec.ts`**

Delete the tests that call `shell-select` and add (names exact):

```ts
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
  await expect(shell(page).locator('[data-testid="shell-option"][aria-current="page"]')).toHaveText(defaultEntry.label)
})

test('choosing a variant from the list navigates to its path', ...)        // click option otherEntry.label → **/personal-website/<id>/
test('choosing the default variant from the list navigates to the site root', ...) // from otherEntry page → pathname '/personal-website/'
test('the list closes on Escape and returns focus to the picker', ...)     // open, press Escape → aria-expanded 'false', picker focused
test('the list closes on a click outside the bar', ...)                    // open, page.mouse.click(10, 400) → aria-expanded 'false'
test('the 404 page picker reads "Select a version" and has no arrows', ...) // picker text, shell-prev / shell-next count 0
test('the list header carries the colophon', ...)                          // open → shell-list-colophon contains defaultEntry.label and generatedAt
test('ArrowRight on the capsule goes to the next variant', ...)            // skip without otherEntry; focus shell-picker, press ArrowRight → URL of registry.variants[(index+1)%n]
```

In `test.describe('with a two-entry registry served from the network')` replace the select tests with (registry order is `[MOCK_ENTRY, defaultEntry]`):

```ts
test('the list marks the current variant, not the first', ...)   // on defaultEntry page: 2 options, first text MOCK_ENTRY.label, aria-current on defaultEntry.label
test('next from the last entry wraps to the first', ...)          // goto defaultEntry page, click shell-next → **/personal-website/mock-variant/
test('previous from the first entry wraps to the default at the root', ...) // goto mock-variant/, click shell-prev → pathname '/personal-website/'
test('the arrows link the neighbours', ...)                       // on mock-variant/: shell-prev and shell-next both have href ending '/personal-website/'
```

Add a one-entry case (Review Focus 1): `serveOneEntryRegistry(page)` serving `{ ...registry, variants: [defaultEntry] }`; test `'with one entry both arrows link the page itself and no hint shows'`: both hrefs end `/personal-website/`, `shell-hint` count 0.

Update `'the bar works when the registry cannot be loaded'`: replace `shell-select` with `shell-capsule` toHaveCount(0); keep the rest.

- [ ] **Step 3: Type-check the suite**

Run: `npm run typecheck`
Expected: PASS (tests compile; they fail in CI until Step 4 lands, which is the red step for this repo since Playwright runs only in CI).

- [ ] **Step 4: Implement the capsule in `shell/shell.js`**

- Markup in `mount()`: replace the `.registry` group with `<span class="capsule" data-testid="shell-capsule" hidden>` holding `a.prev`, `button.picker` (`aria-haspopup` not set; `aria-expanded="false"`, `aria-controls="shell-list"`), `a.next`, and `<div id="shell-list" data-testid="shell-list" hidden>` with a `<p data-testid="shell-list-colophon">` and a `<ul>` of `<li><a data-testid="shell-option">`.
- Arrow `aria-label`: `Previous model: <label>` / `Next model: <label>`. Icons are inline SVG paths (chevrons, check), not Unicode glyphs.
- `loadRegistry()`: fill labels and hrefs from `neighbours()` and `variantUrl()`; when `VARIANT_ID` is not registered, remove both arrows and set the picker text to `Select a version`; then unhide the capsule.
- Behaviour: picker click toggles `setListOpen`; Escape closes and focuses the picker; a `click` on `document` whose `composedPath()` does not include the host closes; `keydown` ArrowLeft/ArrowRight on any capsule control calls `window.location.assign` with the prev/next href.
- Styles: capsule absolutely centred above 480 px, static and `flex: 1 1 auto; min-width: 0` below; label `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`; list panel absolutely positioned under the capsule, `max-height: calc(100vh - 72px); overflow: auto`, shadow with offset and blur; current option bold with the check.
- Failure handler: replace `root.querySelector('.registry')?.remove()` with `.capsule`.

- [ ] **Step 5: Local verification**

Run: `npm run typecheck && npm run lint && npm test && BASE_PATH=/personal-website/ npm run build`
Expected: all pass; `dist/shell/shell.js` contains `shell-capsule`.

- [ ] **Step 6: Commit**

```bash
git add shell/shell.js e2e/shell.spec.ts
git commit -m "chore: replace the variant select with a capsule stepper and model list"
```

### Task 2: Narrow layout and the More menu

**Files:**
- Modify: `shell/shell.js`
- Test: `e2e/shell.spec.ts`

**Interfaces:**
- Consumes: Task 1 test ids.
- Produces: test ids `shell-more` (button, `aria-expanded`), `shell-more-menu`; helper in the suite `revealLinks(page: Page): Promise<void>` that clicks `shell-more` when it is visible.

- [ ] **Step 1: Tests**

- Add `revealLinks` and call it before using `shell-legal` or `shell-spec` in `'the legal link opens the legal page from a variant'`, `'the bar works when the registry cannot be loaded'` (Legal check) and the spec-link tests that assert visibility (attribute checks need no reveal).
- Rewrite `'every bar control lies inside the viewport'`: ids `shell-picker`, `shell-prev`, `shell-next`, `shell-theme`, `shell-linkedin`, `shell-github`; then `revealLinks`, then `shell-legal`, `shell-spec`.
- New: `'below 480 px Legal and View spec sit in the More menu and LinkedIn and GitHub stay on the bar'`: `test.skip` unless viewport width < 480; `shell-legal` hidden, `shell-linkedin`/`shell-github` visible, after clicking `shell-more` `shell-legal` visible.
- New: `'the More menu closes on Escape'` (width < 480 only).
- New (Review Focus 5): `'a long model label stays inside the viewport'`: serve the two-entry registry with `label: 'Claude Extremely Long Hypothetical Model Name Version 99.9 Pro'` on the default entry; every Task 1/2 control's box inside the viewport.

- [ ] **Step 2: Type-check**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 3: Implement**

`.links` group (View spec, Legal) inline from 480 px; below 480 px it is hidden and the same two `<a>` elements are moved by CSS only — render them once inside `<div data-testid="shell-more-menu">`, shown as an inline row from 480 px and as a dropdown panel under `shell-more` below it (one DOM copy, so test ids stay unique). Below 480 px: site name hidden (as today), icon buttons 32 px, gap 6 px, padding 8 px. Escape and outside click close the menu, as for the list.

- [ ] **Step 4: Local verification**

Run: `npm run typecheck && npm run lint && npm test && BASE_PATH=/personal-website/ npm run build`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add shell/shell.js e2e/shell.spec.ts
git commit -m "chore: move view spec and legal into a more menu below 480 px"
```

### Task 3: One-time hint and the privacy wording

**Files:**
- Modify: `shell/shell.js`, `scripts/lib/legal.ts:103`
- Test: `e2e/shell.spec.ts`, `tests/legal.test.ts`

**Interfaces:**
- Consumes: Task 1 (`shell-next`, `shell-option`, `shell-picker`), the `storage` wrapper in `shell.js`.
- Produces: `HINT_STORAGE_KEY = 'shell-hint'` and value `'seen'` in `shell.js`; test ids `shell-hint`, `shell-hint-close`.

- [ ] **Step 1: Tests**

`e2e/shell.spec.ts`:

```ts
test('the hint shows on the first visit', ...)                 // skip without otherEntry; shell-hint visible, contains 'another model'
test('closing the hint stores it as seen and it stays gone', ...) // click shell-hint-close → hidden; localStorage 'shell-hint' === 'seen'; reload → count 0
test('stepping stores the hint as seen', ...)                  // click shell-next, wait for URL; localStorage 'shell-hint' === 'seen'; shell-hint count 0
test('no hint when it was seen before', ...)                   // addInitScript sets 'shell-hint'='seen' → count 0
test('no hint on the 404 page', ...)                           // count 0
test('the hint can be closed when storage throws', ...)        // reuse the throwing-storage init script; close → hidden, no pageerror
test('nothing is stored before the visitor acts', ...)         // extend 'no theme is stored…': also 'shell-hint' null on load
```

`tests/legal.test.ts`: `'the privacy section names both values kept in local storage'`: the rendered page contains `theme` choice wording and the sentence fragment `that you have seen the hint`.

- [ ] **Step 2: Run the unit test to see it fail**

Run: `node --test tests/legal.test.ts`
Expected: FAIL on the new test.

- [ ] **Step 3: Implement**

- `scripts/lib/legal.ts:103`, replace the theme sentence with: `If you use the theme button, your choice (light or dark) is saved in your browser's local storage so that it is remembered on your next visit. When you close the hint below the model switcher or switch models, a note that you have seen the hint is saved the same way, so it is not shown again.` Keep the remaining sentences.
- `shell.js`: generalise the `storage` wrapper to `read(key: string)` / `write(key: string, value: string)` (theme calls pass `STORAGE_KEY`); render the hint after the registry loads under the conditions in Design 8; close button `aria-label="Dismiss hint"`; the hint has `role="status"`; arrow, option clicks and the close button write `seen` before navigating; `.capsule.hinting .next` runs the nudge keyframes three times inside `@media (prefers-reduced-motion: no-preference)`. Below 480 px the hint right-aligns to the bar.

- [ ] **Step 4: Local verification**

Run: `npm run typecheck && npm run lint && npm test && BASE_PATH=/personal-website/ npm run build`
Expected: all pass, including the new legal test.

- [ ] **Step 5: Commit**

```bash
git add shell/shell.js scripts/lib/legal.ts tests/legal.test.ts e2e/shell.spec.ts
git commit -m "chore: add a one-time hint to the capsule stepper"
```

### Task 4: Documentation, CI and pull request

**Files:**
- Modify: `AGENTS.md` (Shell section item 3 and the closing failure sentence; Testing table, Browser row)

- [ ] **Step 1: Update `AGENTS.md`**

Shell item 3: replace "a labelled `<select>` navigating to `<base>` …" with the capsule (previous and next links wrapping around, a button opening a list of every model as links, the default linking to `<base>`, others to `<base><id>/`, arrow keys), the colophon also heading the list, the More menu below 480 px for View spec and Legal with LinkedIn and GitHub always inline, and the one-time hint stored under `shell-hint`. Failure sentence: "the capsule and View spec are hidden". Browser row: replace "selector navigates for default and other ids" with "capsule and list navigate for default and other ids, wrap around, close on Escape; the hint shows once".

- [ ] **Step 2: Full local check**

Run: `npm run typecheck && npm run lint && npm test && BASE_PATH=/personal-website/ npm run build`
Expected: all pass.

- [ ] **Step 3: Commit, push, open the PR**

```bash
git add AGENTS.md docs/superpowers/plans/2026-12-03-shell-capsule-stepper.md
git commit -m "docs: describe the capsule stepper, more menu and hint"
git push -u origin chore/shell-capsule-stepper
gh pr create --title "chore: replace the variant select with a capsule stepper" --body "<summary, design list, test changes, privacy wording change>"
```

- [ ] **Step 4: Watch CI**

Run: `gh pr checks --watch`
Expected: `Build and deploy / verify` and `CodeQL / analyze` pass, including the e2e suite at 1440 and 360. Fix failures in new commits on the branch.
