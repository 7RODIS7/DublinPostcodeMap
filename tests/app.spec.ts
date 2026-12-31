import { expect, test } from '@playwright/test'

async function installClipboardStub(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    let clipboardText = ''

    Object.defineProperty(window, '__copiedText', {
      configurable: true,
      get: () => clipboardText,
      set: (value) => {
        clipboardText = String(value)
      },
    })

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          ;(window as typeof window & { __copiedText: string }).__copiedText = text
        },
      },
    })
  })
}

async function setRangeInput(
  page: import('@playwright/test').Page,
  testId: string,
  value: string,
) {
  await page.getByTestId(testId).evaluate((element, nextValue) => {
    const input = element as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set

    setter?.call(input, nextValue)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, value)
}

test('loads the main map shell and postal area sidebar', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Postal areas' })).toBeVisible()
  await expect(page.getByTestId('district-sidebar')).toBeVisible()
  await expect(page.getByTestId('map-canvas')).toBeVisible()
  await expect(page.getByTestId('sidebar-meta')).toContainText('areas')
})

test('selecting a district updates the selection panel', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('district-button-dublin-6').click()

  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 6')
})

test('sidebar can be hidden and reopened', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('sidebar-toggle-hide').click()
  await expect(page.getByTestId('sidebar')).toHaveAttribute('data-open', 'false')
  await expect(page.getByTestId('sidebar-toggle-show')).toBeVisible()

  await page.getByTestId('sidebar-toggle-show').click()
  await expect(page.getByTestId('sidebar')).toHaveAttribute('data-open', 'true')
})

test('district labels can be hidden from map settings', async ({ page }) => {
  await page.goto('/')

  const labels = page.locator('[data-testid^="district-label-"]')
  await expect(labels.first()).toBeVisible()

  await page.getByTestId('settings-toggle').click()
  await expect(page.getByTestId('map-settings')).toBeVisible()
  await page.getByTestId('district-labels-toggle').click()

  await expect(labels).toHaveCount(0)
})

test('extended district labels can be enabled from map settings', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('settings-toggle').click()
  await page.getByTestId('district-label-mode-extended').click()

  await expect(page.getByTestId('district-label-dublin-1')).toContainText('2.8')
  await expect(page.getByTestId('district-label-dublin-11')).toContainText('2.8')
  await expect(page.getByTestId('district-label-dublin-11')).toContainText('2')
})

test('map display settings persist after reload', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('settings-toggle').click()
  await page.getByTestId('district-label-mode-extended').click()
  await page.locator('.map-settings__slider input').evaluate((element) => {
    const input = element as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set

    setter?.call(input, '0.31')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.getByText('31%')).toBeVisible()
  await page.getByTestId('district-labels-toggle').click()

  await page.reload()
  await page.getByTestId('settings-toggle').click()

  await expect(page.getByTestId('district-labels-toggle')).toHaveAttribute('data-active', 'false')
  await expect(page.locator('.map-settings__slider input')).toHaveValue('0.31')

  await page.getByTestId('district-labels-toggle').click()
  await expect(page.getByTestId('district-label-mode-extended')).toHaveAttribute('data-active', 'true')
})

test('transport overlay toggles are available and persist after reload', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('settings-toggle').click()
  await expect(page.getByTestId('transport-toggle-rail')).toHaveAttribute('data-active', 'true')
  await expect(page.getByTestId('transport-toggle-luas')).toHaveAttribute('data-active', 'true')
  await expect(page.getByTestId('transport-toggle-bus')).toHaveAttribute('data-active', 'false')
  await expect(page.getByTestId('transport-toggle-metro')).toHaveAttribute('data-active', 'false')

  await page.getByTestId('transport-toggle-bus').click()
  await page.getByTestId('transport-toggle-metro').click()
  await expect(page.getByTestId('transport-toggle-bus')).toHaveAttribute('data-active', 'true')
  await expect(page.getByTestId('transport-toggle-metro')).toHaveAttribute('data-active', 'true')

  await page.reload()
  await page.getByTestId('settings-toggle').click()
  await expect(page.getByTestId('transport-toggle-bus')).toHaveAttribute('data-active', 'true')
  await expect(page.getByTestId('transport-toggle-metro')).toHaveAttribute('data-active', 'true')
})

