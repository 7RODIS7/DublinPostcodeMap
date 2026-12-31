// Shared junctions missing on one side of the source KML. Match only the
// reviewed edges, in either direction. A later source revision may already agree.
const junctions = [
  ['D11', [-6.359974, 53.474836], [-6.369315, 53.487067], [-6.364602, 53.480896]],
  ['D13', [-6.161045, 53.423862], [-6.166537, 53.418542], [-6.162273, 53.422672]],
  ['D22', [-6.359826, 53.313862], [-6.359336, 53.315195], [-6.359602, 53.314471]],
  ['A42', [-6.37371, 53.53139], [-6.370599, 53.531091], [-6.371305, 53.531159]],
]

const same = (a, b) => a[0] === b[0] && a[1] === b[1]

export function alignPostalSeams(features) {
  for (const { properties, geometry } of features) {
    if (geometry.type !== 'Polygon') continue
    const ring = geometry.coordinates[0]
    for (const [code, a, b, joint] of junctions) {
      if (code !== properties.sourceId) continue
      const end = ring.findIndex((p, i) => i > 0 && (
        (same(p, b) && same(ring[i - 1], a)) || (same(p, a) && same(ring[i - 1], b))
      ))
      if (end > 0) ring.splice(end, 0, [...joint, ...ring[end].slice(2)])
    }
    // K34 and K45 differed by one unit in the sixth decimal place.
    if (properties.sourceId === 'K45') {
      for (const point of ring) {
        if (same(point, [-6.13526, 53.554709])) point[1] = 53.55471
      }
    }
  }
}
