import { useEffect, useMemo, useState } from 'react'
import { districtMetaById } from './districtUtils'

export type Coords = [number, number]
export const categories = {
  playground: 'Playgrounds', park: 'Parks & gardens', golf: 'Golf', mall: 'Shopping centres', cinema: 'Cinemas',
}
export type Category = keyof typeof categories
export type Place = {
  id: string
  name: string
  area: string
  kind: Category
  point: Coords
  locationHint?: string
  park?: string
  age?: string
  council?: string
  website?: string
  opening_hours?: string
  fee?: string
  surface?: string
  fenced?: string
  wheelchair?: string
  toilets?: string
  min_age?: string
  max_age?: string
  access?: string
  'addr:street'?: string
}
export type Walk = { line: Coords[]; km: number; areas: string[] }
type Catalogue = { date: string; places: Place[]; walks: Record<string, Walk> }

const howth = {
  start: 'Howth DART station', finish: 'Howth DART station', grade: 'Moderate', minutes: 120,
  ascent: '130 m', notes: 'Steps, gravel and rough cliff paths. Check weather, diversions and local notices before setting out.',
  amenities: [
    ['Parking', 53.388822, -6.073388], ['Toilets', 53.388952, -6.073102], ['Café', 53.387669, -6.066548],
  ] as const,
  stops: 'DART both ways. Parking near the station and cafés along the harbour.',
  source: 'https://www.fingal.ie/directory/amenities/open-space/howth-head-walks',
}

export const walks = [
  {
    id: 'yellow', name: 'Tymon Park · Yellow Slí', start: 'Tymon North park path', finish: 'Tymon North park path',
    grade: 'Park', minutes: 35, ascent: 'Unknown', via: 'Follow the yellow circuit through the park past the playground.',
    notes: 'Some asphalt paths. Other surfaces and steps unverified. Check gates and hours before visiting. Toilets mapped near the start, opening times unknown.',
    amenities: [['Toilets', 53.300089, -6.34169], ['Bus', 53.298265, -6.342954]] as const,
    stops: 'Tymon Park bus stops 2423 and 2428 are south of the circuit. Allow time to reach the path.',
    source: 'https://sdcc.ie/en/services/sport-and-recreation/parks/tymon-park.html',
  },
  {
    ...howth, id: 'summit', name: 'Howth station to Summit', finish: 'Howth Summit', minutes: 90,
    ascent: 'Unknown', via: 'Follow the blue route along the harbour and cliffs. Leave the loop at the Summit.',
    amenities: [...howth.amenities, ['Return bus', 53.372381, -6.05861]] as const,
    stops: 'Arrive by DART. Finish near Howth Summit bus stops 567 and 707. Check H3 towards the city.',
  },
  {
    ...howth, id: 'tramline', name: 'Howth · Tramline Loop',
    via: 'Blue arrows along the harbour and cliffs, then back on the old tramline.',
    source: 'https://www.sportireland.ie/outdoors/walking/trails/howth-tramline-loop',
  },
  {
    ...howth, id: 'cliff', name: 'Howth · Cliff Path Loop',
    via: 'Green arrows from the harbour up to the Summit. Return on the inland path above the cliffs.',
    source: 'https://www.sportireland.ie/outdoors/walking/trails/howth-cliff-path-loop',
  },
]

export function distance([lat, lng]: Coords, point: Coords) {
  return Math.hypot((lat - point[0]) * 111.3, (lng - point[1]) * 66.5)
}

