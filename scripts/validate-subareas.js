import fs from 'node:fs'
import { runnerImport } from 'vite'

const outsideCoast = [
  ['Lambay south coast', [53.485036, -6.024463]],
  ['Rush South Beach offshore', [53.514203, -6.100433]],
  ['Rogerstown tidal flat', [53.49993, -6.13953]],
  ['Malahide tidal flat', [53.451418, -6.148309]],
  ['Baldoyle tidal flat', [53.391081, -6.081943]],
]

const validationCheckpoints = [
  { name: 'Lambay east', districtId: 'routing-k56', coordinates: [53.487891, -6.007962] },
  { name: 'Rogerstown Park', districtId: 'routing-k45', coordinates: [53.505499, -6.154166] },
  { name: 'Portrane', districtId: 'routing-k36', coordinates: [53.507248, -6.115584] },
  { name: 'Donabate Beach', districtId: 'routing-k36', coordinates: [53.476668, -6.118122] },
  { name: 'Malahide spit', districtId: 'routing-k36', coordinates: [53.457029, -6.13017] },
  { name: 'Flood Road', districtId: 'routing-k36', coordinates: [53.465716, -6.188184] },
  { name: 'North Bull Wall', districtId: 'dublin-3', coordinates: [53.358774, -6.178276] },
  { name: 'Dalkey coast', districtId: 'routing-a96', coordinates: [53.274303, -6.09304] },
  {
    name: 'Blackrock core',
    districtId: 'routing-a94',
    coordinates: [53.3015, -6.1778],
  },
  {
    name: 'Dun Laoghaire centre',
    districtId: 'routing-a96',
    coordinates: [53.2943, -6.1349],
  },
  {
    name: 'Cabinteely',
    districtId: 'dublin-18',
    coordinates: [53.2612843, -6.1505691],
  },
  {
    name: 'Beech Park',
    districtId: 'dublin-18',
    coordinates: [53.273893, -6.1677585],
  },
  {
    name: 'Shanganagh Vale',
    districtId: 'dublin-18',
    coordinates: [53.2526033, -6.1404151],
  },
  {
    name: "St Lawrence's College",
    districtId: 'dublin-18',
    coordinates: [53.2505035, -6.1388104],
  },
  {
    name: 'Portmarnock station',
    districtId: 'dublin-13',
    coordinates: [53.4176576, -6.1513171],
  },
  {
    name: 'Portmarnock Hotel',
    districtId: 'dublin-13',
    coordinates: [53.4295846, -6.1261412],
  },
  {
    name: 'Malahide village',
    districtId: 'routing-k36',
    coordinates: [53.4509, -6.1545],
  },
]

function pointInRing(point, ring) {
  const [lat, lng] = point
  let inside = false

  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const x1 = ring[index][0]
    const y1 = ring[index][1]
    const x2 = ring[previous][0]
    const y2 = ring[previous][1]

    const intersects =
      (y1 > lat) !== (y2 > lat) &&
      lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1

    if (intersects) {
      inside = !inside
    }
  }

  return inside
}

function pointInPolygon(point, polygon) {
  if (!pointInRing(point, polygon[0])) {
    return false
  }

  for (let index = 1; index < polygon.length; index += 1) {
    if (pointInRing(point, polygon[index])) {
      return false
    }
  }

  return true
}

function pointInGeometry(point, geometry) {
  if (geometry.type === 'Polygon') {
    return pointInPolygon(point, geometry.coordinates)
  }

  return geometry.coordinates.some((polygon) => pointInPolygon(point, polygon))
}

