import type { FloorLayout, GraphNode, RoomDef, RouteResult, RouteStep, Vec2 } from "../types";

export class Navigator {
  private nodeMap = new Map<string, GraphNode>();
  private adj = new Map<string, Array<{ to: string; w: number }>>();
  private layout: FloorLayout;

  constructor(layout: FloorLayout) {
    this.layout = layout;
    for (const n of layout.graph.nodes) {
      this.nodeMap.set(n.id, n);
      this.adj.set(n.id, []);
    }
    for (const e of layout.graph.edges) {
      const a = this.nodeMap.get(e.from);
      const b = this.nodeMap.get(e.to);
      if (!a || !b) continue;
      const w = Math.hypot(b.x - a.x, b.z - a.z);
      this.adj.get(e.from)?.push({ to: e.to, w });
      this.adj.get(e.to)?.push({ to: e.from, w });
    }
  }

  getNode(id: string): GraphNode | undefined {
    return this.nodeMap.get(id);
  }

  findNearestNode(x: number, z: number): GraphNode {
    let best = this.layout.graph.nodes[0];
    let bestD = Infinity;
    for (const n of this.layout.graph.nodes) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  /**
   * Standard A* search with Euclidean heuristic on the shared floor graph.
   */
  computeRoute(startNodeId: string, destination: RoomDef): RouteResult | null {
    const goalId = destination.nodeId;
    const goal = this.nodeMap.get(goalId);
    const start = this.nodeMap.get(startNodeId);
    if (!start || !goal) return null;

    if (startNodeId === goalId) {
      return {
        nodeIds: [startNodeId],
        points: [[start.x, start.z]],
        steps: [
          {
            nodeId: goalId,
            x: goal.x,
            z: goal.z,
            instruction: `You are at ${destination.name}.`,
            turn: "arrive",
          },
        ],
        distanceMeters: 0,
        destination,
      };
    }

    const open = new Set<string>([startNodeId]);
    const cameFrom = new Map<string, string>();
    const gScore = new Map<string, number>([[startNodeId, 0]]);
    const fScore = new Map<string, number>([
      [startNodeId, Math.hypot(goal.x - start.x, goal.z - start.z)],
    ]);

    while (open.size > 0) {
      let current = "";
      let bestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          current = id;
        }
      }
      if (current === goalId) {
        const nodeIds: string[] = [];
        let c: string | undefined = current;
        while (c) {
          nodeIds.push(c);
          c = cameFrom.get(c);
        }
        nodeIds.reverse();
        return this.buildRouteResult(nodeIds, destination);
      }

      open.delete(current);
      const curG = gScore.get(current) ?? Infinity;
      for (const nbr of this.adj.get(current) ?? []) {
        const tentativeG = curG + nbr.w;
        if (tentativeG < (gScore.get(nbr.to) ?? Infinity)) {
          cameFrom.set(nbr.to, current);
          gScore.set(nbr.to, tentativeG);
          const nn = this.nodeMap.get(nbr.to)!;
          fScore.set(nbr.to, tentativeG + Math.hypot(goal.x - nn.x, goal.z - nn.z));
          open.add(nbr.to);
        }
      }
    }

    return null;
  }

  private buildRouteResult(nodeIds: string[], destination: RoomDef): RouteResult {
    const pts: Vec2[] = [];
    let total = 0;
    for (let i = 0; i < nodeIds.length; i++) {
      const n = this.nodeMap.get(nodeIds[i])!;
      pts.push([n.x, n.z]);
      if (i > 0) {
        const p = this.nodeMap.get(nodeIds[i - 1])!;
        total += Math.hypot(n.x - p.x, n.z - p.z);
      }
    }

    const steps: RouteStep[] = [];
    if (nodeIds.length >= 2) {
      const n0 = this.nodeMap.get(nodeIds[0])!;
      steps.push({
        nodeId: n0.id,
        x: n0.x,
        z: n0.z,
        turn: "start",
        instruction: `Walk ahead from ${n0.landmark || "here"}.`,
      });
    }

    for (let i = 1; i < nodeIds.length - 1; i++) {
      const prev = this.nodeMap.get(nodeIds[i - 1])!;
      const curr = this.nodeMap.get(nodeIds[i])!;
      const next = this.nodeMap.get(nodeIds[i + 1])!;

      const v1x = curr.x - prev.x;
      const v1z = curr.z - prev.z;
      const v2x = next.x - curr.x;
      const v2z = next.z - curr.z;
      const l1 = Math.hypot(v1x, v1z);
      const l2 = Math.hypot(v2x, v2z);
      if (l1 < 0.2 || l2 < 0.2) continue;

      const dot = (v1x * v2x + v1z * v2z) / (l1 * l2);
      // With Y-up and viewer looking down along (v1x, v1z):
      // cross = v1x * v2z - v1z * v2x -> positive = clockwise from above = RIGHT turn!
      const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);

      if (dot < 0.65) {
        const dir = cross > 0 ? "right" : "left";
        const lm = curr.landmark;
        const text = lm
          ? `Turn ${dir} at ${lm}.`
          : `Turn ${dir} ahead.`;
        steps.push({
          nodeId: curr.id,
          x: curr.x,
          z: curr.z,
          turn: dir,
          instruction: text,
        });
      }
    }

    const last = this.nodeMap.get(nodeIds[nodeIds.length - 1])!;
    steps.push({
      nodeId: last.id,
      x: last.x,
      z: last.z,
      turn: "arrive",
      instruction: `Arrive at ${destination.name}.`,
    });

    return {
      nodeIds,
      points: pts,
      steps,
      distanceMeters: Math.max(1, Math.round(total)),
      destination,
    };
  }

  /**
   * Minimum perpendicular distance from player (x,z) to any segment on the current route polyline.
   */
  distanceToRoute(x: number, z: number, route: RouteResult): number {
    let minD = Infinity;
    for (let i = 0; i < route.points.length - 1; i++) {
      const [ax, az] = route.points[i];
      const [bx, bz] = route.points[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      let d: number;
      if (l2 < 1e-6) {
        d = Math.hypot(x - ax, z - az);
      } else {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        d = Math.hypot(x - (ax + t * dx), z - (az + t * dz));
      }
      if (d < minD) minD = d;
    }
    return minD;
  }

  /**
   * Next upcoming turn instruction relative to player's live position.
   */
  getNextInstruction(x: number, z: number, route: RouteResult): string {
    if (route.steps.length === 0) return "";
    if (route.steps.length === 1) return route.steps[0].instruction;

    // Find closest route vertex ahead of player
    let closestSeg = 0;
    let bestD = Infinity;
    for (let i = 0; i < route.points.length - 1; i++) {
      const [ax, az] = route.points[i];
      const [bx, bz] = route.points[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      const t = l2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz));
      if (d < bestD) {
        bestD = d;
        closestSeg = i;
      }
    }

    const nextNodeIds = new Set(route.nodeIds.slice(closestSeg + 1));
    const nextStep = route.steps.find((s) => s.turn !== "start" && nextNodeIds.has(s.nodeId));
    return nextStep ? nextStep.instruction : route.steps[route.steps.length - 1].instruction;
  }
}
