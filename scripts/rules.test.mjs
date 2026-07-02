// Automated proof of data isolation, run against the Firestore emulator.
// It loads the REAL firestore.rules and asserts that agent B cannot touch
// agent A's data, and that no agent can read usage_log.
//
// Requires Java (for the emulator). Run:  npm run test:rules
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc } from 'firebase/firestore'

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-tour-manager',
  firestore: { rules: readFileSync('firestore.rules', 'utf8') },
})

const alice = testEnv.authenticatedContext('alice').firestore()
const bob = testEnv.authenticatedContext('bob').firestore()
const anon = testEnv.unauthenticatedContext().firestore()

let pass = 0
const ok = async (name, p) => {
  await p
  console.log('  ✓', name)
  pass++
}

// Alice owns her silo.
await ok('alice writes her own client', () =>
  assertSucceeds(setDoc(doc(alice, 'agents/alice/clients/c1'), { name: 'Jane' })),
)
await ok('alice reads her own client', () =>
  assertSucceeds(getDoc(doc(alice, 'agents/alice/clients/c1'))),
)
await ok('alice writes a property in her silo', () =>
  assertSucceeds(setDoc(doc(alice, 'agents/alice/properties/p1'), { normalizedAddress: '1 a st' })),
)

// Bob is walled off from Alice — the core guarantee.
await ok('bob CANNOT read alice client', () =>
  assertFails(getDoc(doc(bob, 'agents/alice/clients/c1'))),
)
await ok('bob CANNOT write into alice silo', () =>
  assertFails(setDoc(doc(bob, 'agents/alice/properties/p9'), { x: 1 })),
)

// Anonymous callers are locked out entirely.
await ok('anon CANNOT read alice client', () =>
  assertFails(getDoc(doc(anon, 'agents/alice/clients/c1'))),
)

// usage_log is operator/console only — invisible to every agent.
await ok('alice CANNOT read usage_log', () =>
  assertFails(getDoc(doc(alice, 'usage_log/x1'))),
)
await ok('alice CANNOT write usage_log', () =>
  assertFails(setDoc(doc(alice, 'usage_log/x1'), { a: 1 })),
)

console.log(`\n${pass} isolation checks passed.`)
await testEnv.cleanup()
