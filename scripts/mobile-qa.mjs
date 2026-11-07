const DEBUG = 'http://127.0.0.1:9333';
const APP = 'http://localhost:3100';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const routes = [
  '/dashboard',
  '/dashboard/accounting',
  '/dashboard/accounting/accounting-setup',
  '/dashboard/accounting/assets-report',
  '/dashboard/accounting/chart-of-accounts',
  '/dashboard/accounting/check-voucher',
  '/dashboard/accounting/cost-of-sales-report',
  '/dashboard/accounting/financial-reports',
  '/dashboard/accounting/general-admin-expenses-report',
  '/dashboard/accounting/journal-account',
  '/dashboard/accounting/ledger-summary',
  '/dashboard/accounting/official-receipt',
  '/dashboard/accounting/trial-balance',
  '/dashboard/alphalist',
  '/dashboard/announcements',
  '/dashboard/attendance',
  '/dashboard/backup-security',
  '/dashboard/calendar',
  '/dashboard/employees',
  '/dashboard/employees/EMP-0015',
  '/dashboard/fixed-assets',
  '/dashboard/fixed-assets/asset-register',
  '/dashboard/fixed-assets/asset-transfer',
  '/dashboard/fixed-assets/depreciation',
  '/dashboard/fixed-assets/maintenance',
  '/dashboard/hrm/employees-uid',
  '/dashboard/hrm-settings',
  '/dashboard/inventory',
  '/dashboard/inventory/category',
  '/dashboard/inventory/inventory-reports',
  '/dashboard/inventory/product-stock',
  '/dashboard/inventory/products',
  '/dashboard/leave-request',
  '/dashboard/payroll',
  '/dashboard/payroll/13th-month',
  '/dashboard/purchases/orders',
  '/dashboard/purchases/receipts',
  '/dashboard/purchases/reports',
  '/dashboard/purchases/requests',
  '/dashboard/purchases/suppliers',
  '/dashboard/qr-attendance',
  '/dashboard/sales',
  '/dashboard/sales/collections',
  '/dashboard/sales/customers',
  '/dashboard/sales/invoicing',
  '/dashboard/sales/orders',
  '/dashboard/sales/reports',
  '/dashboard/settings',
  '/dashboard/compliance',
  '/dashboard/design-system',
  '/dashboard/documents',
  '/dashboard/employee-page',
  '/dashboard/hr-manager-portal',
  '/dashboard/hrm/report',
  '/dashboard/inventory/stocks-movements',
  '/dashboard/manufacturing',
  '/dashboard/manufacturing/bill-of-materials',
  '/dashboard/manufacturing/finished-product',
  '/dashboard/manufacturing/production',
  '/dashboard/manufacturing/quality-control',
  '/dashboard/manufacturing/work-orders',
  '/dashboard/notifications',
  '/dashboard/system-settings',
  '/dashboard/tax-verification',
];

const dialogTests = [
  { path: '/dashboard/employees', matcher: /add employee|new employee/i },
  { path: '/dashboard/sales/customers', matcher: /add customer|new customer/i },
  { path: '/dashboard/inventory/products', matcher: /add product|new product/i },
  { path: '/dashboard/purchases/orders', matcher: /create purchase order|new purchase order|create po/i },
  { path: '/dashboard/leave-request', matcher: /new request|file leave|request leave/i },
  { path: '/dashboard/accounting/journal-account', matcher: /new (journal|entry)|add (journal|entry)|create/i },
  { path: '/dashboard/manufacturing/bill-of-materials', matcher: /add bom|new bom|create bom|add/i },
  { path: '/dashboard/fixed-assets/asset-register', matcher: /add asset|new asset|register asset/i },
];

for (let i = 0; i < 40; i += 1) {
  try {
    const res = await fetch(`${DEBUG}/json/version`);
    if (res.ok) break;
  } catch {}
  await wait(250);
}

const version = await (await fetch(`${DEBUG}/json/version`)).json();
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

let nextId = 1;
const pending = new Map();
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  }
};

