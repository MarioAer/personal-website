import type { Contact, Legal } from './registry.ts'

/** Shown when the build has no `LEGAL_EMAIL`: a reserved domain that cannot receive mail. */
export const PLACEHOLDER_LEGAL_EMAIL = 'not-configured@example.invalid'

/** Fragments hidden between the characters of the address, taken in order and cycling. */
const DECOYS: readonly string[] = ['q@', '.z', 'x', '@n.', 'k', '.co']

const PRIVACY_STATEMENT = 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement'

const SOURCES: ReadonlyArray<{ text: string; href: string; note: string }> = [
  { text: '§ 5 DDG, general information obligations', href: 'https://www.gesetze-im-internet.de/ddg/__5.html', note: 'the contents of the legal notice' },
  { text: 'Art. 13 GDPR (Regulation (EU) 2016/679)', href: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj', note: 'the information in the privacy section' },
  {
    text: 'GitHub Docs, "What is GitHub Pages?", section "Data collection"',
    href: 'https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages',
    note: 'what the host logs',
  },
  { text: 'GitHub General Privacy Statement', href: PRIVACY_STATEMENT, note: 'how the host processes data and what it relies on for transfers' },
  {
    text: 'Commission Implementing Decision (EU) 2023/1795, EU-U.S. Data Privacy Framework',
    href: 'https://eur-lex.europa.eu/eli/dec_impl/2023/1795/oj',
    note: 'the adequacy decision for the USA',
  },
  { text: 'Data Privacy Framework List, U.S. Department of Commerce', href: 'https://www.dataprivacyframework.gov/list', note: "the host's certification, checked on 14 November 2026" },
  { text: 'Landesbeauftragte für Datenschutz und Informationsfreiheit Nordrhein-Westfalen', href: 'https://www.ldi.nrw.de/', note: 'the supervisory authority' },
]

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

/** Writes every code point as a numeric character reference. */
const encode = (text: string): string => Array.from(text, (character) => `&#${character.codePointAt(0)};`).join('')

/** How many real characters stand between two decoys. */
const RUN = 3

/**
 * The address as markup: each character a numeric character reference, and after every third
 * character, but never after the last, a hidden decoy fragment. A browser, a screen reader and
 * copy-paste skip hidden elements and get the address; a scraper that strips the tags gets the
 * fragments mixed in. Runs of real characters are written together, so a reader that moves by text
 * node gets three characters at a time.
 */
function obscureEmail(email: string): string {
  const characters = Array.from(email)
  let markup = ''
  let decoys = 0
  for (let start = 0; start < characters.length; start += RUN) {
    markup += encode(characters.slice(start, start + RUN).join(''))
    if (start + RUN < characters.length) {
      markup += `<span hidden>${encode(DECOYS[decoys % DECOYS.length] ?? '')}</span>`
      decoys += 1
    }
  }
  return markup
}

/** The legal notice and privacy page as a complete HTML document, without the security policy. `email` is the address to show. */
export function legalPage(legal: Legal, email: string, contact: Contact, basePath: string): string {
  const name = escapeHtml(legal.name)
  const obscured = obscureEmail(email)
  const notice = legal.address
    ? `<section id="legal-notice">
<h2>Legal notice</h2>
<p>Information according to § 5 DDG</p>
<address>${[name, ...legal.address.map(escapeHtml), `Email: ${obscured}`].join('<br>\n')}</address>
</section>
`
    : ''
  const sourceItems = SOURCES.map((source) => `<li><a href="${escapeHtml(source.href)}">${escapeHtml(source.text)}</a> \u2014 ${escapeHtml(source.note)}</li>`).join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Legal notice and privacy</title>
<meta name="robots" content="noindex">
<script type="module" src="${escapeHtml(basePath)}shell/shell.js"></script>
<style>
:root { color-scheme: light dark; --bg: #fbfaf8; --fg: #1b1b1a; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg: #14140f; --fg: #eceadf; } }
:root[data-theme="dark"] { --bg: #14140f; --fg: #eceadf; }
body{margin:0;padding-top:var(--shell-height,56px);background:var(--bg);color:var(--fg);font:16px/1.6 ui-sans-serif,system-ui,sans-serif}
main{max-width:40rem;margin:0 auto;padding:3rem 1rem}
h2{margin-top:2.5rem}
address{font-style:normal}
a{color:inherit}
a:focus-visible{outline:2px solid currentColor;outline-offset:2px}
</style>
</head>
<body>
<main>
<h1>Legal notice and privacy</h1>
${notice}<section id="privacy">
<h2>Privacy</h2>
<h3>Who is responsible</h3>
<p>${name} is the controller for this website within the meaning of the GDPR. Contact: ${obscured}.</p>
<h3>Hosting</h3>
<p>This website is hosted on GitHub Pages, a service of GitHub, Inc., San Francisco, USA. When you open a page, GitHub logs and stores your IP address for security purposes, whether or not you are signed in to GitHub. I have no access to these logs. The legal basis is the legitimate interest in a secure and reliable website (Art. 6(1)(f) GDPR). GitHub may process this data in the USA. The European Commission has decided that the USA offers adequate protection for data sent to organisations certified under the EU-U.S. Data Privacy Framework (Implementing Decision (EU) 2023/1795), and GitHub is listed as an active participant. GitHub states that it also relies on the European Commission's standard contractual clauses. Details are in the <a href="${PRIVACY_STATEMENT}">GitHub Privacy Statement</a>.</p>
<h3>Cookies and local storage</h3>
<p>This website sets no cookies and uses no analytics, advertising or embedded third-party content. If you use the theme button, your choice (light or dark) is saved in your browser's local storage so that it is remembered on your next visit. When you close the hint below the model switcher or use the model switcher, a note that you have seen the hint is saved the same way, so it is not shown again. Neither ever leaves your device, and you can remove both by clearing the site data in your browser.</p>
<h3>Links to other sites</h3>
<p>The links to <a href="${escapeHtml(contact.linkedin)}">LinkedIn</a> and <a href="${escapeHtml(contact.github)}">GitHub</a> are plain links. No data is sent to these services unless you follow a link; their own privacy terms then apply.</p>
<h3>Your rights</h3>
<p>You have the right to access, rectification, erasure, restriction of processing, data portability and to object to processing (Art. 15 to 21 GDPR). You may also lodge a complaint with a data protection authority; the authority responsible for this website is the Landesbeauftragte für Datenschutz und Informationsfreiheit Nordrhein-Westfalen.</p>
</section>
<section id="sources">
<h2>Sources</h2>
<p>The wording of this page is my own. It follows these sources:</p>
<ul>
${sourceItems}
</ul>
</section>
</main>
</body>
</html>
`
}
