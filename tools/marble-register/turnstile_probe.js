#!/usr/bin/env node
/**
 * Probe for the Turnstile widget on Marble's onboarding page.
 *
 * Launches Chrome with the given flags and reports:
 *   - whether the Turnstile iframe/widget renders
 *   - whether a Turnstile token is minted
 *   - WebGL renderer + navigator.webdriver (automation fingerprints)
 *
 * Usage:
 *   node turnstile_probe.js [--email E] [--password P] [--headful]
 *     --headful   keep the window open and visible (default off)
 *     --no-stealth   do NOT add --disable-blink-features=AutomationControlled
 *
 * Designed to be run inside a GPU-enabled Docker/CI box to empirically test
 * whether the environment (GPU/WebGL) is what blocks Turnstile.
 */

const { chromium } = require('playwright-core');

const args = process.argv.slice(2);
function flag(name) { return args.includes(`--${name}`); }
function value(name) { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : null; }

const EMAIL = value('email') || process.env.MARBLE_EMAIL;
const PASS = value('password') || process.env.MARBLE_PASSWORD;
const HEADFUL = flag('headful');
const STEALTH = !flag('no-stealth');

(async () => {
  if (!EMAIL || !PASS) {
    console.error('need --email and --password (or MARBLE_EMAIL / MARBLE_PASSWORD env)');
    process.exit(1);
  }
  const launchArgs = [
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
  ];
  if (STEALTH) launchArgs.push('--disable-blink-features=AutomationControlled');

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: !HEADFUL,
    args: launchArgs,
    timeout: 120000,
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const log = [];
  page.on('console', m => log.push(`[${m.type()}] ${m.text().slice(0, 200)}`));
  page.on('pageerror', e => log.push(`[pageerror] ${String(e).slice(0, 200)}`));
  page.on('request', r => { if (/turnstile|challenges\.cloudflare/i.test(r.url())) log.push(`[REQ] ${r.url()}`); });

  await page.goto('https://marble.worldlabs.ai/sign-in', { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(4000);
  const cont = page.getByRole('button', { name: 'Continue with email' });
  if (!(await cont.count())) throw new Error('sign-in page did not render');
  await cont.click();
  await page.getByRole('textbox', { name: 'Email' }).fill(EMAIL);
  await page.getByRole('textbox', { name: 'Password' }).fill(PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/onboarding*', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(8000);

  const state = await page.evaluate(() => {
    const out = { url: location.href, webdriver: navigator.webdriver };
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      if (!gl) out.webgl = 'UNAVAILABLE';
      else {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        out.webgl = 'available';
        out.renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      }
    } catch (e) { out.webgl = 'ERR ' + e.message; }
    const iframes = Array.from(document.querySelectorAll('iframe'));
    const tw = document.querySelector('.cf-turnstile');
    const respInput = document.querySelector('input[name="cf-turnstile-response"]');
    out.turnstileIframes = iframes.filter(f => /turnstile|challenges/i.test(f.src)).map(f => f.src);
    out.widgetPresent = !!tw;
    out.respInputValue = respInput ? respInput.value : 'no-input';
    if (tw && window.turnstile) {
      try { out.token = window.turnstile.getResponse(tw) ? 'MINTED' : 'empty'; }
      catch (e) { out.token = 'ERR:' + e.message; }
    } else {
      out.token = null;
    }
    return out;
  });
  state.turnstileLogs = log.filter(l => !/sentry|posthog/i.test(l)).slice(-30);
  console.log(JSON.stringify(state, null, 2));

  if (HEADFUL) await page.waitForTimeout(60000);
  await browser.close();
})().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
