"""
Single source of truth generator for areyos walk: src/data/hospital.json
Generates walls (AABBs), rooms, door signs, QR poster, low-poly props, corridors,
and the exact A* walkable graph so 3D geometry, collision, and phone map always match.

Coordinate system: X = East (+)/West (-), Z = South (+)/North (-), Y = Up (+).
Building footprint: x in [-28, 28], z in [-22, 22] (56 m x 44 m).
Corridors: 4.0 m wide centered on x in {-16, 0, +16} and z in {-12, 0, +12}.
"""
import json
import math
import os

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "data", "hospital.json")
os.makedirs(os.path.dirname(OUT), exist_ok=True)

WALL_H = 2.85
WALL_T = 0.28
OUTER_T = 0.40
DOOR_W = 2.60
LINTEL_BOTTOM = 2.25

# Building bounds
X0, X1 = -28.0, 28.0
Z0, Z1 = -22.0, 22.0

# Corridor open rectangles (for crisp subtle floor strips + 2D phone map)
CORRIDORS = [
    {"x0": -18.0, "z0": -14.0, "x1": 18.0, "z1": -10.0},  # North corridor
    {"x0": -18.0, "z0": -2.0,  "x1": 18.0, "z1": 2.0},    # Central corridor
    {"x0": -18.0, "z0": 10.0,  "x1": 18.0, "z1": 14.0},   # South corridor
    {"x0": -18.0, "z0": -14.0, "x1": -14.0, "z1": 14.0},  # West corridor
    {"x0": -2.0,  "z0": -14.0, "x1": 2.0,  "z1": 21.8},   # Center spine (+ entrance foyer!)
    {"x0": 14.0,  "z0": -14.0, "x1": 18.0, "z1": 14.0},   # East corridor
]

# Rooms definition:
# (id, name, shortLabel, category, aliases, searchable, bounds, door_side, door_coord, landmark, floorTint)
# door_side in {"N","S","E","W"} means WHICH WALL of the room has the door opening out into the corridor.
ROOM_SPECS = [
    # South front wing
    ("reception", "Reception", "Reception", "front", ["desk", "help", "front desk", "enquiry", "registration"], True,
     (-14.0, 14.0, -2.0, 21.8), "N", -7.0, "Reception", "#F4F6FA"),
    ("pharmacy", "Pharmacy", "Pharmacy", "care", ["medicine", "chemist", "tablets", "drugs"], True,
     (2.0, 14.0, 14.0, 21.8), "N", 7.0, "Pharmacy", "#F3F7FE"),

    # Central-south bays (between Central z=0 and South z=12)
    ("washrooms", "Washrooms", "Washrooms", "utility", ["toilet", "restroom", "wc"], True,
     (-14.0, 2.0, -2.0, 10.0), "N", -8.0, "Washrooms", "#F2F4F7"),
    ("cafeteria", "Cafeteria", "Cafeteria", "dining", ["canteen", "food", "tea", "coffee", "snacks"], True,
     (2.0, 2.0, 14.0, 10.0), "N", 8.0, "Cafeteria", "#F5F6F8"),

    # Central-north bays (between North z=-12 and Central z=0)
    ("lab", "Pathology Lab", "Lab", "diagnostic", ["lab", "blood test", "pathology", "sample"], True,
     (-14.0, -10.0, -2.0, -2.0), "S", -8.0, "Lab", "#F3F6FB"),
    ("lifts", "Lifts", "Lifts", "utility", ["elevator", "lift", "stairs", "upper floor"], True,
     (2.0, -10.0, 14.0, -2.0), "S", 8.0, "Lifts", "#EEF3FC"),

    # North wing (north of North corridor z=-12)
    ("opd-1", "OPD 1 · General", "OPD 1", "care", ["opd", "general medicine", "doctor", "room 1"], True,
     (-14.0, -21.8, -2.0, -14.0), "S", -8.0, "OPD 1", "#FFFFFF"),
    ("opd-2", "OPD 2 · Ortho", "OPD 2", "care", ["opd", "orthopaedics", "bone", "room 2"], True,
     (2.0, -21.8, 14.0, -14.0), "S", 8.0, "OPD 2", "#FFFFFF"),

    # Outer West wing (west of West corridor x=-16)
    ("radiology", "Radiology & MRI", "Radiology", "diagnostic", ["radiology", "xray", "x-ray", "mri", "ct", "scan"], True,
     (-27.8, -14.0, -18.0, -2.0), "E", -8.0, "Radiology", "#F3F6FB"),
    ("waiting", "Waiting Area", "Waiting", "front", ["seats", "lounge", "wait", "chairs"], True,
     (-27.8, 2.0, -18.0, 14.0), "E", 8.0, "Waiting Area", "#F5F7FA"),

    # Outer East wing (east of East corridor x=16)
    ("opd-3", "OPD 3 · ENT & Eye", "OPD 3", "care", ["opd", "ent", "eye", "ophthalmology", "room 3"], True,
     (18.0, -14.0, 27.8, -2.0), "W", -8.0, "OPD 3", "#FFFFFF"),
    ("billing", "Billing Desk", "Billing", "front", ["payment", "cashier", "insurance", "claims"], True,
     (18.0, 2.0, 27.8, 14.0), "W", 8.0, "Billing", "#F4F6FA"),
]

