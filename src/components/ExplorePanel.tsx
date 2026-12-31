import { useEffect, useRef, useState } from 'react'
import { districtMeta } from '../data/districtMeta'
import { districtMetaById } from '../lib/districtUtils'
import { categories, distance, walks, type Category, type Coords, type Explorer } from '../lib/explore'

function directions(point: Coords) {
  return 'https://www.google.com/maps/dir/?api=1&destination=' + point.join(',')
}

function Save({ e, id }: { e: Explorer; id: string }) {
  const saved = e.saved.includes(id)
  return <button aria-pressed={saved} onClick={() => e.toggleSaved(id)}>{saved ? '★ Saved' : '☆ Save'}</button>
}

function PlaceDetails({ e }: { e: Explorer }) {
  const p = e.place!
  const park = p.park && e.data?.places.find(item => item.id === p.park)
  const reviews = 'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent(p.name + ' ' + districtMetaById[p.area].name + ' Dublin Ireland')
  const details = [
    p.age || (p.min_age || p.max_age ? 'Ages ' + (p.min_age ?? '?') + '–' + (p.max_age ?? '?') : ''),
    p.surface?.replaceAll('_', ' '), p.fenced && 'Fenced ' + p.fenced,
    p.toilets && 'Toilets ' + p.toilets, p.wheelchair && 'Wheelchair ' + p.wheelchair,
    p.fee && 'Fee ' + p.fee, p.opening_hours,
  ].filter(Boolean)
  const playgrounds = p.kind === 'park' ? e.data?.places.filter(item => item.park === p.id) : []
  const nearby = walks.filter(w => e.data?.walks[w.id].line.some(point => distance(p.point, point) < 1))
  return <article className="explore-detail" data-testid="place-details">
    <strong>{p.name}</strong>
    <small>{districtMetaById[p.area].shortName} · {categories[p.kind]} · {p.access === 'yes' ? 'Public' : p.access === 'customers' ? 'Customers only' : p.access || 'Check access'}</small>
    {park && <button onClick={() => e.showPlace(park.id)}>In {park.name} →</button>}
    {playgrounds?.map((item, i) => <button key={item.id} onClick={() => e.showPlace(item.id)}>
      Playground {i + 1} · {Math.round(distance(item.point, p.point) * 1000)} m from pin →
    </button>)}
    {details.length > 0 && <p>{details.join(' · ')}</p>}
    <small>{p['addr:street'] || p.point.join(', ')} · Map pin, check entrance</small>
    <div className="explore-actions">
      <Save e={e} id={p.id} />
      <a href={directions(p.point)} target="_blank" rel="noreferrer">Directions ↗</a>
      {p.website && /^https?:\/\//i.test(p.website) && <a href={p.website} target="_blank" rel="noreferrer">Website ↗</a>}
    </div>
    <small>Source · {p.id.startsWith('dlr/') || p.id.startsWith('dcc/') ? p.council :
      <a target="_blank" rel="noreferrer" href={'https://www.openstreetmap.org/' + p.id}>OSM ↗</a>}
      {p.council && !p.id.startsWith('d') && ' · ' + p.council}
    </small>
    <small>Not rated · <a target="_blank" rel="noreferrer" href={reviews}>Find reviews on Maps ↗</a></small>
    {nearby.map(w => <button key={w.id} onClick={() => { e.open('walks', ''); e.selectWalk(w.id) }}>
      Walk within 1 km · {w.name} →
    </button>)}
  </article>
}

function WalkDetails({ e }: { e: Explorer }) {
  const w = walks.find(item => item.id === e.walkId)!
  const path = e.route!
  const share = new URL(location.pathname, location.origin)
  share.searchParams.set('walk', w.id)
  const [copied, setCopied] = useState('')
  return <article className="explore-detail" data-testid="walk-details">
    <strong>{w.name}</strong>
    <small>{path.km} km · {w.id === 'summit' || w.id === 'yellow' ? '≈' : ''}{w.minutes} min · {w.grade} · Ascent {w.ascent}</small>
    <div className="explore-actions">
      <a href={directions(path.line[0])} target="_blank" rel="noreferrer">{w.start === w.finish ? 'Start & finish' : 'A'} · {w.start} ↗</a>
      {w.start !== w.finish && <a href={directions(path.line.at(-1)!)} target="_blank" rel="noreferrer">B · {w.finish} ↗</a>}
    </div>
    <p>{w.via} {w.notes}</p>
    <p>{w.stops}</p>
    <div className="explore-actions">
      {w.amenities.map(([label, lat, lng]) =>
        <a key={label} href={directions([lat, lng])} target="_blank" rel="noreferrer">{label} ↗</a>)}
    </div>
    <small>{w.grade === 'Moderate' ? 'Steps on route. Unsuitable for strollers.' : 'Stroller access unverified.'} Check closures before travel.</small>
    <div className="explore-actions">
      <a href={w.source} target="_blank" rel="noreferrer">Guide ↗</a>
      <a href="https://www.journeyplanner.transportforireland.ie/journey-planner" target="_blank" rel="noreferrer">TFI planner ↗</a>
      <Save e={e} id={w.id} />
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(share.href); setCopied('Copied') }
        catch { setCopied('manual') }
      }}>{copied === 'Copied' ? copied : 'Copy link'}</button>
    </div>
    {copied === 'manual' && <input readOnly aria-label="Walk link" onFocus={ev => ev.target.select()} value={share.href} />}
  </article>
}

