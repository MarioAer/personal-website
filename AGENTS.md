# AGENTS.md

The rules of this repository, for agents and people alike. Everything that is not the site's
content is defined here, once.

## What this project is

A personal website published on GitHub Pages at `https://marioaer.github.io/personal-website/`.
The same content specification is implemented by several AI models, each as a self-contained
folder under `variants/`. A model switcher in the top bar steps between the implementations, and
a "View spec" link opens the specification version the current variant was built from.

| Question | Answer lives in |
| --- | --- |
| What the site says | `spec/<date>.md`, the newest file is current |
| How it is built, validated, tested and deployed | this file |
| Which variants exist, contact and repository URLs | `variants.json` |
| How to run things | `mise.toml` tasks, listed below |

## Tasks

Run with `mise run <task>`. Most tasks wrap an npm script; the npm name is in the second column.

| Task | npm | What it does |
| --- | --- | --- |
| `install` | `npm ci --ignore-scripts` | Installs the pinned dependencies without running their install scripts. |
| `typecheck` | `npm run typecheck` | `tsc --noEmit`. The type checker is the only thing TypeScript does here. |
| `lint` | `npm run lint` | Biome with one custom rule: no regular expression may match HTML or CSS (see Conventions). |
| `test` | `npm test` | Unit suite, Node's built-in runner, `tests/**/*.test.ts`. |
| `build` | `npm run build` | Validates everything and writes `dist/`. |
| `serve` | `npm run serve` | `mise` builds first; `npm` serves the existing `dist/` under `BASE_PATH`. |
| `e2e` | `npm run test:e2e` | Playwright browser suite, Chromium at two widths. Runs in CI; not needed locally. |
| `check` | none | `typecheck`, `lint`, `test` and `build`. Run before claiming any change works. |
| `ci` | none | The GitHub workflow's steps in its order: `install`, `typecheck`, `lint`, `test`, `e2e`, `build`. |

`BASE_PATH` defaults to `/personal-website/` under `mise` and to `/` under `npm`; set it
explicitly when running the npm scripts for a deployment-like build.

`mise.toml` matches CI: the same Node major version, the same steps. Change one, change the
other.

## Specification versions

- `spec/<YYYY-MM-DD>.md`. The filename is the version; the newest file is the current
  specification. A content change is a new file, never an edit to an older one.
- Each variant's `specVersion` must name an existing file; the build fails otherwise. The shell
  links "View spec" to that file on GitHub and marks a variant whose version is older than the
  current one.
- The specification holds content only: purpose, audience, positioning, content inventory and
  content rules. It is the owner's; changing what the site says is their decision.
- The legal page is build output from the registry's `legal` block and the `LEGAL_EMAIL`
  environment variable, outside the specification's content inventory, so the specification's
  contact-data rule governs the variants and not this page.

## Architecture

Static site, served by GitHub Pages, built by a small Node script. No site framework and no
front-end library: the site has three interactions (theme, variant navigation, opening the
specification), none of which a library would shorten, and every dependency is weight each
variant carries. The fewer framework rules a variant must obey, the fairer the comparison and
the simpler it is to add one. Astro and Next.js static export were considered and rejected for
constraining the variants.

The tooling is TypeScript executed directly by Node 24, which strips the types at load time.
There is no compiler in the run path. The only code shared with the browser is the shell. The
build reads HTML with `parse5`, CSS with `css-tree` and JavaScript with `acorn`, and the lint
step uses Biome. All are development dependencies, and none reaches a browser.

```
spec/<date>.md          content specification, one file per version
variants/<id>/          one model's implementation: plain HTML, CSS, optional vanilla JS
variants.json           registry: default variant, entries, contact links, repository
shell/shell.js          the shared top bar, injected into every page
scripts/build.ts        validate, assemble dist/, rewrite the base path
scripts/lib/            registry validation, variant contract checks, spec versions, security policy, legal page, HTML, CSS and JS parsing
scripts/serve.ts        static server for dist/, used locally and by Playwright
tests/                  unit suite
e2e/                    browser suite
lint/                   Biome rule files
biome.json              lint configuration
mise.toml               tasks
dist/                   build output, git-ignored
```

Each module under `scripts/lib/` is a pure function with one job. `build.ts` only orchestrates
them.

## Registry (`variants.json`)

