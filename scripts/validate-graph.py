"""Validates src/data/hospital.json: connectivity across all destinations & wall clearance along every edge."""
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
        return False  # lintel overhead
    return abs(px - w["x"]) < (w["w"] / 2.0 + r) and abs(pz - w["z"]) < (w["d"] / 2.0 + r)

# 1. Check every edge clears every ground-level wall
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

# 2. Check all searchable room pairs are reachable via Dijkstra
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

print(f"VALIDATED hospital.json | searchable={len(targets)} | pairs={len(all_ids)*len(all_ids)} | wall_hits={hits} | unreachable={unreachable}")
if hits or unreachable:
    raise SystemExit(1)
