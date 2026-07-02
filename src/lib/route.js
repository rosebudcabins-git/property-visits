// Note: the Mapbox call is imported lazily inside planRoute() so this module's
// pure helpers (parseOptimizedTrip/computeArrivals/…) can be unit-tested under
// plain Node, which can't evaluate mapbox.js's `import.meta.env`.

export const DWELL_MINUTES = 30 // time spent inside each showing (easy to change)
export const MAX_OPT_COORDS = 12 // Mapbox Optimization API caps at 12 coordinates

// How many properties an agent may select, given whether a start location is
// used (the start eats one of the 12 coordinate slots).
export function maxStops(hasStart) {
  return hasStart ? MAX_OPT_COORDS - 1 : MAX_OPT_COORDS
}

// PURE. Turn a Mapbox Optimization response into an ordered itinerary.
//   hasStart => input[0] is the start location; inputs[1..] are the properties.
// Returns:
//   orderedPropIndices[i] = index into the ORIGINAL props array for the i-th stop
//   driveSeconds[i]       = seconds driving to reach the i-th stop
//                           (0 for i=0 when there is no start location)
export function parseOptimizedTrip(json, hasStart) {
  const waypoints = json.waypoints || []
  const trip = (json.trips || [])[0]
  const legs = (trip && trip.legs) || []
  const n = waypoints.length

  // Map each optimized trip position -> the input coordinate index at it.
  const posToInput = new Array(n)
  waypoints.forEach((w, inputIdx) => {
    posToInput[w.waypoint_index] = inputIdx
  })

  const orderedPropIndices = []
  const driveSeconds = []
  const startPos = hasStart ? 1 : 0
  for (let pos = startPos; pos < n; pos++) {
    const inputIdx = posToInput[pos]
    orderedPropIndices.push(hasStart ? inputIdx - 1 : inputIdx)
    if (pos === startPos && !hasStart) {
      driveSeconds.push(0) // no start -> first stop's arrival is just startTime
    } else {
      driveSeconds.push((legs[pos - 1] && legs[pos - 1].duration) || 0)
    }
  }
  const totalDriveSeconds = driveSeconds.reduce((a, b) => a + b, 0)
  return {
    orderedPropIndices,
    driveSeconds,
    totalDriveSeconds,
    geometry: trip ? trip.geometry : null,
  }
}

// PURE. Arrival time (minutes from midnight) for each ordered stop.
//   arrival[0] = startMinutes + drive-from-start (0 if no start)
//   arrival[i] = arrival[i-1] + dwell + drive-from-previous-stop
export function computeArrivals(driveSeconds, startMinutes, dwellMinutes) {
  const arrivals = []
  for (let i = 0; i < driveSeconds.length; i++) {
    if (i === 0) arrivals.push(startMinutes + driveSeconds[0] / 60)
    else arrivals.push(arrivals[i - 1] + dwellMinutes + driveSeconds[i] / 60)
  }
  return arrivals
}

export function parseTimeToMinutes(hhmm) {
  const [h, m] = String(hhmm || '09:00')
    .split(':')
    .map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function formatMinutes(mins) {
  let total = ((Math.round(mins) % 1440) + 1440) % 1440 // wrap within a day
  let h = Math.floor(total / 60)
  const m = total % 60
  const ap = h < 12 ? 'AM' : 'PM'
  h = h % 12
  if (h === 0) h = 12
  return `${h}:${String(m).padStart(2, '0')} ${ap}`
}

// High-level: plan the optimized itinerary for a set of properties.
//   props: [{ propertyId, latitude, longitude }] in the agent's selection order
//   start: { latitude, longitude } | null
// Returns { orderedStops:[{propertyId, order, arrivalTime, arrivalMinutes}],
//           totalDriveMinutes, geometry(JSON string|null) }
export async function planRoute(props, start, startTimeHHMM, dwellMinutes = DWELL_MINUTES) {
  const startMinutes = parseTimeToMinutes(startTimeHHMM)
  const hasStart = !!start

  // Edge: a single stop and no start -> nothing to optimize.
  if (props.length <= 1 && !hasStart) {
    return {
      orderedStops: props.map((p, i) => ({
        propertyId: p.propertyId,
        order: i + 1,
        arrivalMinutes: startMinutes,
        arrivalTime: formatMinutes(startMinutes),
      })),
      totalDriveMinutes: 0,
      geometry: null,
    }
  }

  const coords = []
  if (hasStart) coords.push([start.longitude, start.latitude])
  props.forEach((p) => coords.push([p.longitude, p.latitude]))

  if (coords.length > MAX_OPT_COORDS) {
    throw new Error(
      `Route optimization supports at most ${MAX_OPT_COORDS} points` +
        (hasStart ? ' (including the start location)' : '') +
        `. You have ${coords.length}.`,
    )
  }

  const { optimizeTrip } = await import('./mapbox.js')
  const json = await optimizeTrip(coords, { hasStart })
  const { orderedPropIndices, driveSeconds, totalDriveSeconds, geometry } =
    parseOptimizedTrip(json, hasStart)
  const arrivals = computeArrivals(driveSeconds, startMinutes, dwellMinutes)

  const orderedStops = orderedPropIndices.map((propIdx, i) => ({
    propertyId: props[propIdx].propertyId,
    order: i + 1,
    arrivalMinutes: Math.round(arrivals[i]),
    arrivalTime: formatMinutes(arrivals[i]),
  }))
  return {
    orderedStops,
    totalDriveMinutes: Math.round(totalDriveSeconds / 60),
    geometry: geometry ? JSON.stringify(geometry) : null,
  }
}