test('selection popover includes a Google Maps link for the chosen area', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('district-button-dublin-9').click()

  await expect(page.getByTestId('selection-google-maps')).toHaveAttribute(
    'href',
    /google\.com\/maps\/@\?api=1&map_action=map&center=.*&zoom=\d+/,
  )
  await expect(page.getByTestId('selection-google-maps')).toHaveAttribute(
    'data-tooltip',
    'Open in Google Maps',
  )
})

test('selection popover includes a Daft rent link for a Dublin district', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('district-button-dublin-9').click()

  await expect(page.getByTestId('selection-daft-rent')).toHaveAttribute(
    'href',
    'https://www.daft.ie/property-for-rent/dublin-9-dublin',
  )
  await expect(page.getByTestId('selection-daft-rent')).toHaveAttribute(
    'data-tooltip',
    'Open rent on Daft.ie',
  )
})

test('selection popover maps routing keys to curated Daft rent areas', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('district-button-routing-a94').click()

  await expect(page.getByTestId('selection-daft-rent')).toHaveAttribute(
    'href',
    'https://www.daft.ie/property-for-rent/blackrock-dublin',
  )
  await expect(page.getByTestId('selection-daft-rent')).toHaveAttribute(
    'title',
    'Open rent listings for Blackrock, Dublin on Daft.ie',
  )
})

test('sidebar expansion stays navigation-only without duplicate summary text', async ({
  page,
}) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Expand Dublin 1', exact: true }).click()

  await expect(page.getByText('Central and practical, but less calm as a residential base.')).toHaveCount(0)
  await expect(page.getByText('City core access')).toHaveCount(0)
  await expect(page.getByText('Abbey Street')).toBeVisible()
})

test('selection help explains rating metrics including Value', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('district-button-dublin-14').click()
  await page.getByLabel('Show score and area legend').click()

  await expect(page.getByTestId('selection-legend')).toContainText(
    'Value = Balance between housing cost and overall quality of life.',
  )
  await expect(page.getByTestId('selection-legend')).toContainText(
    'Amenities = Shops, cafes, sports, groceries and everyday local convenience.',
  )
  await expect(page.getByTestId('selection-legend')).toContainText(
    'Green = Usable public parks, beaches, seafront walks and outdoor green access from public OSM-tagged spaces, excluding private club land where tagged.',
  )
})

test('sidebar can sort districts by amenities', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('filters-toggle').click()

  await page.getByTestId('sort-mode').selectOption('amenities')

  await expect(page.getByTestId('district-button-dublin-1')).toBeVisible()
  await expect(page.locator('.district-card__sort-chip[data-metric=\"amenities\"]').first()).toBeVisible()
})

test('score range min can narrow the list to strong districts', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('filters-toggle').click()

  await setRangeInput(page, 'score-range-min', '3.7')

  await expect(page.getByTestId('score-range-value')).toHaveText('3.7-5.0')
  await expect(page.getByTestId('district-button-dublin-4')).toBeVisible()
  await expect(page.getByTestId('district-button-dublin-8')).toBeVisible()
  await expect(page.getByTestId('district-button-dublin-24')).toHaveCount(0)
})

test('score range max can focus lower scoring districts', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('filters-toggle').click()

  await setRangeInput(page, 'score-range-max', '3.1')

  await expect(page.getByTestId('score-range-value')).toHaveText('0.0-3.1')
  await expect(page.getByTestId('district-button-dublin-1')).toBeVisible()
  await expect(page.getByTestId('district-button-dublin-4')).toHaveCount(0)
  await expect(page.getByTestId('district-button-dublin-24')).toHaveCount(0)
})