# Notice: we ALSO add rear filler rooms in corners NW/NE/SW/SE as crisp closed solid spaces
# so the building perimeter feels architecturally complete (no weird empty voids)!
FILLER_BLOCKS = [
    ("nw_service", -27.8, -21.8, -18.0, -14.0),
    ("ne_service", 18.0, -21.8, 27.8, -14.0),
    ("sw_service", -27.8, 14.0, -18.0, 21.8),
    ("se_service", 18.0, 14.0, 27.8, 21.8),
    # Small architectural alcove walls closing north end of center spine behind corridor
    ("north_cap", -2.0, -21.8, 2.0, -14.0),
]

walls = []
wall_idx = 0

def add_wall_seg(x0, z0, x1, z1, h=WALL_H, y=0.0, kind="room", wid=None):
    global wall_idx
    if wid is None:
        wall_idx += 1
        wid = f"w_{wall_idx}"
    cx = round((x0 + x1) / 2.0, 3)
    cz = round((z0 + z1) / 2.0, 3)
    w = round(abs(x1 - x0), 3)
    d = round(abs(z1 - z0), 3)
    if w < 0.05 or d < 0.05:
        return
    walls.append({"id": wid, "x": cx, "z": cz, "w": w, "d": d, "h": round(h, 3), "y": round(y, 3), "kind": kind})

def add_outer_walls():
    # North outer wall (full)
    add_wall_seg(X0, Z0 - OUTER_T/2, X1, Z0 + OUTER_T/2, kind="outer", wid="outer_n")
    # West outer wall (full)
    add_wall_seg(X0 - OUTER_T/2, Z0, X0 + OUTER_T/2, Z1, kind="outer", wid="outer_w")
    # East outer wall (full)
    add_wall_seg(X1 - OUTER_T/2, Z0, X1 + OUTER_T/2, Z1, kind="outer", wid="outer_e")
    # South outer wall split cleanly around glass entrance (x in [-2.4, +2.4])
    add_wall_seg(X0, Z1 - OUTER_T/2, -2.4, Z1 + OUTER_T/2, kind="outer", wid="outer_sw")
    add_wall_seg(2.4, Z1 - OUTER_T/2, X1, Z1 + OUTER_T/2, kind="outer", wid="outer_se")
    # Entrance glass-framed side jambs + sleek header lintel
    add_wall_seg(-2.4, Z1 - OUTER_T/2, 2.4, Z1 + OUTER_T/2, h=WALL_H - LINTEL_BOTTOM, y=LINTEL_BOTTOM, kind="lintel", wid="ent_lintel")

