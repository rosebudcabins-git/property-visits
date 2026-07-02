import { useEffect, useRef, useState } from 'react'
import { searchAddresses } from '../lib/mapbox'

// Search-as-you-type address box. On select, calls
// onSelect({ formatted, latitude, longitude }).
export default function AddressAutocomplete({ onSelect }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(null)
  const ctrl = useRef(null)
  // When we programmatically set the query text after a pick, skip the next
  // search so the dropdown doesn't re-open and cover the confirmation panel.
  const skipSearch = useRef(false)

  useEffect(() => {
    if (skipSearch.current) {
      skipSearch.current = false
      return
    }
    if (q.trim().length < 3) {
      setResults([])
      return
    }
    const t = setTimeout(async () => {
      ctrl.current?.abort()
      ctrl.current = new AbortController()
      try {
        setError(null)
        const r = await searchAddresses(q, { signal: ctrl.current.signal })
        setResults(r)
        setOpen(true)
      } catch (e) {
        if (e.name !== 'AbortError') setError(e.message)
      }
    }, 250) // debounce keystrokes
    return () => clearTimeout(t)
  }, [q])

  const pick = (r) => {
    skipSearch.current = true
    onSelect(r)
    setQ(r.formatted)
    setResults([])
    setOpen(false)
  }

  return (
    <div className="autocomplete">
      <input
        type="text"
        value={q}
        placeholder="Start typing an address…"
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
      />
      {error && <div className="error">Mapbox: {error}</div>}
      {open && results.length > 0 && (
        <ul className="suggestions">
          {results.map((r, i) => (
            <li key={i} onClick={() => pick(r)}>
              {r.formatted}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
