import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from '../firebase'

// Everything here stays under /agents/{agentId}/… so the existing one-line
// Firestore rule secures it, and every query is scoped to the signed-in agent.

// ── Create a Visit + its Stops atomically ────────────────────
// orderedStops: [{ propertyId, order, arrivalTime }] from planRoute().
export async function createVisitWithStops(agentId, visitData, orderedStops) {
  const batch = writeBatch(db)
  const visitRef = doc(collection(db, 'agents', agentId, 'visits'))
  batch.set(visitRef, {
    ...visitData, // clientId, date, label, status, start*, dwellMinutes, route, totalDriveMinutes, routeGeometry
    createdAt: serverTimestamp(),
  })
  for (const s of orderedStops) {
    const stopRef = doc(collection(db, 'agents', agentId, 'stops'))
    batch.set(stopRef, {
      visitId: visitRef.id,
      clientId: visitData.clientId, // denormalized (see latestNoteForProperty)
      propertyId: s.propertyId,
      order: s.order,
      arrivalTime: s.arrivalTime,
      rating: null, // love | maybe | pass
      note: '',
      noteSource: null, // voice | typed
      createdAt: serverTimestamp(),
    })
  }
  await batch.commit()
  return visitRef.id
}

export async function getVisit(agentId, visitId) {
  const snap = await getDoc(doc(db, 'agents', agentId, 'visits', visitId))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

export async function listVisits(agentId, clientId) {
  // Single equality filter -> automatic index. Sorted client-side.
  const snap = await getDocs(
    query(collection(db, 'agents', agentId, 'visits'), where('clientId', '==', clientId)),
  )
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
}

export async function listStops(agentId, visitId) {
  const snap = await getDocs(
    query(collection(db, 'agents', agentId, 'stops'), where('visitId', '==', visitId)),
  )
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.order - b.order)
}

export async function updateStopCapture(agentId, stopId, patch) {
  // Note: does NOT touch createdAt, so "latest showing" ordering stays stable.
  await updateDoc(doc(db, 'agents', agentId, 'stops', stopId), patch)
}

export async function markVisitCompleted(agentId, visitId) {
  await updateDoc(doc(db, 'agents', agentId, 'visits', visitId), { status: 'completed' })
}

// ── The isolation-critical query (non-negotiable 2a) ─────────
// Most recent showing note for ONE property + ONE client, read from the
// signed-in agent's OWN /agents/{uid}/stops subcollection. Always the
// per-agent subcollection — NEVER a collectionGroup query — so the existing
// one-line security rule fully covers it and there is no cross-agent exposure.
function stopSummary(docSnap) {
  const d = docSnap.data()
  return { id: docSnap.id, rating: d.rating, note: d.note, noteSource: d.noteSource }
}

export async function latestStopForProperty(agentId, propertyId, clientId) {
  const col = collection(db, 'agents', agentId, 'stops') // per-agent, NOT collectionGroup
  try {
    // PRIMARY (the exact specified query): two equality filters + orderBy,
    // served by the shipped composite index.
    const snap = await getDocs(
      query(
        col,
        where('propertyId', '==', propertyId),
        where('clientId', '==', clientId),
        orderBy('createdAt', 'desc'),
        limit(1),
      ),
    )
    return snap.empty ? null : stopSummary(snap.docs[0])
  } catch {
    // FALLBACK if that composite index hasn't been created yet: a single
    // equality filter (auto-indexed), still on the SAME per-agent
    // subcollection, then pick the newest for this property in JS. Keeps the
    // feature working with zero setup; never a collectionGroup query.
    const snap = await getDocs(query(col, where('clientId', '==', clientId)))
    const mine = snap.docs
      .filter((d) => d.data().propertyId === propertyId)
      .sort((a, b) => (b.data().createdAt?.toMillis?.() || 0) - (a.data().createdAt?.toMillis?.() || 0))
    return mine.length ? stopSummary(mine[0]) : null
  }
}

// ── Cascade deletes (no orphans) ─────────────────────────────
async function deleteRefsInChunks(refs) {
  // Firestore batches cap at 500 ops; chunk to be safe (never hit at demo size).
  for (let i = 0; i < refs.length; i += 450) {
    const batch = writeBatch(db)
    refs.slice(i, i + 450).forEach((r) => batch.delete(r))
    await batch.commit()
  }
}

async function refsWhere(agentId, sub, field, value) {
  const snap = await getDocs(
    query(collection(db, 'agents', agentId, sub), where(field, '==', value)),
  )
  return snap.docs.map((d) => d.ref)
}

// Delete a Visit -> also delete its Stops.
export async function deleteVisit(agentId, visitId) {
  const stopRefs = await refsWhere(agentId, 'stops', 'visitId', visitId)
  await deleteRefsInChunks([...stopRefs, doc(db, 'agents', agentId, 'visits', visitId)])
}

// Delete a Property -> also remove its Interests and its Stops (drops showing
// history for this property; the caller confirms first).
export async function deleteProperty(agentId, propertyId) {
  const [intRefs, stopRefs] = await Promise.all([
    refsWhere(agentId, 'interests', 'propertyId', propertyId),
    refsWhere(agentId, 'stops', 'propertyId', propertyId),
  ])
  await deleteRefsInChunks([
    ...intRefs,
    ...stopRefs,
    doc(db, 'agents', agentId, 'properties', propertyId),
  ])
}

// Delete a Client -> also remove their Interests, Visits, and Stops.
// (Stops carry a denormalized clientId, so this needs no visit-by-visit join.)
export async function deleteClient(agentId, clientId) {
  const [intRefs, visitRefs, stopRefs] = await Promise.all([
    refsWhere(agentId, 'interests', 'clientId', clientId),
    refsWhere(agentId, 'visits', 'clientId', clientId),
    refsWhere(agentId, 'stops', 'clientId', clientId),
  ])
  await deleteRefsInChunks([
    ...intRefs,
    ...visitRefs,
    ...stopRefs,
    doc(db, 'agents', agentId, 'clients', clientId),
  ])
}
