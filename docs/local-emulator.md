# Local Firebase emulator

This project can run against an isolated Firebase emulator project
(`demo-yamashita`) so signed-in UI work never touches production data or
credentials.

## Prerequisites

- Firebase CLI available as `firebase`
- Java 21 or newer. `npm run emulators` automatically looks in `JAVA_HOME`,
  `~/.jdks`, and the standard Windows JDK folders.

## Start the stack

Use three terminals from the project root:

```bash
# 1. Auth, Firestore, Storage and Functions emulators + UI
npm run emulators

# 2. Seed roles, accounts, employees and settings (run once per emulator boot)
npm run emulators:seed

# 3. Next.js on http://localhost:3005, wired to the emulators only
npm run dev:emulator
```

The emulator UI is at http://127.0.0.1:4000. The dev server uses
`.next-emulator/`, so it does not collide with a normal `.next` dev server.

## Seeded accounts

Every account signs in with its email address and the default employee password
`123456`:

| Email | Role |
| --- | --- |
| `qa.admin@yamashita.test` | Administrator |
| `qa.hr@yamashita.test` | HR Manager |
| `qa.supervisor@yamashita.test` | Supervisor |
| `qa.employee@yamashita.test` | Employee |

These accounts exist only inside the emulator. The seed is idempotent and resets
those four local passwords back to `123456` each time it runs.

## Production safety

`NEXT_PUBLIC_FIREBASE_USE_EMULATOR=true` switches the Firebase project id to
`demo-yamashita`, connects Auth, Firestore, Storage and Functions to loopback
emulators, and uses an in-memory Firestore cache. Normal `npm run dev` and
production builds are unchanged.

This setup does **not** reset production employee passwords. Newly created
employee accounts use the default `123456` and are prompted to change it on
first sign-in.
