import type { Line, Pt } from "../../lib/types";
import { CANVAS_ASPECT, type ReflowAttractor, type ReflowConfig } from "../schemas";
import { TRACE_STEP } from "./path-tracing";

/** smoothstep(edge0 = R, edge1 = 0, d): 1 at the center, 0 at the influence radius. */
function falloff(radius: number, d: number): number {
  const t = Math.min(Math.max((radius - d) / radius, 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * Unit vortex direction at (x, y) for one attractor, in normalized coords.
 * `dx`/`dy` are the aspect-scaled offsets, `d` their length. The
 * radial+tangential blend is computed in scaled space, then mapped back (a
 * scaled-space unit vector is anisotropic in normalized space) and renormalized.
 */
function vortexDir(a: ReflowAttractor, dx: number, dy: number, d: number): Pt {
  if (d < 1e-12) return { x: 0, y: 1 }; // degenerate center: tangential fallback
  const ux = dx / d;
  const uy = dy / d;
  const vx = (1 - Math.abs(a.swirl)) * -ux + a.swirl * -uy;
  const vy = (1 - Math.abs(a.swirl)) * -uy + a.swirl * ux;
  const nx = vx / CANVAS_ASPECT;
  const ny = vy;
  const m = Math.hypot(nx, ny);
  return m < 1e-12 ? { x: 0, y: 1 } : { x: nx / m, y: ny / m };
}

/**
 * Unit direction of the modified field at (x, y): the flow vector plus every
 * in-range attractor's contribution. Points outside all influence circles get
 * the raw flow unit vector — the exact step Path Tracing took — so untouched
 * stretches re-integrate bit-exactly.
 */
function modifiedDir(
  field: (x: number, y: number) => number,
  attractors: ReflowAttractor[],
  x: number,
  y: number,
): Pt {
  const angle = field(x, y);
  let vx = Math.cos(angle);
  let vy = Math.sin(angle);
  let influenced = false;
  for (const a of attractors) {
    const dx = (x - a.x) * CANVAS_ASPECT;
    const dy = y - a.y;
    const d = Math.hypot(dx, dy);
    if (d >= a.radius) continue; // strict cutoff past the influence radius
    const v = vortexDir(a, dx, dy, d);
    const k = a.strength * falloff(a.radius, d);
    vx += k * v.x;
    vy += k * v.y;
    influenced = true;
  }
  if (!influenced) return { x: vx, y: vy };
  const m = Math.hypot(vx, vy);
  // the vortex may exactly cancel the flow — fall back to the flow itself
  if (m < 1e-12) return { x: Math.cos(angle), y: Math.sin(angle) };
  return { x: vx / m, y: vy / m };
}

/**
 * Re-flow Stage: bends already-traced, already-masked lines around attractor
 * vortices by re-integrating each line through the modified direction field
 * (flow + Σ strength·falloff·vortex). Integration anchors at the line's seed
 * point and runs bi-directionally outward — the same anchor and direction
 * convention as Path Tracing — so a stretch of line that never enters an
 * influence circle re-integrates to itself exactly; only vortex-crossing
 * stretches move. Same point count and step size as the input → lengths are
 * preserved exactly. No bounds check: lines may leave [0,1]² and the renderer
 * clips. Empty attractor list = identity passthrough.
 */
export function reflowStage(
  field: (x: number, y: number) => number,
  lines: Line[],
  cfg: ReflowConfig,
): Line[] {
  if (cfg.attractors.length === 0) return [...lines];
  const out: Line[] = [];
  for (const line of lines) {
    const n = line.pts.length;
    if (n < 2) {
      out.push({ ...line, pts: line.pts.map((p) => ({ ...p })), start: { ...line.pts[0]! } });
      continue;
    }
    const seed = line.pts[line.seedIdx]!;
    const forward: Pt[] = [{ x: seed.x, y: seed.y }];
    const backward: Pt[] = [];
    for (const dir of [1, -1] as const) {
      let x = seed.x;
      let y = seed.y;
      const pts = dir === 1 ? forward : backward;
      const steps = dir === 1 ? n - 1 - line.seedIdx : line.seedIdx;
      for (let i = 0; i < steps; i++) {
        const u = modifiedDir(field, cfg.attractors, x, y);
        x += u.x * TRACE_STEP * dir;
        y += u.y * TRACE_STEP * dir;
        pts.push({ x, y });
      }
    }
    backward.reverse();
    const pts = backward.concat(forward);
    out.push({
      pts,
      widths: line.widths,
      seedIdx: line.seedIdx,
      index: line.index,
      start: pts[0]!,
    });
  }
  return out;
}
