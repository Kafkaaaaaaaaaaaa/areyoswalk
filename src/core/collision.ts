import type { WallAABB } from "../types";

export function isSolidWall(w: WallAABB): boolean {
  return (w.y ?? 0) < 1.6;
}

/**
 * Push a circle (player at x,z with radius r) smoothly out of all ground-level wall AABBs.
 * Running two relaxation passes keeps corner sliding rock-solid with zero snagging.
 */
export function resolvePlayerCollisions(
  x: number,
  z: number,
  radius: number,
  walls: WallAABB[],
  bounds: { x0: number; z0: number; x1: number; z1: number }
): { x: number; z: number } {
  let px = x;
  let pz = z;

  for (let pass = 0; pass < 3; pass++) {
    for (const w of walls) {
      if (!isSolidWall(w)) continue;
      const hx = w.w * 0.5;
      const hz = w.d * 0.5;
      const closestX = Math.max(w.x - hx, Math.min(px, w.x + hx));
      const closestZ = Math.max(w.z - hz, Math.min(pz, w.z + hz));
      const dx = px - closestX;
      const dz = pz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          // Center fell inside wall box — push out along shallowest axis
          const penX = hx + radius - Math.abs(px - w.x);
          const penZ = hz + radius - Math.abs(pz - w.z);
          if (penX < penZ) {
            px += px < w.x ? -penX : penX;
          } else {
            pz += pz < w.z ? -penZ : penZ;
          }
        }
      }
    }
  }

  // Clamp cleanly inside outer floor footprint
  px = Math.max(bounds.x0 + radius, Math.min(bounds.x1 - radius, px));
  pz = Math.max(bounds.z0 + radius, Math.min(bounds.z1 - radius, pz));
  return { x: px, z: pz };
}

/**
 * Ray/segment vs expanded AABB (slab method) in 3D.
 * Returns closest hit fraction t in [0, 1] along segment A -> B, or 1.0 if clear.
 */
export function raycastWalls(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  walls: WallAABB[],
  pad = 0.28
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  let bestT = 1.0;

  for (const w of walls) {
    const minX = w.x - w.w * 0.5 - pad;
    const maxX = w.x + w.w * 0.5 + pad;
    const minY = (w.y ?? 0) - pad;
    const maxY = (w.y ?? 0) + w.h + pad;
    const minZ = w.z - w.d * 0.5 - pad;
    const maxZ = w.z + w.d * 0.5 + pad;

    let tmin = 0.0;
    let tmax = bestT;

    const axes: Array<[number, number, number, number]> = [
      [ax, dx, minX, maxX],
      [ay, dy, minY, maxY],
      [az, dz, minZ, maxZ],
    ];

    let hit = true;
    for (const [o, d, lo, hi] of axes) {
      if (Math.abs(d) < 1e-8) {
        if (o < lo || o > hi) {
          hit = false;
          break;
        }
      } else {
        const inv = 1.0 / d;
        let t1 = (lo - o) * inv;
        let t2 = (hi - o) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) {
          hit = false;
          break;
        }
      }
    }

    if (hit && tmin >= 0.0 && tmin < bestT) {
      bestT = tmin;
    }
  }

  return bestT;
}
