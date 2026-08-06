// ==UserScript==
// @name         Marble Onboarding Auto-Complete
// @namespace    marble.worldlabs.ai
// @version      0.1.0
// @description  Auto-fill the Marble onboarding form and auto-submit once the Turnstile checkbox is passed. You only need to click the "I'm human" checkbox. Optional auto-login.
// @author       you
// @match        https://marble.worldlabs.ai/onboarding
// @match        https://marble.worldlabs.ai/sign-in
// @match        https://marble.worldlabs.ai/verify-email
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG = {
    autoLogin: false,
    email: '',
    password: '',
    usernamePrefix: 'qa',
    maxRetries: 3,
    collectorUrl: 'http://127.0.0.1:8765/collect',
  };

  const PANEL_ID = 'marble-onboard-panel';
  let logEl;

  GM_addStyle(`
    #${PANEL_ID} {
      position: fixed; right: 16px; bottom: 16px; z-index: 999999;
      max-width: 320px; padding: 10px 14px; border-radius: 10px;
      font: 13px/1.5 -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
      color: #fff; background: rgba(15, 23, 42, .92); box-shadow: 0 4px 24px rgba(0,0,0,.35);
      white-space: pre-wrap; word-break: break-word;
    }
    #${PANEL_ID} .t { font-weight: 600; margin-bottom: 4px; }
    #${PANEL_ID}.warn { background: rgba(180, 83, 9, .92); }
    #${PANEL_ID}.ok { background: rgba(21, 128, 61, .92); }
    #${PANEL_ID} .x { float: right; cursor: pointer; opacity: .7; }
  `);

  function panel(title, level) {
    let el = document.getElementById(PANEL_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = PANEL_ID;
      el.innerHTML = '<span class="x">✕</span><div class="t"></div><div class="b"></div>';
      el.querySelector('.x').addEventListener('click', () => el.remove());
      document.body.appendChild(el);
    }
    el.className = level || '';
    el.querySelector('.t').textContent = title;
    logEl = el.querySelector('.b');
    return logEl;
  }

  function setStatus(text, level) {
    const body = panel(text.split('\n')[0], level);
    body.textContent = text;
    if (level === 'ok') {
      setTimeout(() => document.getElementById(PANEL_ID)?.remove(), 6000);
    }
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function setReactInput(input, value) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function randomUsername() {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let s = '';
    for (let i = 0; i < 9; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return CONFIG.usernamePrefix + s;
  }

  async function waitFor(selector, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const el = document.querySelector(selector);
      if (el) return el;
      await sleep(200);
    }
    return null;
  }

  function getTurnstileToken() {
    const inp = document.querySelector('input[name="cf-turnstile-response"]');
    if (inp && inp.value) return inp.value;
    const tw = document.querySelector('.cf-turnstile');
    if (tw && window.turnstile) {
      try {
        const t = window.turnstile.getResponse(tw);
        if (t) return t;
      } catch (e) {}
    }
    return null;
  }

  async function ensureTerms() {
    const cb =
      document.querySelector('input[type="checkbox"][name="terms"]') ||
      document.querySelector('input[type="checkbox"]');
    if (!cb) return false;
    if (!cb.checked) {
      cb.click();
      await sleep(150);
      if (!cb.checked && cb.parentElement) cb.parentElement.click();
      await sleep(150);
    }
    return cb.checked;
  }

  function clickContinue() {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === 'Continue' && !b.disabled
    );
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  }

  function dismissDialog() {
    const dlg = document.querySelector('[role="dialog"]');
    if (!dlg) return false;
    const skip = Array.from(dlg.querySelectorAll('button')).find((b) =>
      /skip|跳过|close|关闭|dismiss|稍后|not now/i.test(b.textContent.trim())
    );
    if (skip) {
      skip.click();
      return true;
    }
    const closeBtn = dlg.querySelector('[aria-label*="Close" i], [aria-label*="关闭"]');
    if (closeBtn) {
      closeBtn.click();
      return true;
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return true;
  }

  async function fillUsername(username) {
    const input = await waitFor('input[placeholder="Choose a username"]', 30000);
    if (!input) throw new Error('username field not found');
    setReactInput(input, username);
    await sleep(300);
  }

  function captureCredentials() {
    return new Promise((resolve) => {
      const req = indexedDB.open('firebaseLocalStorageDb');
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction('firebaseLocalStorage', 'readonly');
          const os = tx.objectStore('firebaseLocalStorage');
          const get = os.getAll();
          get.onsuccess = () => {
            const recs = get.result || [];
            db.close();
            for (const rec of recs) {
              const v = rec.value;
              const sts = (v && v.stsTokenManager) || {};
              if (sts.accessToken) {
                resolve({
                  uid: v.uid,
                  email: v.email,
                  emailVerified: v.emailVerified,
                  displayName: v.displayName || v.email,
                  idToken: sts.accessToken,
                  refreshToken: sts.refreshToken,
                  tokenExpiresAt: sts.expirationTime,
                  capturedAt: Date.now(),
                });
                return;
              }
            }
            resolve(null);
          };
          get.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch (e) {
          db.close();
          resolve(null);
        }
      };
    });
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    }
  }

  async function sendToCollector(creds) {
    if (!CONFIG.collectorUrl) return false;
    try {
      const r = await fetch(CONFIG.collectorUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(creds),
      });
      return r.ok;
    } catch (e) {
      return false;
    }
  }

  function addCopyButton(text) {
    const btn = document.createElement('button');
    btn.textContent = '复制凭证';
    btn.style.cssText =
      'margin-top:8px;padding:4px 10px;border-radius:6px;border:none;color:#fff;' +
      'background:rgba(255,255,255,.18);cursor:pointer;font:12px sans-serif;';
    btn.addEventListener('click', async () => {
      await copyToClipboard(text);
      btn.textContent = '已复制 ✓';
      setTimeout(() => (btn.textContent = '复制凭证'), 1500);
    });
    const body = document.getElementById(PANEL_ID);
    if (body) body.appendChild(btn);
  }

  async function exportCredentials() {
    const creds = await captureCredentials();
    if (!creds) {
      setStatus('未读取到登录凭证（IndexedDB 无 authUser），请确认已登录', 'warn');
      return;
    }
    const sent = await sendToCollector(creds);
    const summary =
      `凭证已获取：\n` +
      `uid: ${creds.uid}\n` +
      `email: ${creds.email}\n` +
      `idToken: ${creds.idToken.slice(0, 24)}…\n` +
      `refreshToken: ${creds.refreshToken.slice(0, 18)}…\n` +
      (sent ? '✅ 已回传给本地采集服务' : '⚠️ 未回传（采集服务未启动）');
    setStatus(summary, sent ? 'ok' : 'warn');
    addCopyButton(JSON.stringify(creds, null, 2));
  }

  async function completeOnboarding() {
    setStatus('检测到 onboarding 页面，开始自动填写…');
    const username = randomUsername();
    await fillUsername(username);
    const termsOk = await ensureTerms();
    if (!termsOk) setStatus('警告：未能勾选服务条款，请手动勾选');

    const contBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === 'Continue'
    );
    if (!contBtn) throw new Error('Continue button not found');

    const started = Date.now();
    while (Date.now() - started < 120000) {
      const token = getTurnstileToken();
      if (!token) {
        const tw = document.querySelector('.cf-turnstile');
        if (tw) {
          setStatus('👉 请点击页面上的「我是人类」复选框\n点完后会自动继续', 'warn');
        } else {
          setStatus('等待 Turnstile 组件加载…');
        }
        await sleep(400);
        continue;
      }
      setStatus('✅ 人机验证通过，自动提交…', 'ok');
      if (clickContinue()) break;
      await sleep(400);
    }

    await waitForRedirectOrError(username);
  }

  async function waitForRedirectOrError(username) {
    const started = Date.now();
    let tries = 0;
    while (Date.now() - started < 60000) {
      if (/onboarding/.test(location.pathname) === false) {
        setStatus('✅ 注册完成！', 'ok');
        dismissDialog();
        await exportCredentials();
        return;
      }
      if (/already exists/i.test(document.body.innerText)) {
        tries++;
        if (tries > CONFIG.maxRetries) {
          setStatus('用户名冲突重试次数过多，请手工处理', 'warn');
          return;
        }
        setStatus(`用户名被占用，第 ${tries} 次重试…`, 'warn');
        await fillUsername(randomUsername());
        const termsOk = await ensureTerms();
        if (termsOk && clickContinue()) {
          await sleep(300);
        }
      }
      if (/[role="dialog"]/i.test('') && document.querySelector('[role="dialog"]')) {
        dismissDialog();
      }
      await sleep(500);
    }
    setStatus('提交超时，请手动点击 Continue', 'warn');
  }

  async function autoLogin() {
    if (!CONFIG.autoLogin || !CONFIG.email) return;
    const emailInput = await waitFor('input[placeholder="Enter your email"]', 15000);
    if (!emailInput) return;
    const cont = Array.from(document.querySelectorAll('button')).find((b) =>
      /continue with email/i.test(b.textContent.trim())
    );
    if (cont && !emailInput.offsetParent) {
      cont.click();
      await sleep(800);
    }
    const e2 = await waitFor('input[placeholder="Enter your email"]', 10000);
    if (e2) setReactInput(e2, CONFIG.email);
    const p = await waitFor('input[placeholder="Enter your password"]', 5000);
    if (p) setReactInput(p, CONFIG.password);
    await sleep(200);
    const signIn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === 'Sign in'
    );
    if (signIn) signIn.click();
    setStatus('已尝试自动登录，正在跳转…');
  }

  async function main() {
    panel('Marble 辅助脚本');
    const path = location.pathname;
    try {
      if (path === '/sign-in') {
        await autoLogin();
        setStatus('登录后会自动进入 onboarding');
      } else if (path === '/verify-email') {
        setStatus('邮箱验证页（机器人已自动验证时无需操作）\n等待验证完成跳转…');
      } else if (path === '/onboarding') {
        if (document.querySelector('input[placeholder="Choose a username"]')) {
          await completeOnboarding();
        } else {
          setStatus('检测到已登录且无 onboarding 表单\n直接抓取登录凭证…');
          await exportCredentials();
        }
      }
    } catch (e) {
      setStatus('脚本出错：' + e.message, 'warn');
    }
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    main();
  } else {
    window.addEventListener('DOMContentLoaded', main);
  }
})();
