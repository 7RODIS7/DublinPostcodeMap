"""Rebuild the optional Explore layer. See README for inputs and licences."""
import json
import re
import subprocess
from collections import Counter
from pathlib import Path

import shapely as geo
from shapely.geometry import LineString, Point, shape
from shapely.ops import linemerge

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data/raw/discover"
DATA = ROOT / "public/data"


def read(path):
    return json.loads(path.read_bytes())


def xy(point):
    return [round(point.y, 6), round(point.x, 6)]


def metres(a, b):
    return ((66500 * (a.x - b.x)) ** 2 + (111300 * (a.y - b.y)) ** 2) ** 0.5


zones = [(f["properties"]["id"], shape(f["geometry"]))
         for f in read(DATA / "dublin-postal-areas.geojson")["features"]]
for _, area in zones:
    geo.prepare(area)


def district(point):
    return next((code for code, area in zones if area.contains(point)), None)


def normal(name):
    return re.sub(r"[^a-z0-9]", "", name.lower().removeprefix("the ").replace("shopping centre", "sc"))


def catalogue():
    # Keep relation holes and use a point inside each footprint.
    converted = subprocess.check_output([
        "node", "-e", "process.stdout.write(JSON.stringify(require('osmtogeojson')"
        "(require('./data/raw/discover/places.json'))))"], cwd=ROOT)
    entries = []
    for feature in json.loads(converted)["features"]:
        tags = feature["properties"]["tags"]
        kind = tags.get("leisure") or tags.get("amenity") or tags.get("shop")
        if tags.get("amenity") == "cinema":
            kind = "cinema"
        if tags.get("shop") == "mall":
            kind = "mall"
        kind = {"garden": "park", "golf_course": "golf"}.get(kind, kind)
        name = tags.get("name:en") or tags.get("name", "")
        access = tags.get("access")
        if access in ("no", "private", "residents") or tags.get("disused") == "yes":
            continue
        if kind != "playground" and not name:
            continue
        if kind == "park" and re.search(r"\b(greens?|field|lawns?|allotments|pitches|playground)\b", name, re.I):
            if not re.search("Stephen|Dollymount Green", name):
                continue
        if tags.get("garden:type") in ("residential", "allotments"):
            continue
        obj = shape(feature["geometry"])
        if obj.geom_type not in ("Point", "Polygon", "MultiPolygon"):
            continue
        if not obj.is_valid:
            obj = geo.make_valid(obj)
        point = obj.representative_point()
        code = district(point)
        if not code:
            continue
        record = dict(id=feature["id"], name=name, kind=kind, area=code, point=xy(point))
        for key in ("opening_hours", "fee", "wheelchair", "surface", "min_age", "max_age",
                    "fenced", "access", "toilets", "addr:street", "website"):
            if tags.get(key):
                record[key] = tags[key]
        entries.append((record, obj, point))

    # Prefer the named footprint over a second pin for the same facility.
    entries.sort(key=lambda t: (-t[1].area, not t[0]["name"], t[0]["id"]))
    places = []
    for rec, obj, p in entries:
        name = normal(rec["name"])
        kind = rec["kind"]
        match = next((r for r, polygon, q in places if r["kind"] == kind and (
            (name and name == normal(r["name"]) and (metres(p, q) < 150 or polygon.covers(p)))
            or (obj.geom_type == "Point" and polygon.covers(p) and
                (kind in ("cinema", "mall", "playground") or not name))
            or (kind == "playground" and metres(p, q) < 10)
            or (kind == "park" and name == normal(r["name"]) and r["area"] == rec["area"]
                and metres(p, q) < 800 and name not in ("thegreen", "green", "rosegarden"))
        )), None)
        if match:
            for k, v in rec.items():
                if not match.get(k):
                    match[k] = v
            continue
        places.append((rec, obj, p))

    # Match council references first. Keep unmatched park and playground
    # points distinct, even if they share a name and a location.
    for source, file, kind in [
        ("DLR", "playgrounds-dlr", "playground"),
        ("DCC", "parks-gardens-and-public-spaces-dcc", "park"),
    ]:
        matched = added = 0
        for f in read(RAW / (file + ".geojson"))["features"]:
            props = f["properties"]
            name = (props.get("name") or props["Name"]).strip()
            p = shape(f["geometry"])
            code = district(p)
            if not code or (source == "DLR" and not props["publiclyop"].lower().startswith("yes")):
                continue
            if re.search("tearoom|multi-sport|promenade|open space|biosphere|city farm", name, re.I):
                continue
            aliases = {
                "Croppies Acres Park": "Croppies Acre Memorial Park",
                "Willie Pearse Park": "Pearse Memorial Park",
                "Peoples Flower Gardens": "People's Garden",
                "Shandon Park Gardens": "Shandon Gardens Park",
            }
            key = normal(aliases.get(name, name))
            candidates = [(metres(p, q), rec) for rec, obj, q in places if rec["kind"] == kind
                          and (obj.covers(p) or metres(p, q) < (45 if source == "DLR" else 90)
                               or (kind == "park" and metres(p, q) < 1200
                                   and normal(rec["name"]) == key))]
            if source == "DCC":
                candidates = [(dist, rec) for dist, rec in candidates
                              if key.removesuffix("park") in normal(rec["name"])
                              or normal(rec["name"]) in normal(name) or dist < 40]
            if candidates:
                rec = min(candidates, key=lambda x: x[0])[1]
                matched += 1
            else:
                identifier = "dlr/" + str(props["FID"]) if source == "DLR" else "dcc/" + normal(name)
                rec = dict(id=identifier, kind=kind, name=name if source == "DCC" else "", area=code, point=xy(p))
                places.append((rec, p, p))
                added += 1
            rec["council"] = source
            if source == "DLR":
                rec["age"] = props["agegroup"]
                rec["access"] = "yes"
                rec["name"] = rec["name"] or name + " playground"
        print(source, "matched", matched, "added", added)

    streets = read(RAW / "streets.json")["elements"]
    lines = [LineString([(n["lon"] * 66500, n["lat"] * 111300) for n in street["geometry"]])
             for street in streets]
    tree = geo.STRtree(lines)
    for rec, _, p in places:
        if rec["kind"] != "playground":
            continue
        parent = next((park for park, poly, _ in reversed(places)
                       if park["kind"] == "park" and poly.contains(p)), None)
        if parent:
            rec["park"] = parent["id"]
            if not rec["name"] or rec["name"].lower() in ("playground", "children's playground"):
                rec["name"] = parent["name"] + " playground"
        if not rec["name"] or rec["name"].lower() == "playground":
            pt = Point(p.x * 66500, p.y * 111300)
            i = tree.nearest(pt)
            street = streets[i]["tags"]["name"] if lines[i].distance(pt) < 180 else None
            rec["name"] = "Playground near " + street if street else "Playground"
        rec["name"] = re.sub("playground playground", "Playground", rec["name"], flags=re.I)
    # Separate pins in the same park often share a name. Add an orientation
    # hint relative to the group centre, not an invented official name.
    groups = {}
    for rec, _, p in places:
        groups.setdefault((rec["area"], rec["name"]), []).append((rec, p))
    for group in groups.values():
        if len(group) < 2:
            continue
        center = geo.MultiPoint([p for _, p in group]).centroid
        for rec, p in group:
            dx, dy = (p.x - center.x) * 66500, (p.y - center.y) * 111300
            side = ("east" if dx > 0 else "west") if abs(dx) > abs(dy) else ("north" if dy > 0 else "south")
            rec["locationHint"] = side + " · " + str(round(p.y, 5)) + ", " + str(round(p.x, 5))
    return sorted([r for r, _, _ in places], key=lambda r: (r["name"].casefold(), r["id"]))