test('tier score presets can quickly switch filter ranges', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('filters-toggle').click()

  await page.getByTestId('score-preset-a').click()

  await expect(page.getByTestId('score-range-value')).toHaveText('3.7-5.0')
  await expect(page.getByTestId('district-button-dublin-4')).toBeVisible()
  await expect(page.getByTestId('district-button-dublin-8')).toBeVisible()
  await expect(page.getByTestId('district-button-dublin-24')).toHaveCount(0)
  await expect(page.getByTestId('score-preset-a')).toHaveAttribute('data-active', 'true')
  await expect(page.getByTestId('score-preset-all')).toHaveAttribute('data-active', 'false')

  await page.getByTestId('score-preset-b-plus').click()

  await expect(page.getByTestId('score-range-value')).toHaveText('3.2-5.0')
  await expect(page.getByTestId('district-button-dublin-16')).toBeVisible()
  await expect(page.getByTestId('score-preset-b-plus')).toHaveAttribute('data-active', 'true')

  await page.getByTestId('score-preset-all').click()

  await expect(page.getByTestId('score-range-value')).toHaveText('0.0-5.0')
  await expect(page.getByTestId('district-button-dublin-24')).toBeVisible()
})

test('lifestyle tag filter can focus coastal districts', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('filters-toggle').click()

  await page.getByTestId('tag-toggle-coastal').click()

  await expect(page.getByTestId('district-button-dublin-13')).toBeVisible()
  await expect(page.getByTestId('district-button-routing-k36')).toBeVisible()
  await expect(page.getByTestId('district-button-dublin-11')).toHaveCount(0)
})

test('routing key areas appear in the list and selection panel', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('district-button-routing-a94').click()

  await expect(page.getByTestId('selected-district-name')).toHaveText('A94')
  await page.getByLabel('Show score and area legend').click()
  await expect(page.getByTestId('selection-legend')).toContainText(
    'A/K codes = outer Dublin and suburban postcode zones',
  )
})

test('south-east seam locations remain navigable under Dublin 18', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Expand Dublin 18', exact: true }).click()
  await page.getByText('Shanganagh Vale').click()

  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 18')
})

test('subarea list exposes an explicit Google Maps action', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Expand Dublin 18', exact: true }).click()
  await expect(page.getByTestId('subarea-map-shanganagh-vale')).toHaveAttribute(
    'href',
    /google\.com\/maps\/@\?api=1&map_action=map&center=53\.2526,-6\.1404&zoom=16/,
  )
  await expect(page.getByTestId('subarea-map-shanganagh-vale')).toHaveAttribute(
    'data-tooltip',
    'Open in Google Maps',
  )
})

test('coordinate search accepts plain lat/lng pairs and syncs selection', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('coordinates-toggle').click()
  await page.getByTestId('coordinate-search-input').fill('53.2526, -6.1404')
  await page.getByTestId('coordinate-search-submit').click()

  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 18')
})

test('coordinate search accepts Google Maps URLs with coordinates', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('coordinates-toggle').click()
  await page
    .getByTestId('coordinate-search-input')
    .fill('https://www.google.com/maps/@53.2526,-6.1404,16z')
  await page.getByTestId('coordinate-search-submit').click()

  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 18')
})

test('right click on the map opens a point menu with a Google Maps handoff', async ({ page }) => {
  await installClipboardStub(page)
  await page.goto('/')

  await page.locator('.leaflet-container').click({
    button: 'right',
    position: { x: 420, y: 260 },
  })

  await expect(page.getByTestId('map-context-menu')).toBeVisible()
  await page.getByTestId('map-context-copy').click()
  await expect(page.getByTestId('map-context-copy')).toContainText(/^-?\d+\.\d{5}, -?\d+\.\d{5}$/)

  const copiedText = await page.evaluate(() => (window as { __copiedText?: string }).__copiedText)
  expect(copiedText).toMatch(/^-?\d+\.\d{6}, -?\d+\.\d{6}$/)

  await expect(page.getByTestId('map-context-google-maps')).toHaveAttribute(
    'href',
    /google\.com\/maps\/@\?api=1&map_action=map&center=.*&zoom=17/,
  )
})

