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
 * Re-flow Stage: bends already-traced, already-masked lines around attractor
 * vortices by re-integrating each line from its start point through the
 * modified direction field (flow + Σ strength·falloff·vortex). Same point
 * count and step size as the input → lengths are preserved exactly; only the
 * shape moves. Re-integration has no bounds check — lines may leave [0,1]²
 * and the renderer clips. Empty attractor list = identity passthrough.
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
    let { x, y } = line.pts[0]!;
    const pts: Pt[] = [{ x, y }];
    for (let i = 1; i < n; i++) {
      const angle = field(x, y);
      let vx = Math.cos(angle);
      let vy = Math.sin(angle);
      for (const a of cfg.attractors) {
        const dx = (x - a.x) * CANVAS_ASPECT;
        const dy = y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= a.radius) continue; // strict cutoff past the influence radius
        const v = vortexDir(a, dx, dy, d);
        const k = a.strength * falloff(a.radius, d);
        vx += k * v.x;
        vy += k * v.y;
      }
      const m = Math.hypot(vx, vy);
      // the vortex may exactly cancel the flow — fall back to the flow itself
      const ux = m < 1e-12 ? Math.cos(angle) : vx / m;
      const uy = m < 1e-12 ? Math.sin(angle) : vy / m;
      x += ux * TRACE_STEP;
      y += uy * TRACE_STEP;
      pts.push({ x, y });
    }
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
