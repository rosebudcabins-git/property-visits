import { useEffect, useMemo, useRef, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { listInterests } from '../lib/clients'
import { createVisitWithStops } from '../lib/visits'
import { planRoute, maxStops, DWELL_MINUTES } from '../lib/route'
import AddressAutocomplete from './AddressAutocomplete'

function today() {
  // Local YYYY-MM-DD without pulling in a date lib.
  const d = new Date()
  const off = d.getTimezoneOffset()
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10)
}

export default function TourBuilder({ client, onBack, onCreated }) {
  const { user } = useAuth()
  const [shortlist, setShortlist] = useState([])
  const [selected, setSelected] = useState({}) // propertyId -> bool
  const [label, setLabel] = useState('Showing tour')
  const [date, setDate] = useState(today())
  const [startTime, setStartTime] = useState('09:00')
  const [start, setStart] = useState(null) // { formatted, latitude, longitude } | null
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const submitting = useRef(false) // hard lock against double-creating a visit

  useEffect(() => {
    ;(async () => {
      const interests = await listInterests(user.uid, client.id)
      const withProps = await Promise.all(
        interests.map(async (i) => {
          const p = await getDoc(doc(db, 'agents', user.uid, 'properties', i.propertyId))
          return p.exists() ? { propertyId: p.id, ...p.data() } : null
        }),
      )
      setShortlist(withProps.filter(Boolean))
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client.id])

  const hasStart = !!start
  const cap = maxStops(hasStart)
  const selectedProps = useMemo(
    () => shortlist.filter((p) => selected[p.propertyId] && p.latitude != null && p.longitude != null),
    [shortlist, selected],
  )
  const overCap = selectedProps.length > cap

  const create = async () => {
    if (submitting.current) return // guard against a double-submit creating two visits
    setError(null)
    if (!selectedProps.length) {
      setError('Select at least one property.')
      return
    }
    if (overCap) {
      setError(`Route optimization allows up to ${cap} stops here. Remove ${selectedProps.length - cap}.`)
      return
    }
    submitting.current = true
    setBusy(true)
    try {
      const startCoords = hasStart
        ? { latitude: start.latitude, longitude: start.longitude }
        : null
      const plan = await planRoute(
        selectedProps.map((p) => ({
          propertyId: p.propertyId,
          latitude: p.latitude,
          longitude: p.longitude,
        })),
        startCoords,
        startTime,
        DWELL_MINUTES,
      )
      const visitId = await createVisitWithStops(
        user.uid,
        {
          clientId: client.id,
          date,
          label: label.trim() || 'Showing tour',
          status: 'planned',
          startAddress: hasStart ? start.formatted : null,
          startCoords,
          startTime,
          dwellMinutes: DWELL_MINUTES,
          route: plan.orderedStops.map((s) => ({
            propertyId: s.propertyId,
            order: s.order,
            arrivalTime: s.arrivalTime,
          })),
          totalDriveMinutes: plan.totalDriveMinutes,
          routeGeometry: plan.geometry, // JSON string | null
        },
        plan.orderedStops,
      )
      onCreated(visitId)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
      submitting.current = false // allow retry after an error (success navigates away)
    }
  }

  return (
    <div>
      <button className="link" onClick={onBack}>
        ← Back to {client.name}
      </button>
      <h2>Build a tour for {client.name}</h2>

      <div className="card">
        <h3>1 · Pick properties ({selectedProps.length} selected)</h3>
        {shortlist.length === 0 && <p className="muted">This client has no shortlisted properties yet.</p>}
        <ul className="list">
          {shortlist.map((p) => {
            const noCoords = p.latitude == null || p.longitude == null
            return (
              <li key={p.propertyId}>
                <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', width: '100%' }}>
                  <input
                    type="checkbox"
                    style={{ width: 'auto' }}
                    disabled={noCoords}
                    checked={!!selected[p.propertyId]}
                    onChange={(e) => setSelected({ ...selected, [p.propertyId]: e.target.checked })}
                  />
                  <span>{p.formattedAddress}</span>
                  {noCoords && <span className="muted">no coordinates — can’t route</span>}
                </label>
              </li>
            )
          })}
        </ul>
        {overCap && (
          <div className="error">
            You selected {selectedProps.length} stops, but route optimization supports at most {cap}
            {hasStart ? ' (a start location uses one slot)' : ''}. Remove some to continue.
          </div>
        )}
      </div>

      <div className="card">
        <h3>2 · Details</h3>
        <label className="field">
          Label
          <input value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="field">
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          Start time
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </label>
        <div className="field">
          Start location (optional — a one-way tour begins here)
          <AddressAutocomplete onSelect={setStart} />
          {start && (
            <div className="muted">
              Starting at {start.formatted}{' '}
              <button className="link" onClick={() => setStart(null)}>
                clear
              </button>
            </div>
          )}
        </div>
        <p className="muted">Each showing is planned at {DWELL_MINUTES} minutes.</p>
      </div>

      {error && <div className="error">{error}</div>}
      <button disabled={busy || overCap || !selectedProps.length} onClick={create}>
        {busy ? 'Optimizing route…' : 'Create tour & optimize route'}
      </button>
    </div>
  )
}