test('context menu stays inside the map when save form opens near the bottom edge', async ({
  page,
}) => {
  await page.goto('/')

  const leafletMap = page.locator('.leaflet-container')
  const mapCanvas = page.getByTestId('map-canvas')
  const mapBox = await leafletMap.boundingBox()
  expect(mapBox).not.toBeNull()

  await leafletMap.click({
    button: 'right',
    position: {
      x: Math.max(48, Math.floor((mapBox?.width ?? 0) - 32)),
      y: Math.max(48, Math.floor((mapBox?.height ?? 0) - 32)),
    },
  })

  await expect(page.getByTestId('map-context-menu')).toBeVisible()
  await page.getByTestId('map-context-save-toggle').click()

  const canvasBox = await mapCanvas.boundingBox()
  const menuBox = await page.getByTestId('map-context-menu').boundingBox()
  expect(canvasBox).not.toBeNull()
  expect(menuBox).not.toBeNull()

  expect(menuBox!.x).toBeGreaterThanOrEqual(canvasBox!.x)
  expect(menuBox!.y).toBeGreaterThanOrEqual(canvasBox!.y)
  expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(canvasBox!.x + canvasBox!.width + 1)
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(canvasBox!.y + canvasBox!.height + 1)
})

test('custom saved points can be added, edited and survive reload', async ({ page }) => {
  await page.goto('/')

  await page.locator('.leaflet-container').click({
    button: 'right',
    position: { x: 300, y: 280 },
  })

  await page.getByTestId('map-context-save-toggle').click()
  await page.getByTestId('map-context-save-name').fill('Work base')
  await page.getByTestId('map-context-save-icon-trigger').click()
  await page.getByTestId('map-context-save-icon-work').click()
  await page.getByTestId('map-context-save-submit').click()

  await expect(page.getByTestId('selected-saved-point')).toContainText('Work base')
  await expect(page.getByTestId('saved-points')).toContainText('Work base')

  const savedPointRow = page.locator('.saved-points-list__row').filter({
    hasText: 'Work base',
  })
  await savedPointRow.getByRole('button', { name: 'Edit Work base' }).click()
  await page.locator('.saved-points-editor input').fill('Office shortlist')
  await page.getByTestId(/saved-point-icon-trigger-.*/).click()
  await page.getByTestId(/saved-point-icon-.*-heart/).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  await expect(page.getByTestId('saved-points')).toContainText('Office shortlist')

  await page.reload()

  await expect(page.getByTestId('saved-points')).toContainText('Office shortlist')
})

test('Daft shortlist creates a marker from only Daft and map links', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('daft-shortlist-add').click()
  await expect(page.getByTestId('daft-modal')).toBeVisible()
  await page
    .getByTestId('daft-google-maps')
    .fill('https://www.google.com/maps?t=k&q=53.313808,-6.250009')
  await page
    .getByTestId('daft-url')
    .fill('https://www.daft.ie/for-rent/apartment-rathmines-dublin-6/123')
  await page.getByTestId('daft-save').click()

  await expect(page.getByTestId('daft-modal')).toHaveCount(0)
  await expect(page.getByTestId('daft-shortlist')).toContainText('Apartment Rathmines Dublin 6')
  await expect(page.locator('.daft-marker')).toHaveCount(1)
  await expect(page.getByTestId('selected-daft-item')).toContainText('53.31381, -6.25001')
})

test('green place layer can be toggled from map settings', async ({ page }) => {
  await page.goto('/')

  await expect(page.locator('.green-place-marker').first()).toBeVisible()
  await page.getByTestId('settings-toggle').click()
  await page.getByTestId('green-places-toggle').click()

  await expect(page.locator('.green-place-marker')).toHaveCount(0)
})

test('saved point deletion asks for confirmation before removing', async ({ page }) => {
  await page.goto('/')

  await page.locator('.leaflet-container').click({
    button: 'right',
    position: { x: 300, y: 280 },
  })

  await page.getByTestId('map-context-save-toggle').click()
  await page.getByTestId('map-context-save-name').fill('Delete me')
  await page.getByTestId('map-context-save-submit').click()

  const savedPointRow = page.locator('.saved-points-list__row').filter({
    hasText: 'Delete me',
  })

  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('Delete "Delete me" from saved points?')
    await dialog.dismiss()
  })
  await savedPointRow.getByRole('button', { name: 'Delete Delete me' }).click()
  await expect(page.getByTestId('saved-points')).toContainText('Delete me')

  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('Delete "Delete me" from saved points?')
    await dialog.accept()
  })
  await savedPointRow.getByRole('button', { name: 'Delete Delete me' }).click()

  await expect(page.getByTestId('saved-points')).not.toContainText('Delete me')
})

