export type Vec2 = [number, number];

export interface WallAABB {
  id: string;
  x: number; // center X
  z: number; // center Z
  w: number; // width along X
  d: number; // depth along Z
  h: number; // height along Y
  y?: number; // bottom Y (default 0)
  kind?: "outer" | "room" | "lintel" | "pillar";
}

export interface RoomDef {
  id: string;
  name: string;
  shortLabel: string;
  category: "entrance" | "front" | "care" | "diagnostic" | "utility" | "dining";
  aliases: string[];
  searchable: boolean;
  bounds: { x0: number; z0: number; x1: number; z1: number };
  door: { x: number; z: number; nx: number; nz: number; width: number };
  sign: { x: number; y: number; z: number; rotY: number; text: string };
  nodeId: string;
  landmark?: string;
  floorTint?: string;
  floorIndex?: number;
}

export interface GraphNode {
  id: string;
  x: number;
  z: number;
  kind: "entrance" | "junction" | "corridor" | "room";
  landmark?: string;
  roomId?: string;
}

export interface GraphEdge {
  from: string;
  to: string;
}

export interface QrPosterDef {
  id?: string;
  label?: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  width: number;
  height: number;
  standNodeId: string;
  mounted?: "pedestal" | "wall";
}

export interface FloorLandmarks {
  paintings: Array<{ x: number; z: number; rotY: number; w: number; h: number; style: number }>;
  clocks: Array<{ x: number; z: number; rotY: number }>;
  waterCoolers: Array<{ x: number; z: number; rotY: number }>;
  corridorBenches: Array<{ x: number; z: number; rotY: number }>;
  cafeTables: Array<{ x: number; z: number }>;
  glassDoors: { x: number; z: number; width: number };
}

export interface FloorLayout {
  meta: {
    venueName: string;
    floorIndex?: number;
    floorCode?: string;
    floorLabel: string;
    version: number;
    bounds: { x0: number; z0: number; x1: number; z1: number };
    wallHeight: number;
    playerRadius: number;
    startNodeId: string;
    startYaw: number;
  };
  qrPoster: QrPosterDef;
  qrKiosks?: QrPosterDef[];
  corridors: Array<{ x0: number; z0: number; x1: number; z1: number }>;
  rooms: RoomDef[];
  walls: WallAABB[];
  props: Array<{ kind: "desk" | "bench" | "plant" | "liftDoor" | "counter"; x: number; z: number; rotY: number; w?: number; d?: number }>;
  landmarks?: FloorLandmarks;
  graph: {
    nodes: GraphNode[];
    edges: GraphEdge[];
  };
}

export type CameraMode = "firstperson" | "topdown";
export type GamePhase = "intro" | "pick" | "walking" | "arrived";
export type FrameAspect = "full" | "16:9" | "9:16";

export interface RouteStep {
  nodeId: string;
  instruction: string;
  x: number;
  z: number;
  turn?: "start" | "straight" | "left" | "right" | "arrive";
}

export interface RouteResult {
  nodeIds: string[];
  points: Vec2[];
  steps: RouteStep[];
  distanceMeters: number;
  destination: RoomDef;
}
