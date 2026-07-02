import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import AddressAutocomplete from './AddressAutocomplete'
import { findOrCreateProperty } from '../lib/properties'
import { addInterest, listInterests } from '../lib/clients'
import { listVisits, latestStopForProperty, deleteProperty } from '../lib/visits'

const RATING_LABEL = { love: '💚 Loved', maybe: '🤔 Unsure', pass: '👎 Passed' }

export default function ClientDetail({ client, onBack, onBuildTour, onOpenVisit }) {
  const { user } = useAuth()
  const [selected, setSelected] = useState(null)
  const [level, setLevel] = useState('warm')
  const [shortlist, setShortlist] = useState([])
  const [visits, setVisits] = useState([])
  const [status, setStatus] = useState(null)

  const refresh = async () => {
    const interests = await listInterests(user.uid, client.id)
    const withProps = await Promise.all(
      interests.map(async (i) => {
        const p = await getDoc(doc(db, 'agents', user.uid, 'properties', i.propertyId))
        const property = p.exists() ? { id: p.id, ...p.data() } : null
        // Latest showing note for THIS property + THIS client — scoped
        // per-agent query (see visits.js). Tolerate the index still building.
        const latest = property
          ? await latestStopForProperty(user.uid, i.propertyId, client.id).catch(() => null)
          : null
        return { ...i, property, latest }
      }),
    )
    setShortlist(withProps)
    setVisits(await listVisits(user.uid, client.id))
  }
  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client.id])

  const addProperty = async () => {
    if (!selected) return
    setStatus('Saving…')
    try {
      const prop = await findOrCreateProperty(user.uid, { ...selected, source: 'manual' })
      await addInterest(user.uid, {
        clientId: client.id,
        propertyId: prop.id,
        level,
        source: 'manual',
      })
      setStatus(prop._created ? 'Property added.' : 'Existing property re-used (deduped).')
      setSelected(null)
      await refresh()
    } catch (e) {
      setStatus('Error: ' + e.message)
    }
  }

  const removeProperty = async (propertyId) => {
    if (
      !window.confirm(
        'Delete this property? It is removed from every client’s shortlist and its showing history is deleted. This cannot be undone.',
      )
    )
      return
    await deleteProperty(user.uid, propertyId)
    await refresh()
  }

  return (
    <div>
      <button className="link" onClick={onBack}>
        ← Back to clients
      </button>
      <h2>{client.name}</h2>
      {client.buyBoxNotes && <p className="muted">Buy-box: {client.buyBoxNotes}</p>}

      <div className="card">
        <h3>Add a property to the shortlist</h3>
        <AddressAutocomplete onSelect={setSelected} />
        {selected && (
          <div className="selected">
            <div>📍 {selected.formatted}</div>
            <div className="muted">
              lat {selected.latitude.toFixed(5)}, lng {selected.longitude.toFixed(5)}
            </div>
            <label>
              Interest:{' '}
              <select value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="hot">Hot</option>
                <option value="warm">Warm</option>
                <option value="cold">Cold</option>
              </select>
            </label>
            <button onClick={addProperty}>Add to shortlist</button>
          </div>
        )}
        {status && <div className="status">{status}</div>}
      </div>

      <div className="card">
        <div className="row spread">
          <h3>Shortlist ({shortlist.length})</h3>
          {shortlist.length > 0 && <button onClick={onBuildTour}>🚗 Build a tour</button>}
        </div>
        {shortlist.length === 0 && <p className="muted">No properties yet.</p>}
        <ul className="list">
          {shortlist.map((s) => (
            <li key={s.id} className="shortlist-item">
              <div className="shortlist-main">
                <strong>{s.property?.formattedAddress ?? '(missing property)'}</strong>
                {s.latest && (s.latest.note || s.latest.rating) ? (
                  <div className="latest-note">
                    {s.latest.rating && (
                      <span className={`badge ${s.latest.rating}`}>{RATING_LABEL[s.latest.rating]}</span>
                    )}
                    {s.latest.note ? (
                      <span className="muted"> “{s.latest.note}”</span>
                    ) : (
                      <span className="muted"> (rated, no note)</span>
                    )}
                  </div>
                ) : (
                  <div className="muted">No showings yet</div>
                )}
              </div>
              <span className={`badge ${s.level}`}>{s.level}</span>
              {s.property && (
                <button
                  className="mini-danger"
                  title="Delete property"
                  onClick={() => removeProperty(s.property.id)}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h3>Tours ({visits.length})</h3>
        {visits.length === 0 && <p className="muted">No tours planned yet.</p>}
        <ul className="list">
          {visits.map((v) => (
            <li key={v.id} className="clickable" onClick={() => onOpenVisit(v.id)}>
              <strong>{v.label}</strong>
              <span className="muted">{v.date}</span>
              <span className={`badge ${v.status}`}>{v.status}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