test('coastal coordinate searches distinguish the shore from the estuary', async ({ page }) => {
  await page.goto('/')
  for (const [coordinates, area] of [
    ['53.505499, -6.154166', 'K45'],
    ['53.507248, -6.115584', 'K36'],
    ['53.49993, -6.13953', ''],
  ]) {
    await page.getByTestId('coordinates-toggle').click()
    await page.getByTestId('coordinate-search-input').fill(coordinates)
    await page.getByTestId('coordinate-search-submit').click()
    const name = page.getByTestId('selected-district-name')
    if (area) await expect(name).toHaveText(area)
    else await expect(name).toHaveCount(0)
  }
})

test('a click on Lambay keeps K56 focused on the island', async ({ page }) => {
  await installClipboardStub(page)
  await page.goto('/?lat=53.487891&lng=-6.007962&z=16')
  const map = page.locator('.leaflet-container')
  await expect(map.locator('.leaflet-overlay-pane canvas')).toBeVisible()
  await map.click()
  await expect(page.getByTestId('selected-district-name')).toHaveText('K56')
  await expect(page.getByTestId('selection-google-maps')).toHaveAttribute('href', /center=53\.4906\d*,-6\.0145/)
  await expect(map.locator('.leaflet-tile[src*="/14/"]').first()).toBeAttached()
  await map.click({ button: 'right', position: { x: 120, y: 180 } })
  await page.getByTestId('map-context-copy-view-link').click()
  const url = await page.evaluate(() => (window as { __copiedText?: string }).__copiedText)
  const params = new URL(url!).searchParams
  expect(Number(params.get('lat'))).toBeCloseTo(53.4906, 3)
  expect(Number(params.get('lng'))).toBeCloseTo(-6.0145, 3)
  expect(params.get('z')).toBe('14')
})

test('shared map view links restore the same area and can be copied again', async ({
  page,
}) => {
  await installClipboardStub(page)
  await page.goto('/?lat=53.30123&lng=-6.18876&z=13')

  await page.locator('.leaflet-container').click({
    button: 'right',
    position: { x: 360, y: 260 },
  })

  await page.getByTestId('map-context-copy-view-link').click()
  await expect(page.getByTestId('map-context-copy-view-link')).toHaveText('Copied view link')

  const copiedText = await page.evaluate(() => (window as { __copiedText?: string }).__copiedText)
  expect(copiedText).toContain('lat=53.30123')
  expect(copiedText).toContain('lng=-6.18876')
  expect(copiedText).toContain('z=13')
})

test('Portmarnock is navigated under Dublin 13 rather than K36', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Expand Dublin 13', exact: true }).click()
  await page.getByRole('button', { name: 'Portmarnock Neighborhood' }).click()

  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 13')
})

test('mobile sidebar, last setting and selection stay reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  const sidebar = page.getByTestId('sidebar')
  await expect(sidebar).toHaveCSS('overflow-y', 'auto')
  await page.getByTestId('settings-toggle').click()
  const metro = page.getByTestId('transport-toggle-metro')
  await metro.click()
  await expect(metro).toBeInViewport({ ratio: 0.9 })
  await expect(metro).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('district-button-dublin-6w').click()
  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 6W')
  for (const selector of ['.map-stage', '.sidebar', '.selection-card']) {
    const overflow = await page.locator(selector).evaluate(el => el.scrollWidth - el.clientWidth)
    expect(overflow, selector).toBeLessThanOrEqual(1)
  }
  const selection = page.getByTestId('selection-popover')
  await expect(selection).toBeInViewport({ ratio: 0.99 })
  const mapBox = (await page.getByTestId('map-canvas').boundingBox())!
  expect((await selection.boundingBox())!.y).toBeGreaterThan(mapBox.y + mapBox.height / 2)
})

test('a search result opens the matching place and clearing it restores the list', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('searchbox')
  await search.fill('Shanganagh Vale')
  await expect(page.getByTestId('sidebar-meta')).toHaveText('1 area · 1 place')
  await page.getByText('Shanganagh Vale').click()
  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 18')
  await search.clear()
  await expect(page.getByTestId('district-button-dublin-6w')).toBeVisible()
})

