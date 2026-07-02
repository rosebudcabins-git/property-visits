// Canonical address normalization — the single source of truth for
// de-duplicating properties WITHIN one agent's data.
//
// This is the shared bottom of the "one intake pipe": both manual entry
// (via Mapbox autocomplete) and CSV import (Phase 2) MUST run their address
// through normalizeAddress() before find-or-create, so the same physical
// address never produces two Property records for the same agent.
//
// Intentionally light (per the brief — don't over-engineer): lowercase,
// strip punctuation, collapse whitespace, and canonicalize the most common
// US street suffixes and directionals.

const SUFFIXES = {
  street: 'st', st: 'st',
  avenue: 'ave', ave: 'ave', av: 'ave',
  boulevard: 'blvd', blvd: 'blvd',
  drive: 'dr', dr: 'dr',
  road: 'rd', rd: 'rd',
  lane: 'ln', ln: 'ln',
  court: 'ct', ct: 'ct',
  place: 'pl', pl: 'pl',
  terrace: 'ter', ter: 'ter',
  circle: 'cir', cir: 'cir',
  highway: 'hwy', hwy: 'hwy',
  parkway: 'pkwy', pkwy: 'pkwy',
  trail: 'trl', trl: 'trl',
  way: 'way',
}

const DIRECTIONS = {
  north: 'n', n: 'n',
  south: 's', s: 's',
  east: 'e', e: 'e',
  west: 'w', w: 'w',
  northeast: 'ne', ne: 'ne',
  northwest: 'nw', nw: 'nw',
  southeast: 'se', se: 'se',
  southwest: 'sw', sw: 'sw',
}

export function normalizeAddress(raw) {
  if (!raw) return ''
  let s = String(raw).toLowerCase()
  s = s.replace(/[.,#]/g, ' ') // punctuation -> space (keeps unit numbers)
  s = s.replace(/\s+/g, ' ').trim()
  if (!s) return ''
  return s
    .split(' ')
    .map((t) => SUFFIXES[t] ?? DIRECTIONS[t] ?? t)
    .join(' ')
}
