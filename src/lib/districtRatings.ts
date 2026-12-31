import type {
  DistrictGrade,
  DistrictMetricKey,
  DistrictRatings,
  DistrictScoreRange,
  DistrictSortMode,
  DistrictWithSubareas,
} from '../types/districts'

export const SCORE_RANGE_MIN = 0
export const SCORE_RANGE_MAX = 5
export const SCORE_RANGE_STEP = 0.1
export const DEFAULT_SCORE_RANGE: DistrictScoreRange = {
  min: SCORE_RANGE_MIN,
  max: SCORE_RANGE_MAX,
}

export const ratingMetricOrder: DistrictMetricKey[] = [
  'safety',
  'transit',
  'parks',
  'schools',
  'amenities',
  'value',
]

export const ratingMetricLabels: Record<DistrictMetricKey, string> = {
  safety: 'Safety',
  transit: 'Transport',
  parks: 'Green',
  schools: 'Schools',
  amenities: 'Amenities',
  value: 'Value',
}

export const ratingMetricDescriptions: Record<DistrictMetricKey, string> = {
  safety: 'Subjective impression of day-to-day calm, independent of recorded crime counts.',
  transit: 'Public transport reach and commute convenience.',
  parks:
    'Usable public parks, beaches, seafront walks and outdoor green access from public OSM-tagged spaces, excluding private club land where tagged.',
  schools: 'Choice and perceived strength of nearby schools.',
  amenities: 'Shops, cafes, sports, groceries and everyday local convenience.',
  value: 'Balance between housing cost and overall quality of life.',
}

export const gradeDescriptions: Record<DistrictGrade, string> = {
  A: 'Strong shortlist',
  B: 'Good option',
  C: 'Mixed / address-specific',
  D: 'Needs caution',
}

const gradeRank: Record<DistrictGrade, number> = {
  A: 4,
  B: 3,
  C: 2,
  D: 1,
}

export function clampRating(score: number): number {
  return Math.max(0, Math.min(5, Math.round(score)))
}

export function clampScore(score: number): number {
  return Math.max(SCORE_RANGE_MIN, Math.min(SCORE_RANGE_MAX, Math.round(score * 10) / 10))
}

export function normalizeScoreRange(range: DistrictScoreRange): DistrictScoreRange {
  const min = clampScore(range.min)
  const max = clampScore(range.max)

  if (min > max) {
    return {
      min: max,
      max: min,
    }
  }

  return {
    min,
    max,
  }
}

export function isDefaultScoreRange(range: DistrictScoreRange): boolean {
  const normalized = normalizeScoreRange(range)
  return normalized.min === DEFAULT_SCORE_RANGE.min && normalized.max === DEFAULT_SCORE_RANGE.max
}

export function getOverallGradeTone(ratings: DistrictRatings): string {
  return getOverallGrade(ratings).toLowerCase()
}

export function getOverallScore(ratings: DistrictRatings): number {
  const total = ratingMetricOrder.reduce((sum, metricKey) => sum + ratings.metrics[metricKey], 0)
  return Math.round((total / ratingMetricOrder.length) * 10) / 10
}

export function getOverallGradeFromScore(score: number): DistrictGrade {
  if (score >= 3.7) {
    return 'A'
  }

  if (score >= 3.2) {
    return 'B'
  }

  if (score >= 2.6) {
    return 'C'
  }

  return 'D'
}

export function getOverallGrade(ratings: DistrictRatings): DistrictGrade {
  return getOverallGradeFromScore(getOverallScore(ratings))
}

export function getGradeDescription(grade: DistrictGrade): string {
  return gradeDescriptions[grade]
}

export function matchesScoreRange(score: number, range: DistrictScoreRange): boolean {
  const normalized = normalizeScoreRange(range)
  return score >= normalized.min && score <= normalized.max
}

export function sortDistricts(
  districts: DistrictWithSubareas[],
  sortMode: DistrictSortMode,
): DistrictWithSubareas[] {
  const sorted = [...districts]

  sorted.sort((left, right) => {
    if (sortMode === 'postal') {
      return left.sortOrder - right.sortOrder
    }

    if (sortMode === 'overall') {
      const gradeDiff =
        gradeRank[getOverallGrade(right.ratings)] - gradeRank[getOverallGrade(left.ratings)]
      if (gradeDiff !== 0) {
        return gradeDiff
      }

      const scoreDiff = getOverallScore(right.ratings) - getOverallScore(left.ratings)
      if (scoreDiff !== 0) {
        return scoreDiff
      }

      return left.sortOrder - right.sortOrder
    }

    const metricKey = sortMode
    const metricDiff = right.ratings.metrics[metricKey] - left.ratings.metrics[metricKey]
    if (metricDiff !== 0) {
      return metricDiff
    }

    return left.sortOrder - right.sortOrder
  })

  return sorted
}
