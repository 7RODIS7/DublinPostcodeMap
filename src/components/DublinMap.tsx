import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Layer, Path, PathOptions } from 'leaflet'
import L from 'leaflet'
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Marker,
  Pane,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { ExploreLayer } from './ExploreLayer'
import type { Explorer } from '../lib/explore'
import { overviewLabelAnchors } from '../data/labelAnchors'
import { districtMetaById } from '../lib/districtUtils'
import { formatCoordinates } from '../lib/coordinateSearch'
import { getDistrictColor } from '../lib/districtColors'
import { getFeatureFocusBounds, getFeatureLabelPlacement } from '../lib/geo'
import { createCoordinateGoogleMapsUrl } from '../lib/googleMaps'
import { createSharedMapViewUrl, parseSharedMapView } from '../lib/mapViewUrl'
import { clampRating, getOverallGrade, getOverallScore } from '../lib/districtRatings'
import { getUserPointIconDefinition } from '../lib/userPoints'
import type {
  FocusRequest,
  DaftShortlistItem,
  GreenPlace,
  MapLabelMode,
  DistrictMetricKey,
  PostalFeature,
  PostalFeatureCollection,
  TransportFeatureCollection,
  TransportLayerKey,
  TransportLayerVisibility,
  UserPointIconKey,
  UserSavedPoint,
} from '../types/districts'

const DUBLIN_CENTER: L.LatLngTuple = [53.3498, -6.2603]
const DUBLIN_ZOOM = 11
const CONTEXT_MENU_COPY_RESET_MS = 1400

type DublinMapProps = {
  explorer: Explorer
  data: PostalFeatureCollection | null
  daftShortlist: DaftShortlistItem[]
  focusRequest: FocusRequest | null
  greenPlaces: GreenPlace[]
  isLoading: boolean
  labelMode: MapLabelMode
  loadError: string | null
  overlayOpacity: number
  onSavedPointCreate: (payload: {
    coordinates: [number, number]
    icon: UserPointIconKey
    name: string
  }) => void
  onDaftItemSelect: (itemId: string) => void
  onGreenPlaceSelect: (place: GreenPlace) => void
  onSavedPointSelect: (pointId: string) => void
  selectedDistrictId: string | null
  selectedDaftItemId: string | null
  selectedSavedPointId: string | null
  savedPoints: UserSavedPoint[]
  showGreenPlaces: boolean
  showDistrictLabels: boolean
  transportData: TransportFeatureCollection | null
  transportVisibility: TransportLayerVisibility
  visibleDistrictIds: string[]
  onDistrictSelect: (districtId: string, anchor?: [number, number]) => void
}

type MapLabelVariant = 'compact' | 'micro' | 'extended'
const transportLayerOrder: TransportLayerKey[] = ['bus', 'rail', 'luas', 'metro']
const labelSizes: Record<MapLabelVariant, [number, number]> = {
  compact: [40, 24], micro: [82, 28], extended: [150, 46],
}
const CONTEXT_MENU_WIDTH = 228

function buildDistrictStyle(
  districtId: string,
  selectedDistrictId: string | null,
  overlayOpacity: number,
  visibleDistrictIds: Set<string>,
): PathOptions {
  const isSelected = districtId === selectedDistrictId
  const isVisible = visibleDistrictIds.has(districtId)
  const zoneType = districtMetaById[districtId]?.zoneType ?? 'legacy-district'
  const dashArray = isSelected ? undefined : zoneType === 'routing-key' ? '3 7' : '6 6'

  return {
    color: isSelected
      ? '#18242b'
      : isVisible
        ? 'rgba(255, 255, 255, 0.96)'
        : 'rgba(255, 255, 255, 0.38)',
    dashArray,
    fillColor: getDistrictColor(districtId),
    fillOpacity: isSelected
      ? Math.min(overlayOpacity + 0.12, 0.5)
      : isVisible
        ? overlayOpacity
        : Math.min(overlayOpacity, 0.06),
    opacity: isVisible ? 0.95 : 0.55,
    weight: isSelected ? 3.5 : isVisible ? 1.7 : 1.1,
  }
}

function buildHoverStyle(districtId: string, overlayOpacity: number): PathOptions {
  const zoneType = districtMetaById[districtId]?.zoneType ?? 'legacy-district'

  return {
    color: '#18242b',
    dashArray: zoneType === 'routing-key' ? '2 4' : undefined,
    fillColor: getDistrictColor(districtId),
    fillOpacity: Math.min(overlayOpacity + 0.18, 0.58),
    opacity: 1,
    weight: 4,
  }
}

