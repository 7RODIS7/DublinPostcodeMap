import { useEffect, useMemo, useRef, useState } from 'react'
import { ExplorePanel } from './components/ExplorePanel'
import { useExplore } from './lib/explore'
import { DistrictSidebar } from './components/DistrictSidebar'
import { DublinMap } from './components/DublinMap'
import { MapControls } from './components/MapControls'
import { districtMeta } from './data/districtMeta'
import { greenPlaces } from './data/greenPlaces'
import { districtLifestyleTagsById } from './data/districtTags'
import { districtSubareas } from './data/subareas'
import { isCoordinatePair } from './lib/coordinateSearch'
import { normalizePostalFeatureCollection } from './lib/districtUtils'
import {
  estimateGoogleMapsZoom,
  findFeatureAtPoint,
  getBoundsCenter,
  pointInGeometry,
  getFeatureFocusBounds,
} from './lib/geo'
import { createDistrictGoogleMapsUrl } from './lib/googleMaps'
import {
  DEFAULT_SCORE_RANGE,
  getOverallScore,
  matchesScoreRange,
  normalizeScoreRange,
  sortDistricts,
} from './lib/districtRatings'
import { isUserPointIconKey } from './lib/userPoints'
import type {
  DistrictLifestyleTag,
  DistrictScoreRange,
  DistrictSortMode,
  DistrictSubarea,
  DistrictWithSubareas,
  DaftShortlistItem,
  FocusRequest,
  GreenPlace,
  MapLabelMode,
  PostalFeatureCollection,
  TransportFeatureCollection,
  TransportLayerKey,
  TransportLayerVisibility,
  UserPointIconKey,
  UserSavedPoint,
} from './types/districts'

const INITIAL_OPACITY = 0.22
const STRONG_SCORE_RANGE: DistrictScoreRange = {
  min: 3.2,
  max: DEFAULT_SCORE_RANGE.max,
}
const SCORE_PRESET_RANGES = {
  all: DEFAULT_SCORE_RANGE,
  a: {
    min: 3.7,
    max: DEFAULT_SCORE_RANGE.max,
  },
  'b-plus': STRONG_SCORE_RANGE,
  b: {
    min: 3.2,
    max: 3.6,
  },
  c: {
    min: 2.6,
    max: 3.1,
  },
  d: {
    min: DEFAULT_SCORE_RANGE.min,
    max: 2.5,
  },
} satisfies Record<string, DistrictScoreRange>
const DEFAULT_TRANSPORT_VISIBILITY: TransportLayerVisibility = {
  rail: true,
  luas: true,
  bus: false,
  metro: false,
}
const STORAGE_KEYS = {
  scoreRange: 'dublin-map:score-range',
  lifestyleTags: 'dublin-map:selected-lifestyle-tags',
  sortMode: 'dublin-map:sort-mode',
  sidebarOpen: 'dublin-map:sidebar-open',
  showDistrictLabels: 'dublin-map:show-district-labels',
  districtLabelMode: 'dublin-map:district-label-mode',
  overlayOpacity: 'dublin-map:overlay-opacity',
  transportVisibility: 'dublin-map:transport-visibility',
  greenPlacesVisible: 'dublin-map:green-places-visible',
  savedPoints: 'dublin-map:user-saved-points',
  daftShortlist: 'dublin-map:daft-shortlist',
} as const

const allDistricts: DistrictWithSubareas[] = districtMeta.map((district) => ({
  ...district,
  lifestyleTags: districtLifestyleTagsById[district.id] ?? [],
  subareas: districtSubareas.filter((subarea) => subarea.districtId === district.id),
}))
const allDistrictsById = Object.fromEntries(allDistricts.map((district) => [district.id, district]))
const allowedLifestyleTags: DistrictLifestyleTag[] = [
  'family-friendly',
  'quiet',
  'walkable',
  'no-car-friendly',
  'coastal',
  'village-feel',
  'mixed',
]
const allowedSortModes: DistrictSortMode[] = [
  'postal',
  'overall',
  'safety',
  'transit',
  'parks',
  'schools',
  'amenities',
  'value',
]