def add_room_walls_with_door(rid, bounds, side, door_c):
    x0, z0, x1, z1 = bounds
    ht = WALL_T / 2.0
    half_d = DOOR_W / 2.0

    def split_horiz(z, is_door):
        if not is_door:
            add_wall_seg(x0, z - ht, x1, z + ht, kind="room", wid=f"{rid}_{'n' if abs(z-z0)<0.01 else 's'}")
        else:
            add_wall_seg(x0, z - ht, door_c - half_d, z + ht, kind="room", wid=f"{rid}_dl")
            add_wall_seg(door_c + half_d, z - ht, x1, z + ht, kind="room", wid=f"{rid}_dr")
            add_wall_seg(door_c - half_d, z - ht, door_c + half_d, z + ht, h=WALL_H - LINTEL_BOTTOM, y=LINTEL_BOTTOM, kind="lintel", wid=f"{rid}_lintel")

    def split_vert(x, is_door):
        if not is_door:
            add_wall_seg(x - ht, z0, x + ht, z1, kind="room", wid=f"{rid}_{'w' if abs(x-x0)<0.01 else 'e'}")
        else:
            add_wall_seg(x - ht, z0, x + ht, door_c - half_d, kind="room", wid=f"{rid}_dt")
            add_wall_seg(x - ht, door_c + half_d, x + ht, z1, kind="room", wid=f"{rid}_db")
            add_wall_seg(x - ht, door_c - half_d, x + ht, door_c + half_d, h=WALL_H - LINTEL_BOTTOM, y=LINTEL_BOTTOM, kind="lintel", wid=f"{rid}_lintel")

    # Skip outer edges already covered by building perimeter walls
    if abs(z0 - Z0) > 0.3:
        split_horiz(z0, side == "N")
    if abs(z1 - Z1) > 0.3:
        split_horiz(z1, side == "S")
    if abs(x0 - X0) > 0.3:
        split_vert(x0, side == "W")
    if abs(x1 - X1) > 0.3:
        split_vert(x1, side == "E")

add_outer_walls()

# Add closed filler corner service walls (keeps corridors crisp & enclosed)
for fid, fx0, fz0, fx1, fz1 in FILLER_BLOCKS:
    ht = WALL_T / 2.0
    if abs(fz0 - Z0) > 0.3:
        add_wall_seg(fx0, fz0 - ht, fx1, fz0 + ht, kind="room", wid=f"{fid}_n")
    if abs(fz1 - Z1) > 0.3:
        add_wall_seg(fx0, fz1 - ht, fx1, fz1 + ht, kind="room", wid=f"{fid}_s")
    if abs(fx0 - X0) > 0.3:
        add_wall_seg(fx0 - ht, fz0, fx0 + ht, fz1, kind="room", wid=f"{fid}_w")
    if abs(fx1 - X1) > 0.3:
        add_wall_seg(fx1 - ht, fz0, fx1 + ht, fz1, kind="room", wid=f"{fid}_e")

rooms = []
props = []
nodes = []
edges = []

def add_node(nid, x, z, kind, landmark=None, room_id=None):
    n = {"id": nid, "x": round(x, 3), "z": round(z, 3), "kind": kind}
    if landmark:
        n["landmark"] = landmark
    if room_id:
        n["roomId"] = room_id
    nodes.append(n)

def add_edge(a, b):
    edges.append({"from": a, "to": b})

# Entrance room metadata (start point, open foyer)
rooms.append({
    "id": "entrance",
    "name": "Main Entrance",
    "shortLabel": "Entrance",
    "category": "entrance",
    "aliases": ["start", "gate", "entry", "lobby"],
    "searchable": False,
    "bounds": {"x0": -2.0, "z0": 14.0, "x1": 2.0, "z1": 21.8},
    "door": {"x": 0.0, "z": 21.8, "nx": 0.0, "nz": -1.0, "width": 4.0},
    "sign": {"x": 0.0, "y": 2.55, "z": 21.55, "rotY": math.pi, "text": "Entrance"},
    "nodeId": "n_entrance",
    "landmark": "Main Entrance",
    "floorTint": "#F0F5FF",
})

# Walkable corridor spine grid nodes (9 intersections + door tee-nodes)
CORR_INTERSECTIONS = {
    "j_nw": (-16.0, -12.0, "junction", None),
    "j_nc": (0.0,   -12.0, "junction", "North Junction"),
    "j_ne": (16.0,  -12.0, "junction", None),
    "j_cw": (-16.0, 0.0,   "junction", "West Junction"),
    "j_cc": (0.0,   0.0,   "junction", "Central Hub"),
    "j_ce": (16.0,  0.0,   "junction", "East Junction"),
    "j_sw": (-16.0, 12.0,  "junction", None),
    "j_sc": (0.0,   12.0,  "junction", "South Junction"),
    "j_se": (16.0,  12.0,  "junction", None),
}

for nid, (nx, nz, kind, lm) in CORR_INTERSECTIONS.items():
    add_node(nid, nx, nz, kind, landmark=lm)

