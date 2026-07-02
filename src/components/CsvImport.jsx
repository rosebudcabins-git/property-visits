import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { listClients, addInterest } from '../lib/clients'
import { findOrCreateProperty } from '../lib/properties'
import { geocodeAddress } from '../lib/mapbox'
import { parseCsv, guessMapping } from '../lib/csv'

const OPTIONAL_FIELDS = [
  ['price', 'Price'],
  ['beds', 'Beds'],
  ['baths', 'Baths'],
  ['sqft', 'Sq ft'],
  ['daysOnMarket', 'Days on market'],
]

// Pull a number out of a messy cell ("$1,250,000" -> 1250000). null if blank.
function num(v) {
  if (v == null || String(v).trim() === '') return null
  const n = parseFloat(String(v).replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? n : null
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export default function CsvImport({ onBack }) {
  const { user } = useAuth()
  const [clients, setClients] = useState([])
  const [clientId, setClientId] = useState('')
  const [parsed, setParsed] = useState(null) // { headers, rows }
  const [pasteText, setPasteText] = useState('')
  const [mapping, setMapping] = useState({})
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(null) // { done, total }
  const [result, setResult] = useState(null) // { created, deduped, flagged: [] }
  const [error, setError] = useState(null)

  useEffect(() => {
    listClients(user.uid).then(setClients)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onFile = async (e) => {
    setError(null)
    setResult(null)
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const p = parseCsv(text)
    if (!p.headers.length) {
      setError('Could not read any columns from that file.')
      return
    }
    setParsed(p)
    setMapping(guessMapping(p.headers))
  }

  const runImport = async () => {
    setError(null)
    if (!clientId) return setError('Pick a client first.')
    if (!mapping.address) return setError('Choose which column holds the address.')
    setRunning(true)
    const flagged = []
    let created = 0
    let deduped = 0
    try {
      for (let idx = 0; idx < parsed.rows.length; idx++) {
        setProgress({ done: idx, total: parsed.rows.length })
        const row = parsed.rows[idx]
        const address = row[mapping.address]
        if (!address || !address.trim()) {
          flagged.push({ line: idx + 2, reason: 'no address in this row' })
          continue
        }
        let geo
        try {
          geo = await geocodeAddress(address)
        } catch (err) {
          flagged.push({ line: idx + 2, address, reason: 'geocoder error: ' + err.message })
          await sleep(150)
          continue
        }
        if (!geo) {
          flagged.push({ line: idx + 2, address, reason: 'address not found / ambiguous' })
          await sleep(150)
          continue
        }
        // Same pipe as manual entry: normalizeAddress -> findOrCreateProperty.
        const prop = await findOrCreateProperty(user.uid, {
          formatted: geo.formatted,
          latitude: geo.latitude,
          longitude: geo.longitude,
          price: mapping.price ? num(row[mapping.price]) : null,
          beds: mapping.beds ? num(row[mapping.beds]) : null,
          baths: mapping.baths ? num(row[mapping.baths]) : null,
          sqft: mapping.sqft ? num(row[mapping.sqft]) : null,
          daysOnMarket: mapping.daysOnMarket ? num(row[mapping.daysOnMarket]) : null,
          source: 'import',
        })
        await addInterest(user.uid, {
          clientId,
          propertyId: prop.id,
          level: 'warm',
          source: 'import',
        })
        if (prop._created) created++
        else deduped++
        await sleep(120) // light throttle on the geocoder
      }
      setProgress({ done: parsed.rows.length, total: parsed.rows.length })
      setResult({ created, deduped, flagged })
    } catch (e) {
      setError(e.message)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div>
      <button className="link" onClick={onBack}>
        ← Back to clients
      </button>
      <h2>Import MLS CSV</h2>

      <div className="card">
        <h3>1 · Client</h3>
        <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Choose a client…</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <h3 style={{ marginTop: '1rem' }}>2 · CSV file</h3>
        <input type="file" accept=".csv,text/csv" onChange={onFile} />
        <p className="muted" style={{ margin: '0.6rem 0 0.2rem' }}>…or paste CSV (with a header row):</p>
        <textarea
          placeholder="address,price,beds&#10;123 Main St, City ST, 500000, 3"
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
        />
        <button
          className="secondary"
          onClick={() => {
            setError(null)
            setResult(null)
            const p = parseCsv(pasteText)
            if (!p.headers.length) {
              setError('Could not read any columns from the pasted text.')
              return
            }
            setParsed(p)
            setMapping(guessMapping(p.headers))
          }}
        >
          Use pasted CSV
        </button>
      </div>

      {parsed && (
        <div className="card">
          <h3>3 · Map columns ({parsed.rows.length} rows)</h3>
          <p className="muted">
            We guessed based on the headers — confirm or adjust. Only the address is required.
          </p>
          <label className="field">
            Address column *
            <select
              value={mapping.address || ''}
              onChange={(e) => setMapping({ ...mapping, address: e.target.value })}
            >
              <option value="">—</option>
              {parsed.headers.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </label>
          {OPTIONAL_FIELDS.map(([field, label]) => (
            <label className="field" key={field}>
              {label}
              <select
                value={mapping[field] || ''}
                onChange={(e) => setMapping({ ...mapping, [field]: e.target.value })}
              >
                <option value="">— (skip)</option>
                {parsed.headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button disabled={running} onClick={runImport}>
            {running ? 'Importing…' : `Import ${parsed.rows.length} rows`}
          </button>
        </div>
      )}

      {progress && (
        <div className="card">
          <div className="muted">
            {progress.done} / {progress.total} rows processed
          </div>
        </div>
      )}

      {error && <div className="error">{error}</div>}

      {result && (
        <div className="card">
          <h3>Done</h3>
          <p>
            ✅ {result.created} new propert{result.created === 1 ? 'y' : 'ies'} created,{' '}
            {result.deduped} matched existing (deduped), {result.flagged.length} flagged.
          </p>
          {result.flagged.length > 0 && (
            <>
              <p className="muted">These rows were NOT imported (no guessed coordinates saved):</p>
              <ul className="list">
                {result.flagged.map((f, i) => (
                  <li key={i}>
                    <span>
                      Row {f.line}
                      {f.address ? ` — “${f.address}”` : ''}
                    </span>
                    <span className="muted">{f.reason}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}