test('an early coordinate search resolves once postal geometry arrives', async ({ page }) => {
  let release!: () => void
  const ready = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/dublin-postal-areas.geojson', async route => {
    await ready
    await route.continue()
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  try {
    await page.getByTestId('coordinates-toggle').click()
    await page.getByTestId('coordinate-search-input').fill('53.2526, -6.1404')
    await page.getByTestId('coordinate-search-submit').click()
    await expect(page.getByTestId('selected-district-name')).toHaveCount(0)
  } finally {
    release()
  }
  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 18')
})

test('incomplete shared views and malformed coordinate inputs are ignored', async ({ page }) => {
  await page.goto('/?z=13')
  await expect(page.getByTestId('district-label-dublin-6')).toBeInViewport()
  await page.getByTestId('coordinates-toggle').click()
  for (const value of ['1053, -6.25', 'Dublin 6, 12 Church Road', 'https://maps.google.com/?lat=&lng=-6']) {
    await page.getByTestId('coordinate-search-input').fill(value)
    await page.getByTestId('coordinate-search-submit').click()
    await expect(page.getByTestId('coordinate-search-error')).toBeVisible()
  }
})

test('reselecting a district restores its panel and reset clears selection', async ({ page }) => {
  await page.goto('/')
  const district = page.getByTestId('district-button-dublin-6')
  await district.click()
  await page.getByTestId('selection-toggle').click()
  await district.click()
  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 6')
  await page.getByTestId('settings-toggle').click()
  await page.getByRole('button', { name: 'Reset view' }).click()
  await expect(page.locator('.district-card[data-selected="true"]')).toHaveCount(0)
  await expect(page.locator('.toolbar-button__badge')).toHaveCount(0)
})

test('Daft errors stay in the dialog and a place pin wins over the viewport', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('daft-shortlist-add').click()
  await page.getByTestId('daft-google-maps').fill('https://www.google.com/maps/place/X/@53.33,-6.27,800m/data=!3d53.2526!4d-6.1404')
  await page.getByTestId('daft-url').fill('https://daft.ie.example.com/123')
  await page.getByTestId('daft-save').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Daft.ie')
  await page.getByTestId('daft-url').fill('https://www.daft.ie/for-rent/apartment/123')
  await page.getByTestId('daft-save').click()
  await expect(page.getByTestId('selected-daft-item')).toContainText('53.25260, -6.14040')
})

test('invalid and cancelled imports preserve saved points, as does cancelling map deletion', async ({ page }) => {
  await page.goto('/')
  const file = (points: unknown[]) => page.locator('input[type=file]').setInputFiles({
    name: 'points.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ points })),
  })
  const original = { name: 'Home base', coordinates: [53.33, -6.25], icon: 'home' }
  const next = { ...original, name: 'New base' }
  const saved = page.getByTestId('saved-points')
  await file([original])
  await saved.getByText('Home base', { exact: true }).click()
  const messages: string[] = []
  page.on('dialog', async dialog => {
    messages.push(dialog.message())
    if (messages.length === 3) await dialog.accept()
    else await dialog.dismiss()
  })
  await page.getByTestId('selected-saved-point-delete').click()
  expect(messages[0]).toContain('Delete "Home base"')
  await file([next, { ...next, coordinates: [94, 0] }])
  await expect(saved).toContainText('Invalid point #2')
  await file([next])
  await expect.poll(() => messages.length).toBe(2)
  expect(messages[1]).toContain('Replace')
  await page.reload()
  await expect(saved).toContainText('Home base')
  await file([next])
  await expect(saved).toContainText('New base')
  await expect(saved).not.toContainText('Home base')
})

test('malformed storage survives startup, and blocked writes do not crash the map', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('dublin-map:user-saved-points', 'broken')
    Storage.prototype.setItem = () => { throw new Error('Storage full') }
  })
  await page.goto('/')
  await expect(page.getByTestId('district-label-dublin-6')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('dublin-map:user-saved-points'))).toBe('broken')
  await page.getByTestId('sidebar-toggle-hide').click()
  await expect(page.getByRole('alert')).toContainText('storage')
  await expect(page.getByTestId('map-canvas')).toBeVisible()
})

