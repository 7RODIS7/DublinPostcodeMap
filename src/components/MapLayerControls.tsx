import { useState } from 'react'
import type { MapLabelMode, TransportLayerKey, TransportLayerVisibility } from '../types/districts'

const icons = {
  rail: 'M6 17 4 21m14-4 2 4M6 19h12M8 3h8q3 0 3 3v8q0 3-3 3H8q-3 0-3-3V6q0-3 3-3ZM5 10h14m-7-7v7m-4 4h1m6 0h1',
  luas: 'm9 2 3 3 3-3M7 6h10q2 0 2 2v8q0 2-2 2H7q-2 0-2-2V8q0-2 2-2ZM5 12h14M8 15h1m6 0h1M8 18l-2 3m10-3 2 3',
  bus: 'M5 18V7q0-3 3-3h8q3 0 3 3v11H5Zm0-6h14M5 8h14M7 18v2m10-2v2M8 15h1m6 0h1M3 9v3m18-3v3',
  metro: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7 16V8l5 6 5-6v8',
  green: 'M12 2 5 11h3l-5 6h18l-5-6h3L12 2Zm0 15v5',
  labels: 'M3 4h12l6 8-6 8H3V4Zm5 8h5',
}
const networks: [TransportLayerKey, string][] = [
  ['rail', 'Rail & DART'], ['luas', 'Luas'], ['bus', 'Main buses'], ['metro', 'MetroLink'],
]

function Toggle({ kind, label, active, onClick, testId }: {
  kind: keyof typeof icons
  label: string
  active: boolean
  onClick: () => void
  testId: string
}) {
  return (
    <button className="layer-switch" type="button" role="switch" aria-checked={active}
      data-testid={testId} data-layer={kind} data-active={active} onClick={onClick}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={icons[kind]} />
      </svg>
      <span>{label}{kind === 'metro' && <small> Planned</small>}</span>
      <span className="layer-switch__line" aria-hidden="true" />
      <span className="switch-button__track" />
    </button>
  )
}

export function MapLayerControls(props: {
  labelMode: MapLabelMode
  onLabelModeChange: (mode: MapLabelMode) => void
  showDistrictLabels: boolean
  onShowDistrictLabelsChange: (enabled: boolean) => void
  showGreenPlaces: boolean
  onShowGreenPlacesChange: (enabled: boolean) => void
  transportAvailable: boolean
  transportVisibility: TransportLayerVisibility
  onTransportToggle: (key: TransportLayerKey) => void
}) {
  const [help, setHelp] = useState(false)
  return (
    <div className="layer-controls">
      <Toggle kind="labels" label="Area labels" testId="district-labels-toggle"
        active={props.showDistrictLabels} onClick={() => props.onShowDistrictLabelsChange(!props.showDistrictLabels)} />
      {props.showDistrictLabels && (
        <div className="segmented-control" role="group" aria-label="Map label detail">
          {(['compact', 'extended'] as const).map(mode => (
            <button type="button" key={mode} className="segmented-control__option"
              data-testid={`district-label-mode-${mode}`} data-active={props.labelMode === mode}
              aria-pressed={props.labelMode === mode} onClick={() => props.onLabelModeChange(mode)}>
              {mode === 'compact' ? 'Code only' : 'Extended'}
            </button>
          ))}
        </div>
      )}
      <Toggle kind="green" label="Green places" testId="green-places-toggle"
        active={props.showGreenPlaces} onClick={() => props.onShowGreenPlacesChange(!props.showGreenPlaces)} />
      <div className="layer-heading">
        <strong>Transport</strong>
        <button type="button" aria-label="About map layers" aria-expanded={help}
          aria-controls="layer-help" onClick={() => setHelp(!help)}>?</button>
      </div>
      <div id="layer-help" hidden={!help}>
        Extended shows the code, grade and average. Zoom in for six scores per area and more park markers.
        Rail, Luas and selected bus corridors use NTA schedules. Bus lines show typical routes in each direction.
        The purple dashed line shows the planned MetroLink alignment.
      </div>
      {props.transportAvailable ? networks.map(([key, label]) => (
        <Toggle key={key} kind={key} label={label} testId={`transport-toggle-${key}`}
          active={props.transportVisibility[key]} onClick={() => props.onTransportToggle(key)} />
      )) : <small>Transport data unavailable or loading.</small>}
    </div>
  )
}
