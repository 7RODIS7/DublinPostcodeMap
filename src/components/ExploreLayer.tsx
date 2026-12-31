import { useEffect, useMemo, useReducer } from 'react'
import L from 'leaflet'
import { CircleMarker, Marker, Polyline, useMap, useMapEvents } from 'react-leaflet'
import type { Explorer, Place, Coords } from '../lib/explore'

function icon(text: string, selected = false) {
  return L.divIcon({
    className: 'explore-pin' + (selected ? ' explore-pin--selected' : ''),
    iconSize: [32, 32], html: text,
  })
}

// Paths are static. Only the numeric cluster count goes into Leaflet HTML.
const symbols = {
  park: 'M12 3 5 12h3l-5 6h18l-5-6h3zM12 18v4',
  playground: 'M4 20 9 4h6l5 16M6 4h12M12 4v10M9 14h6',
  cinema: 'M3 9h18v11H3zM3 9V5l17-2 1 4zM8 5l3 3m3-4 3 3',
  golf: 'M8 20V3l11 4-11 4M4 20h8M17 18h1',
  mall: 'M5 8h14l2 13H3zM9 10V6a3 3 0 0 1 6 0v4',
}
const pins = Object.fromEntries(Object.entries(symbols).map(([kind, d]) => [kind,
  icon(`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${d}"/></svg>`),
]))

function PlacePins({ e }: { e: Explorer }) {
  const [, refresh] = useReducer(v => v + 1, 0)
  const map = useMapEvents({ moveend: refresh, resize: refresh })
  const zoom = map.getZoom()
  const groups = useMemo(() => {
    const cells = new Map<string, { anchor: L.Point; items: Place[] }>()
    // Check adjacent cells as two pins can straddle a cell boundary.
    for (const p of e.places) {
      const px = map.project(p.point, zoom)
      const x = Math.floor(px.x / 34)
      const y = Math.floor(px.y / 34)
      let grouped = false
      for (let dx = -1; dx <= 1 && !grouped; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const cell = cells.get((x + dx) + ':' + (y + dy))
          if (!cell || Math.abs(cell.anchor.x - px.x) >= 34 || Math.abs(cell.anchor.y - px.y) >= 34) continue
          cell.items.push(p)
          grouped = true
          break
        }
      }
      if (!grouped) cells.set(x + ':' + y, { anchor: px, items: [p] })
    }
    return [...cells.values()].map(({ items }) => ({ items, center: items[0].point }))
  }, [map, zoom, e.places])
  const bounds = map.getBounds().pad(0.1)
  if (e.place) return <Marker position={e.place.point} icon={pins[e.place.kind]} title={e.place.name} />
  return <>{groups.map(({ items, center }) => {
    if (!bounds.contains(center)) return null
    const p = items[0]
    const many = items.length > 1
    return <Marker key={p.id} position={center} title={many ? items.length + ' places' : p.name}
      icon={many ? icon(String(items.length)) : pins[p.kind]}
      eventHandlers={{ click: () => {
        if (!many) e.choose(p.id)
        else if (zoom < map.getMaxZoom()) map.setView(center, Math.min(zoom + 2, map.getMaxZoom()))
        else e.choose(p.id)
      } }} />
  })}</>
}

function arrow(line: Coords[], fraction: number, map: L.Map) {
  const i = Math.floor((line.length - 1) * fraction)
  const delta = map.project(line[i + 1]).subtract(map.project(line[i]))
  const angle = Math.atan2(delta.y, delta.x)
  return <Marker key={i} position={line[i]} interactive={false} keyboard={false} icon={L.divIcon({
    className: 'walk-arrow', iconSize: [20, 20],
    html: `<span style="transform:rotate(${angle}rad)">➤</span>`,
  })} />
}

export function ExploreLayer({ e }: { e: Explorer }) {
  const map = useMap()
  const line = e.route?.line
  const starts = useMemo(() => {
    const groups = new Map<string, { point: Coords; ids: string[] }>()
    for (const w of e.routes) {
      const point = e.data!.walks[w.id].line[0]
      const key = String(point)
      const group = groups.get(key)
      if (group) group.ids.push(w.id)
      else groups.set(key, { point, ids: [w.id] })
    }
    return [...groups.values()]
  }, [e.data, e.routes])
  const [size, resize] = useReducer(v => v + 1, 0)
  useMapEvents({ resize })
  useEffect(() => {
    const center = map.getCenter()
    const zoom = map.getZoom()
    return () => { map.setView(center, zoom, { animate: false }) }
  }, [map])
  useEffect(() => {
    if (!e.data) return
    map.stop()
    if (e.place) map.setView(e.place.point, 16, { animate: false })
    else {
      const points = e.mode === 'walks'
        ? line ?? starts.map(group => group.point)
        : e.places.map(p => p.point)
      if (points.length) map.fitBounds(points, { paddingTopLeft: [28, 72], paddingBottomRight: [28, 30], maxZoom: 16, animate: false })
    }
  }, [map, e.data, e.mode, e.place, e.places, line, starts, size])
  if (e.mode === 'places') return <>
    {e.near && <CircleMarker center={e.near} radius={7} pathOptions={{ fillOpacity: 1, color: '#b04d22' }} />}
    <PlacePins e={e} />
  </>
  if (!line) return <>{starts.map(({ point, ids }) =>
    <Marker key={String(point)} position={point} title={ids.length + ' walks from here'}
      icon={icon(String(ids.length))} eventHandlers={{ click: () => {
        if (ids.length === 1) e.selectWalk(ids[0])
        else e.setScope(e.data!.walks[ids[0]].areas[0])
      } }} />)}</>
  return <>
    <Polyline positions={line} interactive={false} pathOptions={{ color: 'white', weight: 9, opacity: 0.96 }} />
    <Polyline positions={line} interactive={false} pathOptions={{ color: '#086756', weight: 5, opacity: 1 }} />
    {[0.18, 0.48, 0.8].map(f => arrow(line, f, map))}
    <Marker position={line[0]} title="Start" icon={icon('A', true)} />
    {e.walkId === 'summit' && <Marker position={line.at(-1)!} title="Finish" icon={icon('B')} />}
  </>
}
