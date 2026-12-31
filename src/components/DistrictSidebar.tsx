import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import { lifestyleTagLabels } from '../data/districtTags'
import { isCoordinatePair, parseCoordinateInput } from '../lib/coordinateSearch'
import { getDistrictColor } from '../lib/districtColors'
import { districtMetaById } from '../lib/districtUtils'
import { createCoordinateGoogleMapsUrl, createSubareaGoogleMapsUrl } from '../lib/googleMaps'
import {
  getUserPointIconDefinition,
  isUserPointIconKey,
  userPointIconOptions,
} from '../lib/userPoints'
import {
  DEFAULT_SCORE_RANGE,
  SCORE_RANGE_MAX,
  SCORE_RANGE_MIN,
  SCORE_RANGE_STEP,
  clampRating,
  getOverallGrade,
  getOverallScore,
  isDefaultScoreRange,
  ratingMetricLabels,
} from '../lib/districtRatings'
import { MetricIcon } from './MetricIcon'
import { UserPointIcon } from './UserPointIcon'
import type {
  DaftShortlistItem,
  DistrictLifestyleTag,
  DistrictMetricKey,
  DistrictScoreRange,
  DistrictSortMode,
  DistrictSubarea,
  DistrictWithSubareas,
  UserSavedPoint,
} from '../types/districts'

const TIER_SCORE_PRESETS = [
  {
    id: 'a',
    label: 'A',
    range: { min: 3.7, max: DEFAULT_SCORE_RANGE.max },
  },
  {
    id: 'b-plus',
    label: 'B+',
    range: { min: 3.2, max: DEFAULT_SCORE_RANGE.max },
  },
  {
    id: 'b',
    label: 'B',
    range: { min: 3.2, max: 3.6 },
  },
  {
    id: 'c',
    label: 'C',
    range: { min: 2.6, max: 3.1 },
  },
  {
    id: 'd',
    label: 'D',
    range: { min: DEFAULT_SCORE_RANGE.min, max: 2.5 },
  },
] as const

type DistrictSidebarProps = {
  onExplore: (tab: 'places' | 'walks') => void
  daftShortlist: DaftShortlistItem[]
  districts: DistrictWithSubareas[]
  isOpen: boolean
  scoreRange: DistrictScoreRange
  selectedDaftItemId: string | null
  selectedDistrictId: string | null
  selectedLifestyleTags: DistrictLifestyleTag[]
  selectedSavedPointId: string | null
  sortMode: DistrictSortMode
  onDaftItemCreate: (payload: {
    address: string
    coordinates: [number, number]
    daftUrl: string
    googleMapsUrl: string
    notes?: string
    title: string
  }) => void
  onDaftItemDelete: (itemId: string) => void
  onDaftItemSelect: (itemId: string) => void
  onDistrictSelect: (districtId: string) => void
  onLifestyleTagToggle: (tag: DistrictLifestyleTag) => void
  onResetFilters: () => void
  onScorePresetSelect: (preset: 'all' | (typeof TIER_SCORE_PRESETS)[number]['id']) => void
  onScoreRangeChange: (range: DistrictScoreRange) => void
  onSavedPointClear: () => void
  onSavedPointDelete: (pointId: string) => boolean
  onSavedPointImport: (
    points: Array<{
      coordinates: [number, number]
      icon: UserSavedPoint['icon']
      name: string
    }>,
  ) => void
  onSavedPointSelect: (pointId: string) => void
  onSavedPointUpdate: (
    pointId: string,
    payload: {
      coordinates: [number, number]
      icon: UserSavedPoint['icon']
      name: string
    },
  ) => void
  onSortModeChange: (sortMode: DistrictSortMode) => void
  onSubareaSelect: (subarea: DistrictSubarea) => void
  onToggleOpen: () => void
  savedPoints: UserSavedPoint[]
}