# Entrance node & foyer midpoint
add_node("n_entrance", 0.0, 19.3, "entrance", landmark="Main Entrance", room_id="entrance")
add_node("c_foyer", 0.0, 16.0, "corridor", landmark="Main Entrance")
add_edge("n_entrance", "c_foyer")
add_edge("c_foyer", "j_sc")

# Add room walls, door signs, corridor tee-nodes, interior destination nodes, and subtle props
# Group corridor tee-nodes along each segment so edges never jump past a door
seg_nodes = {
    ("j_nw", "j_nc"): [],
    ("j_nc", "j_ne"): [],
    ("j_cw", "j_cc"): [],
    ("j_cc", "j_ce"): [],
    ("j_sw", "j_sc"): [],
    ("j_sc", "j_se"): [],
    ("j_nw", "j_cw"): [],
    ("j_cw", "j_sw"): [],
    ("j_nc", "j_cc"): [],
    ("j_cc", "j_sc"): [],
    ("j_ne", "j_ce"): [],
    ("j_ce", "j_se"): [],
}

for rid, name, short, cat, aliases, searchable, bounds, side, door_c, landmark, tint in ROOM_SPECS:
    x0, z0, x1, z1 = bounds
    add_room_walls_with_door(rid, bounds, side, door_c)

    if side == "N":
        dx, dz, nx, nz = door_c, z0, 0.0, -1.0
        sx, sz, srot = dx, dz - 0.18, math.pi
        corr_x, corr_z = dx, dz - 2.0
        in_x, in_z = dx, dz + 2.4
    elif side == "S":
        dx, dz, nx, nz = door_c, z1, 0.0, 1.0
        sx, sz, srot = dx, dz + 0.18, 0.0
        corr_x, corr_z = dx, dz + 2.0
        in_x, in_z = dx, dz - 2.4
    elif side == "E":
        dx, dz, nx, nz = x1, door_c, 1.0, 0.0
        sx, sz, srot = dx + 0.18, dz, math.pi / 2.0
        corr_x, corr_z = dx + 2.0, dz
        in_x, in_z = dx - 2.4, dz
    else:  # W
        dx, dz, nx, nz = x0, door_c, -1.0, 0.0
        sx, sz, srot = dx - 0.18, dz, -math.pi / 2.0
        corr_x, corr_z = dx - 2.0, dz
        in_x, in_z = dx + 2.4, dz

    room_nid = f"r_{rid}"
    corr_nid = f"c_{rid}"
    add_node(corr_nid, corr_x, corr_z, "corridor", landmark=landmark)
    add_node(room_nid, in_x, in_z, "room", landmark=name, room_id=rid)
    add_edge(corr_nid, room_nid)

    # Register corridor tee-node on exact corridor segment
    if abs(corr_z + 12.0) < 0.05 and -16 < corr_x < 0:
        seg_nodes[("j_nw", "j_nc")].append((corr_x, corr_nid))
    elif abs(corr_z + 12.0) < 0.05 and 0 < corr_x < 16:
        seg_nodes[("j_nc", "j_ne")].append((corr_x, corr_nid))
    elif abs(corr_z - 0.0) < 0.05 and -16 < corr_x < 0:
        seg_nodes[("j_cw", "j_cc")].append((corr_x, corr_nid))
    elif abs(corr_z - 0.0) < 0.05 and 0 < corr_x < 16:
        seg_nodes[("j_cc", "j_ce")].append((corr_x, corr_nid))
    elif abs(corr_z - 12.0) < 0.05 and -16 < corr_x < 0:
        seg_nodes[("j_sw", "j_sc")].append((corr_x, corr_nid))
    elif abs(corr_z - 12.0) < 0.05 and 0 < corr_x < 16:
        seg_nodes[("j_sc", "j_se")].append((corr_x, corr_nid))
    elif abs(corr_x + 16.0) < 0.05 and -12 < corr_z < 0:
        seg_nodes[("j_nw", "j_cw")].append((corr_z, corr_nid))
    elif abs(corr_x + 16.0) < 0.05 and 0 < corr_z < 12:
        seg_nodes[("j_cw", "j_sw")].append((corr_z, corr_nid))
    elif abs(corr_x - 16.0) < 0.05 and -12 < corr_z < 0:
        seg_nodes[("j_ne", "j_ce")].append((corr_z, corr_nid))
    elif abs(corr_x - 16.0) < 0.05 and 0 < corr_z < 12:
        seg_nodes[("j_ce", "j_se")].append((corr_z, corr_nid))
    else:
        raise RuntimeError(f"Unmapped corridor tee-node for {rid}: ({corr_x}, {corr_z})")

    rooms.append({
        "id": rid,
        "name": name,
        "shortLabel": short,
        "category": cat,
        "aliases": aliases,
        "searchable": searchable,
        "bounds": {"x0": x0, "z0": z0, "x1": x1, "z1": z1},
        "door": {"x": dx, "z": dz, "nx": nx, "nz": nz, "width": DOOR_W},
        "sign": {"x": round(sx, 3), "y": 2.52, "z": round(sz, 3), "rotY": round(srot, 4), "text": short},
        "nodeId": room_nid,
        "landmark": landmark,
        "floorTint": tint,
    })

    # Clean minimal architectural furniture inside each room (never blocks door node!)
    rcx, rcz = (x0 + x1) / 2.0, (z0 + z1) / 2.0
    if rid in ("reception", "pharmacy", "billing"):
        props.append({"kind": "counter", "x": rcx, "z": rcz + (1.8 if side == "N" else 0), "rotY": 0.0 if side in ("N", "S") else math.pi/2, "w": 4.2, "d": 1.0})
    elif rid == "lifts":
        props.append({"kind": "liftDoor", "x": 6.0, "z": -9.75, "rotY": 0.0})
        props.append({"kind": "liftDoor", "x": 10.0, "z": -9.75, "rotY": 0.0})
    elif rid in ("waiting", "cafeteria"):
        props.append({"kind": "bench", "x": rcx - 1.2, "z": rcz + (1.6 if side == "N" else -1.6), "rotY": 0.0})
        props.append({"kind": "bench", "x": rcx + 1.8, "z": rcz + (1.6 if side == "N" else -1.6), "rotY": 0.0})
    elif rid in ("opd-1", "opd-2", "opd-3", "lab", "radiology"):
        props.append({"kind": "desk", "x": rcx + (0 if side in ("N", "S") else (-1.8 if side == "E" else 1.8)), "z": rcz + (-1.5 if side == "S" else 0), "rotY": 0.0})

