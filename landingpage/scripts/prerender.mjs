// Renders each page to static HTML so content is visible to crawlers (and Meta's
// app review) before JavaScript runs. React then hydrates on top of it.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const ssrDir = path.join(root, 'dist-ssr')
const entry = fs.readdirSync(ssrDir).find((f) => /^entry-server\.m?js$/.test(f))
const { render, PLANS_API, setBuiltInPlans } = await import(pathToFileURL(path.join(ssrDir, entry)).href)

// The live price list goes into the home page. Without it the page is built
// without prices and the browser loads them.
let plans = null
try {
  const res = await fetch(PLANS_API, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  plans = await res.json()
  setBuiltInPlans(plans)
} catch (error) {
  console.warn(`No price list from ${PLANS_API} (${error.message}); built without prices`)
}
const plansScript = plans ? `<script>window.__PLANS__=${JSON.stringify(plans).replace(/</g, '\\u003c')}</script>` : ''

const pages = { 'index.html': 'home', 'privacy-policy/index.html': 'privacy', 'terms/index.html': 'terms', 'data-deletion/index.html': 'dataDeletion', 'otp-demo/index.html': 'otpDemo', 'developers/index.html': 'developers', 'customer-support/index.html': 'customerSupport' }

for (const [file, page] of Object.entries(pages)) {
  const target = path.join(root, 'dist', file)
  const html = fs.readFileSync(target, 'utf8')
  if (!html.includes('<!--app-html-->')) throw new Error(`Missing <!--app-html--> in ${file}`)
  fs.writeFileSync(target, html.replace('<!--app-html-->', () => render(page)).replace('</body>', () => `${page === 'home' ? plansScript : ''}</body>`))
  console.log(`prerendered ${file}`)
}

fs.rmSync(ssrDir, { recursive: true, force: true })