function MapInstanceBridge({ onReady }: { onReady: (map: L.Map) => void }) {
  const map = useMap()

  useEffect(() => {
    onReady(map)
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false, debounceMoveend: true })
    })
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map, onReady])

  return null
}

function MapContextMenuBridge({
  onClose,
  onOpen,
}: {
  onClose: () => void
  onOpen: (payload: {
    coordinates: [number, number]
    containerPoint: { x: number; y: number }
  }) => void
}) {
  useMapEvents({
    click() {
      onClose()
    },
    movestart() {
      onClose()
    },
    zoomstart() {
      onClose()
    },
    contextmenu(event) {
      L.DomEvent.preventDefault(event.originalEvent)

      onOpen({
        coordinates: [event.latlng.lat, event.latlng.lng],
        containerPoint: {
          x: event.containerPoint.x,
          y: event.containerPoint.y,
        },
      })
    },
  })

  return null
}

function getMetricIcon(metricKey: DistrictMetricKey): string {
  if (metricKey === 'safety') {
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 13 3.4v3.9c0 3.2-2.1 5.8-5 7.2-2.9-1.4-5-4-5-7.2V3.4L8 1.5Z" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>'
  }

  if (metricKey === 'transit') {
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2.5" width="10" height="8.3" rx="2.1" fill="none" stroke="currentColor" stroke-width="1.35"/><path d="M5 12.5h6M5.2 14l1.1-1.5M10.8 14l-1.1-1.5M5.4 5.4h5.2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'
  }

  if (metricKey === 'parks') {
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.4c1.7 0 3 1.2 3.2 2.8 1.1.2 2 1.2 2 2.4 0 1.5-1.2 2.7-2.7 2.7H5.4A2.4 2.4 0 0 1 3 7.9c0-1.2.9-2.3 2.1-2.5.4-1.7 1.6-3 2.9-3Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M8 10.3v3.3M6.5 13.6h3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'
  }

  if (metricKey === 'schools') {
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m2.1 5.4 5.9-2.6 5.9 2.6L8 8 2.1 5.4Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M4.3 6.4v2.4c0 1.2 1.7 2.1 3.7 2.1s3.7-.9 3.7-2.1V6.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M13.2 5.7v3.1" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'
  }

  if (metricKey === 'amenities') {
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6.1c0-1 .8-1.8 1.8-1.8h6.4c1 0 1.8.8 1.8 1.8v5.4c0 .7-.6 1.3-1.3 1.3H4.3c-.7 0-1.3-.6-1.3-1.3V6.1Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M5.2 4.3V3.4c0-.8.6-1.4 1.4-1.4h2.8c.8 0 1.4.6 1.4 1.4v.9M3 7.6h10" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  }

  return '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M8.2 4.6c-1.2 0-2 .7-2 1.6 0 .8.5 1.2 1.8 1.5 1.3.3 1.8.6 1.8 1.4 0 .8-.7 1.4-1.8 1.4-1 0-1.7-.3-2.2-.9M8 3.6v8.8" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/></svg>'
}

function getMetricsMarkup(districtId: string): string {
  const district = districtMetaById[districtId]

  if (!district) {
    return ''
  }

  const metricKeys: DistrictMetricKey[] = [
    'safety',
    'transit',
    'parks',
    'schools',
    'amenities',
    'value',
  ]

  return metricKeys
    .map((metricKey) => {
      const value = clampRating(district.ratings.metrics[metricKey])
      return `
        <span class="district-label__metric" data-metric="${metricKey}">
          <span class="district-label__metric-icon">${getMetricIcon(metricKey)}</span>
          <span class="district-label__metric-value">${value}</span>
        </span>
      `
    })
    .join('')
}

function createDistrictLabelIcon(
  districtId: string,
  isSelected: boolean,
  variant: MapLabelVariant,
): L.DivIcon {
  const district = districtMetaById[districtId]
  const shortName = district?.shortName ?? districtId
  const tier = district ? getOverallGrade(district.ratings) : 'C'
  const isMicro = variant === 'micro'
  const isExtended = variant === 'extended' && district
  const score = district ? getOverallScore(district.ratings).toFixed(1) : ''
  const [labelWidth, labelHeight] = labelSizes[variant]

  return L.divIcon({
    className: 'district-label-icon',
    html: `
      <button
        type="button"
        class="district-label${isSelected ? ' district-label--selected' : ''}${isExtended ? ' district-label--extended' : isMicro ? ' district-label--micro' : ' district-label--compact'}"
        data-testid="district-label-${districtId}"
        data-grade="${tier.toLowerCase()}"
        data-zone-type="${district?.zoneType ?? 'legacy-district'}"
        aria-label="${district?.name ?? shortName}"
      >
        <span class="district-label__summary">
          <span class="district-label__code">${shortName}</span>
          ${isExtended || isMicro ? `
            <span class="district-label__grade">${tier}</span>
            <span class="district-label__score">${score}</span>` : ''}
        </span>
        ${isExtended ? `<span class="district-label__metrics">${getMetricsMarkup(districtId)}</span>` : ''}
      </button>
    `,
    iconSize: [labelWidth, labelHeight],
    iconAnchor: [labelWidth / 2, labelHeight / 2],
  })
}

function createSavedPointMarkerIcon(
  point: UserSavedPoint,
  isSelected: boolean,
): L.DivIcon {
  const icon = getUserPointIconDefinition(point.icon)
  const labelWidth = isSelected ? Math.max(122, point.name.length * 7 + 64) : 40
  const iconSize: [number, number] = [labelWidth, 44]
  const iconAnchor: [number, number] = isSelected ? [22, 38] : [20, 38]

  return L.divIcon({
    className: 'saved-point-marker-icon',
    html: `
      <div
        class="saved-point-marker${isSelected ? ' saved-point-marker--selected' : ''}"
        style="--saved-point-color: ${icon.color}; --saved-point-background: ${icon.background};"
        aria-label="${escapeHtml(point.name)}"
      >
        <span class="saved-point-marker__pin">${icon.svg}</span>
        ${isSelected ? `<span class="saved-point-marker__label">${escapeHtml(point.name)}</span>` : ''}
      </div>
    `,
    iconSize,
    iconAnchor,
  })
}

function createDaftMarkerIcon(
  item: DaftShortlistItem,
  isSelected: boolean,
): L.DivIcon {
  const labelWidth = isSelected ? Math.max(138, item.title.length * 7 + 70) : 40
  const iconSize: [number, number] = [labelWidth, 44]
  const iconAnchor: [number, number] = isSelected ? [22, 38] : [20, 38]

  return L.divIcon({
    className: 'daft-marker-icon',
    html: `
      <div class="daft-marker${isSelected ? ' daft-marker--selected' : ''}" aria-label="${escapeHtml(item.title)}">
        <span class="daft-marker__pin">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2.7 7.2 8 3l5.3 4.2v5.1a1 1 0 0 1-1 1H9.7V9.7H6.3v3.6H3.7a1 1 0 0 1-1-1V7.2Z" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.25"/>
          </svg>
        </span>
        ${isSelected ? `<span class="daft-marker__label">${escapeHtml(item.title)}</span>` : ''}
      </div>
    `,
    iconSize,
    iconAnchor,
  })
}

function getGreenPlaceSymbol(kind: GreenPlace['kind']): string {
  if (kind === 'playground') {
    return '<path d="M4 11.5 7.7 4l4.3 7.5M5.4 9h5.2M3.2 12.2h9.6" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.2"/>'
  }

  if (kind === 'seafront') {
    return '<path d="M2.5 9.2c1.2-1 2.4-1 3.6 0s2.4 1 3.6 0 2.4-1 3.6 0M2.5 12c1.2-1 2.4-1 3.6 0s2.4 1 3.6 0 2.4-1 3.6 0" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.2"/><path d="M8 3.2v4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.2"/>'
  }

  if (kind === 'nature') {
    return '<path d="M8 2.5c2.7 1.1 4.1 2.8 4.1 5 0 2.6-1.8 4.8-4.1 6-2.3-1.2-4.1-3.4-4.1-6 0-2.2 1.4-3.9 4.1-5Z" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.15"/><path d="M8 6v7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.15"/>'
  }

  return '<path d="M8 2.4c1.7 0 3 1.2 3.2 2.8 1.1.2 2 1.2 2 2.4 0 1.5-1.2 2.7-2.7 2.7H5.4A2.4 2.4 0 0 1 3 7.9c0-1.2.9-2.3 2.1-2.5.4-1.7 1.6-3 2.9-3Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M8 10.3v3.3M6.5 13.6h3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>'
}

function createGreenPlaceMarkerIcon(
  place: GreenPlace,
  isSelected: boolean,
): L.DivIcon {
  const labelWidth = isSelected ? Math.max(132, place.name.length * 7 + 58) : 34
  const iconSize: [number, number] = [labelWidth, 38]
  const iconAnchor: [number, number] = isSelected ? [18, 33] : [17, 33]

  return L.divIcon({
    className: 'green-place-marker-icon',
    html: `
      <div class="green-place-marker${isSelected ? ' green-place-marker--selected' : ''}" data-kind="${place.kind}" aria-label="${escapeHtml(place.name)}">
        <span class="green-place-marker__pin">
          <svg viewBox="0 0 16 16" aria-hidden="true">${getGreenPlaceSymbol(place.kind)}</svg>
        </span>
        ${isSelected ? `<span class="green-place-marker__label">${escapeHtml(place.name)}</span>` : ''}
      </div>
    `,
    iconSize,
    iconAnchor,
  })
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function buildTransportStyle(feature?: GeoJSON.Feature): PathOptions {
  const network = feature?.properties?.network ?? 'bus'
  const color = feature?.properties?.color ?? '#4c6f84'

  if (network === 'rail') {
    return {
      color,
      weight: 4.2,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
      className: 'transport-line transport-line--rail',
    }
  }

  if (network === 'luas') {
    return {
      color,
      weight: 3.8,
      opacity: 0.92,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
      className: 'transport-line transport-line--luas',
    }
  }

  if (network === 'metro') {
    return {
      color: '#7c4ad8',
      weight: 4,
      opacity: 0.88,
      dashArray: '14 8 3 8',
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
      className: 'transport-line transport-line--metro',
    }
  }

  return {
    color,
    weight: 2.3,
    opacity: 1,
    dashArray: '10 8',
    lineCap: 'round',
    lineJoin: 'round',
    interactive: false,
    className: 'transport-line transport-line--bus',
  }
}

export function DublinMap({
  explorer,
  data,
  daftShortlist,
  focusRequest,
  greenPlaces,
  isLoading,
  labelMode,
  loadError,
  overlayOpacity,
  onDaftItemSelect,
  onGreenPlaceSelect,
  onSavedPointCreate,
  onSavedPointSelect,
  selectedDistrictId,
  selectedDaftItemId,
  selectedSavedPointId,
  savedPoints,
  showGreenPlaces,
  showDistrictLabels,
  transportData,
  transportVisibility,
  visibleDistrictIds,
  onDistrictSelect,
}: DublinMapProps) {
  const [map, setMap] = useState<L.Map | null>(null)
  const [contextMenu, setContextMenu] = useState<{
    coordinates: [number, number]
    googleMapsUrl: string
    left: number
    top: number
  } | null>(null)
  const [contextMenuDraftName, setContextMenuDraftName] = useState('')
  const [contextMenuDraftIcon, setContextMenuDraftIcon] = useState<UserPointIconKey>('home')
  const [isSavePointFormOpen, setIsSavePointFormOpen] = useState(false)
  const [isContextIconPickerOpen, setIsContextIconPickerOpen] = useState(false)
  const [savePointError, setSavePointError] = useState<string | null>(null)
  const [contextMenuCopyState, setContextMenuCopyState] = useState<
    'idle' | 'coordinates' | 'view-link' | 'error'
  >('idle')
  const layerByDistrictId = useRef(new Map<string, Path>())
  const featureByDistrictId = useRef(new Map<string, PostalFeature>())
  const contextMenuRef = useRef<HTMLDivElement | null>(null)
  const hasAppliedSharedView = useRef(false)
  const interactionState = useRef({
    overlayOpacity,
    selectedDistrictId,
    visibleDistrictIds: new Set(visibleDistrictIds),
  })

  const visibleDistrictIdSet = useMemo(() => new Set(visibleDistrictIds), [visibleDistrictIds])

  interactionState.current = {
    overlayOpacity,
    selectedDistrictId,
    visibleDistrictIds: visibleDistrictIdSet,
  }

  function bringSelectedLayerToFront() {
    const activeDistrictId = interactionState.current.selectedDistrictId
    if (!activeDistrictId) {
      return
    }

    const activeLayer = layerByDistrictId.current.get(activeDistrictId)
    activeLayer?.bringToFront()
  }

  useEffect(() => {
    if (contextMenuCopyState === 'idle') {
      return
    }

    const timerId = window.setTimeout(() => {
      setContextMenuCopyState('idle')
    }, CONTEXT_MENU_COPY_RESET_MS)

    return () => {
      window.clearTimeout(timerId)
    }
  }, [contextMenuCopyState])

  useLayoutEffect(() => {
    if (!contextMenu || !map || !contextMenuRef.current) {
      return
    }

    const mapSize = map.getSize()
    const menuWidth = contextMenuRef.current.offsetWidth || CONTEXT_MENU_WIDTH
    const menuHeight = contextMenuRef.current.offsetHeight
    const maxLeft = Math.max(12, mapSize.x - menuWidth - 12)
    const maxTop = Math.max(12, mapSize.y - menuHeight - 12)

    setContextMenu((current) => {
      if (!current) {
        return current
      }

      const nextLeft = Math.max(12, Math.min(current.left, maxLeft))
      const nextTop = Math.max(12, Math.min(current.top, maxTop))

      if (nextLeft === current.left && nextTop === current.top) {
        return current
      }

      return {
        ...current,
        left: nextLeft,
        top: nextTop,
      }
    })
  }, [contextMenu, isSavePointFormOpen, isContextIconPickerOpen, map, savePointError])

  useEffect(() => {
    if (!map || hasAppliedSharedView.current) {
      return
    }

    hasAppliedSharedView.current = true

    const sharedView = parseSharedMapView(window.location.href)
    if (!sharedView) {
      return
    }

    map.setView(sharedView.center, sharedView.zoom, {
      animate: false,
    })
  }, [map])

  useEffect(() => {
    bringSelectedLayerToFront()
  }, [selectedDistrictId, data])

  const districtData = focusRequest?.kind === 'district' ? data : null
  useEffect(() => {
    if (!map || !focusRequest) {
      return
    }

    setContextMenu(null)
    setIsSavePointFormOpen(false)
    setIsContextIconPickerOpen(false)
    setSavePointError(null)
    setContextMenuCopyState('idle')

    if (focusRequest.kind === 'reset') {
      map.flyTo(DUBLIN_CENTER, DUBLIN_ZOOM, {
        animate: true,
        duration: 0.85,
      })
      return
    }

    if (focusRequest.kind === 'district') {
      const feature =
        featureByDistrictId.current.get(focusRequest.districtId) ??
        districtData?.features.find((item) => item.properties.id === focusRequest.districtId)

      if (feature) {
        map.flyToBounds(getFeatureFocusBounds(feature, focusRequest.anchor), {
          animate: true,
          duration: 0.8,
          maxZoom: 14,
          padding: [34, 34],
        })
      }
      return
    }

    map.flyTo(focusRequest.coordinates, focusRequest.zoom ?? 14, {
      animate: true,
      duration: 0.8,
    })
  }, [map, focusRequest, districtData])

  function handleEachFeature(feature: PostalFeature, layer: Layer) {
    const districtId = feature.properties.id
    const districtName = feature.properties.name

    if (!districtId || !(layer instanceof L.Path)) {
      return
    }

    layerByDistrictId.current.set(districtId, layer)
    featureByDistrictId.current.set(districtId, feature)

    layer.bindTooltip(districtName, {
      className: 'district-tooltip',
      direction: 'top',
      sticky: true,
    })

    layer.on({
      mouseover: () => {
        layer.setStyle(
          buildHoverStyle(districtId, interactionState.current.overlayOpacity),
        )
        layer.bringToFront()
        if (districtId !== interactionState.current.selectedDistrictId) {
          bringSelectedLayerToFront()
        }
      },
      mouseout: () => {
        layer.setStyle(
          buildDistrictStyle(
            districtId,
            interactionState.current.selectedDistrictId,
            interactionState.current.overlayOpacity,
            interactionState.current.visibleDistrictIds,
          ),
        )
        bringSelectedLayerToFront()
      },
      click: ({ latlng }: L.LeafletMouseEvent) => {
        onDistrictSelect(districtId, [latlng.lat, latlng.lng])
      },
    })
  }

  function handleContextMenuOpen(payload: {
    coordinates: [number, number]
    containerPoint: { x: number; y: number }
  }) {
    const mapSize = map?.getSize()
    const maxLeft = mapSize ? Math.max(12, mapSize.x - CONTEXT_MENU_WIDTH - 12) : payload.containerPoint.x

    setContextMenu({
      coordinates: payload.coordinates,
      googleMapsUrl: createCoordinateGoogleMapsUrl(payload.coordinates, 17),
      left: Math.max(12, Math.min(payload.containerPoint.x, maxLeft)),
      top: Math.max(12, payload.containerPoint.y),
    })
    setContextMenuDraftName('')
    setContextMenuDraftIcon('home')
    setIsSavePointFormOpen(false)
    setIsContextIconPickerOpen(false)
    setSavePointError(null)
    setContextMenuCopyState('idle')
  }

  function handleContextMenuClose() {
    setContextMenu(null)
    setContextMenuDraftName('')
    setContextMenuDraftIcon('home')
    setIsSavePointFormOpen(false)
    setIsContextIconPickerOpen(false)
    setSavePointError(null)
  }

  function copyTextWithExecCommand(text: string): boolean {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', 'true')
    textarea.style.position = 'fixed'
    textarea.style.left = '-9999px'
    textarea.style.top = '0'
    document.body.appendChild(textarea)
    textarea.focus()
    textarea.select()

    try {
      return document.execCommand('copy')
    } finally {
      document.body.removeChild(textarea)
    }
  }

  async function copyTextToClipboard(
    text: string,
    successState: 'coordinates' | 'view-link',
  ) {

    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text)
        } catch {
          if (!copyTextWithExecCommand(text)) {
            throw new Error('Clipboard write failed')
          }
        }
      } else {
        if (!copyTextWithExecCommand(text)) {
          throw new Error('Clipboard fallback failed')
        }
      }

      setContextMenuCopyState(successState)
    } catch {
      setContextMenuCopyState('error')
    }
  }

  async function copyCoordinatesToClipboard(coordinates: [number, number]) {
    const text = formatCoordinates(coordinates, 6)
    await copyTextToClipboard(text, 'coordinates')
  }

  async function copyCurrentViewLink() {
    if (!map) {
      setContextMenuCopyState('error')
      return
    }

    const center = map.getCenter()
    const shareUrl = createSharedMapViewUrl(
      window.location.href,
      [center.lat, center.lng],
      map.getZoom(),
    )

    await copyTextToClipboard(shareUrl, 'view-link')
  }

  function handleSavePointSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!contextMenu) {
      return
    }

    const trimmedName = contextMenuDraftName.trim()
    if (!trimmedName) {
      setSavePointError('Add a short label before saving the point.')
      return
    }

    onSavedPointCreate({
      coordinates: contextMenu.coordinates,
      icon: contextMenuDraftIcon,
      name: trimmedName,
    })
    setIsContextIconPickerOpen(false)
    handleContextMenuClose()
  }

  const [zoom, setZoom] = useState(DUBLIN_ZOOM)
  useEffect(() => {
    if (!map) return
    const container = map.getContainer()
    const hide = () => container.classList.add('map-zooming')
    const update = () => {
      setZoom(map.getZoom())
      container.classList.remove('map-zooming')
    }
    update()
    map.on('zoomstart', hide).on('zoomend', update)
    return () => { map.off('zoomstart', hide).off('zoomend', update) }
  }, [map])

  const anchors = useMemo(() => (data?.features ?? []).map(feature => ({
    id: feature.properties.id,
    point: getFeatureLabelPlacement(feature).coordinates,
  })), [data])

  const districtLabels = useMemo(() => {
    if (!showDistrictLabels || !map) return []
    // Use world pixels so panning never causes the labels to jump.
    const taken: { x: number; y: number }[] = []
    const ordered = anchors.filter(a => visibleDistrictIdSet.has(a.id))
    ordered.sort((a, b) => Number(b.id === selectedDistrictId) - Number(a.id === selectedDistrictId))
    // All labels at the same scale show the same information.
    const variant: MapLabelVariant = labelMode === 'compact' ? 'compact' : zoom >= 12 ? 'extended' : 'micro'
    const [width, height] = labelSizes[variant]
    const overview = labelMode === 'extended' && (zoom === 11 || zoom === 12)
    return ordered.flatMap(({ id, point }) => {
      const position = overview ? overviewLabelAnchors[id] ?? point : point
      const { x, y } = map.project(position, zoom).round()
      if (taken.some(box => Math.abs(x - box.x) < width + 3 && Math.abs(y - box.y) < height + 2)) return []
      taken.push({ x, y })
      const icon = createDistrictLabelIcon(id, id === selectedDistrictId, variant)
      return [{ x, y, width, height, districtId: id, position, icon }]
    })
  }, [map, zoom, anchors, visibleDistrictIdSet, selectedDistrictId, labelMode, showDistrictLabels])

  const focusedGreen = focusRequest?.kind === 'green-place' ? focusRequest.placeId : null
  const greenMarkers = useMemo(() => {
    if (!map || !showGreenPlaces) return []
    // Keep the true pin positions. Reveal crowded places on zoom instead of moving them.
    const occupied = districtLabels.map(({ x, y, width, height }) => ({ x, y, width, height }))
    const ordered = [...greenPlaces].sort((a, b) => Number(b.id === focusedGreen) - Number(a.id === focusedGreen))
    return ordered.flatMap(place => {
      const selected = place.id === focusedGreen
      const { x, y } = map.project(place.coordinates, zoom).round().subtract([2, 18])
      if (!selected && occupied.some(box => Math.abs(x - box.x) < box.width / 2 + 18 &&
          Math.abs(y - box.y) < box.height / 2 + 18)) return []
      occupied.push({ x, y, width: 32, height: 32 })
      return [{ place, selected, icon: createGreenPlaceMarkerIcon(place, selected) }]
    })
  }, [map, zoom, districtLabels, greenPlaces, focusedGreen, showGreenPlaces])

  const transportLayers = useMemo(() => transportLayerOrder.map(network => ({
    network,
    data: {
      type: 'FeatureCollection' as const,
      features: transportData?.features.filter(f => f.properties.network === network) ?? [],
    },
  })), [transportData])

  const districtStyle = useMemo(() => (feature?: GeoJSON.Feature) =>
    buildDistrictStyle(feature?.properties?.id ?? '', selectedDistrictId, overlayOpacity, visibleDistrictIdSet),
  [selectedDistrictId, overlayOpacity, visibleDistrictIdSet])

  return (
    <div className="map-canvas" data-testid="map-canvas">
      <MapContainer
        center={DUBLIN_CENTER}
        className="leaflet-shell"
        preferCanvas
        zoom={DUBLIN_ZOOM}
        zoomControl={false}
      >
        <MapInstanceBridge onReady={setMap} />
        <MapContextMenuBridge
          onClose={handleContextMenuClose}
          onOpen={handleContextMenuOpen}
        />

        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {transportLayers.map(({ network, data: layer }, index) => (
          <Pane key={network} name={`transport-${network}`}
            style={{ zIndex: 330 + index, pointerEvents: 'none', opacity: network === 'bus' ? 0.55 : 1 }}>
            {transportVisibility[network] && layer.features.length > 0 && (
              <GeoJSON data={layer} interactive={false} style={buildTransportStyle} />
            )}
          </Pane>
        ))}

        {data ? (
          <GeoJSON
            key={data.features.length}
            data={data}
            onEachFeature={handleEachFeature}
            style={districtStyle}
          />
        ) : null}

        {showDistrictLabels
          ? districtLabels.map((label) => (
              <Marker
                key={label.districtId}
                eventHandlers={{
                  click: () => onDistrictSelect(label.districtId),
                }}
                icon={label.icon}
                keyboard={false}
                position={label.position}
                zIndexOffset={label.districtId === selectedDistrictId ? 900 : 500}
              />
            ))
          : null}

        <Pane name="green-places" style={{ zIndex: 500 }}>
          {greenMarkers.map(({ place, selected, icon }) => (
            <Marker
              key={place.id}
              eventHandlers={{ click: () => onGreenPlaceSelect(place) }}
              icon={icon}
              keyboard={false}
              position={place.coordinates}
              zIndexOffset={selected ? 880 : 610}
            />
          ))}
        </Pane>

        <Pane name="saved-points" style={{ zIndex: 540 }}>
          {savedPoints.map((point) => (
            <Marker
              key={point.id}
              eventHandlers={{
                click: () => onSavedPointSelect(point.id),
              }}
              icon={createSavedPointMarkerIcon(point, point.id === selectedSavedPointId)}
              keyboard={false}
              position={point.coordinates}
              zIndexOffset={point.id === selectedSavedPointId ? 960 : 720}
            />
          ))}
        </Pane>

        <Pane name="daft-shortlist" style={{ zIndex: 560 }}>
          {daftShortlist.map((item) => (
            <Marker
              key={item.id}
              eventHandlers={{
                click: () => onDaftItemSelect(item.id),
              }}
              icon={createDaftMarkerIcon(item, item.id === selectedDaftItemId)}
              keyboard={false}
              position={item.coordinates}
              zIndexOffset={item.id === selectedDaftItemId ? 980 : 740}
            />
          ))}
        </Pane>

        {explorer.active && <ExploreLayer e={explorer} />}
        {!explorer.active && (focusRequest?.kind === 'subarea' || focusRequest?.kind === 'coordinates') ? (
          <CircleMarker
            center={focusRequest.coordinates}
            pathOptions={{
              color: '#18242b',
              fillColor:
                focusRequest.kind === 'coordinates' ? '#1d9c79' : '#f08a5d',
              fillOpacity: 0.95,
              weight: 2.5,
            }}
            radius={focusRequest.kind === 'coordinates' ? 7 : 8}
          />
        ) : null}
      </MapContainer>

      {isLoading ? (
        <div className="map-status">
          <strong>Loading postal areas...</strong>
          <span>GeoJSON is loaded from local static files for fast rendering.</span>
        </div>
      ) : null}

      {loadError ? (
        <div className="map-status map-status--error">
          <strong>Map data unavailable</strong>
          <span>{loadError}</span>
        </div>
      ) : null}

      {contextMenu ? (
        <div
          ref={contextMenuRef}
          className="map-context-menu"
          data-testid="map-context-menu"
          style={{
            left: `${contextMenu.left}px`,
            top: `${contextMenu.top}px`,
          }}
        >
          <div className="map-context-menu__coords">
            <button
              type="button"
              className="map-context-menu__coordinate-button"
              aria-label="Copy coordinates"
              data-copy-state={contextMenuCopyState}
              data-testid="map-context-copy"
              onClick={() => void copyCoordinatesToClipboard(contextMenu.coordinates)}
            >
              <span className="map-context-menu__coordinate-value">
                {formatCoordinates(contextMenu.coordinates, 5)}
              </span>
            </button>
          </div>

          <div className="map-context-menu__actions">
            <button
              type="button"
              className="map-context-menu__action map-context-menu__action--secondary"
              data-testid="map-context-copy-view-link"
              onClick={() => void copyCurrentViewLink()}
            >
              {contextMenuCopyState === 'view-link'
                ? 'Copied view link'
                : contextMenuCopyState === 'error'
                  ? 'Copy failed'
                  : 'Copy current view link'}
            </button>

            <a
              className="map-context-menu__action"
              data-testid="map-context-google-maps"
              href={contextMenu.googleMapsUrl}
              rel="noreferrer"
              target="_blank"
            >
              Open point in Google Maps
            </a>

            <button
              type="button"
              className="map-context-menu__action map-context-menu__action--accent"
              data-testid="map-context-save-toggle"
              onClick={() => {
                setIsSavePointFormOpen((current) => !current)
                setIsContextIconPickerOpen(false)
                  setSavePointError(null)
                }}
              >
              {isSavePointFormOpen ? 'Close save form' : 'Save local point'}
            </button>
          </div>

          {isSavePointFormOpen ? (
            <form className="map-context-menu__save-form" onSubmit={handleSavePointSubmit}>
              <div className="map-context-menu__icon-control">
                <button
                  type="button"
                  className="map-context-menu__icon-trigger"
                  aria-expanded={isContextIconPickerOpen}
                  aria-label={`Selected icon: ${getUserPointIconDefinition(contextMenuDraftIcon).label}`}
                  data-testid="map-context-save-icon-trigger"
                  onClick={() => setIsContextIconPickerOpen((current) => !current)}
                >
                  <span
                    className="map-context-menu__icon-swatch"
                    style={{
                      backgroundColor: getUserPointIconDefinition(contextMenuDraftIcon).background,
                      color: getUserPointIconDefinition(contextMenuDraftIcon).color,
                    }}
                    dangerouslySetInnerHTML={{
                      __html: getUserPointIconDefinition(contextMenuDraftIcon).svg,
                    }}
                  />
                </button>

                <input
                  className="map-context-menu__icon-input"
                  id="map-context-save-name"
                  data-testid="map-context-save-name"
                  placeholder="New saved point"
                  type="text"
                  value={contextMenuDraftName}
                  onChange={(event) => {
                    setContextMenuDraftName(event.target.value)
                    if (savePointError) {
                      setSavePointError(null)
                    }
                  }}
                />

                {isContextIconPickerOpen ? (
                  <div className="map-context-menu__icon-panel">
                    {(['home', 'work', 'pin', 'heart', 'star'] as UserPointIconKey[]).map(
                      (iconKey) => {
                        const icon = getUserPointIconDefinition(iconKey)

                        return (
                          <button
                            key={iconKey}
                            type="button"
                            className="map-context-menu__icon-option"
                            aria-label={`Use ${icon.label} icon`}
                            data-active={contextMenuDraftIcon === iconKey}
                            data-testid={`map-context-save-icon-${iconKey}`}
                            title={icon.label}
                            onClick={() => {
                              setContextMenuDraftIcon(iconKey)
                              setIsContextIconPickerOpen(false)
                            }}
                          >
                            <span
                              className="map-context-menu__icon-swatch"
                              style={{
                                backgroundColor: icon.background,
                                color: icon.color,
                              }}
                              dangerouslySetInnerHTML={{ __html: icon.svg }}
                            />
                          </button>
                        )
                      },
                    )}
                  </div>
                ) : null}
              </div>

              {savePointError ? (
                <p className="map-context-menu__error" data-testid="map-context-save-error">
                  {savePointError}
                </p>
              ) : null}

              <button
                type="submit"
                className="map-context-menu__action"
                data-testid="map-context-save-submit"
              >
                Save point
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