# Subtle architectural plants tucked neatly in corridor corners (outside walkable center!)
for px, pz in [(-17.4, -13.4), (17.4, -13.4), (-17.4, 13.4), (17.4, 13.4), (-1.5, 20.6)]:
    props.append({"kind": "plant", "x": px, "z": pz, "rotY": 0.0})

# Link corridor segments through sorted tee-nodes
for (a, b), items in seg_nodes.items():
    items.sort(key=lambda t: t[0])
    chain = [a] + [nid for _, nid in items] + [b]
    for i in range(len(chain) - 1):
        add_edge(chain[i], chain[i + 1])

# QR Poster stand right inside Main Entrance foyer, angled toward arriving walker at (0, 19.3)
qr_x, qr_z = 1.62, 16.9
qr_rot = round(math.atan2(0.0 - qr_x, 19.3 - qr_z), 4)

layout = {
    "meta": {
        "venueName": "Hospital · Ground Floor",
        "floorLabel": "Ground floor",
        "version": 1,
        "bounds": {"x0": X0, "z0": Z0, "x1": X1, "z1": Z1},
        "wallHeight": WALL_H,
        "playerRadius": 0.36,
        "startNodeId": "n_entrance",
        "startYaw": round(math.pi, 4),  # Facing North (-Z) into the building
    },
    "qrPoster": {
        "x": qr_x,
        "y": 0.0,
        "z": qr_z,
        "rotY": qr_rot,
        "width": 0.92,
        "height": 1.32,
        "standNodeId": "n_entrance",
    },
    "corridors": CORRIDORS,
    "rooms": rooms,
    "walls": walls,
    "props": props,
    "graph": {
        "nodes": nodes,
        "edges": edges,
    },
}

with open(OUT, "w", encoding="utf-8") as fh:
    json.dump(layout, fh, indent=2)

print(f"WROTE {OUT} | rooms={len(rooms)} walls={len(walls)} props={len(props)} nodes={len(nodes)} edges={len(edges)}")