```json
{
  "default": "claude-fable-5.1",
  "variants": [
    {
      "id": "claude-fable-5.1",
      "label": "Claude Fable 5.1",
      "tool": "Claude Code",
      "toolVersion": "2.1.0",
      "modelId": "claude-fable-5-1",
      "generatedAt": "2026-10-02",
      "specVersion": "2026-10-01",
      "attempts": 1
    }
  ],
  "contact": {
    "linkedin": "https://www.linkedin.com/in/marioaer",
    "github": "https://github.com/MarioAer"
  },
  "repository": "https://github.com/MarioAer/personal-website",
  "legal": {
    "name": "Ada Example",
    "address": ["1 Example Street", "12345 Example City"]
  }
}
```

Rules, all checked by the build:

- `id` matches `^[a-z0-9][a-z0-9.-]*$`, is unique, and equals the folder name under `variants/`.
- `id` is not a reserved name (`shell`, `index.html`, `404.html`, `legal.html`, `variants.json`,
  `CNAME`, `.nojekyll`, `favicon.ico`) and does not equal a top-level entry of the default
  variant, whose files are copied to the output root.
- `default` names an existing `id`. The default variant is served at the site root; every
  variant, the default included, is also served at `<base>/<id>/`.
- `modelId` is the exact model identifier the tool used, `toolVersion` the tool's reported
  version, `attempts` the number of full generation runs before acceptance.
- `specVersion` names an existing `spec/<specVersion>.md`. The build writes the current version
  into the output registry as a top-level `specVersion`.
- Order in the array is the order of the model switcher (its arrows and list).
- `legal` is required and holds `name`, a non-empty string, and an optional `address`; when
  present it is a non-empty list of non-empty lines, and its presence means a legal notice is
  published. An `email` key is an error: the address is not in the repository, the build reads it
  from `LEGAL_EMAIL` (see Build). The output registry omits `legal`.
- `contact` and `repository` are https URLs and the single place they are defined. The fallback
  contact constant in `shell/shell.js` mirrors `contact`; a test holds the two in agreement.

## Variant contract

A folder under `variants/<id>/` is valid when:

1. `index.html` exists and contains `<meta name="variant" content="<id>">` with the folder's id.
2. `index.html` contains exactly one `<script type="module" src="/shell/shell.js"></script>`, in
   `<head>`. This is the only absolute path a variant may contain; the build rewrites it to the
   deployment base path.
3. Every other resource reference resolves inside the variant folder (`./style.css`,
   `fonts/inter.woff2`), or is a `data:` or `blob:` URI or a fragment. A reference is judged by
   where a browser resolves it, not by how it is spelled: tabs, newlines, backslashes and `%2e`
   segments are resolved first. The build checks `src`, `href`, `srcset`, `imagesrcset`, `poster`,
   `data`, `xlink:href`, `action`, `formaction`, `background` and `ping` on every element in
   `index.html` and `.svg` files, and `url()` and `@import` in `<style>`, `style` attributes and
   `.css` files. `<meta http-equiv="refresh">` is forbidden. The one exception is `<a href>`,
   which may resolve to `https:`; `mailto:`, `tel:` and every other scheme are forbidden. The
   check covers markup and stylesheets, not URLs computed by scripts.
4. Variant JavaScript does not request absolute paths (`fetch('/x')`), because the default
   variant is served both at the root and under `/<id>/`, nor other sites. Resolve assets against
   `document.baseURI`. The build warns on a string literal starting with a single `/`, and on one
   that is an `http(s):`, `ws(s):` or protocol-relative URL; the reviewer decides.
5. No top-level entry is a reserved name (see Registry).
6. Every entry is a regular file or a directory. A symbolic link could name any file on the
   machine that runs the build and publish its contents, so it fails the build. Dot entries
   (`.claude/`, `.DS_Store`) are tool and system state: the build warns about them and does not
   publish them.
7. The content satisfies the content inventory of the specification (checked by review).

The build enforces 1 to 3, 5 and 6, warns on 4, and fails naming the variant and the rule.

## Design constraints for variants

Variants have full freedom of visual design within these limits:

- Responsive from 360 px to 1920 px wide; no horizontal scroll.
- Light and dark theme. The shell sets `data-theme="light"` or `data-theme="dark"` on `<html>`;
  style both. With no attribute, follow `prefers-color-scheme`.
- Semantic HTML: one `<h1>`, landmarks (`<header>`, `<main>`, `<footer>`), descriptive link text,
  visible focus states, colour contrast of at least 4.5:1 for body text.
- Fonts self-hosted in the variant folder or system fonts. No third-party font or script CDNs;
  the site works offline once loaded and leaks no visitor data.
- Reserve the top 56 px for the shell's bar (`padding-top: var(--shell-height, 56px)` on
  `<body>` or equivalent). The bar lives in a shadow root; variant CSS must not restyle it.
