// Light CSV parser — enough for MLS exports (quoted fields, embedded commas,
// escaped "" quotes, CRLF). Intentionally not a full RFC parser (per brief:
// don't over-engineer). Returns { headers: string[], rows: object[] } where
// each row is keyed by header.
export function parseCsv(text) {
  const s = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const rows = []
  let field = ''
  let row = []
  let inQuotes = false

  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += c
      }
    } else if (c === '"') {
      inQuotes = true
    } else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += c
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  if (!rows.length) return { headers: [], rows: [] }
  const headers = rows[0].map((h) => h.trim())
  const dataRows = rows
    .slice(1)
    .filter((r) => r.some((v) => v && v.trim() !== ''))
    .map((r) => {
      const o = {}
      headers.forEach((h, idx) => {
        o[h] = (r[idx] ?? '').trim()
      })
      return o
    })
  return { headers, rows: dataRows }
}

// Best-guess default mapping so the agent usually only has to confirm.
// Maps our fields -> the CSV header whose lowercased name contains a keyword.
const FIELD_HINTS = {
  address: ['address', 'street', 'location', 'addr'],
  price: ['price', 'list price', 'listprice'],
  beds: ['bed', 'br', 'bedrooms'],
  baths: ['bath', 'ba', 'bathrooms'],
  sqft: ['sqft', 'sq ft', 'square', 'size'],
  daysOnMarket: ['dom', 'days on market', 'daysonmarket', 'days'],
}

export function guessMapping(headers) {
  const mapping = {}
  for (const [field, hints] of Object.entries(FIELD_HINTS)) {
    const match = headers.find((h) => {
      const low = h.toLowerCase()
      return hints.some((hint) => low.includes(hint))
    })
    mapping[field] = match || ''
  }
  return mapping
}
