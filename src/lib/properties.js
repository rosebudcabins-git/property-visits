import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from '../firebase'
import { normalizeAddress } from './address'

// The single find-or-create step at the bottom of the intake pipe.
// Given a resolved address (formatted + coords, plus optional MLS facts) for
// one agent, returns the existing Property with the same normalized address,
// or creates a new one. Manual entry and CSV import both call this.
//
// Properties are scoped under /agents/{agentId}/properties — per-agent, never
// global — so isolation is structural and dedupe is per-agent.
export async function findOrCreateProperty(agentId, input) {
  const normalizedAddress = normalizeAddress(input.formatted)
  const propsRef = collection(db, 'agents', agentId, 'properties')

  const existing = await getDocs(
    query(propsRef, where('normalizedAddress', '==', normalizedAddress)),
  )
  if (!existing.empty) {
    const d = existing.docs[0]
    return { id: d.id, ...d.data(), _created: false }
  }

  const docData = {
    formattedAddress: input.formatted,
    normalizedAddress,
    latitude: input.latitude,
    longitude: input.longitude,
    // MLS facts — optional. Present on CSV import; blank on manual entry.
    // Fields exist now so later imports can fill them without a migration.
    price: input.price ?? null,
    beds: input.beds ?? null,
    baths: input.baths ?? null,
    sqft: input.sqft ?? null,
    daysOnMarket: input.daysOnMarket ?? null,
    source: input.source ?? 'manual',
    createdAt: serverTimestamp(),
  }
  const ref = await addDoc(propsRef, docData)
  return { id: ref.id, ...docData, _created: true }
}
