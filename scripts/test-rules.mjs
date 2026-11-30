#!/usr/bin/env node
/**
 * Runs the Firestore rules tests against the local emulator.
 * firebase-tools needs JDK 21+, so pick a 21+ runtime even if the shell's
 * default `java` is older.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

const isWindows = process.platform === 'win32';
const candidates = [];

if (process.env.JAVA_HOME) candidates.push(process.env.JAVA_HOME);

const adoptiumRoot = 'C:/Program Files/Eclipse Adoptium';
if (existsSync(adoptiumRoot)) {
    readdirSync(adoptiumRoot)
        .filter((entry) => /^jdk-2[1-9]/.test(entry))
        .forEach((entry) => candidates.push(path.join(adoptiumRoot, entry)));
}

const jdk = candidates.find(
    (dir) => existsSync(path.join(dir, 'bin', isWindows ? 'java.exe' : 'java'))
);

if (!jdk) {
    console.error('JDK 21+ not found. Install Temurin 21 (winget install EclipseAdoptium.Temurin.21.JDK) or set JAVA_HOME.');
    process.exit(1);
}

console.log(`Using JAVA_HOME=${jdk}`);

// The emulator script must reach firebase-tools as a single argument, so it
// is quoted by hand when a shell does the argument splitting (Windows .cmd).
// Both suites need the emulator: rules coverage and the merge-write guarantee.
const script =
    'vitest run src/lib/__tests__/firestore-rules.test.ts src/lib/__tests__/attendance-merge.test.ts';

const result = spawnSync(
    isWindows ? 'npx.cmd' : 'npx',
    [
        '--yes',
        // Pinned: the CI cache key tracks this line, and a hard pin keeps the
        // emulator version reproducible between runs.
        'firebase-tools@15.35.0',
        'emulators:exec',
        '--only',
        'firestore',
        '--project',
        'ymp-erp',
        isWindows ? `"${script}"` : script,
    ],
    {
        stdio: 'inherit',
        shell: isWindows,
        env: {
            ...process.env,
            JAVA_HOME: jdk,
            // firebase-tools probes `java` from PATH, so put the 21 runtime first.
            PATH: `${path.join(jdk, 'bin')}${path.delimiter}${process.env.PATH ?? ''}`,
        },
    }
);

process.exit(result.status ?? 1);