export function useExplore(area: string | null, origin: Coords | undefined, onError: (failed: boolean) => void) {
  const [params] = useState(() => new URLSearchParams(location.search))
  const initial = params.get('walk')
  const sharedPlaces = params.get('explore') === 'places'
  const [mode, setMode] = useState<'places' | 'walks' | null>(() =>
    walks.some(w => w.id === initial) ? 'walks' : sharedPlaces ? 'places' : null)
  const [data, setData] = useState<Catalogue>()
  const [failed, setFailed] = useState(false)
  const [kinds, setKinds] = useState<Category[]>(() => sharedPlaces
    ? (Object.keys(categories) as Category[]).filter(k => params.getAll('category').includes(k)) : [])
  const [scope, setScope] = useState(() => {
    const id = params.get('area') ?? ''
    return sharedPlaces && Object.hasOwn(districtMetaById, id) ? id : ''
  })
  const [query, setQuery] = useState('')
  const [chosen, choose] = useState('')
  const [walkId, selectWalk] = useState(initial ?? '')
  const [savedOnly, setSavedOnly] = useState(false)
  const [minutes, setMinutes] = useState(0)
  const [grade, setGrade] = useState('')
  const [saved, setSaved] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('dublin-map:explore-saved') ?? '[]')
      return Array.isArray(raw) ? raw.filter(id => typeof id === 'string') : []
    } catch { return [] }
  })
  const active = mode !== null
  useEffect(() => {
    if (!active || data || failed) return
    const controller = new AbortController()
    fetch(import.meta.env.BASE_URL + 'data/explore.json', { signal: controller.signal })
      .then(async r => {
        if (!r.ok) throw Error()
        const result = await r.json()
        if (!Array.isArray(result.places) || !walks.every(w => result.walks?.[w.id]?.line?.length)) throw Error()
        if (!controller.signal.aborted) setData(result)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [active, data, failed])

  function toggleSaved(id: string) {
    const next = saved.includes(id) ? saved.filter(key => key !== id) : [...saved, id]
    try {
      localStorage.setItem('dublin-map:explore-saved', JSON.stringify(next))
      setSaved(next)
    } catch { onError(true) }
  }
  function open(tab: 'walks' | 'places', target = area ?? '') {
    setMode(tab)
    setScope(target)
    choose('')
    selectWalk('')
    setQuery('')
    setSavedOnly(false)
    setKinds([])
    setMinutes(0)
    setGrade('')
  }

  const near = scope === 'near' ? origin : undefined
  const places = useMemo(() => {
    if (!data || mode !== 'places') return []
    const simplify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const term = simplify(query.trim())
    const result = data.places.filter(p =>
      (!savedOnly || saved.includes(p.id)) && (!kinds.length || kinds.includes(p.kind)) &&
      (near ? distance(near, p.point) <= 3 : !scope || scope === p.area) &&
      simplify([p.name, p['addr:street'], districtMetaById[p.area].name, districtMetaById[p.area].shortName].join(' ')).includes(term))
    if (near) result.sort((a, b) => distance(near, a.point) - distance(near, b.point))
    return result
  }, [data, mode, query, kinds, saved, savedOnly, scope, near])
  const routes = useMemo(() => !data ? [] : walks.filter(w => {
    const route = data.walks[w.id]
    return (!minutes || w.minutes <= minutes) && (!grade || w.grade === grade) &&
      (!savedOnly || saved.includes(w.id)) && (near ? route.line.some(pt => distance(near, pt) <= 3) : !scope || route.areas.includes(scope))
  }), [minutes, grade, savedOnly, saved, near, scope, data])
  const route = mode === 'walks' && routes.some(w => w.id === walkId) ? data?.walks[walkId] : undefined
  const place = places.find(p => p.id === chosen)
  function showPlace(id: string) {
    open('places', '')
    choose(id)
  }
  return {
    active, mode, data, failed, retry: () => setFailed(false), open, close() {
      if (initial || sharedPlaces) {
        const url = new URL(location.href)
        for (const key of ['walk', 'explore', 'area', 'category']) url.searchParams.delete(key)
        history.replaceState(history.state, '', url)
      }
      setMode(null)
    },
    places, place, choose, showPlace, routes, route, walkId, selectWalk, savedOnly, setSavedOnly, saved, toggleSaved,
    scope, setScope, query, setQuery, kinds, setKinds, minutes, setMinutes, grade, setGrade, origin, near,
  }
}
export type Explorer = ReturnType<typeof useExplore>
