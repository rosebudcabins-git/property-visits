const TOKEN = import.meta.env.VITE_MAPBOX_TOKEN

// Search-as-you-type address lookup. ONE call returns both the formatted
// address AND coordinates (Mapbox Geocoding v6 "forward" with autocomplete),
// which doubles as geocoding and typo-dedupe: different spellings of the same
// place resolve to the same canonical formatted address.
//
// Returns: [{ formatted, longitude, latitude }]
export async function searchAddresses(query, { signal } = {}) {
  if (!query || query.trim().length < 3) return []
  if (!TOKEN) throw new Error('VITE_MAPBOX_TOKEN is not set')

  const url = new URL('https://api.mapbox.com/search/geocode/v6/forward')
  url.searchParams.set('q', query)
  url.searchParams.set('access_token', TOKEN)
  url.searchParams.set('autocomplete', 'true')
  url.searchParams.set('limit', '5')
  url.searchParams.set('types', 'address')

  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Mapbox error ${res.status}`)
  const data = await res.json()

  return (data.features ?? []).map((f) => ({
    formatted: f.properties?.full_address ?? f.properties?.name ?? '',
    longitude: f.geometry.coordinates[0],
    latitude: f.geometry.coordinates[1],
  }))
}

// Forward-geocode ONE address to its single best match. Used by CSV import,
// where rows arrive without coordinates. Returns { formatted, latitude,
// longitude } or null if nothing is found — callers must flag null rather
// than guess/save bad coordinates.
export async function geocodeAddress(address) {
  if (!address || !address.trim()) return null
  if (!TOKEN) throw new Error('VITE_MAPBOX_TOKEN is not set')

  const url = new URL('https://api.mapbox.com/search/geocode/v6/forward')
  url.searchParams.set('q', address)
  url.searchParams.set('access_token', TOKEN)
  url.searchParams.set('limit', '1')
  url.searchParams.set('types', 'address')

  const res = await fetch(url)
  if (!res.ok) throw new Error(`Mapbox error ${res.status}`)
  const data = await res.json()
  const f = (data.features ?? [])[0]
  if (!f) return null
  return {
    formatted: f.properties?.full_address ?? f.properties?.name ?? address,
    longitude: f.geometry.coordinates[0],
    latitude: f.geometry.coordinates[1],
  }
}

// Raw Mapbox Optimization API call (SAME public token as everything else).
// `coords` is an array of [lng, lat]. hasStart=true fixes the first coordinate
// as the tour's start (source=first). Returns the parsed Mapbox JSON; the
// route.js layer interprets it into an ordered itinerary.
export async function optimizeTrip(coords, { hasStart }) {
  if (!TOKEN) throw new Error('VITE_MAPBOX_TOKEN is not set')
  const path = coords.map(([lng, lat]) => `${lng},${lat}`).join(';')
  const url = new URL(
    'https://api.mapbox.com/optimized-trips/v1/mapbox/driving/' + path,
  )
  url.searchParams.set('access_token', TOKEN)
  // Open-path (one-way) optimization. Mapbox v1 only supports roundtrip=false
  // when BOTH ends are pinned (source=first, destination=last); using "any"
  // returns NotImplemented. So the first coordinate (the start location when
  // present, else the first selected property) and the last-listed coordinate
  // anchor the path; the optimizer orders everything in between.
  url.searchParams.set('roundtrip', 'false')
  url.searchParams.set('source', 'first')
  url.searchParams.set('destination', 'last')
  url.searchParams.set('geometries', 'geojson')
  url.searchParams.set('overview', 'full')

  const res = await fetch(url)
  const data = await res.json()
  if (!res.ok || data.code !== 'Ok') {
    throw new Error(
      'Mapbox Optimization error: ' +
        (data.code || res.status) +
        (data.message ? ' — ' + data.message : ''),
    )
  }
  return data
}