test('places without exact coordinates disclose district-level navigation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('searchbox').fill('Custom House')
  await page.getByRole('button', { name: /Custom House.*Area view/ }).click()
  await expect(page.getByTestId('selected-district-name')).toHaveText('Dublin 1')
})

test('extended labels and park pins stay separate at three zoom levels', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dublin-map:district-label-mode', '"extended"'))
  for (const z of [11, 12, 13]) {
    await page.goto('/?lat=53.32&lng=-6.21&z=' + z)
    const labels = page.locator('.district-label')
    await expect(labels).toHaveCount(34)
    await expect(labels.locator('.district-label__score')).toHaveCount(34)
    await expect(labels.locator('.district-label__metric')).toHaveCount(z >= 12 ? 34 * 6 : 0)
    await page.evaluate(() => document.fonts.ready)
    const padded = await labels.evaluateAll(nodes => nodes.every(node => {
      const box = node.getBoundingClientRect()
      const grade = node.querySelector('.district-label__grade')!.getBoundingClientRect()
      const last = node.lastElementChild!.getBoundingClientRect()
      return grade.top - box.top >= 5 && box.bottom - last.bottom >= 5
    }))
    expect(padded).toBe(true)
    await expect(page.locator('.green-place-marker__pin').first()).toBeVisible()
    const collisions = await page.locator('.district-label,.green-place-marker__pin').evaluateAll(nodes => {
      const boxes = nodes.map(node => node.getBoundingClientRect())
      return boxes.filter((a, i) => boxes.slice(i + 1).some(b =>
        a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
      )).length
    })
    expect(collisions).toBe(0)
  }
  const label = page.getByTestId('district-label-dublin-4')
  await expect(label.locator('.district-label__summary')).toContainText('D4')
  await expect(label.locator('.district-label__summary .district-label__score')).toBeVisible()
  await expect(label.locator('.district-label__metric')).toHaveCount(6)
  expect((await label.boundingBox())!.height).toBe(46)
})

test('all transport networks draw separately and rail lets clicks through to the area', async ({ page }) => {
  await page.goto('/?lat=53.32&lng=-6.21&z=13')
  await page.getByTestId('settings-toggle').click()
  const help = page.getByRole('button', { name: 'About map layers' })
  await expect(page.locator('#layer-help')).toBeHidden()
  await help.click()
  await expect(page.locator('#layer-help')).toBeVisible()
  await help.click()
  for (const key of ['metro', 'bus']) await page.getByTestId('transport-toggle-' + key).click()
  await page.getByTestId('settings-toggle').click()
  for (const key of ['rail', 'luas', 'bus', 'metro']) {
    const canvas = page.locator('.leaflet-transport-' + key + '-pane canvas')
    await expect(canvas).toBeVisible()
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) =>
      el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data.some(v => v > 0),
    )).toBe(true)
  }
  const point = await page.locator('.leaflet-transport-rail-pane canvas').evaluate((el: HTMLCanvasElement) => {
    const box = el.getBoundingClientRect()
    const pixels = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
    for (let y = 0; y < el.height; y += 2) {
      for (let x = 0; x < el.width; x += 2) {
        if (pixels[4 * (y * el.width + x) + 3] < 180) continue
        const left = box.x + x * box.width / el.width
        const top = box.y + y * box.height / el.height
        if (top > 160 && top < 520 &&
            document.elementFromPoint(left, top)?.matches('.leaflet-overlay-pane canvas')) return { left, top }
      }
    }
    throw Error('No clickable rail line found')
  })
  await page.mouse.click(point.left, point.top)
  await expect(page.getByTestId('area-facts')).toBeVisible()
})

