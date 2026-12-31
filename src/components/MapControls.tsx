import { useEffect, useState, type FormEvent } from 'react'
import { AreaFacts } from './AreaFacts'
import { MapLayerControls } from './MapLayerControls'
import { DistrictMetricPills } from './DistrictMetricPills'
import { UserPointIcon } from './UserPointIcon'
import { formatCoordinates, parseCoordinateInput } from '../lib/coordinateSearch'
import {
  getOverallGrade,
  ratingMetricDescriptions,
  ratingMetricLabels,
  ratingMetricOrder,
} from '../lib/districtRatings'
import { lifestyleTagDescriptions, lifestyleTagLabels } from '../data/districtTags'
import type { DistrictDaftRentLink } from '../lib/daft'
import { createCoordinateGoogleMapsUrl } from '../lib/googleMaps'
import { getUserPointIconDefinition } from '../lib/userPoints'
import type {
  DistrictWithSubareas,
  DaftShortlistItem,
  MapLabelMode,
  TransportLayerKey,
  TransportLayerVisibility,
  UserSavedPoint,
} from '../types/districts'

type MapControlsProps = {
  focusNonce?: number
  districtCount: number
  isSidebarOpen: boolean
  labelMode: MapLabelMode
  opacity: number
  onCoordinateFocus: (payload: {
    coordinates: [number, number]
    zoom?: number
  }) => void
  onLabelModeChange: (mode: MapLabelMode) => void
  onOpacityChange: (opacity: number) => void
  onResetView: () => void
  onSavedPointDelete: (pointId: string) => void
  onShowGreenPlacesChange: (enabled: boolean) => void
  onShowDistrictLabelsChange: (enabled: boolean) => void
  onTransportToggle: (layerKey: TransportLayerKey) => void
  onToggleSidebar: () => void
  selectedDistrict: DistrictWithSubareas | null
  selectedDistrictDaftRentLink: DistrictDaftRentLink | null
  selectedDistrictGoogleMapsUrl: string | null
  selectedDaftItem: DaftShortlistItem | null
  selectedSavedPoint: UserSavedPoint | null
  showGreenPlaces: boolean
  showDistrictLabels: boolean
  transportAvailable: boolean
  transportVisibility: TransportLayerVisibility
}

function ToolbarIcon({
  kind,
}: {
  kind: 'menu' | 'selection' | 'coordinates' | 'settings'
}) {
  if (kind === 'menu') {
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M2.5 4.2h11M2.5 8h11M2.5 11.8h11"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.4"
        />
      </svg>
    )
  }

  if (kind === 'selection') {
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M8 14c-2.4-2.8-3.8-5.1-3.8-7A3.8 3.8 0 0 1 8 3.2 3.8 3.8 0 0 1 11.8 7c0 1.9-1.4 4.2-3.8 7Z"
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.2"
        />
        <circle cx="8" cy="7" r="1.35" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    )
  }

  if (kind === 'coordinates') {
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M8 2.2v11.6M2.2 8h11.6"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.2"
        />
        <circle cx="8" cy="8" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="m8 1.9 1 .3.7 1.5 1.4.3 1.2-.4.9.9-.4 1.2.7 1.2 1 .7v1.1l-1 .7-.7 1.2.4 1.2-.9.9-1.2-.4-1.4.3-.7 1.5-1 .3-1-.3-.7-1.5-1.4-.3-1.2.4-.9-.9.4-1.2-.7-1.2-1-.7V7.7l1-.7.7-1.2-.4-1.2.9-.9 1.2.4 1.4-.3.7-1.5 1-.3Z"
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.15"
      />
      <circle cx="8" cy="8.3" r="1.85" fill="none" stroke="currentColor" strokeWidth="1.15" />
    </svg>
  )
}

