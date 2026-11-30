#!/usr/bin/env node
/**
 * Builds the app and enforces a first-load-JS budget per route.
 *
 * `next build` prints a route table whose last column is "First Load JS". This
 * script reads that table, fails when any route exceeds the budget, and writes
 * a Markdown summary — to the GitHub run summary in CI, to stdout locally.
 *
 *   npm run build:check                        # build, then check (600 kB)
 *   npm run bundle:report                      # build, list routes, never fail
 *   BUNDLE_BUDGET_KB=550 npm run build:check   # tighter budget
 *   node scripts/check-bundle-size.mjs --log .next/build-output.log
 *                                              # re-check a saved build log
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

// Worst route today is /dashboard/hrm/report at 567 kB, so the default leaves
// a little headroom while still catching real bloat.
const DEFAULT_BUDGET_KB = 600;
const BUILD_LOG = '.next/build-output.log';

// Routes that must stay leaner than the global default. The QR terminal runs on
// shared tablets at the gate, so it gets a tighter ceiling than the rest of the
// app; add an entry here when a route needs its own limit.
const ROUTE_BUDGETS_KB = {
    '/dashboard/qr-attendance': 580,
};

const budgetFor = (route) => ROUTE_BUDGETS_KB[route] ?? budgetKb;

const budgetKb = Number(process.env.BUNDLE_BUDGET_KB || DEFAULT_BUDGET_KB);
if (!Number.isFinite(budgetKb) || budgetKb <= 0) {
    console.error(`[bundle] invalid BUNDLE_BUDGET_KB: ${process.env.BUNDLE_BUDGET_KB}`);
    process.exit(1);
}

const logArg = process.argv.indexOf('--log');
const savedLog = logArg > -1 ? process.argv[logArg + 1] : null;
// `--report` prints the sorted table but never fails the run.
const reportOnly = process.argv.includes('--report');

function formatKb(value) {
    return `${value.toFixed(1)} kB`;
}

function runBuild() {
    const isWindows = process.platform === 'win32';
    const result = spawnSync(isWindows ? 'npx.cmd' : 'npx', ['next', 'build'], {
        encoding: 'utf8',
        shell: isWindows,
        maxBuffer: 64 * 1024 * 1024,
        env: process.env,
    });

    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    process.stdout.write(output);

    if (result.status !== 0) {
        console.error(`[bundle] next build failed (exit ${result.status ?? 'unknown'})`);
        process.exit(result.status ?? 1);
    }

    // Keep the raw table so the report can be re-checked without rebuilding.
    try {
        mkdirSync('.next', { recursive: true });
        writeFileSync(BUILD_LOG, output);
    } catch (error) {
        console.warn(`[bundle] could not save build log: ${error.message}`);
    }

    return output;
}

const SIZE = /([\d.]+)\s*(kB|MB|B)\b/g;
const toKb = (value, unit) => {
    const amount = Number(value);
    if (unit === 'MB') return amount * 1024;
    if (unit === 'B') return amount / 1024;
    return amount;
};

/** Pull `{ route, firstLoadKb }` out of the route table next build prints. */
function parseRouteTable(output) {
    const stripAnsi = (line) => line.replace(/\u001b\[[0-9;]*m/g, '');
    const routes = new Map();

    for (const rawLine of output.split(/\r?\n/)) {
        const line = stripAnsi(rawLine).trim();
        // Route rows start with a tree glyph; chunk rows under them do not
        // begin with a path, and the middleware row has no leading slash.
        const routeMatch = line.match(/^[\u251c\u2514\u250c\u2502]\s+(?:[\u25cb\u0192\u03bb\u25cf]\s+)?(\/\S*)\s/);
        if (!routeMatch) continue;

        const sizes = [...line.matchAll(SIZE)].map((match) => toKb(match[1], match[2]));
        if (sizes.length === 0) continue;

        const route = routeMatch[1];
        const firstLoadKb = sizes[sizes.length - 1];
        // A route can appear twice; keep the largest figure.
        routes.set(route, Math.max(routes.get(route) ?? 0, firstLoadKb));
    }

    return [...routes].map(([route, firstLoadKb]) => ({ route, firstLoadKb }));
}

const output = savedLog ? readFileSync(savedLog, 'utf8') : runBuild();

if (savedLog) console.log(`[bundle] reading saved build log ${savedLog}`);

const routes = parseRouteTable(output).sort((a, b) => b.firstLoadKb - a.firstLoadKb);
if (routes.length === 0) {
    console.error('[bundle] no routes found in the build output — did the next build format change?');
    process.exit(1);
}

const overBudget = routes.filter((route) => route.firstLoadKb > budgetFor(route.route));

const table = [
    '| Route | First load JS | Budget | Status |',
    '| --- | ---: | ---: | :---: |',
    ...routes.map((route) => {
        const budget = budgetFor(route.route);
        const label = ROUTE_BUDGETS_KB[route.route] !== undefined
            ? `${formatKb(budget)} (route)`
            : formatKb(budget);
        return `| \`${route.route}\` | ${formatKb(route.firstLoadKb)} | ${label} | ${
            route.firstLoadKb > budget ? '**over**' : 'ok'
        } |`;
    }),
];

const largest = routes[0];
const headline = overBudget.length
    ? `❌ ${overBudget.length} route(s) exceed their first-load budget (default ${formatKb(budgetKb)}).`
    : `✅ All ${routes.length} routes are within their first-load budget (default ${formatKb(budgetKb)}).`;

const summary = [
    '### Bundle size',
    '',
    headline,
    '',
    ...table,
    '',
    `Largest: \`${largest.route}\` at ${formatKb(largest.firstLoadKb)} (${Math.round(
        (largest.firstLoadKb / budgetFor(largest.route)) * 100
    )}% of its budget).`,
    '',
].join('\n');

console.log(`\n${summary}`);
// CI also posts this to the pull request, so write it to a file on request.
const summaryPath = process.env.BUNDLE_SUMMARY_PATH;
if (summaryPath) {
    writeFileSync(summaryPath, summary);
    console.log(`[bundle] summary written to ${summaryPath}`);
}
if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
    console.log(`[bundle] summary appended to ${process.env.GITHUB_STEP_SUMMARY}`);
}

if (overBudget.length > 0) {
    console.error('[bundle] routes over budget:');
    for (const route of overBudget) {
        console.error(
            `  ${route.route}: ${formatKb(route.firstLoadKb)} (budget ${formatKb(budgetFor(route.route))})`
        );
    }
    if (existsSync(BUILD_LOG)) console.error(`[bundle] build log: ${BUILD_LOG}`);
    if (!reportOnly) process.exit(1);
    console.log('[bundle] --report given: listing sizes without failing the run');
}

console.log('[bundle] bundle size check passed');