function readStoredValue<T>(key: string, fallback: T, parser: (raw: string) => T): T {
  if (typeof window === 'undefined') {
    return fallback
  }

  try {
    const raw = window.localStorage.getItem(key)
    return raw ? parser(raw) : fallback
  } catch {
    return fallback
  }
}

function usePersistChanges(key: string, value: unknown, onError: (failed: boolean) => void) {
  // Loading a fallback (e.g. malformed storage) must not rewrite the original on mount.
  const previous = useRef(value)
  useEffect(() => {
    if (Object.is(previous.current, value)) return
    previous.current = value
    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
      onError(true)
    }
  }, [key, value, onError])
}

export default function App() {
  const [postalData, setPostalData] = useState<PostalFeatureCollection | null>(null)
  const [transportData, setTransportData] = useState<TransportFeatureCollection | null>(null)
  const [selectedSavedPointId, setSelectedSavedPointId] = useState<string | null>(null)
  const [selectedDaftItemId, setSelectedDaftItemId] = useState<string | null>(null)
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)
  const [scoreRange, setScoreRange] = useState<DistrictScoreRange>(() =>
    readStoredValue(STORAGE_KEYS.scoreRange, DEFAULT_SCORE_RANGE, (raw) => {
      const parsed = JSON.parse(raw)

      if (typeof parsed?.min !== 'number' || typeof parsed?.max !== 'number') {
        return DEFAULT_SCORE_RANGE
      }

      return normalizeScoreRange(parsed)
    }),
  )
  const [selectedLifestyleTags, setSelectedLifestyleTags] = useState<DistrictLifestyleTag[]>(() =>
    readStoredValue(STORAGE_KEYS.lifestyleTags, [], (raw) => {
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) {
        return []
      }

      return parsed.filter((item): item is DistrictLifestyleTag =>
        allowedLifestyleTags.includes(item),
      )
    }),
  )
  const [sortMode, setSortMode] = useState<DistrictSortMode>(() =>
    readStoredValue(STORAGE_KEYS.sortMode, 'postal', (raw) => {
      const parsed = JSON.parse(raw)
      return allowedSortModes.includes(parsed) ? parsed : 'postal'
    }),
  )
  const [isSidebarOpen, setIsSidebarOpen] = useState(() =>
    readStoredValue(STORAGE_KEYS.sidebarOpen, true, (raw) => JSON.parse(raw) !== false),
  )
  const [showDistrictLabels, setShowDistrictLabels] = useState(() =>
    readStoredValue(
      STORAGE_KEYS.showDistrictLabels,
      true,
      (raw) => JSON.parse(raw) !== false,
    ),
  )
  const [districtLabelMode, setDistrictLabelMode] = useState<MapLabelMode>(() =>
    readStoredValue(STORAGE_KEYS.districtLabelMode, 'compact', (raw) => {
      const parsed = JSON.parse(raw)
      return parsed === 'extended' ? 'extended' : 'compact'
    }),
  )
  const [overlayOpacity, setOverlayOpacity] = useState(() =>
    readStoredValue(STORAGE_KEYS.overlayOpacity, INITIAL_OPACITY, (raw) => {
      const parsed = Number(JSON.parse(raw))
      if (Number.isNaN(parsed)) {
        return INITIAL_OPACITY
      }
      return Math.max(0.08, Math.min(0.55, parsed))
    }),
  )
  const [transportVisibility, setTransportVisibility] = useState<TransportLayerVisibility>(() =>
    readStoredValue(STORAGE_KEYS.transportVisibility, DEFAULT_TRANSPORT_VISIBILITY, (raw) => {
      const parsed = JSON.parse(raw)
      return {
        rail: parsed?.rail !== false,
        luas: parsed?.luas !== false,
        bus: parsed?.bus === true,
        metro: parsed?.metro === true,
      }
    }),
  )
  const [showGreenPlaces, setShowGreenPlaces] = useState(() =>
    readStoredValue(STORAGE_KEYS.greenPlacesVisible, true, (raw) => JSON.parse(raw) !== false),
  )
  const [savedPoints, setSavedPoints] = useState<UserSavedPoint[]>(() =>
    readStoredValue(STORAGE_KEYS.savedPoints, [], (raw) => {
      const parsed = JSON.parse(raw)

      if (!Array.isArray(parsed)) {
        return []
      }

      return parsed.flatMap((item): UserSavedPoint[] => {
        if (
          typeof item?.id !== 'string' ||
          typeof item?.name !== 'string' ||
          !isCoordinatePair(item?.coordinates) ||
          !isUserPointIconKey(item?.icon)
        ) {
          return []
        }

        return [
          {
            id: item.id,
            name: item.name.trim(),
            icon: item.icon,
            coordinates: [item.coordinates[0], item.coordinates[1]],
            districtId: typeof item?.districtId === 'string' ? item.districtId : null,
            createdAt:
              typeof item?.createdAt === 'string'
                ? item.createdAt
                : new Date().toISOString(),
          },
        ]
      })
    }),
  )
  const [daftShortlist, setDaftShortlist] = useState<DaftShortlistItem[]>(() =>
    readStoredValue(STORAGE_KEYS.daftShortlist, [], (raw) => {
      const parsed = JSON.parse(raw)

      if (!Array.isArray(parsed)) {
        return []
      }

      return parsed.flatMap((item): DaftShortlistItem[] => {
        if (
          typeof item?.id !== 'string' ||
          typeof item?.title !== 'string' ||
          typeof item?.address !== 'string' ||
          typeof item?.daftUrl !== 'string' ||
          typeof item?.googleMapsUrl !== 'string' ||
          !isCoordinatePair(item?.coordinates)
        ) {
          return []
        }

        return [
          {
            id: item.id,
            title: item.title.trim(),
            address: item.address.trim(),
            daftUrl: item.daftUrl,
            googleMapsUrl: item.googleMapsUrl,
            notes: typeof item?.notes === 'string' ? item.notes.trim() : undefined,
            coordinates: [item.coordinates[0], item.coordinates[1]],
            districtId: typeof item?.districtId === 'string' ? item.districtId : null,
            createdAt:
              typeof item?.createdAt === 'string'
                ? item.createdAt
                : new Date().toISOString(),
          },
        ]
      })
    }),
  )
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let isCancelled = false

    async function loadPostalData() {
      try {
        setIsLoading(true)
        setLoadError(null)

        const dataUrl = new URL(
          `${import.meta.env.BASE_URL}data/dublin-postal-areas.geojson`,
          window.location.href,
        )
        const response = await fetch(dataUrl)
        if (!response.ok) {
          throw new Error(
            'GeoJSON file not found. Run `npm run fetch:districts` to generate the postal area polygons.',
          )
        }

        const rawData = (await response.json()) as PostalFeatureCollection
        const normalized = normalizePostalFeatureCollection(rawData)

        if (!isCancelled) {
          setPostalData(normalized)
        }
      } catch (error) {
        if (!isCancelled) {
          const message =
            error instanceof Error
              ? error.message
              : 'Failed to load Dublin postal area geometry.'
          setLoadError(message)
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false)
        }
      }
    }

    void loadPostalData()

    return () => {
      isCancelled = true
    }
  }, [])

  useEffect(() => {
    let isCancelled = false

    const controller = new AbortController()
    async function loadTransportData() {
      try {
        const dataUrl = new URL(
          `${import.meta.env.BASE_URL}data/dublin-transport.geojson`,
          window.location.href,
        )
        const response = await fetch(dataUrl, { signal: controller.signal })
        if (!response.ok) {
          return
        }

        const rawData = (await response.json()) as TransportFeatureCollection
        if (!isCancelled) {
          setTransportData(rawData)
        }
      } catch {
        if (!isCancelled) {
          setTransportData(null)
        }
      }
    }

    void loadTransportData()

    return () => {
      controller.abort()
      isCancelled = true
    }
  }, [])

  const [storageError, setStorageError] = useState(false)
  usePersistChanges(STORAGE_KEYS.scoreRange, scoreRange, setStorageError)
  usePersistChanges(STORAGE_KEYS.lifestyleTags, selectedLifestyleTags, setStorageError)
  usePersistChanges(STORAGE_KEYS.sortMode, sortMode, setStorageError)
  usePersistChanges(STORAGE_KEYS.sidebarOpen, isSidebarOpen, setStorageError)
  usePersistChanges(STORAGE_KEYS.showDistrictLabels, showDistrictLabels, setStorageError)
  usePersistChanges(STORAGE_KEYS.districtLabelMode, districtLabelMode, setStorageError)
  usePersistChanges(STORAGE_KEYS.overlayOpacity, overlayOpacity, setStorageError)
  usePersistChanges(STORAGE_KEYS.transportVisibility, transportVisibility, setStorageError)
  usePersistChanges(STORAGE_KEYS.greenPlacesVisible, showGreenPlaces, setStorageError)
  usePersistChanges(STORAGE_KEYS.savedPoints, savedPoints, setStorageError)
  usePersistChanges(STORAGE_KEYS.daftShortlist, daftShortlist, setStorageError)

  function getDistrictIdForCoordinates(coordinates: [number, number]): string | null {
    return postalData
      ? findFeatureAtPoint(postalData.features, coordinates)?.properties.id ?? null
      : null
  }

  function handleDistrictSelect(districtId: string, anchor?: [number, number]) {
    explore.close()
    setSelectedSavedPointId(null)
    setSelectedDaftItemId(null)

    setFocusRequest((previous): FocusRequest => ({
      kind: 'district',
      districtId,
      anchor,
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  function handleSubareaSelect(subarea: DistrictSubarea) {
    setSelectedSavedPointId(null)
    setSelectedDaftItemId(null)

    if (!subarea.coordinates) {
      setFocusRequest((previous): FocusRequest => ({
        kind: 'district',
        districtId: subarea.districtId,
        nonce: (previous?.nonce ?? 0) + 1,
      }))
      return
    }

    const coordinates = subarea.coordinates

    setFocusRequest((previous): FocusRequest => ({
      kind: 'subarea',
      districtId: subarea.districtId,
      subareaId: subarea.id,
      coordinates,
      zoom: subarea.zoom ?? 14,
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  function handleResetView() {
    explore.close()
    setSelectedSavedPointId(null)
    setSelectedDaftItemId(null)
    setFocusRequest((previous): FocusRequest => ({
      kind: 'reset',
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  function handleCoordinateFocus(payload: {
    coordinates: [number, number]
    zoom?: number
  }) {
    explore.close()
    setSelectedSavedPointId(null)
    setSelectedDaftItemId(null)
    setFocusRequest((previous): FocusRequest => ({
      kind: 'coordinates',
      coordinates: payload.coordinates,
      zoom: payload.zoom ?? 16,
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  function handleScoreRangeChange(range: DistrictScoreRange) {
    setScoreRange(normalizeScoreRange(range))
  }

  function handleScorePresetSelect(preset: keyof typeof SCORE_PRESET_RANGES) {
    setScoreRange(SCORE_PRESET_RANGES[preset])
  }

  function handleLifestyleTagToggle(tag: DistrictLifestyleTag) {
    setSelectedLifestyleTags((current) =>
      current.includes(tag)
        ? current.filter((item) => item !== tag)
        : [...current, tag],
    )
  }

  function handleResetFilters() {
    setScoreRange(DEFAULT_SCORE_RANGE)
    setSelectedLifestyleTags([])
    setSortMode('postal')
  }

  function handleTransportToggle(layerKey: TransportLayerKey) {
    setTransportVisibility((current) => ({
      ...current,
      [layerKey]: !current[layerKey],
    }))
  }

  function handleSavedPointCreate(payload: {
    coordinates: [number, number]
    icon: UserPointIconKey
    name: string
  }) {
    const matchingDistrictId = getDistrictIdForCoordinates(payload.coordinates)
    const pointId = `saved-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const nextPoint: UserSavedPoint = {
      id: pointId,
      name: payload.name.trim(),
      icon: payload.icon,
      coordinates: payload.coordinates,
      districtId: matchingDistrictId,
      createdAt: new Date().toISOString(),
    }

    setSavedPoints((current) => [nextPoint, ...current])
    setSelectedSavedPointId(pointId)
    setSelectedDaftItemId(null)

    setFocusRequest((previous): FocusRequest => ({
      kind: 'saved-point',
      pointId,
      coordinates: payload.coordinates,
      zoom: 16,
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  function handleSavedPointUpdate(
    pointId: string,
    payload: {
      coordinates: [number, number]
      icon: UserPointIconKey
      name: string
    },
  ) {
    const matchingDistrictId = getDistrictIdForCoordinates(payload.coordinates)

    setSavedPoints((current) =>
      current.map((point) =>
        point.id === pointId
          ? {
              ...point,
              name: payload.name.trim(),
              icon: payload.icon,
              coordinates: payload.coordinates,
              districtId: matchingDistrictId,
            }
          : point,
      ),
    )

    if (selectedSavedPointId === pointId) {
      setFocusRequest((previous): FocusRequest => ({
        kind: 'saved-point',
        pointId,
        coordinates: payload.coordinates,
        zoom: 16,
        nonce: (previous?.nonce ?? 0) + 1,
      }))
    }
  }

  function handleSavedPointSelect(pointId: string) {
    explore.close()
    const savedPoint = savedPoints.find((point) => point.id === pointId)

    if (!savedPoint) {
      return
    }

    setSelectedSavedPointId(pointId)
    setSelectedDaftItemId(null)

    setFocusRequest((previous): FocusRequest => ({
      kind: 'saved-point',
      pointId,
      coordinates: savedPoint.coordinates,
      zoom: 16,
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  function handleSavedPointDelete(pointId: string) {
    const point = savedPoints.find((candidate) => candidate.id === pointId)
    if (!point || !window.confirm(`Delete "${point.name}" from saved points?`)) {
      return false
    }

    setSavedPoints((current) => current.filter((point) => point.id !== pointId))
    if (selectedSavedPointId === pointId) {
      setSelectedSavedPointId(null)
    }
    return true
  }

  function handleDaftItemCreate(payload: {
    address: string
    coordinates: [number, number]
    daftUrl: string
    googleMapsUrl: string
    notes?: string
    title: string
  }) {
    const matchingDistrictId = getDistrictIdForCoordinates(payload.coordinates)
    const itemId = `daft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const nextItem: DaftShortlistItem = {
      id: itemId,
      title: payload.title.trim(),
      address: payload.address.trim(),
      daftUrl: payload.daftUrl.trim(),
      googleMapsUrl: payload.googleMapsUrl.trim(),
      notes: payload.notes?.trim() || undefined,
      coordinates: payload.coordinates,
      districtId: matchingDistrictId,
      createdAt: new Date().toISOString(),
    }

    setDaftShortlist((current) => [nextItem, ...current])
    setSelectedSavedPointId(null)
    setSelectedDaftItemId(itemId)

    setFocusRequest((previous): FocusRequest => ({
      kind: 'daft-item',
      itemId,
      coordinates: payload.coordinates,
      zoom: 16,
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  function handleDaftItemSelect(itemId: string) {
    explore.close()
    const item = daftShortlist.find((candidate) => candidate.id === itemId)

    if (!item) {
      return
    }

    setSelectedSavedPointId(null)
    setSelectedDaftItemId(itemId)

    setFocusRequest((previous): FocusRequest => ({
      kind: 'daft-item',
      itemId,
      coordinates: item.coordinates,
      zoom: 16,
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  function handleDaftItemDelete(itemId: string) {
    setDaftShortlist((current) => current.filter((item) => item.id !== itemId))
    if (selectedDaftItemId === itemId) {
      setSelectedDaftItemId(null)
    }
  }

  function handleGreenPlaceSelect(place: GreenPlace) {
    setSelectedSavedPointId(null)
    setSelectedDaftItemId(null)

    setFocusRequest((previous): FocusRequest => ({
      kind: 'green-place',
      placeId: place.id,
      coordinates: place.coordinates,
      zoom: 15,
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  function handleSavedPointsImport(
    importedPoints: Array<{
      coordinates: [number, number]
      icon: UserPointIconKey
      name: string
    }>,
  ) {
    const nextPoints: UserSavedPoint[] = importedPoints.map((point, index) => ({
      id: `saved-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      name: point.name.trim(),
      icon: point.icon,
      coordinates: point.coordinates,
      districtId: getDistrictIdForCoordinates(point.coordinates),
      createdAt: new Date().toISOString(),
    }))

    setSavedPoints(nextPoints)
    setSelectedSavedPointId(null)
  }

  function handleSavedPointsClear() {
    setSavedPoints([])
    setSelectedSavedPointId(null)
  }

  // Geometry can arrive after a search. Resolve the current focus only, including
  // points saved without a district, and never resurrect a removed selection.
  const selectedDistrictId = useMemo(() => {
    if (!focusRequest || focusRequest.kind === 'reset') return null
    if ('districtId' in focusRequest) return focusRequest.districtId
    if (focusRequest.kind === 'saved-point' && !selectedSavedPointId) return null
    if (focusRequest.kind === 'daft-item' && !selectedDaftItemId) return null

    if (postalData) {
      return findFeatureAtPoint(postalData.features, focusRequest.coordinates)?.properties.id ?? null
    }
    if (focusRequest.kind === 'saved-point') {
      return savedPoints.find((point) => point.id === selectedSavedPointId)?.districtId ?? null
    }
    if (focusRequest.kind === 'daft-item') {
      return daftShortlist.find((item) => item.id === selectedDaftItemId)?.districtId ?? null
    }
    return null
  }, [focusRequest, postalData, selectedSavedPointId, selectedDaftItemId, savedPoints, daftShortlist])

  const visibleDistricts = useMemo(() => sortDistricts(
    allDistricts.filter(district =>
      matchesScoreRange(getOverallScore(district.ratings), scoreRange) &&
      selectedLifestyleTags.every(tag => district.lifestyleTags.includes(tag)),
    ), sortMode,
  ), [scoreRange, selectedLifestyleTags, sortMode])
  const visibleDistrictIds = useMemo(() => {
    const ids = visibleDistricts.map(district => district.id)
    if (selectedDistrictId && !ids.includes(selectedDistrictId) && allDistrictsById[selectedDistrictId]) {
      ids.push(selectedDistrictId)
    }
    return ids
  }, [visibleDistricts, selectedDistrictId])

  const selectedDistrict = selectedDistrictId ? allDistrictsById[selectedDistrictId] ?? null : null
  const selectedSavedPoint = selectedSavedPointId
    ? savedPoints.find((point) => point.id === selectedSavedPointId) ?? null
    : null
  const selectedDaftItem = selectedDaftItemId
    ? daftShortlist.find((item) => item.id === selectedDaftItemId) ?? null
    : null
  const selectedDistrictFeature =
    selectedDistrictId && postalData
      ? postalData.features.find((feature) => feature.properties.id === selectedDistrictId) ?? null
      : null
  const districtBounds = selectedDistrictFeature
    ? getFeatureFocusBounds(selectedDistrictFeature, focusRequest?.kind === 'district' ? focusRequest.anchor : undefined)
    : null
  const selectedDistrictGoogleMapsUrl = selectedDistrict
    ? createDistrictGoogleMapsUrl(selectedDistrict, districtBounds
        ? {
            center: getBoundsCenter(districtBounds),
            zoom: estimateGoogleMapsZoom(districtBounds),
          }
        : undefined)
    : null
  const origin = focusRequest && 'coordinates' in focusRequest ? focusRequest.coordinates
    : focusRequest?.kind === 'district' ? focusRequest.anchor : undefined
  const explore = useExplore(selectedDistrictId, origin, setStorageError)
  function showExplore(tab: 'walks' | 'places') {
    setIsSidebarOpen(true)
    explore.open(tab, origin ? 'near' : tab === 'walks' ? '' : selectedDistrictId ?? '')
  }
  const localListings = useMemo(() => selectedDistrictFeature
    ? daftShortlist.filter(item => pointInGeometry(item.coordinates, selectedDistrictFeature.geometry))
    : [], [selectedDistrictFeature, daftShortlist])

  return (
    <main className="app-shell" data-sidebar-open={isSidebarOpen || explore.active} data-exploring={explore.active} data-testid="app-shell">
      {explore.active && <ExplorePanel e={explore} />}
      <DistrictSidebar
        onExplore={showExplore}
        daftShortlist={daftShortlist}
        districts={visibleDistricts}
        isOpen={isSidebarOpen}
        scoreRange={scoreRange}
        selectedDaftItemId={selectedDaftItemId}
        selectedDistrictId={selectedDistrictId}
        selectedLifestyleTags={selectedLifestyleTags}
        sortMode={sortMode}
        onDaftItemCreate={handleDaftItemCreate}
        onDaftItemDelete={handleDaftItemDelete}
        onDaftItemSelect={handleDaftItemSelect}
        onDistrictSelect={handleDistrictSelect}
        onLifestyleTagToggle={handleLifestyleTagToggle}
        onResetFilters={handleResetFilters}
        onScorePresetSelect={handleScorePresetSelect}
        onScoreRangeChange={handleScoreRangeChange}
        onSavedPointClear={handleSavedPointsClear}
        onSavedPointDelete={handleSavedPointDelete}
        onSavedPointImport={handleSavedPointsImport}
        onSavedPointSelect={handleSavedPointSelect}
        onSavedPointUpdate={handleSavedPointUpdate}
        onSortModeChange={setSortMode}
        onSubareaSelect={handleSubareaSelect}
        onToggleOpen={() => setIsSidebarOpen(false)}
        savedPoints={savedPoints}
        selectedSavedPointId={selectedSavedPointId}
      />

      <section className="map-panel">
        <div className="map-stage">
          {storageError && (
            <div className="map-status map-status--error" role="alert">
              Browser storage unavailable or full. Changes may be lost on reload.
            </div>
          )}
          <MapControls
            exploring={explore.active}
            focusNonce={focusRequest?.nonce}
            districtCount={visibleDistricts.length}
            isSidebarOpen={isSidebarOpen || explore.active}
            labelMode={districtLabelMode}
            onCoordinateFocus={handleCoordinateFocus}
            onResetView={handleResetView}
            onSavedPointDelete={handleSavedPointDelete}
            onShowGreenPlacesChange={setShowGreenPlaces}
            opacity={overlayOpacity}
            onLabelModeChange={setDistrictLabelMode}
            onOpacityChange={setOverlayOpacity}
            onShowDistrictLabelsChange={setShowDistrictLabels}
            onTransportToggle={handleTransportToggle}
            onToggleSidebar={() => setIsSidebarOpen((current) => !current)}
            selectedDistrict={selectedDistrict}
            localListings={localListings}
            onListing={handleDaftItemSelect}
            selectedDistrictGoogleMapsUrl={selectedDistrictGoogleMapsUrl}
            selectedDaftItem={selectedDaftItem}
            selectedSavedPoint={selectedSavedPoint}
            showGreenPlaces={showGreenPlaces}
            showDistrictLabels={showDistrictLabels}
            transportAvailable={Boolean(transportData?.features.length)}
            transportVisibility={transportVisibility}
          />

          <DublinMap
            explorer={explore}
            data={postalData}
            daftShortlist={daftShortlist}
            focusRequest={focusRequest}
            greenPlaces={greenPlaces}
            isLoading={isLoading}
            loadError={loadError}
            overlayOpacity={overlayOpacity}
            onSavedPointCreate={handleSavedPointCreate}
            selectedDistrictId={selectedDistrictId}
            selectedDaftItemId={selectedDaftItemId}
            selectedSavedPointId={selectedSavedPointId}
            labelMode={districtLabelMode}
            onSavedPointSelect={handleSavedPointSelect}
            onDaftItemSelect={handleDaftItemSelect}
            onGreenPlaceSelect={handleGreenPlaceSelect}
            showGreenPlaces={showGreenPlaces && !explore.active}
            showDistrictLabels={showDistrictLabels && !explore.active}
            savedPoints={savedPoints}
            transportData={transportData}
            transportVisibility={transportVisibility}
            visibleDistrictIds={visibleDistrictIds}
            onDistrictSelect={handleDistrictSelect}
          />
        </div>
      </section>
    </main>
  )
}