- Plain HTML, CSS and optional vanilla JavaScript; no framework, no build step. A variant is a
  folder a browser can serve directly, at the site root and under `/<id>/`.
- Scripts are files. The build adds a Content-Security-Policy that allows script only from the
  site, so an inline `<script>` or an event handler attribute (`onclick`) fails the build. Every
  fetch stays on the site; inline styles and `style` attributes are allowed.
- Total transferred weight under 1 MB, images included.

### Design brief

The site must engage, not only inform. Every variant meets this brief; how is its own choice.

- A distinctive first screen and a clear visual hierarchy. A plain text document is not enough.
- The three areas of expertise as visually distinct units. The timeline as a graphic, not a
  table or a list.
- One design concept, drawn from the content, runs through the whole page and ties the sections
  together. Name it in one sentence in a comment at the top of `style.css`.
- Lead with the eye, not the paragraph. Each section is anchored by something to look at (a
  diagram, an illustration, a graphic or an expressive typographic layout), and colour, scale and
  contrast carry meaning rather than decoration alone.
- Typography sets the hierarchy: a display headline that dominates the first screen and clear
  steps in size between levels. A self-hosted display typeface is welcome where system fonts
  cannot carry the concept.
- One accent colour, used sparingly enough that it directs attention.
- At least one illustration or diagram made for this person and this content; no generic
  decorative shapes.
- Details that reward a closer look: annotations, small toggles, responses to the pointer.
- Text in scannable units. No section is an unbroken run of paragraphs; body text stays under
  about 70 characters per line.
- No figure callouts or statistic tiles. Avoid a centred column of paragraphs, a grid of
  identical cards, generic gradients and rows of icon plus heading.
- Secondary facts (education, languages) get room of their own; nothing is crammed onto one line.
- At least one element responds to scrolling or the pointer. Motion uses CSS where possible
  (`animation-timeline`, transitions), sits behind `@supports` where needed, and stops under
  `prefers-reduced-motion`. Decorative motion is `aria-hidden`.
- Visible hover and focus feedback on interactive elements; contrast of at least 4.5:1 for body
  text and 3:1 for large text in both themes.

## Shell (`shell/shell.js`)

One JavaScript file with JSDoc types, served to browsers unmodified; it never becomes
TypeScript. No framework, no runtime dependency. It:

1. Creates a `<site-shell>` element as the first child of `<body>` with a shadow root holding the
   bar's markup and styles, so variant CSS and bar CSS cannot reach each other.
2. Derives the site base as `new URL('..', import.meta.url)` and fetches `<base>variants.json`
   with `{ cache: 'no-cache' }`.
3. Renders the site name linking to `<base>`; a theme toggle that writes `data-theme` on `<html>`
   and, only when the visitor uses the toggle, stores it in `localStorage` under `theme`; a
   capsule switcher: previous and next links to the neighbouring entries in registry order,
   wrapping at both ends, and between them a button naming the current model that opens a list
   of every model as links (current one marked `aria-current="page"`, the colophon as its first
   line; Escape or a click outside closes it); every link goes to `<base>` for the default id and
   `<base><id>/` otherwise, and ← and → on the capsule follow the previous and next links. On a
   page that is not a variant the button reads "Select a version" and the arrows are absent.
   "Legal" linking to `<base>legal.html`, which the bar holds without the registry; "View spec"
   linking to `<repository>/blob/main/spec/<specVersion>.md` (the variant's version, or the
   current one on pages that are not a variant); LinkedIn and GitHub links with accessible
   labels; the colophon (model label, generation date, specification version, and a notice when
   it is older). On the first visit to a variant, when the registry has two or more entries, a
   hint under the next arrow says the page was built by another model; closing it, stepping or
   opening the list stores `seen` in `localStorage` under `shell-hint`, and it never shows again.
   Below 720 px the theme button shows a glyph instead of the word, the picker hides a leading
   "Claude ", and "View spec" and "Legal" move into a More menu; LinkedIn and GitHub stay on
   the bar at every width (the specification requires them visible in one click), so every
   control stays inside the viewport at 360 px.
4. Sets `--shell-height: 56px` on `:root`.

When `variants.json` fails to load, the capsule and "View spec" are hidden, "Legal" stays, and
the contact links fall back to the mirrored constant.

## Build (`scripts/build.ts`)

