#!/usr/bin/env node
/**
 * Production login + forced-password-change smoke test.
 *
 * Usage:
 *   SMOKE_EMAIL=employee@example.com npm run smoke:production
 *
 * Optional environment:
 *   SMOKE_APP_URL=https://ymp-erp.web.app
 *   SMOKE_DEFAULT_PASSWORD=123456
 *   SMOKE_TEMP_PASSWORD=<generated when omitted>
 *   FIREBASE_PROJECT_ID=ymp-erp
 *   FIREBASE_WEB_API_KEY=<public web API key>
 *   CHROME_PATH=<Chrome executable>
 *
 * The target account must already be on the default password with
 * mustChangePassword=true. The script always restores that state after a
 * successful default-password login, including when the UI flow fails.
 *
 * Requires Chrome remote debugging support and:
 *   gcloud auth print-access-token
 */
import { execFileSync, execSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HELP = process.argv.includes('--help') || process.argv.includes('-h');
if (HELP) {
  console.log(`Production login smoke test

Required:
  SMOKE_EMAIL                 Employee email to test.

Optional:
  SMOKE_APP_URL               Default: https://ymp-erp.web.app
  SMOKE_DEFAULT_PASSWORD      Default: 123456
  SMOKE_TEMP_PASSWORD         Generated when omitted.
  FIREBASE_PROJECT_ID         Default: ymp-erp
  FIREBASE_WEB_API_KEY        Public Firebase web API key.
  CHROME_PATH                 Chrome executable path.

The account must start with mustChangePassword=true. It is restored to the
default password and mustChangePassword=true after the test.`);
  process.exit(0);
}

const EMAIL = String(process.env.SMOKE_EMAIL || '').trim().toLowerCase();
if (!EMAIL) {
  console.error('SMOKE_EMAIL is required. Use --help for usage.');
  process.exit(2);
}

const APP_URL = String(process.env.SMOKE_APP_URL || 'https://ymp-erp.web.app').replace(/\/+$/, '');
const LOGIN_URL = `${APP_URL}/login`;
const DEFAULT_PASSWORD = process.env.SMOKE_DEFAULT_PASSWORD || '123456';
const TEMP_PASSWORD = process.env.SMOKE_TEMP_PASSWORD || `Ymp!${randomUUID().slice(0, 12)}aA1`;
const PROJECT = process.env.FIREBASE_PROJECT_ID || 'ymp-erp';
const WEB_API_KEY = process.env.FIREBASE_WEB_API_KEY || 'AIzaSyAnKJiOQP9MhVUxM5fQepPyxCe9PXsL508';
const AUTH = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`;
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9300 + Math.floor(Math.random() * 200);
const userDataDir = path.join(os.tmpdir(), `ymp-ui-smoke-${Date.now()}`);

const result = {
  loginPageLoaded: false,
  defaultPasswordAccepted: false,
  forcedGateShown: false,
  passwordChanged: false,
  workspaceLoaded: false,
  signedOut: false,
  resetToDefault: false,
  resetGateShown: false,
  consoleErrors: [],
  failedRequests: [],
};
let chrome;
let ws;
let cdp;
let testError = null;
let shuttingDown = false;
let accountUid = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function adminHeaders() {
  const token = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim();
  return { Authorization: `Bearer ${token}`, 'x-goog-user-project': PROJECT };
}

async function adminJson(url, { method = 'GET', body } = {}) {
  const response = await fetch(url, {
    method,
    headers: { ...adminHeaders(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  if (!response.ok) throw new Error(`${method} ${url} failed (${response.status}): ${text.slice(0, 300)}`);
  return data;
}

function decodeValue(value) {
  if (!value || typeof value !== 'object') return value;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('mapValue' in value) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, decodeValue(v)]));
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeValue);
  return value;
}

function profileFields(profile) {
  return Object.fromEntries(Object.entries(profile?.fields || {}).map(([key, value]) => [key, decodeValue(value)]));
}

async function resolveAccount() {
  const lookup = await adminJson(`${AUTH}/accounts:lookup`, { method: 'POST', body: { email: [EMAIL] } });
  const accounts = lookup?.users || [];
  if (accounts.length !== 1) {
    throw new Error(`Expected exactly one Auth account for ${EMAIL}, found ${accounts.length}. Run the duplicate audit first.`);
  }
  const uid = accounts[0].localId;
  const profile = await adminJson(`${FS}/users/${uid}`);
  const fields = profileFields(profile);
  if (!fields.email || fields.email.trim().toLowerCase() !== EMAIL) {
    throw new Error(`users/${uid} email does not match ${EMAIL}.`);
  }
  if (fields.mustChangePassword !== true) {
    throw new Error(`${EMAIL} is not on the forced-password-change gate. Reset it to the default password with mustChangePassword=true before running.`);
  }
  return { uid, profile: fields };
}

async function resetAccount(uid) {
  await adminJson(`${AUTH}/accounts:update`, {
    method: 'POST',
    body: { localId: uid, password: DEFAULT_PASSWORD },
  });
  await adminJson(`${FS}/users/${uid}?updateMask.fieldPaths=mustChangePassword&updateMask.fieldPaths=passwordChangedAt`, {
    method: 'PATCH',
    body: { fields: { mustChangePassword: { booleanValue: true } } },
  });

  const profile = await adminJson(`${FS}/users/${uid}`);
  if (profileFields(profile).mustChangePassword !== true) {
    throw new Error('mustChangePassword was not restored to true.');
  }

  const signIn = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(WEB_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: DEFAULT_PASSWORD, returnSecureToken: true }),
    },
  );
  const data = await signIn.json();
  if (!signIn.ok || data.localId !== uid) {
    throw new Error(`Default-password sign-in failed after reset (${signIn.status}).`);
  }
}

async function waitForHttp(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError?.message || 'unknown error'}`);
}

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(`${message.error.message} (${message.error.code})`));
      else pending.resolve(message.result);
    };
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function evalJs(expression) {
  try {
    const response = await cdp.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    }
    return response.result?.value;
  } catch (error) {
    if (/Execution context was destroyed|Cannot find context|Inspected target navigated/i.test(error.message)) return undefined;
    throw error;
  }
}

