"""
Single source of truth generator for areyos walk (expanded single-floor): src/data/hospital.json
Generates walls (AABBs), rooms, door signs, QR banners (1 pedestal + 20 wall banners),
corridor landmarks (paintings, clocks, water coolers, planters, benches), furniture props,
and the exact A* walkable graph so 3D geometry, collision, and phone map always match.

Coordinate system: X = East (+)/West (-), Z = South (+)/North (-), Y = Up (+).
Building footprint: x in [-44, 44], z in [-34, 34] (88 m x 68 m = 5,984 m^2, >2.4x previous area).
Corridors: 4.0 m wide on a 5x4 grid:
  Vertical corridors centered on x in {-32, -16, 0, +16, +32}
  Horizontal corridors centered on z in {-24, -8, +8, +24}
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

# Building bounds (88 m x 68 m)
X0, X1 = -44.0, 44.0
Z0, Z1 = -34.0, 34.0

VERT_XS = [-32.0, -16.0, 0.0, 16.0, 32.0]
HORIZ_ZS = [-24.0, -8.0, 8.0, 24.0]

# Corridor open rectangles (non-overlapping bands in 3D via clean vertical connector segments)
CORRIDORS = [
    {"x0": -34.0, "z0": -26.0, "x1": 34.0, "z1": -22.0},  # North Wing Hall
    {"x0": -34.0, "z0": -10.0, "x1": 34.0, "z1": -6.0},   # Mid-North Hall
    {"x0": -34.0, "z0": 6.0,   "x1": 34.0, "z1": 10.0},   # Mid-South Hall
    {"x0": -34.0, "z0": 22.0,  "x1": 34.0, "z1": 26.0},   # South Lobby Hall
    {"x0": -34.0, "z0": -26.0, "x1": -30.0, "z1": 26.0},  # Far West Hall
    {"x0": -18.0, "z0": -26.0, "x1": -14.0, "z1": 26.0},  # West Spine
    {"x0": -2.0,  "z0": -26.0, "x1": 2.0,  "z1": 33.8},   # Central Spine (+ Main Entrance foyer)
    {"x0": 14.0,  "z0": -26.0, "x1": 18.0, "z1": 26.0},   # East Spine
    {"x0": 30.0,  "z0": -26.0, "x1": 34.0, "z1": 26.0},   # Far East Hall
]

# 26 searchable rooms + Main Entrance = 27 named spaces across 5x4 corridor grid
# (id, name, shortLabel, category, aliases, searchable, bounds, door_side, door_coord, landmark, floorTint)
ROOM_SPECS = [
    # --- South front wing (z in [26, 33.8], doors open North into South Lobby Hall z=24) ---
    ("emergency", "Emergency Care", "Emergency", "care", ["er", "trauma", "urgent", "casualty", "ambulance"], True,
     (-30.0, 26.0, -18.0, 33.8), "N", -26.5, "Emergency", "#EEF3FC"),
    ("reception", "Reception", "Reception", "front", ["desk", "help", "front desk", "enquiry", "registration"], True,
     (-14.0, 26.0, -2.0, 33.8), "N", -8.0, "Reception", "#F4F6FA"),
    ("pharmacy", "Pharmacy", "Pharmacy", "care", ["medicine", "chemist", "tablets", "drugs"], True,
     (2.0, 26.0, 14.0, 33.8), "N", 8.0, "Pharmacy", "#F3F7FE"),
    ("billing", "Billing Desk", "Billing", "front", ["payment", "cashier", "accounts", "invoice"], True,
     (18.0, 26.0, 30.0, 33.8), "N", 26.5, "Billing", "#F4F6FA"),

    # --- Mid-South bays (z in [10, 22]) ---
    ("waiting", "Waiting Lounge", "Waiting", "front", ["seats", "lounge", "wait", "chairs", "family"], True,
     (-30.0, 10.0, -18.0, 22.0), "S", -21.5, "Waiting", "#F5F7FA"),
    ("washrooms", "Washrooms", "Washrooms", "utility", ["toilet", "restroom", "wc"], True,
     (-14.0, 10.0, -2.0, 22.0), "N", -10.5, "Washrooms", "#F2F4F7"),
    ("cafeteria", "Cafeteria", "Cafeteria", "dining", ["canteen", "food", "tea", "coffee", "snacks"], True,
     (2.0, 10.0, 14.0, 22.0), "N", 5.5, "Cafeteria", "#F5F6F8"),
    ("insurance", "Insurance Desk", "Insurance", "front", ["claims", "tpa", "cashless", "approval"], True,
     (18.0, 10.0, 30.0, 22.0), "S", 21.5, "Insurance", "#F4F6FA"),

    # --- Center bays (z in [-6, 6]) ---
    ("pediatrics", "Pediatrics", "Pediatrics", "care", ["child", "kids", "baby", "paediatrics"], True,
     (-30.0, -6.0, -18.0, 6.0), "S", -24.0, "Pediatrics", "#F5F7FA"),
    ("lab", "Pathology Lab", "Lab", "diagnostic", ["lab", "blood test", "pathology", "sample"], True,
     (-14.0, -6.0, -2.0, 6.0), "S", -5.5, "Lab", "#F3F6FB"),
    ("lifts", "Lifts & Stairs", "Lifts", "utility", ["elevator", "lift", "stairs"], True,
     (2.0, -6.0, 14.0, 6.0), "S", 10.5, "Lifts", "#EEF3FC"),
    ("blood-bank", "Blood Bank", "Blood Bank", "diagnostic", ["blood", "donor", "plasma", "transfusion"], True,
     (18.0, -6.0, 30.0, 6.0), "S", 24.0, "Blood Bank", "#F3F6FB"),

    # --- Mid-North bays (z in [-22, -10]) ---
    ("cardiology", "Cardiology", "Cardiology", "care", ["heart", "cardiac", "chest"], True,
     (-30.0, -22.0, -18.0, -10.0), "N", -21.5, "Cardiology", "#F3F7FE"),
    ("ecg", "ECG & Echo", "ECG", "diagnostic", ["ecg", "echo", "heart test", "stress test"], True,
     (-14.0, -22.0, -2.0, -10.0), "S", -8.0, "ECG", "#F3F6FB"),
    ("icu", "ICU Lobby", "ICU Lobby", "care", ["icu", "critical", "intensive"], True,
     (2.0, -22.0, 14.0, -10.0), "S", 8.0, "ICU Lobby", "#EEF3FC"),
    ("recovery", "Recovery Ward", "Recovery", "care", ["recovery", "post op", "ward", "beds"], True,
     (18.0, -22.0, 30.0, -10.0), "N", 21.5, "Recovery", "#F5F7FA"),

    # --- North wing (z in [-33.8, -26], doors open South into North Wing Hall z=-24) ---
    ("dental", "OPD 4 · Dental", "Dental", "care", ["dental", "teeth", "dentist", "opd"], True,
     (-30.0, -33.8, -18.0, -26.0), "S", -26.5, "Dental", "#FFFFFF"),
    ("opd-1", "OPD 1 · General", "OPD 1", "care", ["opd", "general medicine", "doctor", "room 1"], True,
     (-14.0, -33.8, -2.0, -26.0), "S", -8.0, "OPD 1", "#FFFFFF"),
    ("opd-2", "OPD 2 · Ortho", "OPD 2", "care", ["opd", "orthopaedics", "bone", "room 2"], True,
     (2.0, -33.8, 14.0, -26.0), "S", 8.0, "OPD 2", "#FFFFFF"),
    ("skin", "OPD 5 · Skin", "Skin", "care", ["derma", "skin", "dermatology", "opd"], True,
     (18.0, -33.8, 30.0, -26.0), "S", 26.5, "Skin", "#FFFFFF"),

    # --- Outer West wing (x in [-43.8, -34], doors open East into Far West Hall x=-32) ---
    ("radiology", "Radiology & MRI", "Radiology", "diagnostic", ["radiology", "xray", "x-ray", "mri", "ct", "scan"], True,
     (-43.8, -22.0, -34.0, -10.0), "E", -16.0, "Radiology", "#F3F6FB"),
    ("dialysis", "Dialysis Unit", "Dialysis", "diagnostic", ["kidney", "dialysis", "renal"], True,
     (-43.8, -6.0, -34.0, 6.0), "E", 0.0, "Dialysis", "#F3F6FB"),
    ("physio", "Physiotherapy", "Physio", "care", ["rehab", "therapy", "physio", "exercise"], True,
     (-43.8, 10.0, -34.0, 22.0), "E", 16.0, "Physio", "#FFFFFF"),

    # --- Outer East wing (x in [34, 43.8], doors open West into Far East Hall x=32) ---
    ("ent", "OPD 3 · ENT", "ENT", "care", ["ent", "ear", "nose", "throat", "opd"], True,
     (34.0, -22.0, 43.8, -10.0), "W", -16.0, "ENT", "#FFFFFF"),
    ("eye", "Eye Clinic", "Eye Clinic", "care", ["eye", "vision", "ophthalmology", "optometry"], True,
     (34.0, -6.0, 43.8, 6.0), "W", 0.0, "Eye Clinic", "#F3F6FB"),
    ("records", "Records Office", "Records", "front", ["reports", "files", "discharge", "certificates"], True,
     (34.0, 10.0, 43.8, 22.0), "W", 16.0, "Records", "#F4F6FA"),
]

# Corner architectural filler rooms keep perimeter crisp & flush (no dead-end corner pockets!)
FILLER_BLOCKS = [
    ("nw_service", -43.8, -33.8, -30.0, -26.0),
    ("ne_service", 30.0, -33.8, 43.8, -26.0),
    ("sw_service", -43.8, 26.0, -30.0, 33.8),
    ("se_service", 30.0, 26.0, 43.8, 33.8),
    ("north_cap", -2.0, -33.8, 2.0, -26.0),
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
    add_wall_seg(X0, Z0 - OUTER_T/2, X1, Z0 + OUTER_T/2, kind="outer", wid="outer_n")
    add_wall_seg(X0 - OUTER_T/2, Z0, X0 + OUTER_T/2, Z1, kind="outer", wid="outer_w")
    add_wall_seg(X1 - OUTER_T/2, Z0, X1 + OUTER_T/2, Z1, kind="outer", wid="outer_e")
    add_wall_seg(X0, Z1 - OUTER_T/2, -2.4, Z1 + OUTER_T/2, kind="outer", wid="outer_sw")
    add_wall_seg(2.4, Z1 - OUTER_T/2, X1, Z1 + OUTER_T/2, kind="outer", wid="outer_se")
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

    if abs(z0 - Z0) > 0.3:
        split_horiz(z0, side == "N")
    if abs(z1 - Z1) > 0.3:
        split_horiz(z1, side == "S")
    if abs(x0 - X0) > 0.3:
        split_vert(x0, side == "W")
    if abs(x1 - X1) > 0.3:
        split_vert(x1, side == "E")

add_outer_walls()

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

# Entrance room metadata (open foyer at South center)
rooms.append({
    "id": "entrance",
    "name": "Main Entrance",
    "shortLabel": "Entrance",
    "category": "entrance",
    "aliases": ["start", "gate", "entry", "lobby"],
    "searchable": False,
    "bounds": {"x0": -2.0, "z0": 26.0, "x1": 2.0, "z1": 33.8},
    "door": {"x": 0.0, "z": 33.8, "nx": 0.0, "nz": -1.0, "width": 4.0},
    "sign": {"x": 0.0, "y": 2.55, "z": 33.55, "rotY": round(math.pi, 4), "text": "Entrance"},
    "nodeId": "n_entrance",
    "landmark": "Main Entrance",
    "floorTint": "#F0F5FF",
})

# Build 5x4 junction grid nodes
J_NAMES = {
    (0, 0): "North-West Corner",
    (1, 0): "North-West Jct",
    (2, 0): "North Hub",
    (3, 0): "North-East Jct",
    (4, 0): "North-East Corner",
    (0, 1): "Mid-North West",
    (1, 1): "ECG Junction",
    (2, 1): "Mid-North Hub",
    (3, 1): "ICU Junction",
    (4, 1): "Mid-North East",
    (0, 2): "Mid-South West",
    (1, 2): "Lab Junction",
    (2, 2): "Central Hub",
    (3, 2): "Lifts Junction",
    (4, 2): "Mid-South East",
    (0, 3): "South-West Corner",
    (1, 3): "South-West Jct",
    (2, 3): "South Lobby",
    (3, 3): "South-East Jct",
    (4, 3): "South-East Corner",
}

def jid(ix, iz):
    return f"j_{ix}_{iz}"

for iz, hz in enumerate(HORIZ_ZS):
    for ix, vx in enumerate(VERT_XS):
        add_node(jid(ix, iz), vx, hz, "junction", landmark=J_NAMES[(ix, iz)])

# Entrance foyer spine
add_node("n_entrance", 0.0, 31.3, "entrance", landmark="Main Entrance", room_id="entrance")
add_node("c_foyer", 0.0, 28.0, "corridor", landmark="Main Entrance")
add_edge("n_entrance", "c_foyer")
add_edge("c_foyer", jid(2, 3))

# Prepare segment buckets along all 4 horizontal rows and 5 vertical columns
seg_nodes = {}
for iz in range(len(HORIZ_ZS)):
    for ix in range(len(VERT_XS) - 1):
        seg_nodes[("h", ix, iz)] = []
for ix in range(len(VERT_XS)):
    for iz in range(len(HORIZ_ZS) - 1):
        seg_nodes[("v", ix, iz)] = []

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

    # Register tee-node on exact corridor segment
    mapped = False
    for iz, hz in enumerate(HORIZ_ZS):
        if abs(corr_z - hz) < 0.05:
            for ix in range(len(VERT_XS) - 1):
                if VERT_XS[ix] < corr_x < VERT_XS[ix + 1]:
                    seg_nodes[("h", ix, iz)].append((corr_x, corr_nid))
                    mapped = True
                    break
    if not mapped:
        for ix, vx in enumerate(VERT_XS):
            if abs(corr_x - vx) < 0.05:
                for iz in range(len(HORIZ_ZS) - 1):
                    if HORIZ_ZS[iz] < corr_z < HORIZ_ZS[iz + 1]:
                        seg_nodes[("v", ix, iz)].append((corr_z, corr_nid))
                        mapped = True
                        break
    if not mapped:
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

    # Minimal architectural furniture inside every room (never blocks doorway node!)
    rcx, rcz = (x0 + x1) / 2.0, (z0 + z1) / 2.0
    if rid in ("reception", "pharmacy", "billing", "insurance", "records", "emergency"):
        if side == "N":
            props.append({"kind": "counter", "x": rcx, "z": z1 - 2.0, "rotY": 0.0, "w": 4.2, "d": 1.0})
        elif side == "S":
            props.append({"kind": "counter", "x": rcx, "z": z0 + 2.2, "rotY": 0.0, "w": 4.2, "d": 1.0})
        else:
            props.append({"kind": "counter", "x": rcx + (1.6 if side == "W" else -1.6), "z": rcz, "rotY": round(math.pi / 2, 4), "w": 4.2, "d": 1.0})
    elif rid == "lifts":
        props.append({"kind": "liftDoor", "x": rcx - 2.2, "z": z0 + 0.25, "rotY": 0.0})
        props.append({"kind": "liftDoor", "x": rcx + 2.2, "z": z0 + 0.25, "rotY": 0.0})
    elif rid in ("waiting", "cafeteria", "icu", "recovery"):
        b_z = rcz + (2.0 if side == "N" else -2.0)
        props.append({"kind": "bench", "x": rcx - 1.8, "z": b_z, "rotY": 0.0})
        props.append({"kind": "bench", "x": rcx + 1.8, "z": b_z, "rotY": 0.0})
    elif rid != "washrooms":
        dx_off = -1.8 if side == "E" else (1.8 if side == "W" else 0.0)
        dz_off = -2.2 if side == "S" else (2.2 if side == "N" else 0.0)
        props.append({"kind": "desk", "x": rcx + dx_off, "z": rcz + dz_off, "rotY": 0.0})

# Corner corridor planters tucked tightly outside walkable center lanes (never block doors or wall QR banners)
planter_coords = [
    (-33.4, -25.4), (33.4, -25.4), (-33.4, 25.4), (33.4, 25.4),
    (-1.5, 32.6),
    (-1.55, -25.45), (1.55, -25.45),
    (-14.55, -9.45), (14.55, -9.45),
    (-14.55, 9.45), (14.55, 9.45),
]
for px, pz in planter_coords:
    props.append({"kind": "plant", "x": px, "z": pz, "rotY": 0.0})

# Connect all corridor segment chains
for (orient, ix, iz), items in seg_nodes.items():
    items.sort(key=lambda t: t[0])
    a = jid(ix, iz)
    b = jid(ix + 1, iz) if orient == "h" else jid(ix, iz + 1)
    chain = [a] + [nid for _, nid in items] + [b]
    for i in range(len(chain) - 1):
        add_edge(chain[i], chain[i + 1])

# --- QR Banners: 1 Main Entrance pedestal + 20 wall banners spanning every corridor wing & junction ---
qr_x, qr_z = 1.58, 28.9
qr_rot = round(math.atan2(0.0 - qr_x, 31.3 - qr_z), 4)

qr_kiosks = [
    {
        "id": "k_entrance",
        "label": "Main Entrance",
        "x": qr_x,
        "y": 0.0,
        "z": qr_z,
        "rotY": qr_rot,
        "width": 0.92,
        "height": 1.32,
        "standNodeId": "n_entrance",
        "mounted": "pedestal",
    },
    # South Lobby Hall (z=24) — facing South/North along main arrival corridor
    {"id": "k_south_lobby_w", "label": "South Lobby West", "x": -11.8, "y": 0.0, "z": 22.14, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": jid(1, 3), "mounted": "wall"},
    {"id": "k_south_lobby_e", "label": "South Lobby East", "x": 11.8, "y": 0.0, "z": 22.14, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": jid(3, 3), "mounted": "wall"},
    {"id": "k_sw_front", "label": "Emergency Hall", "x": -22.2, "y": 0.0, "z": 25.86, "rotY": round(math.pi, 4), "width": 0.88, "height": 1.28, "standNodeId": "c_emergency", "mounted": "wall"},
    {"id": "k_se_front", "label": "Billing Hall", "x": 22.2, "y": 0.0, "z": 25.86, "rotY": round(math.pi, 4), "width": 0.88, "height": 1.28, "standNodeId": "c_billing", "mounted": "wall"},

    # Central Hub & Mid-South Hall (z=8)
    {"id": "k_central_hub", "label": "Central Hub", "x": -2.85, "y": 0.0, "z": 9.86, "rotY": round(math.pi, 4), "width": 0.88, "height": 1.28, "standNodeId": jid(2, 2), "mounted": "wall"},
    {"id": "k_lifts_lobby", "label": "Lifts Lobby", "x": 5.5, "y": 0.0, "z": 6.14, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": "c_lifts", "mounted": "wall"},
    {"id": "k_lab_hall", "label": "Lab Hall", "x": -11.0, "y": 0.0, "z": 6.14, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": "c_lab", "mounted": "wall"},
    {"id": "k_pediatrics_hall", "label": "Pediatrics Hall", "x": -28.0, "y": 0.0, "z": 6.14, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": "c_pediatrics", "mounted": "wall"},
    {"id": "k_blood_bank_hall", "label": "Blood Bank Hall", "x": 28.0, "y": 0.0, "z": 6.14, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": "c_blood-bank", "mounted": "wall"},

    # Mid-North Hall (z=-8)
    {"id": "k_mid_north_hub", "label": "Mid-North Hub", "x": 2.85, "y": 0.0, "z": -6.14, "rotY": round(math.pi, 4), "width": 0.88, "height": 1.28, "standNodeId": jid(2, 1), "mounted": "wall"},
    {"id": "k_ecg_hall", "label": "ECG Hall", "x": -12.0, "y": 0.0, "z": -9.86, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": "c_ecg", "mounted": "wall"},
    {"id": "k_icu_hall", "label": "ICU Hall", "x": 12.0, "y": 0.0, "z": -9.86, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": "c_icu", "mounted": "wall"},

    # North Wing Hall (z=-24)
    {"id": "k_north_hub", "label": "North Wing", "x": -3.1, "y": 0.0, "z": -25.86, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": jid(2, 0), "mounted": "wall"},
    {"id": "k_cardiology_hall", "label": "Cardiology Hall", "x": -26.5, "y": 0.0, "z": -22.14, "rotY": round(math.pi, 4), "width": 0.88, "height": 1.28, "standNodeId": "c_cardiology", "mounted": "wall"},
    {"id": "k_recovery_hall", "label": "Recovery Hall", "x": 26.5, "y": 0.0, "z": -22.14, "rotY": round(math.pi, 4), "width": 0.88, "height": 1.28, "standNodeId": "c_recovery", "mounted": "wall"},

    # Outer West / East Wing flush corner caps + mid-wing + Spine midpoints
    {"id": "k_west_north", "label": "Radiology Corner", "x": -32.0, "y": 0.0, "z": -25.86, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": jid(0, 0), "mounted": "wall"},
    {"id": "k_west_mid", "label": "Dialysis Hall", "x": -33.86, "y": 0.0, "z": -4.0, "rotY": round(math.pi / 2, 4), "width": 0.88, "height": 1.28, "standNodeId": "c_dialysis", "mounted": "wall"},
    {"id": "k_west_south", "label": "Physio Corner", "x": -32.0, "y": 0.0, "z": 25.86, "rotY": round(math.pi, 4), "width": 0.88, "height": 1.28, "standNodeId": jid(0, 3), "mounted": "wall"},
    {"id": "k_east_north", "label": "ENT Corner", "x": 32.0, "y": 0.0, "z": -25.86, "rotY": 0.0, "width": 0.88, "height": 1.28, "standNodeId": jid(4, 0), "mounted": "wall"},
    {"id": "k_east_mid", "label": "Eye Clinic Hall", "x": 33.86, "y": 0.0, "z": 4.0, "rotY": round(-math.pi / 2, 4), "width": 0.88, "height": 1.28, "standNodeId": "c_eye", "mounted": "wall"},
    {"id": "k_east_south", "label": "Records Corner", "x": 32.0, "y": 0.0, "z": 25.86, "rotY": round(math.pi, 4), "width": 0.88, "height": 1.28, "standNodeId": jid(4, 3), "mounted": "wall"},
    {"id": "k_west_spine", "label": "West Spine", "x": -14.14, "y": 0.0, "z": 0.0, "rotY": round(-math.pi / 2, 4), "width": 0.88, "height": 1.28, "standNodeId": jid(1, 2), "mounted": "wall"},
    {"id": "k_east_spine", "label": "East Spine", "x": 14.14, "y": 0.0, "z": 0.0, "rotY": round(math.pi / 2, 4), "width": 0.88, "height": 1.28, "standNodeId": jid(3, 2), "mounted": "wall"},
]

# --- Landmarks synced 1:1 between HospitalBuilder.ts (3D) and PhoneMapRenderer.ts (2D map) ---
landmarks = {
    "paintings": [
        # Entrance foyer
        {"x": -1.86, "z": 29.6, "rotY": round(math.pi / 2, 4), "w": 1.85, "h": 1.28, "style": 1},
        # North Hub hero artwork
        {"x": 0.0, "z": -25.86, "rotY": 0.0, "w": 2.4, "h": 1.55, "style": 0},
        # Far West / Far East solid end-cap walls (flush against filler corners)
        {"x": -33.86, "z": -20.0, "rotY": round(math.pi / 2, 4), "w": 1.8, "h": 1.25, "style": 2},
        {"x": 33.86, "z": -20.0, "rotY": round(-math.pi / 2, 4), "w": 1.8, "h": 1.25, "style": 3},
        {"x": -33.86, "z": 20.0, "rotY": round(math.pi / 2, 4), "w": 1.8, "h": 1.25, "style": 4},
        {"x": 33.86, "z": 20.0, "rotY": round(-math.pi / 2, 4), "w": 1.8, "h": 1.25, "style": 5},
        # Central Spine walls (x=-1.86 faces East +PI/2, x=+1.86 faces West -PI/2!)
        {"x": -1.86, "z": 16.0, "rotY": round(math.pi / 2, 4), "w": 1.9, "h": 1.3, "style": 0},
        {"x": 1.86, "z": 16.0, "rotY": round(-math.pi / 2, 4), "w": 1.9, "h": 1.3, "style": 1},
        {"x": -1.86, "z": 0.0, "rotY": round(math.pi / 2, 4), "w": 1.9, "h": 1.3, "style": 2},
        {"x": 1.86, "z": 0.0, "rotY": round(-math.pi / 2, 4), "w": 1.9, "h": 1.3, "style": 3},
        {"x": -1.86, "z": -16.0, "rotY": round(math.pi / 2, 4), "w": 1.9, "h": 1.3, "style": 4},
        {"x": 1.86, "z": -16.0, "rotY": round(-math.pi / 2, 4), "w": 1.9, "h": 1.3, "style": 5},
        # Horizontal wing accents (flush on solid room walls, clear of doors & QR banners)
        {"x": -22.5, "z": -9.86, "rotY": 0.0, "w": 1.8, "h": 1.25, "style": 3},
        {"x": 22.5, "z": -9.86, "rotY": 0.0, "w": 1.8, "h": 1.25, "style": 2},
        {"x": -26.0, "z": 9.86, "rotY": round(math.pi, 4), "w": 1.8, "h": 1.25, "style": 5},
        {"x": 26.0, "z": 9.86, "rotY": round(math.pi, 4), "w": 1.8, "h": 1.25, "style": 4},
        # South Lobby flanking accents
        {"x": -5.5, "z": 22.14, "rotY": 0.0, "w": 1.65, "h": 1.18, "style": 1},
        {"x": 5.5, "z": 22.14, "rotY": 0.0, "w": 1.65, "h": 1.18, "style": 0},
    ],
    "clocks": [
        {"x": 1.86, "z": 31.4, "rotY": round(-math.pi / 2, 4)},
        {"x": 10.0, "z": 9.86, "rotY": round(math.pi, 4)},
        {"x": -10.0, "z": -6.14, "rotY": round(math.pi, 4)},
        {"x": 30.14, "z": -16.0, "rotY": round(math.pi / 2, 4)},
        {"x": -30.14, "z": 16.0, "rotY": round(-math.pi / 2, 4)},
    ],
    "waterCoolers": [
        {"x": -12.6, "z": 25.66, "rotY": round(math.pi, 4)},
        {"x": 12.6, "z": 25.66, "rotY": round(math.pi, 4)},
        {"x": -12.6, "z": -6.34, "rotY": round(math.pi, 4)},
        {"x": 12.6, "z": -6.34, "rotY": round(math.pi, 4)},
    ],
    "corridorBenches": [
        {"x": -17.55, "z": -16.0, "rotY": round(math.pi / 2, 4)},
        {"x": 17.55, "z": -16.0, "rotY": round(-math.pi / 2, 4)},
        {"x": -17.55, "z": 16.0, "rotY": round(math.pi / 2, 4)},
        {"x": 17.55, "z": 16.0, "rotY": round(-math.pi / 2, 4)},
    ],
    "cafeTables": [
        {"x": 5.2, "z": 15.0},
        {"x": 10.6, "z": 15.0},
    ],
    "glassDoors": {"x": 0.0, "z": 33.82, "width": 4.6},
}

layout = {
    "meta": {
        "venueName": "Hospital · Main Floor",
        "floorCode": "G",
        "floorLabel": "Main floor",
        "version": 2,
        "bounds": {"x0": X0, "z0": Z0, "x1": X1, "z1": Z1},
        "wallHeight": WALL_H,
        "playerRadius": 0.36,
        "startNodeId": "n_entrance",
        "startYaw": round(math.pi, 4),
    },
    "qrPoster": qr_kiosks[0],
    "qrKiosks": qr_kiosks,
    "corridors": CORRIDORS,
    "rooms": rooms,
    "walls": walls,
    "props": props,
    "landmarks": landmarks,
    "graph": {
        "nodes": nodes,
        "edges": edges,
    },
}

with open(OUT, "w", encoding="utf-8") as fh:
    json.dump(layout, fh, indent=2)

print(f"WROTE {OUT} | size={X1-X0:.0f}x{Z1-Z0:.0f}m | rooms={len(rooms)} | kiosks={len(qr_kiosks)} | walls={len(walls)} | props={len(props)} | nodes={len(nodes)} | edges={len(edges)}")