export function MapControls({
  focusNonce,
  districtCount,
  isSidebarOpen,
  labelMode,
  opacity,
  onCoordinateFocus,
  onLabelModeChange,
  onOpacityChange,
  onResetView,
  onSavedPointDelete,
  onShowGreenPlacesChange,
  onShowDistrictLabelsChange,
  onTransportToggle,
  onToggleSidebar,
  selectedDistrict,
  selectedDistrictDaftRentLink,
  selectedDistrictGoogleMapsUrl,
  selectedDaftItem,
  selectedSavedPoint,
  showGreenPlaces,
  showDistrictLabels,
  transportAvailable,
  transportVisibility,
}: MapControlsProps) {
  const [openPanel, setOpenPanel] = useState<'selection' | 'settings' | 'coordinates' | null>(
    null,
  )
  const [expanded, setExpanded] = useState(false)
  const [isLegendOpen, setIsLegendOpen] = useState(false)
  const [coordinateQuery, setCoordinateQuery] = useState('')
  const [coordinateError, setCoordinateError] = useState<string | null>(null)
  const selectedSavedPointIcon = selectedSavedPoint
    ? getUserPointIconDefinition(selectedSavedPoint.icon)
    : null
  const selectedPointGoogleMapsUrl = selectedSavedPoint
    ? createCoordinateGoogleMapsUrl(selectedSavedPoint.coordinates, 17)
    : null
  const selectedDaftGoogleMapsUrl = selectedDaftItem
    ? createCoordinateGoogleMapsUrl(selectedDaftItem.coordinates, 17)
    : null
  const selectedDistrictTier = selectedDistrict ? getOverallGrade(selectedDistrict.ratings) : null

  useEffect(() => {
    if (!selectedDistrict && !selectedSavedPoint && !selectedDaftItem) {
      setOpenPanel((current) => current === 'selection' ? null : current)
      return
    }

    setExpanded(false)
    setIsLegendOpen(false)
    setOpenPanel('selection')
  }, [focusNonce, selectedDaftItem, selectedDistrict, selectedSavedPoint])

  function handleCoordinateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const parsed = parseCoordinateInput(coordinateQuery)
    if (!parsed) {
      setCoordinateError('Enter latitude and longitude or paste a Google Maps URL with coordinates.')
      return
    }

    setCoordinateError(null)
    setCoordinateQuery(formatCoordinates(parsed.coordinates, 5))
    onCoordinateFocus(parsed)
  }

  return (
    <div className="map-toolbar">
      <div className="map-toolbar__row">
        <div className="map-toolbar__cluster">
          {!isSidebarOpen ? (
            <button
              type="button"
              className="toolbar-button toolbar-button--glass"
              aria-label="Show sidebar"
              data-testid="sidebar-toggle-show"
              onClick={onToggleSidebar}
            >
              <span className="toolbar-button__icon">
                <ToolbarIcon kind="menu" />
              </span>
              <span className="toolbar-button__text">Show menu</span>
            </button>
          ) : null}
        </div>

        <div className="map-toolbar__cluster map-toolbar__cluster--end map-toolbar__cluster--popover">
          <div className="map-toolbar__actions">
            <button
              type="button"
              className="toolbar-button toolbar-button--dark"
              aria-label="Toggle selection panel"
              aria-expanded={openPanel === 'selection'}
              data-active={openPanel === 'selection'}
              data-testid="selection-toggle"
              onClick={() =>
                setOpenPanel((current) => (current === 'selection' ? null : 'selection'))
              }
            >
              <span className="toolbar-button__icon">
                <ToolbarIcon kind="selection" />
              </span>
              <span className="toolbar-button__text">Selection</span>
              {selectedDistrict ? (
                <span className="toolbar-button__badge">{selectedDistrict.shortName}</span>
              ) : null}
            </button>

            <button
              type="button"
              className="toolbar-button toolbar-button--dark"
              aria-label="Toggle coordinates panel"
              aria-expanded={openPanel === 'coordinates'}
              data-active={openPanel === 'coordinates'}
              data-testid="coordinates-toggle"
              onClick={() =>
                setOpenPanel((current) => (current === 'coordinates' ? null : 'coordinates'))
              }
            >
              <span className="toolbar-button__icon">
                <ToolbarIcon kind="coordinates" />
              </span>
              <span className="toolbar-button__text">Coordinates</span>
            </button>

            <button
              type="button"
              className="toolbar-button toolbar-button--dark"
              aria-label="Toggle settings panel"
              aria-expanded={openPanel === 'settings'}
              data-active={openPanel === 'settings'}
              data-testid="settings-toggle"
              onClick={() =>
                setOpenPanel((current) => (current === 'settings' ? null : 'settings'))
              }
            >
              <span className="toolbar-button__icon">
                <ToolbarIcon kind="settings" />
              </span>
              <span className="toolbar-button__text">Settings</span>
            </button>
          </div>

          {openPanel === 'selection' ? (
            <section key={focusNonce} data-expanded={expanded} className="selection-card map-popover" data-testid="selection-popover">
              <div className="selection-card__topline">
                <p className="map-toolbar__eyebrow">Selection</p>
                <button className="selection-card__expand" type="button" aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}>
                  {expanded ? 'Collapse' : 'Expand'}
                </button>
                <div className="selection-card__tools">
                  {selectedDaftItem ? (
                    <a
                      className="selection-card__icon-button"
                      data-testid="selection-daft-item-link"
                      data-tooltip="Open Daft listing"
                      aria-label={`Open ${selectedDaftItem.title} on Daft.ie`}
                      href={selectedDaftItem.daftUrl}
                      rel="noreferrer"
                      target="_blank"
                      title={`Open ${selectedDaftItem.title} on Daft.ie`}
                    >
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path
                          d="M2.7 7.2 8 3l5.3 4.2v5.4a1 1 0 0 1-1 1h-2.4V9.4H6.1v4.2H3.7a1 1 0 0 1-1-1V7.2Z"
                          fill="none"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="1.2"
                        />
                        <path
                          d="M6.1 13.6V9.4h3.8v4.2"
                          fill="none"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="1.2"
                        />
                      </svg>
                    </a>
                  ) : null}
                  {selectedDaftGoogleMapsUrl && selectedDaftItem ? (
                    <a
                      className="selection-card__icon-button"
                      data-testid="selection-daft-item-google-maps"
                      data-tooltip="Open Daft point in Google Maps"
                      aria-label={`Open ${selectedDaftItem.title} in Google Maps`}
                      href={selectedDaftGoogleMapsUrl}
                      rel="noreferrer"
                      target="_blank"
                      title={`Open ${selectedDaftItem.title} in Google Maps`}
                    >
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path
                          d="M8 14c-2.4-2.8-3.8-5.1-3.8-7A3.8 3.8 0 0 1 8 3.2 3.8 3.8 0 0 1 11.8 7c0 1.9-1.4 4.2-3.8 7Z"
                          fill="none"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="1.2"
                        />
                        <circle cx="8" cy="7" r="1.35" fill="none" stroke="currentColor" strokeWidth="1.2" />
                      </svg>
                    </a>
                  ) : null}
                  {selectedPointGoogleMapsUrl && selectedSavedPoint && !selectedDaftItem ? (
                    <a
                      className="selection-card__icon-button"
                      data-testid="selection-saved-point-google-maps"
                      data-tooltip="Open saved point in Google Maps"
                      aria-label={`Open ${selectedSavedPoint.name} in Google Maps`}
                      href={selectedPointGoogleMapsUrl}
                      rel="noreferrer"
                      target="_blank"
                      title={`Open ${selectedSavedPoint.name} in Google Maps`}
                    >
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path
                          d="M8 14c-2.4-2.8-3.8-5.1-3.8-7A3.8 3.8 0 0 1 8 3.2 3.8 3.8 0 0 1 11.8 7c0 1.9-1.4 4.2-3.8 7Z"
                          fill="none"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="1.2"
                        />
                        <circle cx="8" cy="7" r="1.35" fill="none" stroke="currentColor" strokeWidth="1.2" />
                      </svg>
                    </a>
                  ) : null}
                  {selectedDistrictDaftRentLink && selectedDistrict && !selectedDaftItem ? (
                    <a
                      className="selection-card__icon-button"
                      data-testid="selection-daft-rent"
                      data-tooltip="Open rent on Daft.ie"
                      aria-label={`Open rent listings for ${selectedDistrictDaftRentLink.targetName} on Daft.ie`}
                      href={selectedDistrictDaftRentLink.url}
                      rel="noreferrer"
                      target="_blank"
                      title={`Open rent listings for ${selectedDistrictDaftRentLink.targetName} on Daft.ie`}
                    >
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path
                          d="M2.7 7.2 8 3l5.3 4.2v5.4a1 1 0 0 1-1 1h-2.4V9.4H6.1v4.2H3.7a1 1 0 0 1-1-1V7.2Z"
                          fill="none"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="1.2"
                        />
                        <path
                          d="M6.1 13.6V9.4h3.8v4.2"
                          fill="none"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="1.2"
                        />
                      </svg>
                    </a>
                  ) : null}
                  {selectedDistrictGoogleMapsUrl && selectedDistrict && !selectedSavedPoint && !selectedDaftItem ? (
                    <a
                      className="selection-card__icon-button"
                      data-testid="selection-google-maps"
                      data-tooltip="Open in Google Maps"
                      aria-label="Open selected area in Google Maps"
                      href={selectedDistrictGoogleMapsUrl}
                      rel="noreferrer"
                      target="_blank"
                      title="Open in Google Maps"
                    >
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path
                          d="M8 14c-2.4-2.8-3.8-5.1-3.8-7A3.8 3.8 0 0 1 8 3.2 3.8 3.8 0 0 1 11.8 7c0 1.9-1.4 4.2-3.8 7Z"
                          fill="none"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="1.2"
                        />
                        <circle cx="8" cy="7" r="1.35" fill="none" stroke="currentColor" strokeWidth="1.2" />
                      </svg>
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="selection-card__icon-button"
                    data-tooltip="Show legend"
                    aria-expanded={isLegendOpen}
                    aria-label="Show score and area legend"
                    onClick={() => {
                      if (!isLegendOpen) setExpanded(true)
                      setIsLegendOpen(!isLegendOpen)
                    }}
                  >
                    ?
                  </button>
                </div>
              </div>

              {isLegendOpen ? (
                <div className="selection-card__legend" data-testid="selection-legend">
                  <div className="selection-card__legend-group">
                    <strong>Tiers</strong>
                    <span>A = fit score 3.7-5.0</span>
                    <span>B = fit score 3.2-3.6</span>
                    <span>C = fit score 2.6-3.1</span>
                    <span>D = fit score below 2.6</span>
                  </div>
                  <div className="selection-card__legend-group">
                    <strong>Zone labels</strong>
                    <span>D codes = classic Dublin postal districts</span>
                    <span>A/K codes = outer Dublin and suburban postcode zones</span>
                    <span>Boundary note = lines are a practical guide, especially for A/K areas</span>
                  </div>
                  <div className="selection-card__legend-group">
                    <strong>Metrics</strong>
                    {ratingMetricOrder.map((metricKey) => (
                      <span key={metricKey}>
                        {ratingMetricLabels[metricKey]} = {ratingMetricDescriptions[metricKey]}
                      </span>
                    ))}
                  </div>
                  <div className="selection-card__legend-group">
                    <strong>Lifestyle tags</strong>
                    {(
                      Object.keys(lifestyleTagLabels) as Array<keyof typeof lifestyleTagLabels>
                    ).map((tag) => (
                      <span key={tag}>
                        {lifestyleTagLabels[tag]} = {lifestyleTagDescriptions[tag]}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {selectedDaftItem ? (
                <div className="selection-card__saved-point" data-testid="selected-daft-item">
                  <span className="selection-card__saved-point-icon selection-card__saved-point-icon--daft">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path
                        d="M2.7 7.2 8 3l5.3 4.2v5.1a1 1 0 0 1-1 1H9.7V9.7H6.3v3.6H3.7a1 1 0 0 1-1-1V7.2Z"
                        fill="none"
                        stroke="currentColor"
                        strokeLinejoin="round"
                        strokeWidth="1.25"
                      />
                    </svg>
                  </span>

                  <div className="selection-card__saved-point-copy">
                    <span className="selection-card__saved-point-label">Daft shortlist</span>
                    <strong>{selectedDaftItem.title}</strong>
                    <small>
                      {selectedDaftItem.address || formatCoordinates(selectedDaftItem.coordinates, 5)}
                    </small>
                  </div>
                </div>
              ) : null}

              {selectedSavedPoint && selectedSavedPointIcon ? (
                <div className="selection-card__saved-point" data-testid="selected-saved-point">
                  <span
                    className="selection-card__saved-point-icon"
                    style={{
                      backgroundColor: selectedSavedPointIcon.background,
                      color: selectedSavedPointIcon.color,
                    }}
                  >
                    <UserPointIcon
                      className="selection-card__saved-point-glyph"
                      iconKey={selectedSavedPoint.icon}
                    />
                  </span>

                  <div className="selection-card__saved-point-copy">
                    <span className="selection-card__saved-point-label">Saved point</span>
                    <strong>{selectedSavedPoint.name}</strong>
                    <small>
                      {selectedDistrict
                        ? `${selectedDistrict.name} · ${formatCoordinates(selectedSavedPoint.coordinates, 5)}`
                        : formatCoordinates(selectedSavedPoint.coordinates, 5)}
                    </small>
                  </div>

                  <button
                    type="button"
                    className="selection-card__saved-point-delete"
                    aria-label={`Delete ${selectedSavedPoint.name}`}
                    data-testid="selected-saved-point-delete"
                    onClick={() => onSavedPointDelete(selectedSavedPoint.id)}
                  >
                    Remove
                  </button>
                </div>
              ) : null}

              {selectedDistrict ? (
                <>
                  <div className="selection-card__head selection-card__head--stacked">
                    <strong data-testid="selected-district-name">{selectedDistrict.name}</strong>

                    <div className="selection-card__tags">
                      <span className="selection-card__code">{selectedDistrict.shortName}</span>
                      <span
                        className="grade-pill"
                        data-grade={selectedDistrictTier?.toLowerCase()}
                      >
                        Tier {selectedDistrictTier}
                      </span>
                      {selectedDistrict.lifestyleTags.map((tag) => (
                        <span
                          key={`${selectedDistrict.id}-${tag}`}
                          className="lifestyle-pill lifestyle-pill--primary"
                        >
                          {lifestyleTagLabels[tag]}
                        </span>
                      ))}
                    </div>
                  </div>

                  <p className="selection-card__summary">{selectedDistrict.ratings.summary}</p>

                  {selectedDistrict.highlights.length > 0 ? (
                    <div className="selection-card__notes">
                      <span className="selection-card__notes-label">Local notes</span>
                      <div className="selection-card__highlights">
                        {selectedDistrict.highlights.map((highlight) => (
                          <span
                            key={`${selectedDistrict.id}-${highlight}`}
                            className="selection-note-pill"
                          >
                            {highlight}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <DistrictMetricPills compact ratings={selectedDistrict.ratings} />
                  <AreaFacts key={selectedDistrict.id} id={selectedDistrict.id} />
                </>
              ) : (
                <>
                  <strong data-testid="selected-district-name">No area selected</strong>
                  <p className="selection-card__summary">
                    Click any map area, label or place in the list to inspect it here.
                  </p>
                </>
              )}


            </section>
          ) : null}

          {openPanel === 'coordinates' ? (
            <section
              className="map-coordinate-search map-popover"
              data-testid="coordinate-search-popover"
            >
              <div className="map-coordinate-search__header">
                <div>
                  <p className="map-toolbar__eyebrow">Jump to point</p>
                  <h2>Coordinates</h2>
                </div>
                <button
                  type="button"
                  className="toolbar-button toolbar-button--soft"
                  onClick={() => {
                    setCoordinateError(null)
                    setCoordinateQuery('')
                  }}
                >
                  Clear
                </button>
              </div>

              <form className="map-coordinate-search__form" onSubmit={handleCoordinateSubmit}>
                <label className="map-coordinate-search__field" htmlFor="coordinate-search-input">
                  <span>Paste coordinates or a Google Maps URL</span>
                  <input
                    id="coordinate-search-input"
                    data-testid="coordinate-search-input"
                    placeholder="53.3498, -6.2603 or https://maps.google.com/..."
                    type="text"
                    value={coordinateQuery}
                    onChange={(event) => {
                      setCoordinateQuery(event.target.value)
                      if (coordinateError) {
                        setCoordinateError(null)
                      }
                    }}
                  />
                </label>

                <p className="map-coordinate-search__hint">
                  Works with plain coordinates and Google Maps links that contain the point.
                </p>

                {coordinateError ? (
                  <p
                    className="map-coordinate-search__error"
                    data-testid="coordinate-search-error"
                  >
                    {coordinateError}
                  </p>
                ) : null}

                <button
                  type="submit"
                  className="map-coordinate-search__submit"
                  data-testid="coordinate-search-submit"
                >
                  Find place
                </button>
              </form>
            </section>
          ) : null}

          {openPanel === 'settings' ? (
            <section className="map-settings map-popover" data-testid="map-settings">
              <div className="map-settings__header">
                <div>
                  <h2>Map settings</h2>
                  <p>{districtCount} areas match filters</p>
                </div>

                <button
                  type="button"
                  className="toolbar-button toolbar-button--soft"
                  onClick={() => {
                    onResetView()
                    setOpenPanel(null)
                  }}
                >
                  Reset view
                </button>
              </div>

              <div className="map-settings__controls">
                <label className="map-settings__slider">
                  <span>Overlay opacity</span>
                  <strong>{Math.round(opacity * 100)}%</strong>
                  <input
                    type="range"
                    min="0.08"
                    max="0.55"
                    step="0.01"
                    value={opacity}
                    onChange={(event) => onOpacityChange(Number(event.target.value))}
                  />
                </label>

                <MapLayerControls
                  labelMode={labelMode}
                  onLabelModeChange={onLabelModeChange}
                  showDistrictLabels={showDistrictLabels}
                  onShowDistrictLabelsChange={onShowDistrictLabelsChange}
                  showGreenPlaces={showGreenPlaces}
                  onShowGreenPlacesChange={onShowGreenPlacesChange}
                  transportAvailable={transportAvailable}
                  transportVisibility={transportVisibility}
                  onTransportToggle={onTransportToggle}
                />
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  )
}