def walks():
    relations = {r["id"]: r for r in read(RAW / "routes.json")["elements"]}
    routes = {}
    for key, ref, start in [
        ("yellow", 7136521, (-6.3424602, 53.2994447)),
        ("tramline", 10812998, (-6.0742977, 53.3886233)),
        ("cliff", 10813065, (-6.0742977, 53.3886233)),
    ]:
        line = linemerge([LineString([(p["lon"], p["lat"]) for p in m["geometry"]])
                          for m in relations[ref]["members"] if m.get("geometry")])
        if line.geom_type != "LineString" or not line.is_closed:
            raise ValueError(f"{key}: review disconnected route")
        ring = list(line.coords)[:-1]
        i = ring.index(start)
        path = ring[i:] + ring[:i + 1]
        if key != "yellow" and path[20][1] < 53.386:
            path.reverse()
        routes[key] = path
    # The blue trail passes Howth Summit bus stops. Use its actual vertices.
    routes["summit"] = routes["tramline"][:routes["tramline"].index((-6.0584809, 53.3725854)) + 1]
    result = {}
    for key, path in routes.items():
        points = list(map(Point, path))
        length = sum(map(metres, points, points[1:]))
        result[key] = dict(km=round(length / 1000, 1),
                           areas=sorted(set(filter(None, map(district, points)))),
                           line=[xy(Point(p)) for p in LineString(path).simplify(.000012).coords])
        print(key, result[key]["km"], result[key]["areas"])
    return result


if __name__ == "__main__":
    places = catalogue()
    print(Counter(r["kind"] for r in places))
    content = dict(date=read(RAW / "places.json")["osm3s"]["timestamp_osm_base"][:10],
                   sources=["© OpenStreetMap contributors (ODbL)", "Dublin City Council (CC BY)",
                            "Dún Laoghaire-Rathdown County Council (CC BY)"],
                   places=places, walks=walks())
    (DATA / "explore.json").write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")) + "\n",
                                       encoding="utf-8")