Inputs: the repository, `BASE_PATH` (default `/`), and two environment variables for the legal
page: `LEGAL_EMAIL`, the address it shows, and `REQUIRE_LEGAL_EMAIL`, which is `1` on a
deployment build. The build never prints or logs the address.

1. Read the specification versions from `spec/`; fail when there is none.
2. Validate `variants.json` (Registry) and every variant (Variant contract); fail on the first
   violation, print all warnings.
3. Empty `dist/`, copy the default variant to `dist/` and every variant to `dist/<id>/`, leaving
   out dot entries.
4. In every copied HTML file, rewrite the shell script `src` to `${BASE_PATH}shell/shell.js`,
   and insert directly after the `<head>` start tag a Content-Security-Policy meta tag (GitHub
   Pages cannot send headers) and an inline script, allowed by its hash, that applies the theme
   stored under `theme` before first paint. Nothing else is rewritten; a page whose `<head>` start
   tag is not written in its source fails the build.
5. Copy `shell/` and `shell/favicon.ico` to `dist/favicon.ico`, and write `dist/variants.json`
   with the current `specVersion` added and `legal` left out.
6. Write `dist/.nojekyll` and `dist/404.html` (shell, heading, a sentence pointing to the
   model switcher), with the same policy and theme script. Also write `dist/legal.html` from the
   registry's `legal` block and `LEGAL_EMAIL`, with the same policy and theme script. The page is
   `noindex`. The address is written as character references with a hidden decoy fragment after
   every third character but never the last, so a reader, a screen reader and copy-paste get the
   address while the markup with its tags stripped does not. A `LEGAL_EMAIL` that is set but not an email
   address fails the build, and the message does not repeat it. When it is empty or unset the
   page shows a placeholder address (`not-configured@example.invalid`) and the build warns; with
   `REQUIRE_LEGAL_EMAIL=1` the build fails instead.

Output is deterministic: identical inputs produce byte-identical `dist/`.

## Deployment

GitHub Actions on push to `main`: install, typecheck, lint, unit and browser suites, build, upload
`dist/`, deploy to Pages. Pull requests run everything except the deployment. `BASE_PATH` comes
from `actions/configure-pages`, which reads the Pages settings: `/` with a custom domain,
`/<repository name>/` without one.

The address on the legal page is the repository secret `LEGAL_EMAIL`, passed as an environment
variable to the two steps that build the site (the browser suite and "Build the site"), not to the
whole job; store the secret without surrounding whitespace. On `main` those steps also set
`REQUIRE_LEGAL_EMAIL=1`, so a deployment without the secret fails. Builds that cannot read secrets (pull requests from Dependabot and forks)
use the placeholder address.

Every action is pinned to a commit SHA with its version in a comment, and dependencies install
with `--ignore-scripts`. Dependabot updates the pins and proposes a release only once it is seven
days old, since minor and patch updates are merged and deployed without a person.

CodeQL (`.github/workflows/codeql.yml`) analyses `shell/` and `scripts/` on every pull request, on
`main` and weekly, with the `security-and-quality` queries; tests and variants are left out. The
repository's branch ruleset on `main` should require the `Build and deploy / verify` and
`CodeQL / analyze` checks and block merging while a high code-scanning alert is open; this is a
repository setting, not a file.
If the repository's default CodeQL setup is enabled, disable it, since GitHub rejects results
from a workflow while the default setup is on.

