// Pure-logic tests that need no credentials, network, or emulator.
// Run: npm run selftest
import assert from 'node:assert/strict'
import { normalizeAddress } from '../src/lib/address.js'
import { computeCostUsd } from '../netlify/functions/lib/pricing.js'
import {
  parseOptimizedTrip,
  computeArrivals,
  parseTimeToMinutes,
  formatMinutes,
  maxStops,
} from '../src/lib/route.js'
import { parseCsv, guessMapping } from '../src/lib/csv.js'
import { directionsHref } from '../src/lib/directions.js'

let pass = 0
const check = (name, fn) => {
  fn()
  console.log('  ✓', name)
  pass++
}

// ── Address normalization (the dedupe key that keeps one house = one record)
check('same place, different formatting -> same key', () => {
  assert.equal(
    normalizeAddress('123 Main Street, Springfield, IL'),
    normalizeAddress('123 main st springfield il'),
  )
})
check('collapses whitespace, drops punctuation', () => {
  assert.equal(normalizeAddress('  123   Main St. '), '123 main st')
})
check('different street numbers stay distinct', () => {
  assert.notEqual(normalizeAddress('123 Main St'), normalizeAddress('124 Main St'))
})
check('directionals abbreviate', () => {
  assert.equal(normalizeAddress('50 North Ave'), '50 n ave')
})
check('empty input is safe', () => {
  assert.equal(normalizeAddress(''), '')
  assert.equal(normalizeAddress(null), '')
})

// ── Cost computation for usage_log
check('haiku cost matches hand math', () => {
  // (1000/1e6)*$1 + (2000/1e6)*$5 = 0.001 + 0.010 = 0.011
  assert.equal(Number(computeCostUsd('claude-haiku-4-5', 1000, 2000).toFixed(6)), 0.011)
})
check('opus cost matches hand math', () => {
  // (1000/1e6)*$5 + (2000/1e6)*$25 = 0.005 + 0.050 = 0.055
  assert.equal(Number(computeCostUsd('claude-opus-4-8', 1000, 2000).toFixed(6)), 0.055)
})
check('unknown model -> null (not a bogus number)', () => {
  assert.equal(computeCostUsd('made-up-model', 100, 100), null)
})

// ── Route optimization math (Phase 2)
check('parseOptimizedTrip reconstructs order + drive times (with start)', () => {
  // 3 inputs: [start, propA(input1), propB(input2)].
  // Optimized trip order: start(pos0) -> propB(pos1) -> propA(pos2).
  const json = {
    waypoints: [
      { waypoint_index: 0 }, // input0 = start
      { waypoint_index: 2 }, // input1 = propA is the 2nd stop
      { waypoint_index: 1 }, // input2 = propB is the 1st stop
    ],
    trips: [{ legs: [{ duration: 600 }, { duration: 300 }], geometry: { type: 'LineString', coordinates: [] } }],
  }
  const r = parseOptimizedTrip(json, true)
  assert.deepEqual(r.orderedPropIndices, [1, 0]) // propB (props[1]) first, then propA
  assert.deepEqual(r.driveSeconds, [600, 300])
  assert.equal(r.totalDriveSeconds, 900)
})
check('parseOptimizedTrip: no start -> first drive is 0', () => {
  const json = {
    waypoints: [{ waypoint_index: 0 }, { waypoint_index: 1 }],
    trips: [{ legs: [{ duration: 420 }], geometry: null }],
  }
  const r = parseOptimizedTrip(json, false)
  assert.deepEqual(r.orderedPropIndices, [0, 1])
  assert.deepEqual(r.driveSeconds, [0, 420])
})
check('computeArrivals chains dwell + drive from 9:00', () => {
  // start 09:00 (540), drives [0, 600s, 300s], dwell 30
  // a0 = 540; a1 = 540+30+10 = 580; a2 = 580+30+5 = 615
  assert.deepEqual(computeArrivals([0, 600, 300], 540, 30), [540, 580, 615])
})
check('time helpers', () => {
  assert.equal(parseTimeToMinutes('09:00'), 540)
  assert.equal(parseTimeToMinutes('14:30'), 870)
  assert.equal(formatMinutes(540), '9:00 AM')
  assert.equal(formatMinutes(615), '10:15 AM')
  assert.equal(formatMinutes(780), '1:00 PM')
})
check('coordinate cap: start uses one of 12 slots', () => {
  assert.equal(maxStops(true), 11)
  assert.equal(maxStops(false), 12)
})

// ── CSV parsing (Phase 2)
check('parseCsv handles headers + quoted fields with commas', () => {
  const csv = 'Address,Price,Beds\n"123 Main St, Apt 4",500000,3\n456 Oak Ave,750000,4'
  const { headers, rows } = parseCsv(csv)
  assert.deepEqual(headers, ['Address', 'Price', 'Beds'])
  assert.equal(rows.length, 2)
  assert.equal(rows[0].Address, '123 Main St, Apt 4') // comma inside quotes preserved
  assert.equal(rows[1].Price, '750000')
})
check('parseCsv skips blank lines', () => {
  const { rows } = parseCsv('a,b\n1,2\n\n\n3,4\n')
  assert.equal(rows.length, 2)
})
check('guessMapping matches common MLS headers', () => {
  const m = guessMapping(['MLS #', 'Street Address', 'List Price', 'BR', 'Baths', 'SqFt', 'DOM'])
  assert.equal(m.address, 'Street Address')
  assert.equal(m.price, 'List Price')
  assert.equal(m.sqft, 'SqFt')
  assert.equal(m.daysOnMarket, 'DOM')
})

// ── Directions link (Phase 2 add-on)
check('directions: coords + non-iOS -> universal Google directions URL', () => {
  assert.equal(
    directionsHref({ latitude: 38.8977, longitude: -77.0365 }, false),
    'https://www.google.com/maps/dir/?api=1&destination=38.8977,-77.0365&travelmode=driving',
  )
})
check('directions: coords + iOS -> Apple Maps (device default) URL', () => {
  assert.equal(
    directionsHref({ latitude: 38.8977, longitude: -77.0365 }, true),
    'maps://?daddr=38.8977,-77.0365&dirflg=d',
  )
})
check('directions: no coords -> encoded address fallback', () => {
  const url = directionsHref({ formattedAddress: '1 First St NE, Washington, DC' }, false)
  assert.ok(url.includes('destination=1%20First%20St%20NE%2C%20Washington%2C%20DC'))
})

console.log(`\n${pass} checks passed.`)