function send(method, params = {}, sessionId) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}

async function createPage(width) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height: 800,
    deviceScaleFactor: 1,
    mobile: true,
  }, sessionId);
  return sessionId;
}

async function evaluate(sessionId, expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  }, sessionId);
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

async function navigate(sessionId, path) {
  await send('Page.navigate', { url: `${APP}${path}` }, sessionId);
  for (let i = 0; i < 50; i += 1) {
    await wait(200);
    try {
      const state = await evaluate(sessionId, `({ ready: document.readyState, path: location.pathname, body: document.body?.innerText?.length || 0 })`);
      if (state.ready === 'complete' && state.body > 0 && state.path === path) break;
    } catch {}
  }
  await wait(900);
}

async function login(sessionId) {
  await navigate(sessionId, '/login');
  const submitted = await evaluate(sessionId, `(() => {
    const inputs = [...document.querySelectorAll('input')];
    const email = inputs.find((i) => i.type === 'email' || /email/i.test(i.name || i.id || ''));
    const password = inputs.find((i) => i.type === 'password' || /password/i.test(i.name || i.id || ''));
    if (!email || !password) return { ok: false, inputs: inputs.map((i) => ({ type: i.type, name: i.name, id: i.id })) };
    const setValue = (el, value) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setValue(email, 'yanezapadua@gmail.com');
    setValue(password, '123456');
    const button = [...document.querySelectorAll('button')].find((b) => /sign in|log in|login/i.test(b.textContent || ''));
    (button || document.querySelector('button[type=submit]'))?.click();
    return { ok: true, button: button?.textContent?.trim() };
  })()`);
  for (let i = 0; i < 80; i += 1) {
    await wait(250);
    try {
      const path = await evaluate(sessionId, 'location.pathname');
      if (path.startsWith('/dashboard')) return { submitted, path };
    } catch {}
  }
  return { submitted, path: await evaluate(sessionId, 'location.pathname') };
}

async function measure(sessionId, path, width) {
  try {
    await navigate(sessionId, path);
    return await evaluate(sessionId, `(() => {
      const de = document.documentElement;
      const body = document.body;
      const cw = de.clientWidth;
      const sw = Math.max(de.scrollWidth, body.scrollWidth);
      const offenders = [...document.querySelectorAll('body *')].filter((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (!rect.width || style.position === 'fixed' || style.display === 'none') return false;
        if (['auto', 'scroll', 'clip', 'hidden'].includes(style.overflowX)) return false;
        return rect.right > cw + 2;
      }).slice(0, 8).map((el) => ({
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || el.value || '').trim().replace(/\\s+/g, ' ').slice(0, 70),
        right: Math.round(el.getBoundingClientRect().right),
        width: Math.round(el.getBoundingClientRect().width),
        cls: String(el.className || '').slice(0, 90),
      }));
      return {
        requested: ${JSON.stringify(path)},
        path: location.pathname,
        title: document.title.slice(0, 55),
        cw,
        sw,
        overflow: sw > cw + 2,
        offenders,
        h1: document.querySelector('h1')?.textContent?.trim().slice(0, 60) || '',
      };
    })()`);
  } catch (error) {
    return { path, error: String(error.message || error) };
  }
}