test('D06 and D6W open distinct facts and Garda data never carries across areas', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('searchbox')
  await search.fill('D06')
  await expect(page.getByTestId('district-button-dublin-6w')).toHaveCount(0)
  await page.getByTestId('district-button-dublin-6').click()
  const facts = page.getByTestId('area-facts')
  await expect(facts).toContainText('D06')
  await facts.getByText('Parks & transport').click()
  await expect(facts.getByText(/Beechwood/)).toBeVisible()
  const crime = facts.getByText('Recorded crime by Garda station')
  await crime.click()
  await expect(facts.getByRole('table', { name: /Rathmines/ })).toBeVisible()
  await expect(facts.getByLabel('Garda station').locator('option')).toHaveCount(41)
  await search.fill('D6W')
  await page.getByTestId('district-button-dublin-6w').click()
  await expect(facts).toContainText('D6W')
  await crime.click()
  await expect(facts.getByRole('table', { name: /Terenure/ })).toBeVisible()
  await search.fill('D16')
  await page.getByTestId('district-button-dublin-16').click()
  await crime.click()
  await expect(facts.getByText(/No matching station/)).toBeVisible()
  await expect(facts.locator('table')).toHaveCount(0)
  await facts.getByLabel('Garda station').selectOption({ label: 'Rathmines' })
  await expect(facts.getByRole('table', { name: /Rathmines/ })).toBeVisible()
})

test('compact selection expands for reading on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  await page.getByTestId('district-button-dublin-6w').click()
  const card = page.getByTestId('selection-popover')
  const compact = (await card.boundingBox())!.height
  await card.getByRole('button', { name: 'Expand', exact: true }).click()
  await card.getByText('Recorded crime by Garda station').click()
  await card.locator('table').scrollIntoViewIfNeeded()
  await expect(card.locator('thead th').last()).toHaveCSS('white-space', 'nowrap')
  expect((await card.boundingBox())!.height).toBeGreaterThan(compact)
  expect(await card.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
  await card.getByRole('button', { name: 'Collapse', exact: true }).click()
  await expect(card).toHaveAttribute('data-expanded', 'false')
})

for (const width of [1366, 320]) {
  test(`Selection keeps Daft, Maps and help in place at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 768 })
    await page.addInitScript(() => {
      localStorage.setItem('dublin-map:user-saved-points', JSON.stringify([
        { id: 'inside', name: 'Sample park', icon: 'home', coordinates: [53.2526, -6.1404] },
        { id: 'outside', name: 'Outside area', icon: 'home', coordinates: [53.13, -6.15] },
      ]))
      localStorage.setItem('dublin-map:daft-shortlist', JSON.stringify([{
        id: 'listing', title: 'Sample flat', address: 'Dublin 6', coordinates: [53.313808, -6.250009],
        daftUrl: 'https://www.daft.ie/for-rent/apartment-rathmines-dublin-6/123',
        googleMapsUrl: 'https://www.google.com/maps?q=53.313808,-6.250009',
      }]))
    })
    await page.goto('/')
    await expect(page.getByTestId('district-label-dublin-6')).toBeVisible()
    const tools = page.locator('.selection-card__tools')
    const links = tools.getByRole('link')
    const help = tools.getByRole('button', { name: 'Show score and area legend' })
    const positions = () => tools.locator('a, button').evaluateAll(nodes =>
      nodes.map(node => Math.round(node.getBoundingClientRect().x)),
    )

    await page.getByTestId('district-button-dublin-9').click()
    await expect(links.first()).toHaveAttribute('href', /property-for-rent\/dublin-9-dublin$/)
    await expect(links.last()).toHaveAttribute('href', /google\.com\/maps/)
    await expect(help).toBeVisible()
    const baseline = await positions()
    expect(baseline).toHaveLength(3)
    expect(baseline[0]).toBeLessThan(baseline[1])
    expect(baseline[1]).toBeLessThan(baseline[2])

    await page.getByTestId('saved-point-button-inside').click()
    await expect(links.first()).toHaveAttribute('href', /property-for-rent\/dublin-18-dublin$/)
    await expect(links.last()).toHaveAttribute('href', /center=53\.2526,-6\.1404&zoom=17/)
    expect(await positions()).toEqual(baseline)

    await page.getByTestId('daft-item-button-listing').click()
    await expect(links.first()).toHaveAttribute('href', 'https://www.daft.ie/for-rent/apartment-rathmines-dublin-6/123')
    await expect(links.last()).toHaveAttribute('href', /center=53\.313808,-6\.250009&zoom=17/)
    expect(await positions()).toEqual(baseline)

    await page.getByTestId('saved-point-button-outside').click()
    await expect(links).toHaveCount(1)
    await expect(links).toHaveAttribute('href', /center=53\.13,-6\.15&zoom=17/)
    expect(await positions()).toEqual(baseline.slice(1))
  })
}
