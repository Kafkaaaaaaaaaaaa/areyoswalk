import hospitalJson from "./hospital.json";
import type { FloorLayout, QrPosterDef, RoomDef } from "../types";

const base = hospitalJson as unknown as FloorLayout;

interface RoomOverride {
  id: string;
  name: string;
  shortLabel: string;
  category: RoomDef["category"];
  aliases: string[];
  landmark: string;
  floorTint?: string;
}

function makeWallKiosks(): QrPosterDef[] {
  return [
    {
      id: "k_lifts",
      label: "Lifts Lobby",
      x: 10.7,
      y: 0,
      z: -1.86,
      rotY: 0,
      width: 0.88,
      height: 1.28,
      standNodeId: "c_lifts",
      mounted: "wall",
    },
    {
      id: "k_hub",
      label: "Central Hub",
      x: -2.75,
      y: 0,
      z: 1.86,
      rotY: Math.PI,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_cc",
      mounted: "wall",
    },
    {
      id: "k_west",
      label: "West Wing",
      x: -14.14,
      y: 0,
      z: 3.6,
      rotY: -Math.PI / 2,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_cw",
      mounted: "wall",
    },
    {
      id: "k_east",
      label: "East Wing",
      x: 14.14,
      y: 0,
      z: -3.6,
      rotY: Math.PI / 2,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_ce",
      mounted: "wall",
    },
    {
      id: "k_north",
      label: "North Wing",
      x: -2.9,
      y: 0,
      z: -13.86,
      rotY: 0,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_nc",
      mounted: "wall",
    },
    {
      id: "k_south_w",
      label: "South-West Hall",
      x: -10.2,
      y: 0,
      z: 10.14,
      rotY: 0,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_sw",
      mounted: "wall",
    },
    {
      id: "k_south_e",
      label: "South-East Hall",
      x: 10.2,
      y: 0,
      z: 10.14,
      rotY: 0,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_se",
      mounted: "wall",
    },
    {
      id: "k_nw",
      label: "North-West Corner",
      x: -17.86,
      y: 0,
      z: -11.4,
      rotY: Math.PI / 2,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_nw",
      mounted: "wall",
    },
    {
      id: "k_ne",
      label: "North-East Corner",
      x: 17.86,
      y: 0,
      z: -11.4,
      rotY: -Math.PI / 2,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_ne",
      mounted: "wall",
    },
    {
      id: "k_sw_end",
      label: "South-West Corner",
      x: -17.86,
      y: 0,
      z: 11.4,
      rotY: Math.PI / 2,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_sw",
      mounted: "wall",
    },
    {
      id: "k_se_end",
      label: "South-East Corner",
      x: 17.86,
      y: 0,
      z: 11.4,
      rotY: -Math.PI / 2,
      width: 0.88,
      height: 1.28,
      standNodeId: "j_se",
      mounted: "wall",
    },
  ];
}

