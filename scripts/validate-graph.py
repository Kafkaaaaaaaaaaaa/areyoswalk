"""Validates src/data/hospital.json:
1. Every graph edge clears solid ground-level walls.
2. Every searchable room pair is reachable via Dijkstra.
3. No duplicate corridor tee-node coordinates.
4. Every wall-mounted QR banner, painting, and clock sits flush against an actual solid wall,
   faces into a corridor (not into a room), and never overlaps another wall fixture or doorway!
"""
import heapq
import json
import math
import os

PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "data", "hospital.json")
data = json.load(open(PATH, "r", encoding="utf-8"))

nodes = {n["id"]: n for n in data["graph"]["nodes"]}
adj = {nid: [] for nid in nodes}
for e in data["graph"]["edges"]:
    a, b = nodes[e["from"]], nodes[e["to"]]
    d = math.hypot(b["x"] - a["x"], b["z"] - a["z"])
    adj[e["from"]].append((e["to"], d))
    adj[e["to"]].append((e["from"], d))

def point_hits_wall(px, pz, w, r=0.22):
    if w.get("y", 0) > 1.5:
        return False
    return abs(px - w["x"]) < (w["w"] / 2.0 + r) and abs(pz - w["z"]) < (w["d"] / 2.0 + r)

# 1. Edge-vs-wall clearance
hits = 0
for e in data["graph"]["edges"]:
    a, b = nodes[e["from"]], nodes[e["to"]]
    steps = max(8, int(math.hypot(b["x"] - a["x"], b["z"] - a["z"]) * 4))
    for k in range(steps + 1):
        t = k / steps
        px = a["x"] + (b["x"] - a["x"]) * t
        pz = a["z"] + (b["z"] - a["z"]) * t
        for w in data["walls"]:
            if point_hits_wall(px, pz, w):
                print(f"WALL HIT edge {e['from']}->{e['to']} at ({px:.2f},{pz:.2f}) wall={w['id']}")
                hits += 1
                break

# 2. Duplicate node positions
node_pos = {}
dup_nodes = 0
for n in data["graph"]["nodes"]:
    key = (round(n["x"], 2), round(n["z"], 2))
    if key in node_pos:
        print(f"DUP NODE COORD {n['id']} shares {key} with {node_pos[key]}")
        dup_nodes += 1
    else:
        node_pos[key] = n["id"]

# 3. Full reachability
targets = [r for r in data["rooms"] if r["searchable"]]
start_id = data["meta"]["startNodeId"]
all_ids = [start_id] + [r["nodeId"] for r in targets]

def reach(s):
    dist = {s: 0.0}
    pq = [(0.0, s)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, 1e9):
            continue
        for v, w in adj[u]:
            if d + w < dist.get(v, 1e9):
                dist[v] = d + w
                heapq.heappush(pq, (d + w, v))
    return dist

unreachable = 0
for s in all_ids:
    dm = reach(s)
    for t in all_ids:
        if t not in dm:
            print(f"UNREACHABLE {s} -> {t}")
            unreachable += 1

# 4. Wall fixture backing + facing corridor + overlap check
def in_corridor(x, z):
    for c in data["corridors"]:
        if c["x0"] - 0.05 <= x <= c["x1"] + 0.05 and c["z0"] - 0.05 <= z <= c["z1"] + 0.05:
            return True
    return False

solid_walls = [w for w in data["walls"] if w.get("y", 0) < 1.5]
fixture_issues = 0
wall_items = []
for k in data.get("qrKiosks", []):
    if k.get("mounted") == "wall":
        wall_items.append(("qr:" + k["id"], k["x"], k["z"], k["rotY"], k["width"]))
lm = data.get("landmarks", {})
for i, p in enumerate(lm.get("paintings", [])):
    wall_items.append((f"art:{i}", p["x"], p["z"], p["rotY"], p["w"]))
for i, c in enumerate(lm.get("clocks", [])):
    wall_items.append((f"clock:{i}", c["x"], c["z"], c["rotY"], 0.6))

for name, fx, fz, rot, width in wall_items:
    nx = math.sin(rot)
    nz = math.cos(rot)
    # Check solid wall sits directly behind fixture (0.14m back)
    bx, bz = fx - nx * 0.14, fz - nz * 0.14
    backed = any(
        abs(bx - w["x"]) <= w["w"] / 2.0 + 0.05 and abs(bz - w["z"]) <= w["d"] / 2.0 + 0.05
        for w in solid_walls
    )
    if not backed:
        print(f"NO WALL BACKING {name} at ({fx},{fz}) rot={rot} back=({bx:.2f},{bz:.2f})")
        fixture_issues += 1
    # Check front faces an open corridor (0.5m in front)
    ox, oz = fx + nx * 0.5, fz + nz * 0.5
    if not in_corridor(ox, oz):
        print(f"FACES NON-CORRIDOR {name} at ({fx},{fz}) front=({ox:.2f},{oz:.2f})")
        fixture_issues += 1
    # Check clearance from doorway centers
    for r in data["rooms"]:
        if r["category"] == "entrance":
            continue
        dx, dz = r["door"]["x"], r["door"]["z"]
        if math.hypot(fx - dx, fz - dz) < (r["door"]["width"] / 2.0 + width / 2.0 - 0.15):
            # Only flag if roughly on same wall plane
            if abs((fx - dx) * r["door"]["nx"] + (fz - dz) * r["door"]["nz"]) < 0.45:
                print(f"DOOR OVERLAP {name} at ({fx},{fz}) door={r['id']}({dx},{dz})")
                fixture_issues += 1

# Pairwise overlap between wall fixtures facing the same side
for i in range(len(wall_items)):
    for j in range(i + 1, len(wall_items)):
        n1, x1, z1, r1, w1 = wall_items[i]
        n2, x2, z2, r2, w2 = wall_items[j]
        if math.hypot(x1 - x2, z1 - z2) < (w1 + w2) / 2.0 + 0.12:
            if abs(math.cos(r1 - r2)) > 0.8:
                print(f"FIXTURE OVERLAP {n1}({x1},{z1}) <-> {n2}({x2},{z2})")
                fixture_issues += 1

print(
    f"VALIDATED hospital.json | searchable={len(targets)} | pairs={len(all_ids)*len(all_ids)} "
    f"| kiosks={len(data.get('qrKiosks', []))} | wall_hits={hits} | dup_nodes={dup_nodes} "
    f"| unreachable={unreachable} | fixture_issues={fixture_issues}"
)
if hits or dup_nodes or unreachable or fixture_issues:
    raise SystemExit(1)