export function ExplorePanel({ e }: { e: Explorer }) {
  const [limit, setLimit] = useState(40)
  const list = useRef<HTMLDivElement>(null)
  const places = e.mode === 'places'
  const selected = places ? e.place : e.route
  const [copy, setCopy] = useState('')
  const share = new URL(location.pathname, location.origin)
  share.searchParams.set('explore', 'places')
  if (e.scope && !e.near) share.searchParams.set('area', e.scope)
  e.kinds.forEach(k => share.searchParams.append('category', k))
  const count = places ? e.places.length : e.routes.length
  useEffect(() => {
    list.current?.scrollTo(0, 0)
    setLimit(40)
    setCopy('')
  }, [e.places, e.place, e.route, e.scope, e.mode, e.minutes, e.grade, e.savedOnly])

  return <aside className="sidebar explore" data-testid="explore-panel" aria-label="Explore Dublin">
    <div className="explore-header">
      <button onClick={e.close}>‹ Areas</button>
      <button aria-pressed={places} onClick={() => e.open('places', e.scope)}>Places</button>
      <button aria-pressed={!places} onClick={() => e.open('walks', e.scope)}>Walks</button>
    </div>
    <div className="explore-body" ref={list}>
      {e.failed ? <button onClick={e.retry}>Couldn’t load data · Retry</button> : !e.data ? <p>Loading…</p> : <>
        {selected ? <>
          <button onClick={() => places ? e.choose('') : e.selectWalk('')}>‹ Back to {count} results</button>
          {places ? <PlaceDetails e={e} /> : <WalkDetails key={e.walkId} e={e} />}
        </> : <>
          <div className="explore-actions">
            <select aria-label="Search area" value={e.scope} onChange={ev => e.setScope(ev.target.value)}>
              <option value="">All Dublin</option>
              {e.origin && <option value="near">Within 3 km of point</option>}
              {districtMeta.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <button aria-pressed={e.savedOnly} onClick={() => e.setSavedOnly(!e.savedOnly)}>★ Saved</button>
          </div>
          {places ? <>
            <input type="search" aria-label="Find a place" placeholder="Park, street or venue…" value={e.query}
              onChange={ev => e.setQuery(ev.target.value)} />
            <div className="explore-actions">
              {(Object.keys(categories) as Category[]).map(k => <button key={k} aria-pressed={e.kinds.includes(k)}
                onClick={() => e.setKinds(e.kinds.includes(k) ? e.kinds.filter(t => t !== k) : [...e.kinds, k])}>
                {categories[k]}
              </button>)}
            </div>
          </> : <div className="explore-actions">
            <select aria-label="Walking time" value={e.minutes} onChange={ev => e.setMinutes(+ev.target.value)}>
              <option value="0">Any duration</option><option value="45">Up to 45 min</option><option value="90">Up to 90 min</option>
            </select>
            <select aria-label="Walk type" value={e.grade} onChange={ev => e.setGrade(ev.target.value)}>
              <option value="">Any grade</option><option>Park</option><option>Moderate</option>
            </select>
          </div>}
          <div className="explore-count">
            <strong aria-live="polite">{count} {places ? 'places' : 'walks'}</strong>
            {places && !e.near && !e.savedOnly && !e.query && <button onClick={async () => {
              try { await navigator.clipboard.writeText(share.href); setCopy('Copied') }
              catch { setCopy('manual') }
            }}>{copy === 'Copied' ? copy : 'Copy link'}</button>}
            <button onClick={() => e.open(e.mode!, '')}>Clear filters</button>
          </div>
          {copy === 'manual' && <input readOnly aria-label="Places link" onFocus={ev => ev.target.select()} value={share.href} />}
          {!count && <p>No matches here. Try All Dublin or clear filters.</p>}
          {places ? <>
            {e.places.slice(0, limit).map(p => <button className="explore-result" key={p.id} onClick={() => e.choose(p.id)}>
              <b>{p.name}</b>
              {p.locationHint && <small>{p.locationHint}</small>}
              <small>{districtMetaById[p.area].shortName} · {categories[p.kind]}
                {p.access === 'customers' && ' · Customers only'}
                {e.near ? ' · ' + distance(e.near, p.point).toFixed(1) + ' km' : ''}
                {e.saved.includes(p.id) ? ' ★' : ''}</small>
            </button>)}
            {limit < count && <button onClick={() => setLimit(limit + 40)}>Show more · {count - limit} left</button>}
          </> : e.routes.map(w => <button className="explore-result" key={w.id} onClick={() => e.selectWalk(w.id)}>
            <b>{w.name}</b>
            <small>{w.start === w.finish ? 'Loop' : 'A → B'} · {e.data!.walks[w.id].km} km · {w.minutes} min · {w.grade}</small>
          </button>)}
        </>}
        <small>Snapshot {e.data.date} · Partial coverage · © OpenStreetMap contributors{places ? ' · DCC · DLR' : ' · Check local signs'}</small>
      </>}
    </div>
  </aside>
}