function cloneFloor(
  floorIndex: number,
  floorCode: string,
  floorLabel: string,
  startNodeId: string,
  startYaw: number,
  roomOverrides: RoomOverride[],
  includeEntrancePedestal: boolean
): FloorLayout {
  const map = new Map(roomOverrides.map((o) => [o.id, o]));
  const rooms: RoomDef[] = base.rooms.map((r) => {
    const ov = map.get(r.id);
    if (!ov) {
      return {
        ...r,
        floorIndex,
        sign: { ...r.sign, text: r.id === "entrance" && floorIndex > 0 ? "Foyer" : r.sign.text },
        shortLabel: r.id === "entrance" && floorIndex > 0 ? "Foyer" : r.shortLabel,
        name: r.id === "entrance" && floorIndex > 0 ? "South Foyer" : r.name,
      };
    }
    return {
      ...r,
      name: ov.name,
      shortLabel: ov.shortLabel,
      category: ov.category,
      aliases: ov.aliases,
      landmark: ov.landmark,
      floorTint: ov.floorTint ?? r.floorTint,
      floorIndex,
      sign: { ...r.sign, text: ov.shortLabel },
    };
  });

  const qrKiosks: QrPosterDef[] = [];
  if (includeEntrancePedestal) {
    qrKiosks.push({
      ...base.qrPoster,
      id: "k_entrance",
      label: "Main Entrance",
      mounted: "pedestal",
    });
  }
  qrKiosks.push(...makeWallKiosks());

  // Sync both room nodes (r_*) and doorway corridor tee-nodes (c_*) with this floor's room names
  const nodes = base.graph.nodes.map((n) => {
    if (n.roomId) {
      const rm = rooms.find((r) => r.id === n.roomId);
      if (rm) return { ...n, landmark: rm.name };
    }
    if (n.id.startsWith("c_")) {
      const rm = rooms.find((r) => r.id === n.id.slice(2));
      if (rm) return { ...n, landmark: rm.shortLabel };
    }
    return { ...n };
  });

  return {
    meta: {
      ...base.meta,
      venueName: `Hospital · ${floorLabel}`,
      floorIndex,
      floorCode,
      floorLabel,
      startNodeId,
      startYaw,
    },
    qrPoster: qrKiosks[0],
    qrKiosks,
    corridors: base.corridors.map((c) => ({ ...c })),
    rooms,
    walls: base.walls.map((w) => ({ ...w })),
    props: base.props.map((p) => ({ ...p })),
    graph: {
      nodes,
      edges: base.graph.edges.map((e) => ({ ...e })),
    },
  };
}

