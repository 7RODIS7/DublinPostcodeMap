"""Optional topology check. Requires Shapely >= 2.1 with GEOS >= 3.12."""
import json
from itertools import combinations
from pathlib import Path

import shapely as geo
from shapely.geometry import Polygon, shape

source = Path(__file__).resolve().parents[1] / "public/data/dublin-postal-areas.geojson"
features = json.loads(source.read_text(encoding="utf-8"))["features"]
areas = {f["properties"]["sourceId"]: shape(f["geometry"]) for f in features}
if len(features) != 34 or len(areas) != 34:
    raise ValueError("Expected 34 unique postal areas")
for code, area in areas.items():
    if area.is_empty or not area.is_valid:
        raise ValueError(f"{code}: {geo.is_valid_reason(area)}")
for (a, first), (b, second) in combinations(areas.items(), 2):
    if first.intersection(second).area > 0:
        raise ValueError(f"Overlap between {a} and {b}")

polygons = list(areas.values())
if not geo.coverage_is_valid(polygons, gap_width=0.00003):
    edges = geo.coverage_invalid_edges(polygons, gap_width=0.00003)
    raise ValueError([key for key, edge in zip(areas, edges) if not edge.is_empty])
# Retain the source's four explicit cutouts in D13. Any other internal gap needs review.
holes = [Polygon(r) for p in geo.get_parts(geo.union_all(polygons)) for r in p.interiors]
expected = [Polygon(r) for p in geo.get_parts(areas["D13"]) for r in p.interiors]
if len(holes) != 4 or len(expected) != 4 or any(not any(h.equals(e) for e in expected) for h in holes):
    raise ValueError("Unexpected internal gap or changed D13 cutouts")
print("34 valid areas, 561 pairs without overlap, shared edges and D13 cutouts verified.")
