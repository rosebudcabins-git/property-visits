import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import {
  getVisit,
  listStops,
  updateStopCapture,
  markVisitCompleted,
  deleteVisit,
} from '../lib/visits'
import { generateRecap } from '../lib/recap'
import { directionsHref } from '../lib/directions'
import MapRoute from './MapRoute'
import RatingControl from './RatingControl'
import VoiceNote from './VoiceNote'

export default function VisitDetail({ client, visitId, onBack, onDeleted }) {
  const { user } = useAuth()
  const [visit, setVisit] = useState(null)
  const [stops, setStops] = useState([]) // each hydrated with .property
  const [loading, setLoading] = useState(true)
  const [recap, setRecap] = useState(null)
  const [recapBusy, setRecapBusy] = useState(false)

  useEffect(() => {
    ;(async () => {
      setLoading(true)
      const v = await getVisit(user.uid, visitId)
      const raw = await listStops(user.uid, visitId)
      const hydrated = await Promise.all(
        raw.map(async (s) => {
          const p = await getDoc(doc(db, 'agents', user.uid, 'properties', s.propertyId))
          return { ...s, property: p.exists() ? { id: p.id, ...p.data() } : null }
        }),
      )
      setVisit(v)
      setStops(hydrated)
      setLoading(false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visitId])

  const patchStop = async (stopId, patch) => {
    await updateStopCapture(user.uid, stopId, patch)
    setStops((prev) => prev.map((s) => (s.id === stopId ? { ...s, ...patch } : s)))
  }

  const complete = async () => {
    await markVisitCompleted(user.uid, visitId)
    setVisit((v) => ({ ...v, status: 'completed' }))
  }

  const remove = async () => {
    if (!window.confirm('Delete this tour and all its showing notes? This cannot be undone.')) return
    await deleteVisit(user.uid, visitId)
    onDeleted()
  }

  const runRecap = async () => {
    setRecapBusy(true)
    setRecap(null)
    try {
      const payload = {
        feature: 'tour_recap',
        clientName: client.name,
        stops: stops.map((s) => ({
          order: s.order,
          address: s.property?.formattedAddress ?? 'Unknown address',
          rating: s.rating,
          note: s.note,
        })),
      }
      setRecap(await generateRecap(payload))
    } catch (e) {
      setRecap({ error: e.message })
    } finally {
      setRecapBusy(false)
    }
  }

  if (loading) return <div className="muted">Loading tour…</div>
  if (!visit) return <div className="error">Tour not found.</div>

  const geometry = visit.routeGeometry ? JSON.parse(visit.routeGeometry) : null
  const mapStops = stops
    .filter((s) => s.property?.latitude != null)
    .map((s) => ({
      order: s.order,
      latitude: s.property.latitude,
      longitude: s.property.longitude,
      label: s.property.formattedAddress,
    }))
  const mapStart = visit.startCoords
    ? { latitude: visit.startCoords.latitude, longitude: visit.startCoords.longitude }
    : null

  return (
    <div>
      <button className="link" onClick={onBack}>
        ← Back to {client.name}
      </button>
      <h2>
        {visit.label} <span className={`badge ${visit.status}`}>{visit.status}</span>
      </h2>
      <p className="muted">
        {visit.date}
        {visit.startAddress ? ` · starts ${visit.startTime} at ${visit.startAddress}` : ` · starts ${visit.startTime}`}
        {' · '}~{visit.totalDriveMinutes} min driving total
      </p>

      {mapStops.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <MapRoute geometry={geometry} stops={mapStops} start={mapStart} />
        </div>
      )}

      <div className="card">
        <h3>Itinerary & showing notes</h3>
        <ol className="stops">
          {stops.map((s) => (
            <li key={s.id} className="stop">
              <div className="stop-head">
                <span className="stop-order">{s.order}</span>
                <div>
                  {s.property ? (
                    <a
                      className="stop-address"
                      href={directionsHref(s.property)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open directions in your map app"
                    >
                      {s.property.formattedAddress}
                    </a>
                  ) : (
                    <strong>(property deleted)</strong>
                  )}
                  <div className="muted">Arrive {s.arrivalTime}</div>
                </div>
              </div>
              <RatingControl value={s.rating} onChange={(v) => patchStop(s.id, { rating: v })} />
              <VoiceNote
                value={s.note}
                onSave={(note, noteSource) => patchStop(s.id, { note, noteSource })}
              />
              {s.note && (
                <div className="muted">
                  Saved note{s.noteSource ? ` (${s.noteSource})` : ''}: “{s.note}”
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>

      <div className="card">
        <h3>Recap</h3>
        <p className="muted">
          Sends this tour’s real notes + reactions to the AI for a short plain-language summary
          (the one billed call). It summarizes — it doesn’t score or rank.
        </p>
        <div className="row">
          {visit.status !== 'completed' && <button onClick={complete}>Mark tour completed</button>}
          <button disabled={recapBusy} onClick={runRecap}>
            {recapBusy ? 'Generating…' : 'Generate recap'}
          </button>
        </div>
        {recap &&
          (recap.error ? (
            <div className="error">{recap.error}</div>
          ) : (
            <div className="recap">
              <p style={{ whiteSpace: 'pre-wrap' }}>{recap.summary}</p>
              <div className="muted">
                model {recap.model} · in {recap.usage?.inputTokens} / out {recap.usage?.outputTokens} tok
                · ${recap.usage?.costUsd != null ? recap.usage.costUsd.toFixed(6) : '—'}
              </div>
            </div>
          ))}
      </div>

      <button className="danger" onClick={remove}>
        Delete tour
      </button>
    </div>
  )
}