export const FLOOR_LAYOUTS: FloorLayout[] = [
  // Floor 0 — Ground floor (G)
  cloneFloor(0, "G", "Ground floor", "n_entrance", Math.PI, [], true),

  // Floor 1 — First floor (1)
  cloneFloor(
    1,
    "1",
    "First floor",
    "c_lifts",
    0, // Facing South out of the Lifts lobby into Central corridor
    [
      { id: "reception", name: "Cardiology", shortLabel: "Cardiology", category: "care", aliases: ["heart", "ecg", "cardiac"], landmark: "Cardiology", floorTint: "#F3F7FE" },
      { id: "pharmacy", name: "Pediatrics", shortLabel: "Pediatrics", category: "care", aliases: ["child", "kids", "baby"], landmark: "Pediatrics", floorTint: "#F5F7FA" },
      { id: "washrooms", name: "Washrooms", shortLabel: "Washrooms", category: "utility", aliases: ["toilet", "wc", "restroom"], landmark: "Washrooms", floorTint: "#F2F4F7" },
      { id: "cafeteria", name: "Nurse Station", shortLabel: "Nurses", category: "front", aliases: ["nurse", "help", "desk"], landmark: "Nurse Station", floorTint: "#F4F6FA" },
      { id: "lab", name: "ECG & Echo", shortLabel: "ECG", category: "diagnostic", aliases: ["echo", "heart test", "diagnostic"], landmark: "ECG", floorTint: "#F3F6FB" },
      { id: "lifts", name: "Lifts", shortLabel: "Lifts", category: "utility", aliases: ["elevator", "stairs", "ground"], landmark: "Lifts", floorTint: "#EEF3FC" },
      { id: "opd-1", name: "OPD 4 · Dental", shortLabel: "OPD 4", category: "care", aliases: ["dental", "teeth", "opd"], landmark: "OPD 4", floorTint: "#FFFFFF" },
      { id: "opd-2", name: "OPD 5 · Skin", shortLabel: "OPD 5", category: "care", aliases: ["derma", "skin", "opd"], landmark: "OPD 5", floorTint: "#FFFFFF" },
      { id: "radiology", name: "Eye Clinic", shortLabel: "Eye Clinic", category: "care", aliases: ["eye", "vision", "ophthalmology"], landmark: "Eye Clinic", floorTint: "#F3F6FB" },
      { id: "waiting", name: "Family Lounge", shortLabel: "Lounge", category: "front", aliases: ["seats", "wait", "family"], landmark: "Family Lounge", floorTint: "#F5F7FA" },
      { id: "opd-3", name: "OPD 6 · Neuro", shortLabel: "OPD 6", category: "care", aliases: ["neuro", "brain", "opd"], landmark: "OPD 6", floorTint: "#FFFFFF" },
      { id: "billing", name: "Insurance Desk", shortLabel: "Insurance", category: "front", aliases: ["claims", "tpa", "cashless"], landmark: "Insurance", floorTint: "#F4F6FA" },
    ],
    false
  ),

  // Floor 2 — Second floor (2)
  cloneFloor(
    2,
    "2",
    "Second floor",
    "c_lifts",
    0,
    [
      { id: "reception", name: "ICU Lobby", shortLabel: "ICU Lobby", category: "care", aliases: ["icu", "critical", "intensive"], landmark: "ICU Lobby", floorTint: "#EEF3FC" },
      { id: "pharmacy", name: "Recovery Ward", shortLabel: "Recovery", category: "care", aliases: ["recovery", "post op", "ward"], landmark: "Recovery", floorTint: "#F5F7FA" },
      { id: "washrooms", name: "Washrooms", shortLabel: "Washrooms", category: "utility", aliases: ["toilet", "wc", "restroom"], landmark: "Washrooms", floorTint: "#F2F4F7" },
      { id: "cafeteria", name: "Doctors Lounge", shortLabel: "Doctors", category: "front", aliases: ["staff", "doctors", "lounge"], landmark: "Doctors", floorTint: "#F4F6FA" },
      { id: "lab", name: "Blood Bank", shortLabel: "Blood Bank", category: "diagnostic", aliases: ["blood", "donor", "transfusion"], landmark: "Blood Bank", floorTint: "#F3F6FB" },
      { id: "lifts", name: "Lifts", shortLabel: "Lifts", category: "utility", aliases: ["elevator", "stairs", "ground"], landmark: "Lifts", floorTint: "#EEF3FC" },
      { id: "opd-1", name: "Ward A · Private", shortLabel: "Ward A", category: "care", aliases: ["private", "room", "ward"], landmark: "Ward A", floorTint: "#FFFFFF" },
      { id: "opd-2", name: "Ward B · General", shortLabel: "Ward B", category: "care", aliases: ["general", "beds", "ward"], landmark: "Ward B", floorTint: "#FFFFFF" },
      { id: "radiology", name: "Dialysis Unit", shortLabel: "Dialysis", category: "diagnostic", aliases: ["kidney", "dialysis", "renal"], landmark: "Dialysis", floorTint: "#F3F6FB" },
      { id: "waiting", name: "Terrace Waiting", shortLabel: "Waiting", category: "front", aliases: ["seats", "wait", "terrace"], landmark: "Waiting", floorTint: "#F5F7FA" },
      { id: "opd-3", name: "Physiotherapy", shortLabel: "Physio", category: "care", aliases: ["rehab", "therapy", "physio"], landmark: "Physio", floorTint: "#FFFFFF" },
      { id: "billing", name: "Records Office", shortLabel: "Records", category: "front", aliases: ["reports", "files", "discharge"], landmark: "Records", floorTint: "#F4F6FA" },
    ],
    false
  ),
];

export interface SearchableDestination {
  floorIndex: number;
  floorCode: string;
  floorLabel: string;
  room: RoomDef;
}

export const ALL_DESTINATIONS: SearchableDestination[] = FLOOR_LAYOUTS.flatMap((fl, fi) =>
  fl.rooms
    .filter((r) => r.searchable)
    .map((room) => ({
      floorIndex: fi,
      floorCode: fl.meta.floorCode ?? String(fi),
      floorLabel: fl.meta.floorLabel,
      room,
    }))
);
