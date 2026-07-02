import { useEffect, useRef } from 'react'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_TOKEN

// Renders the optimized route + numbered stops with Mapbox GL JS.
//   geometry: parsed GeoJSON LineString | null
//   stops: [{ order, latitude, longitude, label }]
//   start: { latitude, longitude } | null
export default function MapRoute({ geometry, stops, start }) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const first = stops[0]
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: 'mapbox://styles/mapbox/streets-v12',
      center: first ? [first.longitude, first.latitude] : [-98, 39],
      zoom: 10,
    })
    mapRef.current = map

    map.on('load', () => {
      const bounds = new mapboxgl.LngLatBounds()

      if (geometry?.coordinates?.length) {
        map.addSource('route', { type: 'geojson', data: { type: 'Feature', geometry } })
        map.addLayer({
          id: 'route',
          type: 'line',
          source: 'route',
          paint: { 'line-color': '#2f6fed', 'line-width': 4, 'line-opacity': 0.85 },
        })
        geometry.coordinates.forEach((c) => bounds.extend(c))
      }

      if (start) {
        new mapboxgl.Marker({ color: '#1c2530' })
          .setLngLat([start.longitude, start.latitude])
          .setPopup(new mapboxgl.Popup().setText('Start'))
          .addTo(map)
        bounds.extend([start.longitude, start.latitude])
      }

      stops.forEach((s) => {
        const el = document.createElement('div')
        el.className = 'map-pin'
        el.textContent = String(s.order)
        new mapboxgl.Marker({ element: el })
          .setLngLat([s.longitude, s.latitude])
          .setPopup(new mapboxgl.Popup().setText(`${s.order}. ${s.label}`))
          .addTo(map)
        bounds.extend([s.longitude, s.latitude])
      })

      if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 48, maxZoom: 14 })
    })

    return () => {
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div className="map" ref={containerRef} />
}