const geojson = JSON.parse(fs.readFileSync('public/data/dublin-postal-areas.geojson', 'utf8'))
// Validate the app's actual exports, including names with apostrophes and multiline entries.
const { module: { districtSubareas: subareas } } = await runnerImport('./src/data/subareas.ts', { configFile: false })
const { module: { greenPlaces } } = await runnerImport('./src/data/greenPlaces.ts', { configFile: false })
const featureById = new Map(geojson.features.map((feature) => [feature.properties.id, feature]))
const invalid = []
for (const [label, items] of [['subareas', subareas], ['green places', greenPlaces]]) {
  if (!items.length) invalid.push(`No ${label} to validate`)
  const ids = new Set()
  for (const item of items) {
    if (!item.id || ids.has(item.id)) invalid.push(`Invalid or duplicate ID in ${label}: ${item.id}`)
    ids.add(item.id)
    if (item.coordinates === undefined && !featureById.has(item.districtId)) {
      invalid.push(`${item.name}: unknown district ${item.districtId}`)
    }
  }
}
const located = subareas.filter((area) => area.coordinates !== undefined)
const { module: { getFeatureLabelPlacement } } = await runnerImport('./src/lib/geo.ts', { configFile: false })
const anchors = geojson.features.map(feature => ({
  name: feature.properties.sourceId,
  districtId: feature.properties.id,
  coordinates: getFeatureLabelPlacement(feature).coordinates,
}))
const { module: { overviewLabelAnchors } } = await runnerImport('./src/data/labelAnchors.ts', { configFile: false })
const overview = Object.entries(overviewLabelAnchors).map(([districtId, coordinates]) => ({
  name: districtId + ' overview', districtId, coordinates,
}))
const facts = JSON.parse(fs.readFileSync('src/data/areaFacts.json', 'utf8'))
if (featureById.size !== 34 || Object.keys(facts.byId).length !== featureById.size) invalid.push('Unexpected area count')
for (const anchor of anchors) {
  if (facts.byId[anchor.districtId]?.code !== anchor.name) invalid.push('Unmatched routing key ' + anchor.name)
}
const catalogue = JSON.parse(fs.readFileSync('public/data/explore.json', 'utf8'))
const { module: { categories, walks } } = await runnerImport('./src/lib/explore.ts', { configFile: false })
const byId = new Map(catalogue.places.map(place => [place.id, place]))
if (byId.size !== catalogue.places.length) invalid.push('Duplicate place ID')
for (const kind of Object.keys(categories)) {
  if (!catalogue.places.some(p => p.kind === kind)) invalid.push('Missing category ' + kind)
}
for (const p of catalogue.places) {
  if (!p.name || !p.id || !categories[p.kind] || ['private', 'no', 'residents'].includes(p.access)) {
    invalid.push('Invalid place ' + p.id)
  }
  if (p.park && byId.get(p.park)?.kind !== 'park') invalid.push('Missing parent park ' + p.park)
}
for (const walk of walks) {
  const { line, areas, km } = catalogue.walks[walk.id]
  if (!line.length || !areas.length || !Number.isFinite(km)) invalid.push('Missing route ' + walk.id)
  let length = 0
  for (const [i, pt] of line.entries()) {
    if (!pt.every(Number.isFinite) || !areas.some(id => pointInGeometry(pt, featureById.get(id).geometry))) {
      invalid.push('Unexpected route point ' + walk.id + ' ' + i)
    }
    if (i) {
      const step = Math.hypot((pt[0] - line[i - 1][0]) * 111.3, (pt[1] - line[i - 1][1]) * 66.5)
      if (step > 0.3) invalid.push('Route gap ' + walk.id)
      length += step
    }
  }
  if (Math.abs(length - km) > 0.1 || (walk.start === walk.finish) !== (String(line[0]) === String(line.at(-1)))) {
    invalid.push('Check length or endpoints of ' + walk.id)
  }
}
const destinations = catalogue.places.map(p => ({ name: p.name, coordinates: p.point, districtId: p.area }))
const checkpoints = [...destinations, ...located, ...greenPlaces, ...validationCheckpoints, ...anchors, ...overview]

for (const checkpoint of checkpoints) {
  const feature = featureById.get(checkpoint.districtId)
  if (!feature) {
    invalid.push(`${checkpoint.name}: unknown district ${checkpoint.districtId}`)
    continue
  }

  if (!Array.isArray(checkpoint.coordinates) || checkpoint.coordinates.length !== 2 ||
      !checkpoint.coordinates.every(Number.isFinite)) {
    invalid.push(`${checkpoint.name}: invalid coordinates`)
    continue
  }

  const containingAreaIds = geojson.features
    .filter((candidate) => pointInGeometry(checkpoint.coordinates, candidate.geometry))
    .map((candidate) => candidate.properties.id)

  if (!containingAreaIds.includes(checkpoint.districtId)) {
    invalid.push(
      `${checkpoint.name} (${checkpoint.districtId}) lies outside its district polygon at ${checkpoint.coordinates.join(', ')}`,
    )
    continue
  }

  if (containingAreaIds.length > 1) {
    invalid.push(
      `${checkpoint.name} (${checkpoint.districtId}) overlaps multiple postal areas: ${containingAreaIds.join(', ')}`,
    )
  }
}

for (const [name, coordinates] of outsideCoast) {
  if (geojson.features.some(({ geometry }) => pointInGeometry(coordinates, geometry))) {
    invalid.push(`${name} must remain outside all postal areas`)
  }
}

if (invalid.length > 0) {
  console.error('Subarea validation failed:')
  for (const entry of invalid) {
    console.error(`- ${entry}`)
  }
  process.exit(1)
}

console.log(
  `Validated ${destinations.length} destinations, ${walks.length} walks, ${subareas.length} subareas (${located.length} with coordinates), ${greenPlaces.length} green places and ${validationCheckpoints.length} land and ${outsideCoast.length} offshore checkpoints plus ${anchors.length} default and ${overview.length} overview label anchors against ${geojson.features.length} postal areas.`,
)
