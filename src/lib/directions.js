// Client-side ONLY. Builds a maps-directions link to a stop that opens the
// device's DEFAULT map app with driving directions from the current location.
// No backend, no Mapbox call, no token, no cost — just an href string.

export function isIOS(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  return /iP(hone|od|ad)/.test(ua)
}

// Prefer the property's stored coordinates (most accurate); fall back to the
// formatted address string when coords are missing.
//
// - iOS: `maps://` opens Apple Maps — the iOS system default map app — with
//   driving directions (dirflg=d). Omitting the start address makes it route
//   from the device's current location.
// - Android / desktop: the universal Google Maps directions URL. On Android
//   this is claimed by the default maps handler (opens the native app); with
//   no origin it uses the current location. On desktop it opens the web map.
//
// We intentionally pick each platform's own default rather than forcing one
// brand across both.
export function directionsHref(property, ios = isIOS()) {
  const hasCoords = property?.latitude != null && property?.longitude != null
  const dest = hasCoords
    ? `${property.latitude},${property.longitude}`
    : encodeURIComponent(property?.formattedAddress ?? '')
  return ios
    ? `maps://?daddr=${dest}&dirflg=d`
    : `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`
}