async function waitFor(expression, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await evalJs(expression);
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

async function bodyText() {
  return (await evalJs('document.body?.innerText || ""')) || '';
}

async function setInput(selector, value) {
  const ok = await evalJs(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    const setter = el && Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!el || !setter) return false;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.focus();
    return el.value === ${JSON.stringify(value)};
  })()`);
  if (!ok) throw new Error(`Could not fill ${selector}`);
  await sleep(150);
}

async function clickSelector(selector) {
  const ok = await evalJs(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return true;
  })()`);
  if (!ok) throw new Error(`Could not click ${selector}`);
  await sleep(400);
}

async function clickText(text, selector = 'button') {
  const ok = await evalJs(`(() => {
    const needle = ${JSON.stringify(text)}.toLowerCase();
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const el = nodes.find((node) => ((node.innerText || '') + ' ' + (node.textContent || '')).toLowerCase().includes(needle));
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    el.click();
    return true;
  })()`);
  if (!ok) throw new Error(`Could not find clickable text: ${text}`);
  await sleep(600);
}

async function clickAccountMenu() {
  const ok = await evalJs(`(() => {
    const menus = [...document.querySelectorAll('button[aria-haspopup="menu"]')];
    const el = menus.find((button) => {
      const text = ((button.innerText || '') + ' ' + (button.textContent || '')).toLowerCase();
      return text.includes('my account') || text.includes('open account menu');
    }) || menus[menus.length - 1];
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    el.click();
    return true;
  })()`);
  if (!ok) throw new Error('Could not find the account menu trigger');
  await sleep(600);
}

async function clickLogout() {
  const ok = await evalJs(`(() => {
    const items = [...document.querySelectorAll('[role="menuitem"]')];
    const target = items.find((item) => ((item.innerText || '') + ' ' + (item.textContent || '')).toLowerCase().match(/log ?out/)) || items[items.length - 1];
    if (!target) return false;
    target.scrollIntoView({ block: 'center' });
    target.click();
    return true;
  })()`);
  if (!ok) throw new Error('Could not find the logout menu item');
  await sleep(800);
}

async function navigate(url) {
  await cdp.send('Page.navigate', { url });
  await waitFor(`document.readyState === 'complete'`, `page load ${url}`, 30000);
}

