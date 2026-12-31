import { useState } from 'react'
import facts from '../data/areaFacts.json'

const money = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const groups = ['Burglary & related', 'Theft & related', 'Robbery, extortion & hijacking', 'Public order & social code']
const endMonth = facts.priceMonth.split(' ').reverse().join(' ')
const feedDate = facts.railFeed.replace(/^(....)(..)(..)$/, '$1-$2-$3')

export function AreaFacts({ id }: { id: string }) {
  const area = facts.byId[id as keyof typeof facts.byId]
  const [code, setCode] = useState<string>(area?.stations[0] ?? '')
  if (!area) return null

  const local = new Set<string>(area.stations)
  const station = facts.stationData.find(s => s.code === code)
  const options = (inside: boolean) => facts.stationData.filter(s => local.has(s.code) === inside)
    .map(s => <option key={s.code} value={s.code}>{s.name}</option>)

  return (
    <div className="area-facts" data-testid="area-facts">
      <details>
        <summary>{area.code} · Median sale <strong>{money.format(area.median)}</strong></summary>
        <p>Household purchases filed in the 12 months to {endMonth}. Latest figures are provisional.{' '}
          <a href="https://data.cso.ie/table/HPM08" target="_blank" rel="noreferrer">CSO HPM08</a>
        </p>
      </details>
      <details>
        <summary>Parks &amp; transport</summary>
        {area.parks.length > 0 && <p><b>Parks</b> · {area.parks.join(', ')}</p>}
        {area.rail.length > 0 && <p><b>Rail</b> · {area.rail.join(', ')}</p>}
        {area.luas.length > 0 && <p><b>Luas</b> · {area.luas.join(', ')}</p>}
        {!area.parks.length && <p>No parks listed in this sample.</p>}
        {!area.rail.length && !area.luas.length && <p>No rail or Luas stops mapped inside this outline.</p>}
        <p>Selected parks and stops by map location. Check entrances and walking routes separately.</p>
        <p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · {facts.parksDate}<br />
          <a href="https://data.gov.ie/dataset/nta-gtfs" target="_blank" rel="noreferrer">NTA schedules</a> · {feedDate}
        </p>
      </details>
      <details>
        <summary>Recorded crime by Garda station</summary>
        <p>Counts cover Garda sub-districts. Postal boundaries differ. These figures do not measure personal risk or determine the safety score.</p>
        {!local.size && <p>No matching station inside {area.code}. Choose another station for comparison.</p>}
        <select aria-label="Garda station" value={code} onChange={event => setCode(event.target.value)}>
          {!local.size && <option value="">Choose a station</option>}
          {local.size > 0 && <optgroup label={'Stations in ' + area.code}>{options(true)}</optgroup>}
          <optgroup label="Other Dublin stations">{options(false)}</optgroup>
        </select>
        {station && (
          <table aria-label={'Recorded offences for ' + station.name}>
            <thead><tr><th>Offence group</th><th>{facts.crimeYear - 1}</th><th>{facts.crimeYear}</th></tr></thead>
            <tbody>{station.counts.map(([prev, current], i) => (
              <tr key={groups[i]}><th scope="row">{groups[i]}</th>
                <td>{prev.toLocaleString('en-IE')}</td><td>{current.toLocaleString('en-IE')}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <p><a href="https://data.cso.ie/table/CJA11" target="_blank" rel="noreferrer">CSO CJA11</a> ·{' '}
          <a href="https://data.gov.ie/dataset/garda-station-dcc" target="_blank" rel="noreferrer">Dublin City Council station locations</a>
        </p>
      </details>
    </div>
  )
}
