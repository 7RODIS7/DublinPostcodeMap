import fs from 'node:fs'
import { runnerImport } from 'vite'
import { parse } from 'csv-parse/sync'
import { unzipSync } from 'fflate'
import polylabel from 'polylabel'

const dir = 'data/raw/area-facts'
const read = path => JSON.parse(fs.readFileSync(path, 'utf8'))
const { module: { findFeatureAtPoint, getBestPolygon } } = await runnerImport('./src/lib/geo.ts', { configFile: false })
const areas = read('public/data/dublin-postal-areas.geojson').features
const prices = read(dir + '/HPM08.json')
const crime = read(dir + '/CJA11.json')
const stations = read(dir + '/stations.geojson').features
const byId = {}
const category = (cube, i) => cube.dimension[cube.id[i]].category
const priceMonth = category(prices, 1).index.at(-1)
const crimeYear = category(crime, 1).index.at(-1)
const locate = (lat, lng) => findFeatureAtPoint(areas, [lat, lng])?.properties.id

function value(cube, ...keys) {
  if (keys.length !== cube.id.length) throw Error('Unexpected CSO dimensions')
  const index = keys.reduce((offset, key, i) => {
    const position = category(cube, i).index.indexOf(key)
    if (position === -1) throw Error('Missing CSO key ' + key)
    return offset * cube.size[i] + position
  }, 0)
  const amount = cube.value[index]
  if (!Number.isFinite(amount) || amount < 0) throw Error('Unavailable CSO value ' + keys.join('/'))
  return amount
}

for (const { properties: { id, sourceId: code } } of areas) {
  const median = value(prices, 'HPM08C02', priceMonth, '-', code, '01', '-')
  byId[id] = { code, median, rail: [], luas: [], parks: [], stations: [] }
}

const names = { Irishown: 'Irishtown', Mountjy: 'Mountjoy', Bridewell: 'Bridewell Dublin' }
const stationNames = new Map(stations.map(station => {
  const name = station.properties.Station.trim()
  return [names[name] ?? name, station.geometry.coordinates]
}))
const stationData = []
for (const [code, label] of Object.entries(category(crime, 2).label)) {
  if (!label.includes('D.M.R.')) continue
  const name = label.split(',')[0]
  const coords = stationNames.get(name)
  if (!coords) throw Error('Unmatched Garda station ' + name)
  const id = locate(coords[1], coords[0])
  if (!id) throw Error('Unmapped Garda station ' + name)
  const counts = ['07', '08', '06', '13'].map(group =>
    [String(Number(crimeYear) - 1), crimeYear].map(year => value(crime, 'CJA11C01', year, code, group)),
  )
  stationData.push({ code, name, counts })
  byId[id].stations.push(code)
}
stationData.sort((a, b) => a.name.localeCompare(b.name, 'en'))

const feeds = new Set()
for (const [file, network] of [['Irish_Rail', 'rail'], ['LUAS', 'luas']]) {
  const zip = process.env.GTFS_SNAPSHOT
    ? process.env.GTFS_SNAPSHOT + '/GTFS_' + file + '.zip'
    : 'data/raw/transport/' + (network === 'rail' ? 'irish-rail' : 'luas') + '.zip'
  const files = unzipSync(fs.readFileSync(zip), {
    filter: ({ name }) => ['stops.txt', 'stop_times.txt', 'feed_info.txt'].includes(name),
  })
  const rows = name => parse(Buffer.from(files[name + '.txt']), { columns: true, bom: true, trim: true, skip_empty_lines: true })
  feeds.add(rows('feed_info')[0].feed_start_date)
  const used = new Set(rows('stop_times').map(row => row.stop_id))
  for (const stop of rows('stops')) {
    if (!used.has(stop.stop_id)) continue
    const id = locate(Number(stop.stop_lat), Number(stop.stop_lon))
    if (id && !byId[id][network].includes(stop.stop_name)) byId[id][network].push(stop.stop_name)
  }
}
if (feeds.size !== 1) throw Error('Inconsistent NTA snapshots')

// Keep only named parks with a point inside their own polygon and the postal area.
const osm = read('data/raw/green/dublin-public-green.osm.json')
const tags = new Map(osm.elements.filter(e => e.tags?.name).map(e => [e.type + '/' + e.id, e.tags]))
const parks = []
for (const feature of read('data/derived/green/dublin-green-spaces.geojson').features) {
  const t = tags.get(feature.properties.id)
  if (t?.leisure !== 'park' || (t.access && !['yes', 'public', 'permissive'].includes(t.access)) || t.fee === 'yes') continue
  if (!['Polygon', 'MultiPolygon'].includes(feature.geometry.type)) continue
  const point = polylabel(getBestPolygon(feature.geometry), 0.00001)
  const id = locate(point[1], point[0])
  if (id) parks.push({ id, name: t.name, radius: point.distance })
}
for (const park of parks.sort((a,b) => b.radius - a.radius)) {
  const list = byId[park.id].parks
  if (list.length < 3 && !list.includes(park.name)) list.push(park.name)
}
for (const area of Object.values(byId)) {
  area.rail.sort()
  area.luas.sort()
}
if (stationData.length !== 41 || areas.length !== 34) throw Error('Review changed coverage before release')
const facts = {
  priceMonth: category(prices, 1).label[priceMonth], crimeYear: Number(crimeYear),
  railFeed: [...feeds][0], parksDate: osm.osm3s.timestamp_osm_base.slice(0, 10),
  byId, stationData,
}
fs.writeFileSync('src/data/areaFacts.json', JSON.stringify(facts, null, 2) + '\n')
console.log('Prepared', areas.length, 'postal areas and', stationData.length, 'Garda station series')
