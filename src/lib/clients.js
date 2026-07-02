import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from '../firebase'

// ── Clients ──────────────────────────────────────────────────
export async function createClient(agentId, { name, email, phone, buyBoxNotes }) {
  const ref = await addDoc(collection(db, 'agents', agentId, 'clients'), {
    name,
    email: email ?? '',
    phone: phone ?? '',
    buyBoxNotes: buyBoxNotes ?? '',
    createdAt: serverTimestamp(),
  })
  return ref.id
}

export async function listClients(agentId) {
  const snap = await getDocs(
    query(collection(db, 'agents', agentId, 'clients'), orderBy('createdAt', 'desc')),
  )
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// ── Interests (a client's shortlist: links Client <-> Property) ──
// Find-or-create: one interest per (client, property). Re-adding a property a
// client already has — by manual entry OR a re-run CSV import — reuses the
// existing shortlist entry instead of duplicating it.
export async function addInterest(agentId, { clientId, propertyId, level, source }) {
  const existing = await getDocs(
    query(collection(db, 'agents', agentId, 'interests'), where('clientId', '==', clientId)),
  )
  const dup = existing.docs.find((d) => d.data().propertyId === propertyId)
  if (dup) return dup.id

  const ref = await addDoc(collection(db, 'agents', agentId, 'interests'), {
    clientId,
    propertyId,
    level: level ?? 'warm', // hot | warm | cold  (rolling judgment)
    status: 'active',
    source: source ?? 'manual',
    dateAdded: serverTimestamp(),
  })
  return ref.id
}

export async function listInterests(agentId, clientId) {
  // Single equality filter -> served by an automatic single-field index
  // (no composite index required). Sorted client-side.
  const snap = await getDocs(
    query(
      collection(db, 'agents', agentId, 'interests'),
      where('clientId', '==', clientId),
    ),
  )
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}
