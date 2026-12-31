"""Build the offline coastal replacements from reviewed KML anchors and OSM ways."""
import hashlib
import json
from pathlib import Path

from shapely import get_parts
from shapely.affinity import scale
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge, substring

ROOT = Path(__file__).resolve().parents[1]
# Follow the outer ring south to north. Leave river crossings, Flood Road,
# North Bull Wall and the D13 cutouts on the original postal geometry.
RUNS = [
    ('D01', (-6.191747, 53.350436), (-6.206217, 53.353494)),
    ('D03', (-6.206217, 53.353494), (-6.227038, 53.359188)),
    ('D03', (-6.224219, 53.360652), (-6.176394, 53.358594)),
    ('D03', (-6.16198, 53.350919), (-6.146005, 53.367476)),
    ('D04', (-6.199188, 53.312742), (-6.180585, 53.341014)),
    ('D05', (-6.146005, 53.367476), (-6.140767, 53.385275)),
    ('D13', (-6.140767, 53.385275), (-6.130646, 53.402144)),
    ('D13', (-6.133247, 53.419521), (-6.122949, 53.403794)),
    ('D13', (-6.113434, 53.401191), (-6.122727, 53.440821)),
    ('D18', (-6.107646, 53.227344), (-6.112628, 53.246095)),
    ('A94', (-6.150731, 53.295669), (-6.199188, 53.312742)),
    ('A96', (-6.112628, 53.246095), (-6.150731, 53.295669)),
    ('K32', (-6.155521, 53.591254), (-6.228306, 53.660624)),
    ('K34', (-6.082997, 53.538564), (-6.155521, 53.591254)),
    ('K36', (-6.122727, 53.440821), (-6.201441, 53.464072)),
    ('K36', (-6.186741, 53.466563), (-6.162899, 53.4993)),
    ('K45', (-6.164719, 53.500776), (-6.133597, 53.51233)),
    ('K56', (-6.133597, 53.51233), (-6.082997, 53.538564)),
    ('K67', (-6.200406, 53.465886), (-6.192226, 53.463883)),
]


def simplify(line):
    # Approximate local metres at 53.4 N. Keep endpoints and sub-metre detail.
    metres = scale(line, 66500, 111300, origin=(0, 0))
    return [(round(x / 66500, 7), round(y / 111300, 7))
            for x, y in metres.simplify(0.7).coords]


def prepare():
    raw = json.loads((ROOT / "data/raw/coast/coast.json").read_bytes())
    base = (ROOT / "data/derived/postal-base.json").read_bytes()
    exteriors = {}
    for code, geometry in json.loads(base).items():
        parts = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            parts = [parts]
        for part, polygon in enumerate(parts):
            exteriors[code, part] = [tuple(p[:2]) for p in polygon[0][:-1]]

    lines = linemerge([LineString([(p["lon"], p["lat"]) for p in way["geometry"]])
                       for way in raw["elements"]])
    mainland, = [line for line in lines.geoms if not line.is_ring]
    if mainland.coords[0][1] > mainland.coords[-1][1]:
        mainland = mainland.reverse()
    land = Polygon([*mainland.coords, (-7, mainland.coords[-1][1]), (-7, mainland.coords[0][1])])
    lambay, = [line for line in lines.geoms if line.is_ring and Polygon(line).contains(Point(-6.014, 53.49))]

    def locate(code, anchor):
        key, = [key for key, ring in exteriors.items() if key[0] == code and anchor in ring]
        return key

    # If a junction extends offshore, trim it on the existing inland edge.
    # Both neighbouring areas must reuse exactly the same intersection.
    trimmed = {}
    for code, start, _ in RUNS:
        if land.contains(Point(start)):
            continue
        ring = exteriors[locate(code, start)]
        edge = LineString([start, ring[ring.index(start) - 1]])
        hits = get_parts(mainland.intersection(edge))
        if len(hits):
            trimmed[start] = min(hits, key=Point(start).distance)

    def offset(anchor):
        return mainland.project(trimmed.get(anchor, Point(anchor)))

    patches = {}
    for code, start, end in RUNS:
        key = locate(code, start)
        ring = exteriors[key]
        if offset(start) >= offset(end):
            raise ValueError(f"{code}: review coastline direction")
        points = simplify(substring(mainland, offset(start), offset(end)))
        if start not in trimmed and points[0] != start:
            points.insert(0, start)
        if end not in trimmed and points[-1] != end:
            points.append(end)
        patches.setdefault(key, []).append(dict(start=ring.index(start), end=ring.index(end), points=points))

    island = locate("K56", (-5.996527, 53.494478))
    if not Polygon(lambay).exterior.is_ccw:
        lambay = lambay.reverse()
    patches[island] = [dict(start=0, end=len(exteriors[island]) - 1, points=simplify(lambay)[:-1])]
    date = raw["osm3s"]["timestamp_osm_base"]
    result = {
        "source": f"Coastline © OpenStreetMap contributors, ODbL, {date}, https://www.openstreetmap.org/copyright",
        "baseHash": hashlib.sha256(base).hexdigest(),
        "rings": [dict(code=code, part=part, segments=segments)
                  for (code, part), segments in patches.items()],
    }
    output = ROOT / "scripts/postal-coast.json"
    output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    prepare()
