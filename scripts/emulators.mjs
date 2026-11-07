import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const isWindows = process.platform === 'win32';
const javaBinary = isWindows ? 'java.exe' : 'java';

function usableJavaHome(candidate) {
  return Boolean(candidate) && existsSync(path.join(candidate, 'bin', javaBinary));
}

function findJava21Home() {
  const candidates = [];

  if (process.env.JAVA_HOME) candidates.push(process.env.JAVA_HOME);

  // IntelliJ and other local toolchains commonly install JDKs here.
  const jdksDir = path.join(homedir(), '.jdks');
  if (existsSync(jdksDir)) {
    const version21 = readdirSync(jdksDir)
      .filter((entry) => /(?:jdk|jbr)[-_]?21/i.test(entry))
      .sort()
      .reverse();
    version21.forEach((entry) => candidates.push(path.join(jdksDir, entry)));
  }

  // Standard Windows JDK locations, in case JAVA_HOME is not exported.
  if (isWindows) {
    for (const root of [
      'C:\\Program Files\\Eclipse Adoptium',
      'C:\\Program Files\\Java',
      'C:\\Program Files\\Microsoft',
    ]) {
      if (!existsSync(root)) continue;
      readdirSync(root)
        .filter((entry) => /(?:jdk|jbr)[-_]?21/i.test(entry))
        .forEach((entry) => candidates.push(path.join(root, entry)));
    }
  }

  return candidates.find(usableJavaHome);
}

const javaHome = findJava21Home();

if (!javaHome) {
  console.error(
    'Firebase emulators require Java 21 or newer. Install a JDK 21 and set JAVA_HOME, then retry.'
  );
  process.exit(1);
}

const env = {
  ...process.env,
  JAVA_HOME: javaHome,
  PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH || ''}`,
};

console.log(`[emulators] Using Java from ${javaHome}`);

const child = spawn(
  'firebase',
  ['emulators:start', '--only', 'auth,firestore,storage,functions', '--project', 'demo-yamashita'],
  { stdio: 'inherit', env, shell: isWindows }
);

const stop = () => child.kill('SIGINT');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => process.exit(code ?? 0));