async function cleanup() {
  shuttingDown = true;
  try { ws?.close(); } catch {}
  try {
    if (chrome?.pid) execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
  await sleep(500);
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}

async function run() {
  if (!fs.existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME}. Set CHROME_PATH.`);
  const account = await resolveAccount();
  accountUid = account.uid;

  chrome = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--window-size=1440,1000',
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  chrome.on('exit', (code) => {
    if (!shuttingDown && code !== 0) result.consoleErrors.push(`Chrome exited with ${code}`);
  });

  const targets = await (await waitForHttp(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = targets.find((target) => target.type === 'page');
  if (!page) throw new Error('Chrome did not expose a page target');

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('CDP WebSocket connection failed'));
  });
  cdp = new CdpClient(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params?.exceptionDetails?.exception?.description || message.params?.exceptionDetails?.text;
      if (detail) result.consoleErrors.push(String(detail).slice(0, 500));
    }
    if (message.method === 'Log.entryAdded' && message.params?.entry?.level === 'error') {
      result.consoleErrors.push(String(message.params.entry.text || '').slice(0, 500));
    }
    if (message.method === 'Network.responseReceived' && message.params?.response?.status >= 400) {
      result.failedRequests.push({ status: message.params.response.status, url: message.params.response.url.slice(0, 500) });
    }
  });

  await navigate(LOGIN_URL);
  await waitFor(`!!document.querySelector('#email')?._valueTracker`, 'hydrated login form', 30000);
  result.loginPageLoaded = (await bodyText()).includes('Welcome back');

  await setInput('#email', EMAIL);
  await setInput('#password', DEFAULT_PASSWORD);
  await clickSelector('button[type="submit"]');
  await waitFor(`!!document.querySelector('#gate-current-password')`, 'forced password-change gate', 45000);
  result.defaultPasswordAccepted = true;
  result.forcedGateShown = (await bodyText()).includes('Set a private password');

  await setInput('#gate-current-password', DEFAULT_PASSWORD);
  await setInput('#gate-new-password', TEMP_PASSWORD);
  await setInput('#gate-confirm-password', TEMP_PASSWORD);
  await clickText('Save password and continue');
  await waitFor(`document.body?.innerText?.includes('Welcome,') && !document.querySelector('#gate-current-password')`, 'employee workspace', 45000);
  result.passwordChanged = true;
  await sleep(1200);
  result.workspaceLoaded =
    (await evalJs('location.href')).includes('/dashboard') &&
    (await bodyText()).includes('Personal Dashboard');

  await clickAccountMenu();
  await waitFor(`!!document.querySelector('[role="menuitem"]')`, 'account menu', 10000);
  await clickLogout();
  await waitFor(`!!document.querySelector('#email')`, 'login page after logout', 60000);
  result.signedOut = true;
}

async function restoreAndVerify() {
  if (!result.defaultPasswordAccepted || !accountUid) return;
  await resetAccount(accountUid);
  result.resetToDefault = true;
  try {
    await navigate(LOGIN_URL);
    await waitFor(`!!document.querySelector('#email')?._valueTracker`, 'login form after reset', 30000);
    await setInput('#email', EMAIL);
    await setInput('#password', DEFAULT_PASSWORD);
    await clickSelector('button[type="submit"]');
    await waitFor(`!!document.querySelector('#gate-current-password')`, 'forced gate after reset', 45000);
    result.resetGateShown = (await bodyText()).includes('Set a private password');
    await clickText('Sign out');
    await waitFor(`!!document.querySelector('#email')`, 'login page after gate sign-out', 30000);
  } catch (error) {
    result.consoleErrors.push(`RESET UI CHECK FAILED: ${error.message}`);
  }
}

(async () => {
  try {
    await run();
  } catch (error) {
    testError = error;
  } finally {
    try {
      await restoreAndVerify();
    } catch (error) {
      result.consoleErrors.push(`RESET FAILED: ${error.message}`);
      if (!testError) testError = error;
    }
    await cleanup();
    const passed =
      result.loginPageLoaded &&
      result.defaultPasswordAccepted &&
      result.forcedGateShown &&
      result.passwordChanged &&
      result.workspaceLoaded &&
      result.signedOut &&
      result.resetToDefault &&
      result.resetGateShown;
    console.log(JSON.stringify({ passed, result, error: testError?.message || null }, null, 2));
    if (!passed) process.exitCode = 1;
  }
})();