async function testDialog(sessionId, test, width) {
  try {
    await navigate(sessionId, test.path);
    let trigger = { found: false, buttons: [] };
    for (let i = 0; i < 30; i += 1) {
      trigger = await evaluate(sessionId, `(() => {
        const buttons = [...document.querySelectorAll('button')].filter((b) => {
          const rect = b.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && !b.disabled && getComputedStyle(b).visibility !== 'hidden';
        });
        const target = buttons.find((b) => ${test.matcher}.test((b.textContent || '').trim()));
        if (!target) return { found: false, count: buttons.length, buttons: buttons.map((b) => (b.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 55)).filter(Boolean).slice(0, 30) };
        target.click();
        return { found: true, text: (target.textContent || '').trim().replace(/\\s+/g, ' ') };
      })()`);
      if (trigger.found || trigger.count > 0) break;
      await wait(300);
    }
    if (!trigger.found) return { path: test.path, width, opened: false, error: 'trigger-not-found', buttons: trigger.buttons };
    for (let i = 0; i < 10; i += 1) {
      await wait(250);
      const exists = await evaluate(sessionId, `!![...document.querySelectorAll('[role="dialog"]')].find((d) => d.getBoundingClientRect().width > 0)`);
      if (exists) break;
    }
    const result = await evaluate(sessionId, `(() => {
      const dialog = [...document.querySelectorAll('[role="dialog"]')].find((d) => d.getBoundingClientRect().width > 0);
      if (!dialog) return { opened: false };
      const rect = dialog.getBoundingClientRect();
      const cw = dialog.clientWidth;
      const overflow = [...dialog.querySelectorAll('*')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width && r.right > rect.right + 2 && !['auto', 'scroll', 'clip', 'hidden'].includes(getComputedStyle(el).overflowX);
      }).slice(0, 6).map((el) => ({
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || el.value || '').trim().replace(/\\s+/g, ' ').slice(0, 60),
        right: Math.round(el.getBoundingClientRect().right),
        width: Math.round(el.getBoundingClientRect().width),
      }));
      return {
        opened: true,
        width: Math.round(rect.width),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        sw: dialog.scrollWidth,
        cw,
        overflow: dialog.scrollWidth > cw + 2,
        offenders: overflow,
        fields: dialog.querySelectorAll('input, textarea, select').length,
      };
    })()`);
    return { path: test.path, width, trigger: trigger.text, ...result };
  } catch (error) {
    return { path: test.path, width, opened: false, error: String(error.message || error) };
  }
}

const mode = process.env.QA_MODE || 'full';
const widths = mode === 'full' ? [320, 390, 430] : mode === 'dialogs' ? [320, 430] : [320];
const selectedRoutes = mode === 'full'
  ? routes
  : mode === 'dialogs'
    ? ['/dashboard/accounting/trial-balance', '/dashboard']
    : [];
const sessions = {};
for (const width of widths) {
  sessions[width] = await createPage(width);
}

const logins = {};
await Promise.all(widths.map(async (width) => {
  logins[width] = await login(sessions[width]);
  process.stdout.write(`[${width}] login=${logins[width].path}\n`);
}));

const results = {};
await Promise.all(widths.map(async (width) => {
  results[width] = [];
  for (const route of selectedRoutes) {
    const started = Date.now();
    const result = await measure(sessions[width], route, width);
    results[width].push(result);
    process.stdout.write(`[${width}] ${route} ${Date.now() - started}ms${result.overflow ? ' OVERFLOW' : ''}${result.error ? ` ERROR ${result.error}` : ''}\n`);
  }
}));

const dialogResults = [];
if (mode === 'full' || mode === 'dialogs') {
  for (const test of dialogTests) {
    dialogResults.push(await testDialog(sessions[320], test, 320));
  }
}

const summary = {
  logins,
  counts: Object.fromEntries(Object.entries(results).map(([width, rows]) => [width, {
    checked: rows.length,
    overflow: rows.filter((r) => r.overflow).length,
    errors: rows.filter((r) => r.error || r.path !== r.requested).length,
  }])),
  overflows: Object.fromEntries(Object.entries(results).map(([width, rows]) => [width, rows.filter((r) => r.overflow).map((r) => ({ route: r.requested, sw: r.sw, cw: r.cw, offenders: r.offenders }))])),
  errors: Object.fromEntries(Object.entries(results).map(([width, rows]) => [width, rows.filter((r) => r.error || r.path !== r.requested).map((r) => ({ route: r.requested, error: r.error, actual: r.path }))])),
  dialogs: dialogResults,
};

const fs = await import('node:fs');
fs.writeFileSync('/tmp/ymp-mobile-qa.json', JSON.stringify(summary, null, 2));
console.log('\n===MOBILE_QA_SUMMARY===');
console.log(JSON.stringify(summary, null, 2));
ws.close();