export function DistrictSidebar({
  onExplore,
  daftShortlist,
  districts,
  isOpen,
  scoreRange,
  selectedDaftItemId,
  selectedDistrictId,
  selectedLifestyleTags,
  selectedSavedPointId,
  sortMode,
  onDaftItemCreate,
  onDaftItemDelete,
  onDaftItemSelect,
  onDistrictSelect,
  onLifestyleTagToggle,
  onResetFilters,
  onScorePresetSelect,
  onScoreRangeChange,
  onSavedPointClear,
  onSavedPointDelete,
  onSavedPointImport,
  onSavedPointSelect,
  onSavedPointUpdate,
  onSortModeChange,
  onSubareaSelect,
  onToggleOpen,
  savedPoints,
}: DistrictSidebarProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const [editingPointId, setEditingPointId] = useState<string | null>(null)
  const [editingPointName, setEditingPointName] = useState('')
  const [editingPointIcon, setEditingPointIcon] = useState<UserSavedPoint['icon']>('home')
  const [isEditingPointIconPickerOpen, setIsEditingPointIconPickerOpen] = useState(false)
  const [isDaftShortlistExpanded, setIsDaftShortlistExpanded] = useState(() => daftShortlist.length > 0)
  const [isDaftFormOpen, setIsDaftFormOpen] = useState(false)
  const [daftTitle, setDaftTitle] = useState('')
  const [daftAddress, setDaftAddress] = useState('')
  const [daftGoogleMapsUrl, setDaftGoogleMapsUrl] = useState('')
  const [daftUrl, setDaftUrl] = useState('')
  const [daftNotes, setDaftNotes] = useState('')
  const [daftNotice, setDaftNotice] = useState<string | null>(null)
  const [daftNoticeTone, setDaftNoticeTone] = useState<'neutral' | 'error'>('neutral')
  const [isSavedPointsExpanded, setIsSavedPointsExpanded] = useState(() => savedPoints.length > 0)
  const [isSavedPointsInfoOpen, setIsSavedPointsInfoOpen] = useState(false)
  const [isSavedPointsMenuOpen, setIsSavedPointsMenuOpen] = useState(false)
  const [savedPointsNotice, setSavedPointsNotice] = useState<string | null>(null)
  const [savedPointsNoticeTone, setSavedPointsNoticeTone] = useState<'neutral' | 'error'>(
    'neutral',
  )
  const [expandedDistrictIds, setExpandedDistrictIds] = useState<Set<string>>(
    () => new Set(selectedDistrictId ? [selectedDistrictId] : []),
  )
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const [filtersOpen, setFiltersOpen] = useState(() =>
    window.matchMedia('(min-width: 981px) and (min-height: 920px)').matches,
  )
  const normalizedQuery = searchTerm.trim().toLowerCase()
  const routingKey = /^d0[1-9]$/.test(normalizedQuery) ? normalizedQuery.replace('d0', 'd') : null
  const [collapsedMatches, setCollapsedMatches] = useState(new Set<string>())
  const matchedDistrictIds = new Set<string>()
  const visibleDistricts = districts.flatMap((district) => {
    if (!normalizedQuery) return [district]
    if (routingKey) return district.shortName.toLowerCase() === routingKey ? [district] : []

    const matchesDistrict =
      district.name.toLowerCase().includes(normalizedQuery) ||
      district.shortName.toLowerCase().includes(normalizedQuery) ||
      district.aliases.some((alias) => alias.toLowerCase().includes(normalizedQuery))

    const subareas = district.subareas.filter((subarea) =>
      subarea.name.toLowerCase().includes(normalizedQuery),
    )
    if (subareas.length && (!matchesDistrict || subareas.some(
      (subarea) => subarea.name.toLowerCase() === normalizedQuery,
    ))) {
      matchedDistrictIds.add(district.id)
      return [{ ...district, subareas }]
    }
    return matchesDistrict ? [district] : []
  })
  const visibleSavedPoints = savedPoints.filter((point) => {
    if (!normalizedQuery) {
      return true
    }

    const districtName = point.districtId ? districtMetaById[point.districtId]?.name ?? '' : ''
    const iconLabel = getUserPointIconDefinition(point.icon).label

    return (
      point.name.toLowerCase().includes(normalizedQuery) ||
      districtName.toLowerCase().includes(normalizedQuery) ||
      iconLabel.toLowerCase().includes(normalizedQuery)
    )
  })
  const visibleDaftItems = daftShortlist.filter((item) => {
    if (!normalizedQuery) {
      return true
    }

    const districtName = item.districtId ? districtMetaById[item.districtId]?.name ?? '' : ''

    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.address.toLowerCase().includes(normalizedQuery) ||
      item.notes?.toLowerCase().includes(normalizedQuery) ||
      districtName.toLowerCase().includes(normalizedQuery)
    )
  })

  useEffect(() => {
    if (!selectedDistrictId) {
      return
    }

    setExpandedDistrictIds((current) => {
      if (current.has(selectedDistrictId)) {
        return current
      }

      const next = new Set(current)
      next.add(selectedDistrictId)
      return next
    })
  }, [selectedDistrictId])

  useEffect(() => {
    if (!selectedSavedPointId) {
      return
    }

    setIsSavedPointsExpanded(true)
  }, [selectedSavedPointId])

  useEffect(() => {
    if (!selectedDaftItemId) {
      return
    }

    setIsDaftShortlistExpanded(true)
  }, [selectedDaftItemId])

  useEffect(() => {
    if (!daftNotice || daftNoticeTone === 'error') {
      return
    }

    const timerId = window.setTimeout(() => {
      setDaftNotice(null)
      setDaftNoticeTone('neutral')
    }, 3000)

    return () => {
      window.clearTimeout(timerId)
    }
  }, [daftNotice, daftNoticeTone])

  useEffect(() => {
    if (!savedPointsNotice) {
      return
    }

    const timerId = window.setTimeout(() => {
      setSavedPointsNotice(null)
      setSavedPointsNoticeTone('neutral')
    }, 2600)

    return () => {
      window.clearTimeout(timerId)
    }
  }, [savedPointsNotice])

  function toggleExpanded(districtId: string, matchedPlaces: boolean) {
    const update = matchedPlaces ? setCollapsedMatches : setExpandedDistrictIds
    update((current) => {
      const next = new Set(current)
      if (next.has(districtId)) {
        next.delete(districtId)
      } else {
        next.add(districtId)
      }
      return next
    })
  }

  function startSavedPointEdit(point: UserSavedPoint) {
    setEditingPointId(point.id)
    setEditingPointName(point.name)
    setEditingPointIcon(point.icon)
    setIsEditingPointIconPickerOpen(false)
    setIsSavedPointsExpanded(true)
    setIsSavedPointsMenuOpen(false)
    setSavedPointsNotice(null)
  }

  function cancelSavedPointEdit() {
    setEditingPointId(null)
    setEditingPointName('')
    setEditingPointIcon('home')
    setIsEditingPointIconPickerOpen(false)
  }

  function normalizeExternalUrl(rawUrl: string, expectedHost: string): string | null {
    try {
      const parsed = new URL(rawUrl.trim())
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return null
      }

      if (parsed.hostname !== expectedHost && !parsed.hostname.endsWith(`.${expectedHost}`)) {
        return null
      }

      return parsed.toString()
    } catch {
      return null
    }
  }

  function getDaftFallbackTitle(normalizedUrl: string): string {
    try {
      const parsed = new URL(normalizedUrl)
      const segment = parsed.pathname
        .split('/')
        .filter(Boolean)
        .reverse()
        .find((part) => !/^\d+$/.test(part))

      if (!segment) {
        return 'Daft listing'
      }

      return segment
        .replace(/[-_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/\b\w/g, (letter) => letter.toUpperCase()) || 'Daft listing'
    } catch {
      return 'Daft listing'
    }
  }

  function resetDaftForm() {
    setDaftTitle('')
    setDaftAddress('')
    setDaftGoogleMapsUrl('')
    setDaftUrl('')
    setDaftNotes('')
  }

  function handleDaftSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const address = daftAddress.trim()
    const parsedCoordinates = parseCoordinateInput(daftGoogleMapsUrl)
    const normalizedDaftUrl = normalizeExternalUrl(daftUrl, 'daft.ie')

    if (!parsedCoordinates) {
      setDaftNotice('Paste a Google Maps URL or lat/lng pair for the listing.')
      setDaftNoticeTone('error')
      return
    }

    if (!normalizedDaftUrl) {
      setDaftNotice('Paste a valid Daft.ie listing URL.')
      setDaftNoticeTone('error')
      return
    }

    const title = daftTitle.trim() || address || getDaftFallbackTitle(normalizedDaftUrl)

    onDaftItemCreate({
      address,
      coordinates: parsedCoordinates.coordinates,
      daftUrl: normalizedDaftUrl,
      googleMapsUrl: createCoordinateGoogleMapsUrl(parsedCoordinates.coordinates, 17),
      notes: daftNotes.trim() || undefined,
      title,
    })
    resetDaftForm()
    setIsDaftFormOpen(false)
    setIsDaftShortlistExpanded(true)
    setDaftNotice('Daft listing added.')
    setDaftNoticeTone('neutral')
  }

  function handleDaftDelete(item: DaftShortlistItem) {
    if (!window.confirm(`Delete "${item.title}" from Daft shortlist?`)) {
      return
    }

    onDaftItemDelete(item.id)
    setDaftNotice(`Deleted "${item.title}".`)
    setDaftNoticeTone('neutral')
  }

  function closeDaftForm() {
    resetDaftForm()
    setIsDaftFormOpen(false)
    setDaftNotice(null)
  }

  function handleSavedPointUpdateSubmit(point: UserSavedPoint) {
    const trimmedName = editingPointName.trim()
    if (!trimmedName) {
      setSavedPointsNotice('Add a label before saving changes.')
      setSavedPointsNoticeTone('error')
      return
    }

    onSavedPointUpdate(point.id, {
      coordinates: point.coordinates,
      icon: editingPointIcon,
      name: trimmedName,
    })
    cancelSavedPointEdit()
    setSavedPointsNotice('Saved point updated.')
    setSavedPointsNoticeTone('neutral')
  }

  function handleSavedPointDelete(point: UserSavedPoint) {
    if (!onSavedPointDelete(point.id)) {
      return
    }

    if (editingPointId === point.id) {
      cancelSavedPointEdit()
    }

    setSavedPointsNotice(`Deleted "${point.name}".`)
    setSavedPointsNoticeTone('neutral')
  }

  function handleSavedPointsExport() {
    if (savedPoints.length === 0) {
      setSavedPointsNotice('There are no saved points to export yet.')
      setSavedPointsNoticeTone('error')
      return
    }

    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      points: savedPoints.map((point) => ({
        name: point.name,
        icon: point.icon,
        coordinates: point.coordinates,
      })),
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'dublin-map-saved-points.json'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
    setSavedPointsNotice('Saved points exported to JSON.')
    setSavedPointsNoticeTone('neutral')
    setIsSavedPointsMenuOpen(false)
  }

  async function handleSavedPointsImportFromFile(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) {
      return
    }

    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const rawPoints: unknown[] | null = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.points)
          ? parsed.points
          : null

      if (!rawPoints) {
        throw new Error('Invalid file structure.')
      }

      const importedPoints = rawPoints.map((item, index) => {
        if (
          !item || typeof item !== 'object' ||
          !('name' in item) || typeof item.name !== 'string' || !item.name.trim() ||
          !('coordinates' in item) || !isCoordinatePair(item.coordinates) ||
          !('icon' in item) || !isUserPointIconKey(item.icon)
        ) {
          throw new Error(`Invalid point #${index + 1}. Nothing imported.`)
        }
        return { name: item.name.trim(), coordinates: item.coordinates, icon: item.icon }
      })

      if (!importedPoints.length) {
        throw new Error('No saved points found in the file.')
      }

      if (savedPoints.length && !window.confirm(
        `Replace all saved points (${savedPoints.length}) with the imported list (${importedPoints.length})?`,
      )) {
        return
      }

      onSavedPointImport(importedPoints)
      cancelSavedPointEdit()
      setSavedPointsNotice(`Imported ${importedPoints.length} saved point${importedPoints.length === 1 ? '' : 's'}.`)
      setSavedPointsNoticeTone('neutral')
      setIsSavedPointsExpanded(true)
      setIsSavedPointsMenuOpen(false)
    } catch (error) {
      setIsSavedPointsMenuOpen(false)
      setSavedPointsNotice(
        error instanceof Error ? error.message : 'Failed to import saved points.',
      )
      setSavedPointsNoticeTone('error')
    }
  }

  function getTypeBadgeLabel(zoneType: DistrictWithSubareas['zoneType']) {
    return zoneType === 'routing-key' ? 'Routing key' : null
  }

  function getSubareaKindLabel(kind: DistrictSubarea['kind']) {
    if (kind === 'street') {
      return 'Street'
    }

    if (kind === 'point') {
      return 'Place'
    }

    return 'Neighborhood'
  }

  function getSubareaMapLabel(subarea: DistrictSubarea) {
    return `Open ${subarea.name} in Google Maps`
  }

  function getActiveSortMetric(
    district: DistrictWithSubareas,
  ): { key: 'overall' | DistrictMetricKey; label: string; value: string } | null {
    if (sortMode === 'postal') {
      return null
    }

    if (sortMode === 'overall') {
      return {
        key: 'overall',
        label: 'Fit score',
        value: `${getOverallScore(district.ratings).toFixed(1)}`,
      }
    }

    return {
      key: sortMode,
      label: ratingMetricLabels[sortMode],
      value: `${clampRating(district.ratings.metrics[sortMode])}`,
    }
  }

  function formatFilterScore(score: number) {
    return score.toFixed(1)
  }

  function handleScoreMinChange(value: string) {
    const min = Math.min(Number(value), scoreRange.max)
    onScoreRangeChange({
      ...scoreRange,
      min,
    })
  }

  function handleScoreMaxChange(value: string) {
    const max = Math.max(Number(value), scoreRange.min)
    onScoreRangeChange({
      ...scoreRange,
      max,
    })
  }

  const hasCustomFilters =
    !isDefaultScoreRange(scoreRange) ||
    selectedLifestyleTags.length > 0 ||
    sortMode !== 'postal'
  const visiblePlacesCount = visibleDistricts.reduce((sum, district) => sum + district.subareas.length, 0)
  const isAllScoresSelected = isDefaultScoreRange(scoreRange)
  const scoreRangeLabel = `${formatFilterScore(scoreRange.min)}-${formatFilterScore(scoreRange.max)}`
  const scoreRangeSpan = SCORE_RANGE_MAX - SCORE_RANGE_MIN
  const scoreRangeTrackStyle = {
    '--score-min': `${((scoreRange.min - SCORE_RANGE_MIN) / scoreRangeSpan) * 100}%`,
    '--score-max': `${((scoreRange.max - SCORE_RANGE_MIN) / scoreRangeSpan) * 100}%`,
  } as CSSProperties & Record<'--score-min' | '--score-max', string>

  function isScorePresetSelected(range: DistrictScoreRange) {
    return scoreRange.min === range.min && scoreRange.max === range.max
  }

  return (
    <>
      <aside className="sidebar" inert={!isOpen} data-open={isOpen} data-testid="sidebar">
      <header className="sidebar__header">
        <div className="sidebar__header-top">
          <div>
            <p className="sidebar__eyebrow">Dublin map</p>
            <h1>Postal areas</h1>
          </div>

          <button
            type="button"
            className="sidebar__collapse"
            data-testid="sidebar-toggle-hide"
            onClick={onToggleOpen}
          >
            Hide
          </button>
        </div>

        <div className="sidebar__summary">
          <p className="sidebar__meta-line" data-testid="sidebar-meta">
            {visibleDistricts.length} {visibleDistricts.length === 1 ? 'area' : 'areas'} ·{' '}
            {visiblePlacesCount} {visiblePlacesCount === 1 ? 'place' : 'places'}
          </p>
          <button
            type="button"
            className="filter-chip"
            aria-controls="district-filters"
            aria-expanded={filtersOpen}
            data-active={hasCustomFilters}
            data-testid="filters-toggle"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            {hasCustomFilters ? 'Filters on' : 'Filters'} {filtersOpen ? '−' : '+'}
          </button>
        </div>

        <div className="explore-entry">
          <button aria-label="Places" onClick={() => onExplore('places')}>Places</button>
          <button aria-label="Walks" onClick={() => onExplore('walks')}>Walks</button>
        </div>
        <div className="sidebar__controls">
          <div id="district-filters" hidden={!filtersOpen}>
            <div className="sidebar__filter-block">
              <div className="sidebar__filter-head">
                <span className="search-field__label">Fit score</span>
                {hasCustomFilters ? (
                  <button
                    type="button"
                    className="sidebar__filter-reset"
                    data-testid="filters-reset"
                    onClick={onResetFilters}
                  >
                    Reset
                  </button>
                ) : null}
              </div>

              <div className="sidebar__chip-row sidebar__chip-row--preset">
                <button
                  type="button"
                  className="filter-chip filter-chip--preset"
                  data-active={isAllScoresSelected}
                  data-testid="score-preset-all"
                  onClick={() => onScorePresetSelect('all')}
                >
                  All
                </button>
                {TIER_SCORE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="filter-chip filter-chip--grade"
                    data-active={isScorePresetSelected(preset.range)}
                    data-grade={preset.id === 'b-plus' ? 'b' : preset.label.toLowerCase()}
                    data-testid={`score-preset-${preset.id}`}
                    onClick={() => onScorePresetSelect(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="score-range-filter" data-testid="score-range-filter">
                <div className="score-range-filter__readout">
                  <strong data-testid="score-range-value">{scoreRangeLabel}</strong>
                </div>

                <div className="score-range-filter__range" style={scoreRangeTrackStyle}>
                  <input
                    aria-label="Minimum fit score"
                    className="score-range-filter__input score-range-filter__input--min"
                    data-testid="score-range-min"
                    max={SCORE_RANGE_MAX}
                    min={SCORE_RANGE_MIN}
                    step={SCORE_RANGE_STEP}
                    type="range"
                    value={scoreRange.min}
                    onChange={(event) => handleScoreMinChange(event.target.value)}
                  />
                  <input
                    aria-label="Maximum fit score"
                    className="score-range-filter__input score-range-filter__input--max"
                    data-testid="score-range-max"
                    max={SCORE_RANGE_MAX}
                    min={SCORE_RANGE_MIN}
                    step={SCORE_RANGE_STEP}
                    type="range"
                    value={scoreRange.max}
                    onChange={(event) => handleScoreMaxChange(event.target.value)}
                  />
                  <span
                    className="score-range-filter__handle score-range-filter__handle--min"
                    aria-hidden="true"
                  />
                  <span
                    className="score-range-filter__handle score-range-filter__handle--max"
                    aria-hidden="true"
                  />
                </div>

                <div className="score-range-filter__scale" aria-hidden="true">
                  <span>{SCORE_RANGE_MIN}</span>
                  <span>{SCORE_RANGE_MAX}</span>
                </div>
              </div>
            </div>

            <div className="sidebar__filter-block">
              <div className="sidebar__filter-head sidebar__filter-head--stacked">
                <span className="search-field__label">Lifestyle</span>
                <small>Selected tags must all match.</small>
              </div>

              <div className="sidebar__chip-row">
                {(Object.keys(lifestyleTagLabels) as DistrictLifestyleTag[]).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="filter-chip"
                    data-active={selectedLifestyleTags.includes(tag)}
                    data-testid={`tag-toggle-${tag}`}
                    onClick={() => onLifestyleTagToggle(tag)}
                  >
                    {lifestyleTagLabels[tag]}
                  </button>
                ))}
              </div>
            </div>

            <div className="sidebar__selects sidebar__selects--single">
              <label className="select-field">
                <span>Sort</span>
                <select
                  value={sortMode}
                  data-testid="sort-mode"
                  onChange={(event) =>
                    onSortModeChange(event.target.value as DistrictSortMode)
                  }
                >
                  <option value="postal">Postal order</option>
                  <option value="overall">Best overall</option>
                  <option value="safety">Best safety</option>
                  <option value="transit">Best transport</option>
                  <option value="parks">Best green</option>
                  <option value="schools">Best schools</option>
                  <option value="amenities">Best amenities</option>
                  <option value="value">Best value</option>
                </select>
              </label>
            </div>
          </div>

          <label className="search-field">
            <span className="search-field__label">Search</span>
            <input
              type="search"
              aria-label="Search"
              placeholder="D6, A94, Malahide..."
              value={searchTerm}
              onChange={(event) => {
                setSearchTerm(event.target.value)
                setCollapsedMatches(new Set())
              }}
            />
          </label>
        </div>
      </header>

      <div className="sidebar__list" data-testid="district-sidebar">
        {visibleDaftItems.length === 0 && visibleSavedPoints.length === 0 && visibleDistricts.length === 0 ? (
          <div className="sidebar__empty-state">
            No shortlist items, saved points or postal areas match the current filters.
          </div>
        ) : null}

        <section className="saved-points-card daft-shortlist-card" data-testid="daft-shortlist">
          <div className="saved-points-card__head">
            <button
              type="button"
              className="saved-points-card__summary"
              aria-expanded={isDaftShortlistExpanded}
              data-testid="daft-shortlist-toggle"
              onClick={() => setIsDaftShortlistExpanded((current) => !current)}
            >
              <strong>Daft shortlist</strong>
            </button>

            <div className="saved-points-card__head-actions">
              <span className="saved-points-card__count">{daftShortlist.length}</span>
              <button
                type="button"
                className="saved-points-card__icon-button"
                aria-expanded={isDaftFormOpen}
                aria-label="Add Daft listing"
                data-testid="daft-shortlist-add"
                onClick={() => {
                  setIsDaftFormOpen((current) => !current)
                  setIsDaftShortlistExpanded(true)
                  setDaftNotice(null)
                }}
              >
                +
              </button>
              <button
                type="button"
                className="saved-points-card__icon-button"
                aria-label={isDaftShortlistExpanded ? 'Collapse Daft shortlist' : 'Expand Daft shortlist'}
                onClick={() => setIsDaftShortlistExpanded((current) => !current)}
              >
                <svg
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                  style={{
                    transform: isDaftShortlistExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                  }}
                >
                  <path
                    d="m4 6 4 4 4-4"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.4"
                  />
                </svg>
              </button>
            </div>
          </div>

          {daftNotice && !isDaftFormOpen ? (
            <p className="saved-points-card__notice" data-tone={daftNoticeTone}>
              {daftNotice}
            </p>
          ) : null}

          {isDaftShortlistExpanded && daftShortlist.length === 0 && !isDaftFormOpen ? (
            <p className="saved-points-card__empty">
              No Daft listings yet.
            </p>
          ) : null}

          {isDaftShortlistExpanded && visibleDaftItems.length > 0 ? (
            <div className="saved-points-list">
              {visibleDaftItems.map((item) => {
                const district = item.districtId ? districtMetaById[item.districtId] ?? null : null
                const districtBadge = district?.shortName ?? 'Out'
                const itemGoogleMapsUrl = createCoordinateGoogleMapsUrl(item.coordinates, 17)

                return (
                  <div
                    key={item.id}
                    className="saved-points-list__row"
                    data-selected={selectedDaftItemId === item.id}
                  >
                    <div className="saved-points-list__item">
                      <button
                        type="button"
                        className="saved-points-list__button saved-points-list__button--inline"
                        data-testid={`daft-item-button-${item.id}`}
                        onClick={() => onDaftItemSelect(item.id)}
                      >
                        <span className="saved-points-list__icon saved-points-list__icon--daft">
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

                        <span className="saved-points-list__main-inline">
                          <span className="saved-points-list__name">{item.title}</span>
                          <span className="saved-points-list__meta">{districtBadge}</span>
                        </span>
                      </button>

                      <div className="saved-points-list__actions">
                        <a
                          className="saved-points-list__action-icon"
                          aria-label={`Open ${item.title} on Daft.ie`}
                          data-testid={`daft-item-daft-${item.id}`}
                          href={item.daftUrl}
                          rel="noreferrer"
                          target="_blank"
                          title="Open Daft"
                        >
                          <svg viewBox="0 0 16 16" aria-hidden="true">
                            <path
                              d="M2.7 7.2 8 3l5.3 4.2v5.4a1 1 0 0 1-1 1h-2.4V9.4H6.1v4.2H3.7a1 1 0 0 1-1-1V7.2Z"
                              fill="none"
                              stroke="currentColor"
                              strokeLinejoin="round"
                              strokeWidth="1.2"
                            />
                          </svg>
                        </a>
                        <button
                          type="button"
                          className="saved-points-list__action-icon saved-points-list__action-icon--danger"
                          aria-label={`Delete ${item.title}`}
                          data-testid={`daft-item-delete-${item.id}`}
                          title="Delete"
                          onClick={() => handleDaftDelete(item)}
                        >
                          <svg viewBox="0 0 16 16" aria-hidden="true">
                            <path
                              d="M3.8 4.6h8.4M6.2 4.6V3.5c0-.5.4-.9.9-.9h1.8c.5 0 .9.4.9.9v1.1M5 4.6v7.2c0 .6.4 1 1 1h4c.6 0 1-.4 1-1V4.6M6.8 6.4v4.5M9.2 6.4v4.5"
                              fill="none"
                              stroke="currentColor"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="1.2"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>

                    <a
                      className="saved-points-list__map-action subarea-list__map-action"
                      aria-label={`Open ${item.title} in Google Maps`}
                      data-testid={`daft-item-map-${item.id}`}
                      data-tooltip="Open in Google Maps"
                      href={itemGoogleMapsUrl}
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

                    {item.address ? (
                      <p className="daft-shortlist-item__address">{item.address}</p>
                    ) : null}
                    {item.notes ? (
                      <p className="daft-shortlist-item__notes">{item.notes}</p>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : null}
        </section>

        <section className="saved-points-card" data-testid="saved-points">
          <div className="saved-points-card__head">
            <button
              type="button"
              className="saved-points-card__summary"
              aria-expanded={isSavedPointsExpanded}
              data-testid="saved-points-toggle"
              onClick={() => setIsSavedPointsExpanded((current) => !current)}
            >
              <strong>Saved points</strong>
            </button>

            <div className="saved-points-card__head-actions">
              <span className="saved-points-card__count">{savedPoints.length}</span>
              <button
                type="button"
                className="saved-points-card__icon-button"
                aria-expanded={isSavedPointsInfoOpen}
                aria-label="What are saved points?"
                data-testid="saved-points-info"
                onClick={() => {
                  setIsSavedPointsInfoOpen((current) => !current)
                  setIsSavedPointsMenuOpen(false)
                }}
              >
                ?
              </button>
              <div className="saved-points-card__menu-shell">
                <button
                  type="button"
                  className="saved-points-card__icon-button"
                  aria-expanded={isSavedPointsMenuOpen}
                  aria-label="Saved points options"
                  data-testid="saved-points-options"
                  onClick={() => {
                    setIsSavedPointsMenuOpen((current) => !current)
                    setIsSavedPointsInfoOpen(false)
                  }}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <circle cx="3" cy="8" r="1.2" fill="currentColor" />
                    <circle cx="8" cy="8" r="1.2" fill="currentColor" />
                    <circle cx="13" cy="8" r="1.2" fill="currentColor" />
                  </svg>
                </button>

                {isSavedPointsMenuOpen ? (
                  <div className="saved-points-card__menu" data-testid="saved-points-menu">
                    <button
                      type="button"
                      className="saved-points-card__menu-action"
                      data-testid="saved-points-export"
                      onClick={handleSavedPointsExport}
                    >
                      Export
                    </button>
                    <button
                      type="button"
                      className="saved-points-card__menu-action"
                      data-testid="saved-points-import"
                      onClick={() => importInputRef.current?.click()}
                    >
                      Import
                    </button>
                    <button
                      type="button"
                      className="saved-points-card__menu-action saved-points-card__menu-action--danger"
                      data-testid="saved-points-clear"
                      onClick={() => {
                        if (savedPoints.length === 0) {
                          setSavedPointsNotice('There are no saved points to clear.')
                          setSavedPointsNoticeTone('error')
                          setIsSavedPointsMenuOpen(false)
                          return
                        }

                        if (!window.confirm('Delete all saved points from this browser?')) {
                          return
                        }

                        cancelSavedPointEdit()
                        onSavedPointClear()
                        setSavedPointsNotice('Saved points cleared.')
                        setSavedPointsNoticeTone('neutral')
                        setIsSavedPointsMenuOpen(false)
                      }}
                    >
                      Clear all
                    </button>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                className="saved-points-card__icon-button"
                aria-label={isSavedPointsExpanded ? 'Collapse saved points' : 'Expand saved points'}
                onClick={() => setIsSavedPointsExpanded((current) => !current)}
              >
                <svg
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                  style={{
                    transform: isSavedPointsExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                  }}
                >
                  <path
                    d="m4 6 4 4 4-4"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.4"
                  />
                </svg>
              </button>
            </div>

            <input
              ref={importInputRef}
              accept="application/json"
              className="saved-points-card__file-input"
              type="file"
              onChange={handleSavedPointsImportFromFile}
            />
          </div>

          {isSavedPointsInfoOpen ? (
            <div className="saved-points-card__popover" data-testid="saved-points-help">
              Right-click the map to save home, office or shortlist spots locally in this browser.
            </div>
          ) : null}

          {savedPointsNotice ? (
            <p className="saved-points-card__notice" data-tone={savedPointsNoticeTone}>
              {savedPointsNotice}
            </p>
          ) : null}

          {isSavedPointsExpanded && savedPoints.length === 0 ? (
            <p className="saved-points-card__empty">
              No saved points yet.
            </p>
          ) : null}

          {isSavedPointsExpanded && savedPoints.length > 0 && visibleSavedPoints.length > 0 ? (
            <div className="saved-points-list">
              {visibleSavedPoints.map((point) => {
                const icon = getUserPointIconDefinition(point.icon)
                const district = point.districtId ? districtMetaById[point.districtId] ?? null : null
                const districtBadge = district?.shortName ?? 'Out'
                const pointGoogleMapsUrl = createCoordinateGoogleMapsUrl(point.coordinates, 17)

                return (
                  <div
                    key={point.id}
                    className="saved-points-list__row"
                    data-selected={selectedSavedPointId === point.id}
                  >
                    <div className="saved-points-list__item">
                      <button
                        type="button"
                        className="saved-points-list__button saved-points-list__button--inline"
                        data-testid={`saved-point-button-${point.id}`}
                        onClick={() => onSavedPointSelect(point.id)}
                      >
                        <span
                          className="saved-points-list__icon"
                          style={{
                            backgroundColor: icon.background,
                            color: icon.color,
                          }}
                        >
                          <UserPointIcon className="saved-points-list__glyph" iconKey={point.icon} />
                        </span>

                        <span className="saved-points-list__main-inline">
                          <span className="saved-points-list__name">{point.name}</span>
                          <span className="saved-points-list__meta">{districtBadge}</span>
                        </span>
                      </button>

                      <div className="saved-points-list__actions">
                        <button
                          type="button"
                          className="saved-points-list__action-icon"
                          aria-label={`Edit ${point.name}`}
                          data-testid={`saved-point-edit-${point.id}`}
                          title="Edit"
                          onClick={() => startSavedPointEdit(point)}
                        >
                          <svg viewBox="0 0 16 16" aria-hidden="true">
                            <path
                              d="M3 11.8V13h1.2l6.5-6.5-1.2-1.2L3 11.8Zm8.4-7.9 1.2 1.2.7-.7a.85.85 0 0 0 0-1.2l-.1-.1a.85.85 0 0 0-1.2 0l-.6.8Z"
                              fill="none"
                              stroke="currentColor"
                              strokeLinejoin="round"
                              strokeWidth="1.2"
                            />
                          </svg>
                        </button>

                        <button
                          type="button"
                          className="saved-points-list__action-icon saved-points-list__action-icon--danger"
                          aria-label={`Delete ${point.name}`}
                          data-testid={`saved-point-delete-${point.id}`}
                          title="Delete"
                          onClick={() => handleSavedPointDelete(point)}
                        >
                          <svg viewBox="0 0 16 16" aria-hidden="true">
                            <path
                              d="M3.8 4.6h8.4M6.2 4.6V3.5c0-.5.4-.9.9-.9h1.8c.5 0 .9.4.9.9v1.1M5 4.6v7.2c0 .6.4 1 1 1h4c.6 0 1-.4 1-1V4.6M6.8 6.4v4.5M9.2 6.4v4.5"
                              fill="none"
                              stroke="currentColor"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="1.2"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>

                    <a
                      className="saved-points-list__map-action subarea-list__map-action"
                      aria-label={`Open ${point.name} in Google Maps`}
                      data-testid={`saved-point-map-${point.id}`}
                      data-tooltip="Open in Google Maps"
                      href={pointGoogleMapsUrl}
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
                        <circle
                          cx="8"
                          cy="7"
                          r="1.35"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.2"
                        />
                      </svg>
                    </a>

                    {editingPointId === point.id ? (
                      <div className="saved-points-editor" data-testid={`saved-point-editor-${point.id}`}>
                        <div className="saved-points-editor__icon-control">
                          <button
                            type="button"
                            className="saved-points-editor__icon-trigger"
                            aria-expanded={isEditingPointIconPickerOpen}
                            aria-label={`Selected icon: ${getUserPointIconDefinition(editingPointIcon).label}`}
                            data-testid={`saved-point-icon-trigger-${point.id}`}
                            onClick={() =>
                              setIsEditingPointIconPickerOpen((current) => !current)
                            }
                          >
                            <span
                              className="saved-points-editor__icon-swatch"
                              style={{
                                backgroundColor: getUserPointIconDefinition(editingPointIcon).background,
                                color: getUserPointIconDefinition(editingPointIcon).color,
                              }}
                            >
                              <UserPointIcon
                                className="saved-points-editor__icon-glyph"
                                iconKey={editingPointIcon}
                              />
                            </span>
                          </button>

                          <input
                            className="saved-points-editor__icon-input"
                            data-testid={`saved-point-name-${point.id}`}
                            placeholder="Saved point label"
                            type="text"
                            value={editingPointName}
                            onChange={(event) => setEditingPointName(event.target.value)}
                          />

                          {isEditingPointIconPickerOpen ? (
                            <div className="saved-points-editor__icon-panel">
                              {userPointIconOptions.map((iconOption) => (
                                <button
                                  key={iconOption.key}
                                  type="button"
                                  className="saved-points-editor__icon"
                                  aria-label={`Use ${iconOption.label} icon`}
                                  data-active={editingPointIcon === iconOption.key}
                                  data-testid={`saved-point-icon-${point.id}-${iconOption.key}`}
                                  title={iconOption.label}
                                  onClick={() => {
                                    setEditingPointIcon(iconOption.key)
                                    setIsEditingPointIconPickerOpen(false)
                                  }}
                                >
                                  <span
                                    className="saved-points-editor__icon-swatch"
                                    style={{
                                      backgroundColor: iconOption.background,
                                      color: iconOption.color,
                                    }}
                                  >
                                    <UserPointIcon
                                      className="saved-points-editor__icon-glyph"
                                      iconKey={iconOption.key}
                                    />
                                  </span>
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>

                        <div className="saved-points-editor__actions">
                          <button
                            type="button"
                            className="saved-points-editor__action saved-points-editor__action--primary"
                            data-testid={`saved-point-save-${point.id}`}
                            onClick={() => handleSavedPointUpdateSubmit(point)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="saved-points-editor__action"
                            onClick={cancelSavedPointEdit}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : null}

          {isSavedPointsExpanded && savedPoints.length > 0 && visibleSavedPoints.length === 0 ? (
            <p className="saved-points-card__empty">
              No saved points match the current search.
            </p>
          ) : null}
        </section>

        {visibleDistricts.map((district) => {
          const matchedPlaces = matchedDistrictIds.has(district.id)
          const isExpanded = matchedPlaces
            ? !collapsedMatches.has(district.id)
            : expandedDistrictIds.has(district.id)
          const isSelected = selectedDistrictId === district.id
          const typeBadgeLabel = getTypeBadgeLabel(district.zoneType)
          const activeSortMetric = getActiveSortMetric(district)
          const tier = getOverallGrade(district.ratings)

          return (
            <section
              key={district.id}
              className="district-card"
              data-selected={isSelected}
            >
              <div className="district-card__head">
                <span
                  className="district-card__swatch"
                  style={{ backgroundColor: getDistrictColor(district.id) }}
                />

                <button
                  type="button"
                  className="district-card__button"
                  data-testid={`district-button-${district.id}`}
                  onClick={() => onDistrictSelect(district.id)}
                >
                  <span className="district-card__title-row">
                    <span className="district-card__title">{district.name}</span>
                  </span>
                </button>

                <div className="district-card__actions">
                  {typeBadgeLabel ? (
                    <span
                      className="district-card__sort-chip district-card__sort-chip--type"
                      title={typeBadgeLabel}
                    >
                      {typeBadgeLabel}
                    </span>
                  ) : null}

                  {activeSortMetric ? (
                    <span
                      className="district-card__sort-chip"
                      data-metric={activeSortMetric.key}
                      title={`${activeSortMetric.label} ${activeSortMetric.value}/5`}
                    >
                      {activeSortMetric.key === 'overall' ? (
                        <span className="district-card__sort-dot" aria-hidden="true" />
                      ) : (
                        <span className="metric-icon" aria-hidden="true">
                          <MetricIcon metricKey={activeSortMetric.key} />
                        </span>
                      )}
                      <span>{activeSortMetric.value}</span>
                    </span>
                  ) : null}

                  <span
                    className="grade-pill"
                    data-grade={tier.toLowerCase()}
                    title={`Tier ${tier}`}
                  >
                    {tier}
                  </span>

                  <button
                    type="button"
                    className="district-card__toggle"
                    aria-expanded={isExpanded}
                    aria-label={
                      isExpanded
                        ? `Collapse ${district.name}`
                        : `Expand ${district.name}`
                    }
                    onClick={() => toggleExpanded(district.id, matchedPlaces)}
                  >
                    {isExpanded ? '−' : '+'}
                  </button>
                </div>
              </div>

              {isExpanded ? (
                <div className="district-card__details">
                  {district.subareas.length > 0 ? (
                    <div className="subarea-list">
                      {district.subareas.map((subarea) => (
                        <div key={subarea.id} className="subarea-list__row">
                          <button
                            type="button"
                            className="subarea-list__item"
                            onClick={() => onSubareaSelect(subarea)}
                          >
                            <span className="subarea-list__main">
                              <span className="subarea-list__name">{subarea.name}</span>
                              <span className="subarea-list__badges">
                                <span className="subarea-list__meta">
                                  {getSubareaKindLabel(subarea.kind)}
                                  {!subarea.coordinates && ' · Area view'}
                                </span>
                              </span>
                            </span>

                            {subarea.note ? (
                              <span className="subarea-list__note">{subarea.note}</span>
                            ) : null}
                          </button>

                          <a
                            className="subarea-list__map-action"
                            aria-label={getSubareaMapLabel(subarea)}
                            data-tooltip="Open in Google Maps"
                            data-testid={`subarea-map-${subarea.id}`}
                            href={createSubareaGoogleMapsUrl(subarea, district)}
                            rel="noreferrer"
                            target="_blank"
                            title={getSubareaMapLabel(subarea)}
                          >
                            <svg viewBox="0 0 16 16" aria-hidden="true">
                              <path
                                d="M8 14c-2.4-2.8-3.8-5.1-3.8-7A3.8 3.8 0 0 1 8 3.2 3.8 3.8 0 0 1 11.8 7c0 1.9-1.4 4.2-3.8 7Z"
                                fill="none"
                                stroke="currentColor"
                                strokeLinejoin="round"
                                strokeWidth="1.2"
                              />
                              <circle
                                cx="8"
                                cy="7"
                                r="1.35"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.2"
                              />
                            </svg>
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="district-card__placeholder">
                      No subareas added yet.
                    </p>
                  )}
                </div>
              ) : null}
            </section>
          )
        })}
      </div>
      </aside>

      {isDaftFormOpen ? (
        <div
          className="daft-modal-backdrop"
          data-testid="daft-modal"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeDaftForm()
            }
          }}
        >
          <section
            className="daft-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="daft-modal-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') closeDaftForm()
            }}
          >
            <div className="daft-modal__header">
              <div>
                <p className="map-toolbar__eyebrow">Daft shortlist</p>
                <h2 id="daft-modal-title">Add listing</h2>
              </div>

              <button
                type="button"
                className="saved-points-card__icon-button"
                aria-label="Close Daft listing form"
                onClick={closeDaftForm}
              >
                x
              </button>
            </div>

            <form
              className="daft-shortlist-form daft-shortlist-form--modal"
              onSubmit={handleDaftSubmit}
              onChange={() => setDaftNotice(null)}
              noValidate
            >
              <input
                autoFocus
                aria-label="Google Maps URL or coordinates"
                data-testid="daft-google-maps"
                placeholder="Google Maps URL or 53.313808, -6.250009"
                type="text"
                value={daftGoogleMapsUrl}
                onChange={(event) => setDaftGoogleMapsUrl(event.target.value)}
              />
              <input
                aria-label="Daft.ie listing URL"
                data-testid="daft-url"
                placeholder="Daft.ie listing URL"
                type="url"
                value={daftUrl}
                onChange={(event) => setDaftUrl(event.target.value)}
              />
              <input
                aria-label="Label (optional)"
                data-testid="daft-title"
                placeholder="Label optional"
                type="text"
                value={daftTitle}
                onChange={(event) => setDaftTitle(event.target.value)}
              />
              <input
                aria-label="Address (optional)"
                data-testid="daft-address"
                placeholder="Address optional"
                type="text"
                value={daftAddress}
                onChange={(event) => setDaftAddress(event.target.value)}
              />
              <textarea
                aria-label="Notes (optional)"
                data-testid="daft-notes"
                placeholder="Notes optional"
                value={daftNotes}
                onChange={(event) => setDaftNotes(event.target.value)}
              />
              {daftNotice && (
                <p className="saved-points-card__notice" data-tone="error" role="alert">
                  {daftNotice}
                </p>
              )}
              <div className="saved-points-editor__actions">
                <button
                  type="submit"
                  className="saved-points-editor__action saved-points-editor__action--primary"
                  data-testid="daft-save"
                >
                  Add
                </button>
                <button
                  type="button"
                  className="saved-points-editor__action"
                  onClick={closeDaftForm}
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </>
  )
}