A custom domain needs the DNS records (CNAME or A/AAAA plus GitHub's verification TXT record)
and the domain entered once in the Pages settings; the build follows it without further
configuration. Renaming the repository to `marioaer.github.io` serves at the root without one.

## Generating a variant

1. Create a branch `variant/<id>`.
2. Give the model the current specification and this file, with the prompt below. Record
   `modelId`, `toolVersion` and the date in the registry entry.
3. Generation is single-shot. Contract or content violations are fixed by the model in the same
   session. One full regeneration is allowed; `attempts` records the count. If the second run
   also fails review, the variant is not published; the branch is kept.
4. Add the registry entry with `specVersion` set to the specification used, run `mise run check`
   and look at the result with `mise run serve`.
5. Review against the content inventory, the design constraints, the design brief and the
   contract warnings. Every fix is first requested from the model; manual edits are a last
   resort, listed in the variant's `NOTES.md`.
6. Open a pull request; merge after review.

Prompt:

```
You are implementing one version of a personal website.

Read spec/<VERSION>.md (the content) and AGENTS.md (the rules) in full before writing anything.
Implement the specification's "Positioning" and "Content inventory" as one self-contained
folder at variants/<ID>/, following the AGENTS.md sections "Variant contract" and
"Design constraints for variants", including its "Design brief".

Write only inside variants/<ID>/ and do not read the other folders under variants/. Every
factual statement must come from the specification.
The visual design is yours; the content and the constraints are not. Treat the page as a
portfolio piece that a design jury will judge: a page that is correct but plain fails the brief.

When you have finished, run `mise run check` and fix anything it reports. Then serve the site
with `mise run serve`, look at it in a browser at 360 and 1440 px wide in both themes, judge
what you see against the design brief and revise. Repeat this review at least twice.
```

## Testing

Node's built-in test runner for pure functions, Playwright for everything that needs a
browser. No jsdom, no second assertion library. Tests are written before the implementation.
A test that passes when the thing it names is removed is not a test; this suite has been
mutation-checked and should stay that way.

| Layer | Covers |
| --- | --- |
| Unit (`tests/`) | Registry rules, each contract rule with a passing and a failing fixture, specification versions, and the build on a fixture repository: layout, shell path for `/` and a subpath, `specVersion` injected, determinism; the legal page renderer (structure, escaping, the email's decoy fragments, `noindex`); the `legal` registry rules, including the rejected `email` key; the build's `LEGAL_EMAIL` handling (configured, placeholder with a warning, required on a deployment build, invalid value never echoed); the published registry leaving out `legal`; the placeholder guard (`variants.json` holds the owner's name and address). |
| Browser (`e2e/`, Chromium at 1440×900 and 360×780, against `dist/` built for `/personal-website/`; runs in CI) | Theme toggle persists; capsule arrows and list navigate for default and other ids, wrap around at both ends, and the list closes on Escape and outside clicks; the first-visit hint shows once and is stored as seen; below 720 px "View spec" and "Legal" sit in the More menu while LinkedIn and GitHub stay on the bar; the "Legal" link opens the legal page and is present without the registry (the no-registry test only checks presence); every bar control lies inside the viewport at both widths, and at 481 to 760 px no two controls overlap; "View spec" links the right version; bar works without the registry; the legal page: one `<h1>`, `main`, the privacy section, the legal notice only with an address, LinkedIn and GitHub, the address from `LEGAL_EMAIL` (or the placeholder) as visible text and no `mailto:` link, `noindex`, no third-party request; LinkedIn and GitHub on every variant and the 404 page; no console errors or third-party requests; the security policy blocks injected script; a stored theme applies before the shell loads; one `<h1>` and the landmarks; no horizontal scroll; the bar's 56 px kept clear; no email address, `mailto:` or `tel:` in any variant. Nothing that quotes the specification's wording, so a new version does not break the suite. |

Accessibility and performance are checked manually with Lighthouse before a variant is merged.
Manual review covers everything the specification says: the content inventory, numbers, tone
and visual quality.

## Conventions

- Node 24 or newer runs `.ts` directly. Imports carry the `.ts` extension. `erasableSyntaxOnly`
  is on: no `enum`, no `namespace`, no parameter properties.
- No `any` and no `as` assertions. Parsed JSON is `unknown`, narrowed by the type guards in
  `scripts/lib/registry.ts`.
- Commit messages: `type: description`, lowercase, imperative, no trailing period, at most 250
  characters. Only `chore`, `ci` and `docs` are used; other types would require a ticket number.
- Documents are read with a parser, never with a regular expression: HTML with
  `scripts/lib/html.ts` (`parse5`), CSS with `scripts/lib/css.ts` (`css-tree`), JavaScript with
  `scripts/lib/js.ts` (`acorn`). A pattern cannot follow a browser's rules for end tags, comments,
  quoting, escapes and raw-text elements, and a mismatch between the two lets a reference pass a
  check and still reach the page. `npm run lint` rejects a regular expression literal, or a
  `new RegExp` string, that contains `<`, `@import` or `url(` (`lint/markup-regex.grit`). An
  exception needs `// biome-ignore lint/plugin: <reason>`.
- A request path is accepted by where it resolves to, never by how it is spelled: the static
  server decodes it, joins it to the root and rejects it when the result leaves the root.
- One logical change per commit, each independently revertable.
- Branch from `main`; never commit to it directly.

## Do not touch

- `dist/`: build output.
- Any `spec/` file's content: the owner's decision. Older versions are never edited.
- A variant folder you were not asked to work on: editing another model's output invalidates
  the comparison.
- The URLs in `variants.json`, unless asked.

## Out of scope

Blog, articles, RSS; contact form, analytics, cookies; CV download; server-side code; a content
management system (content changes are a new specification version followed by regenerated
variants).
