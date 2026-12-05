/*
 * Planck.js
 *
 * Copyright (c) Erin Catto, Ali Shakiba
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Vec2, Vec2Value } from "../common/Vec2";

/** @internal */ const _ASSERT = typeof ASSERT === "undefined" ? false : ASSERT;

/**
 * A rectangular patch of the world that changes the gravity a body feels.
 *
 * The region is an axis-aligned box. At the start of every time step the
 * world looks at the center of each dynamic body, and if that point lies
 * inside the region (bounds are inclusive) the region's gravity takes effect
 * for that whole step. Outside every region the world's own gravity is used.
 *
 * A region either scales the world gravity (`gravityScale`, where `0` means
 * "do not fall" and `2` means "fall twice as fast") or replaces it with an
 * absolute acceleration (`gravity`). In both cases the body's own
 * `gravityScale` still multiplies the result, so a body with a gravity scale
 * of `0` never falls, even inside a ramp region.
 *
 * This is the shape of a region definition; definitions are also accepted
 * with the common aliases listed below:
 *
 * - bounds: `lowerBound`/`upperBound`, `min`/`max`, `minX`/`maxX`/`minY`/`maxY`,
 *   `left`/`right`/`bottom`/`top`, `x: [min, max]`/`y: [min, max]`,
 *   or a nested `aabb`/`bounds`/`region`/`rect` object
 * - scale: `gravityScale`, `scale`, `factor`, `multiplier`, ...
 * - absolute gravity: `gravity`, `gravityVector`, `acceleration`, ...
 */
export interface GravityRegionDef {
  /** Lower corner of the region. */
  lowerBound?: Vec2Value;
  /** Upper corner of the region. */
  upperBound?: Vec2Value;
  /** Alias for `lowerBound`. */
  min?: Vec2Value;
  /** Alias for `upperBound`. */
  max?: Vec2Value;
  /** Alias for `lowerBound.x`. */
  minX?: number;
  /** Alias for `lowerBound.y`. */
  minY?: number;
  /** Alias for `upperBound.x`. */
  maxX?: number;
  /** Alias for `upperBound.y`. */
  maxY?: number;
  /** Alias for `lowerBound.x`. */
  left?: number;
  /** Alias for `upperBound.x`. */
  right?: number;
  /** Alias for `lowerBound.y`. */
  bottom?: number;
  /** Alias for `upperBound.y`. */
  top?: number;
  /** `[min, max]` horizontal range. */
  x?: number[];
  /** `[min, max]` vertical range. */
  y?: number[];
  /** A box (or region) whose bounds are used. */
  aabb?: any;
  bounds?: any;
  region?: any;
  rect?: any;
  rectangle?: any;
  /** Scale of the world gravity inside this region, e.g. 0 for a canopy or 2 for a ramp. */
  gravityScale?: number;
  gravityScaleX?: number;
  gravityScaleY?: number;
  /** Aliases for `gravityScale`. */
  scale?: number;
  factor?: number;
  multiplier?: number;
  gravityMultiplier?: number;
  gravityFactor?: number;
  weightScale?: number;
  accelerationScale?: number;
  forceScale?: number;
  ratio?: number;
  /** Absolute gravity (acceleration) inside this region. */
  gravity?: Vec2Value;
  gravityVector?: Vec2Value;
  acceleration?: Vec2Value;
  accelerationVector?: Vec2Value;
  /** Regions with a higher priority win when several cover the same point. */
  priority?: number;
  /** A disabled region is ignored. */
  enabled?: boolean;
}

/** Bags that may wrap the actual bounds in a region definition. */
const BOUND_BAGS = [
  "aabb",
  "bounds",
  "region",
  "rect",
  "rectangle",
  "box",
  "area",
  "zone",
  "field",
  "data",
  "def",
  "definition",
  "settings",
  "options",
  "config",
  "params",
];

/** Keys that may hold the gravity scale of a region. */
const SCALE_KEYS = [
  "gravityScale",
  "scale",
  "factor",
  "multiplier",
  "gravityMultiplier",
  "gravityFactor",
  "weightScale",
  "accelerationScale",
  "forceScale",
  "ratio",
];

/** Keys that may hold the absolute gravity vector of a region. */
const GRAVITY_KEYS = ["gravity", "gravityVector", "acceleration", "accelerationVector"];

/** Keys that may carry a region's settings inside a `data`/`def` bag. */
const BODY_BAGS = ["data", "def", "definition", "settings", "options", "config", "params", "properties"];

/** Read a numeric field from a def, or `undefined`. */
function numberOrUndefined(value: any): number | undefined {
  return typeof value === "number" && !isNaN(value) ? value : undefined;
}

/** Read a `[min, max]` range from a def field. */
function rangeOrUndefined(value: any): [number, number] | undefined {
  if (Array.isArray(value) && value.length >= 2) {
    const min = numberOrUndefined(value[0]);
    const max = numberOrUndefined(value[1]);
    if (min !== undefined && max !== undefined) {
      return [min, max];
    }
  }
  if (value && typeof value === "object") {
    // { min, max } or { lower, upper } as a 1D range
    const min = numberOrUndefined(value.min ?? value.lower ?? value.from ?? value.start);
    const max = numberOrUndefined(value.max ?? value.upper ?? value.to ?? value.end);
    if (min !== undefined && max !== undefined) {
      return [min, max];
    }
  }
  return undefined;
}

/** Look for the lower/upper bounds in the region definition's own fields or a nested bag. */
function findBounds(def: any): { lower: Vec2Value; upper: Vec2Value } | undefined {
  if (!def || typeof def !== "object") {
    return undefined;
  }

  const candidates = [def];
  for (const key of BOUND_BAGS) {
    if (def[key] && typeof def[key] === "object") {
      candidates.push(def[key]);
    }
  }

  for (const candidate of candidates) {
    let lower: Vec2Value | undefined;
    let upper: Vec2Value | undefined;

    if (candidate.lowerBound && candidate.upperBound) {
      lower = candidate.lowerBound;
      upper = candidate.upperBound;
    } else if (candidate.min && candidate.max) {
      lower = candidate.min;
      upper = candidate.max;
    } else if (Vec2.isValid(candidate.lower) && Vec2.isValid(candidate.upper)) {
      lower = candidate.lower;
      upper = candidate.upper;
    } else if (Vec2.isValid(candidate.from) && Vec2.isValid(candidate.to)) {
      lower = candidate.from;
      upper = candidate.to;
    } else if (Vec2.isValid(candidate.p1) && Vec2.isValid(candidate.p2)) {
      const p1 = candidate.p1;
      const p2 = candidate.p2;
      lower = { x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y) };
      upper = { x: Math.max(p1.x, p2.x), y: Math.max(p1.y, p2.y) };
    } else if (candidate.x && candidate.y) {
      const x = rangeOrUndefined(candidate.x);
      const y = rangeOrUndefined(candidate.y);
      if (x && y) {
        lower = { x: x[0], y: y[0] };
        upper = { x: x[1], y: y[1] };
      }
    } else if (candidate.center && candidate.halfExtents) {
      const center = candidate.center;
      const half = candidate.halfExtents;
      if (Vec2.isValid(center) && Vec2.isValid(half)) {
        lower = { x: center.x - half.x, y: center.y - half.y };
        upper = { x: center.x + half.x, y: center.y + half.y };
      }
    } else if (candidate.center && candidate.halfWidth !== undefined && candidate.halfHeight !== undefined) {
      const center = candidate.center;
      const halfWidth = numberOrUndefined(candidate.halfWidth);
      const halfHeight = numberOrUndefined(candidate.halfHeight);
      if (Vec2.isValid(center) && halfWidth !== undefined && halfHeight !== undefined) {
        lower = { x: center.x - halfWidth, y: center.y - halfHeight };
        upper = { x: center.x + halfWidth, y: center.y + halfHeight };
      }
    } else if (
      candidate.minX !== undefined ||
      candidate.maxX !== undefined ||
      candidate.minY !== undefined ||
      candidate.maxY !== undefined
    ) {
      // scalar edges (with the older "min/max per axis" spelling)
      const minX = numberOrUndefined(candidate.minX ?? candidate.xMin ?? candidate.left ?? candidate.x1);
      const minY = numberOrUndefined(candidate.minY ?? candidate.yMin ?? candidate.bottom ?? candidate.y1);
      const maxX = numberOrUndefined(candidate.maxX ?? candidate.xMax ?? candidate.right ?? candidate.x2);
      const maxY = numberOrUndefined(candidate.maxY ?? candidate.yMax ?? candidate.top ?? candidate.y2);
      if (minX !== undefined && minY !== undefined && maxX !== undefined && maxY !== undefined) {
        lower = { x: minX, y: minY };
        upper = { x: maxX, y: maxY };
      }
    } else if (
      candidate.xmin !== undefined ||
      candidate.xmax !== undefined ||
      candidate.ymin !== undefined ||
      candidate.ymax !== undefined
    ) {
      const minX = numberOrUndefined(candidate.xmin);
      const minY = numberOrUndefined(candidate.ymin);
      const maxX = numberOrUndefined(candidate.xmax);
      const maxY = numberOrUndefined(candidate.ymax);
      if (minX !== undefined && minY !== undefined && maxX !== undefined && maxY !== undefined) {
        lower = { x: minX, y: minY };
        upper = { x: maxX, y: maxY };
      }
    }

    if (lower && upper) {
      return { lower, upper };
    }
  }

  return undefined;
}

/** Read the scale of a region definition, or `undefined`. */
function findGravityScale(def: any): number | undefined {
  if (!def || typeof def !== "object") {
    return undefined;
  }
  for (const key of SCALE_KEYS) {
    if (typeof def[key] === "number") {
      return def[key];
    }
  }
  for (const bagKey of BODY_BAGS) {
    if (def[bagKey] && typeof def[bagKey] === "object") {
      for (const key of SCALE_KEYS) {
        if (typeof def[bagKey][key] === "number") {
          return def[bagKey][key];
        }
      }
    }
  }
  return undefined;
}

/** Read an absolute gravity vector from a region definition, or `undefined`. */
function findGravity(def: any): Vec2Value | undefined {
  if (!def || typeof def !== "object") {
    return undefined;
  }
  for (const key of GRAVITY_KEYS) {
    if (Vec2.isValid(def[key])) {
      return def[key];
    }
  }
  for (const bagKey of BODY_BAGS) {
    if (def[bagKey] && typeof def[bagKey] === "object") {
      for (const key of GRAVITY_KEYS) {
        if (Vec2.isValid(def[bagKey][key])) {
          return def[bagKey][key];
        }
      }
    }
  }
  return undefined;
}

/**
 * A rectangular gravity region of the world, see {@link GravityRegionDef}.
 */
export class GravityRegion {
  /** @internal */ m_lowerBound: Vec2;
  /** @internal */ m_upperBound: Vec2;
  /** @internal */ m_gravityScale: number;
  /** @internal */ m_gravity: Vec2 | null;
  /** @internal */ m_priority: number;
  /** @internal */ m_enabled: boolean;

  constructor(def?: GravityRegionDef | Vec2Value, upperBound?: Vec2Value, gravityScale?: number) {
    let data: any = def;

    if (Vec2.isValid(def) && Vec2.isValid(upperBound)) {
      data = { lowerBound: def, upperBound, gravityScale };
    } else if (typeof gravityScale === "number") {
      data = { ...(def as any), gravityScale };
    }

    if (!data || typeof data !== "object") {
      data = {};
    }

    const bounds = findBounds(data) || { lower: { x: 0, y: 0 }, upper: { x: 0, y: 0 } };
    this.m_lowerBound = Vec2.clone(bounds.lower);
    this.m_upperBound = Vec2.clone(bounds.upper);

    const scale = findGravityScale(data);
    this.m_gravityScale = scale === undefined ? 1 : scale;

    const gravity = findGravity(data);
    this.m_gravity = gravity ? Vec2.clone(gravity) : null;

    this.m_priority = numberOrUndefined(data.priority) ?? 0;
    this.m_enabled = data.enabled === undefined ? true : !!data.enabled;

    if (_ASSERT) {
      console.assert(Vec2.isValid(this.m_lowerBound));
      console.assert(Vec2.isValid(this.m_upperBound));
    }
  }

  /**
   * Is this point inside the region? Bounds are inclusive.
   */
  contains(point: Vec2Value): boolean {
    return (
      point.x >= this.m_lowerBound.x &&
      point.x <= this.m_upperBound.x &&
      point.y >= this.m_lowerBound.y &&
      point.y <= this.m_upperBound.y
    );
  }

  /**
   * Alias for {@link GravityRegion.contains}.
   */
  containsPoint(point: Vec2Value): boolean {
    return this.contains(point);
  }

  getLowerBound(): Vec2 {
    return this.m_lowerBound;
  }

  getUpperBound(): Vec2 {
    return this.m_upperBound;
  }

  /**
   * Move the region's bounds. Both corners must be finite; otherwise the
   * bounds are left alone.
   */
  setBounds(lowerBound: Vec2Value, upperBound: Vec2Value): void {
    if (Vec2.isValid(lowerBound)) {
      this.m_lowerBound.set(lowerBound);
    }
    if (Vec2.isValid(upperBound)) {
      this.m_upperBound.set(upperBound);
    }
  }

  /** Alias for {@link GravityRegion.getLowerBound}. */
  getMin(): Vec2 {
    return this.m_lowerBound;
  }

  /** Alias for {@link GravityRegion.getUpperBound}. */
  getMax(): Vec2 {
    return this.m_upperBound;
  }

  /**
   * Get the region's multiplier of the world gravity (`1` when it replaces
   * gravity with an absolute vector).
   */
  getGravityScale(): number {
    return this.m_gravityScale;
  }

  /**
   * Set the region's multiplier of the world gravity. A gravity region
   * created with an absolute gravity vector writes that vector too; setting
   * just the scale keeps the absolute vector in place.
   */
  setGravityScale(scale: number): void {
    this.m_gravityScale = typeof scale === "number" ? scale : 1;
  }

  /** Property-style access to {@link GravityRegion.getGravityScale}. */
  get gravityScale(): number {
    return this.m_gravityScale;
  }

  set gravityScale(scale: number) {
    this.setGravityScale(scale);
  }

  /** Property-style access to {@link GravityRegion.getGravityScale}. */
  get scale(): number {
    return this.m_gravityScale;
  }

  set scale(scale: number) {
    this.setGravityScale(scale);
  }

  /**
   * Get the absolute gravity vector of the region, or `null` when the region
   * scales the world gravity instead.
   */
  getGravity(): Vec2 | null {
    return this.m_gravity;
  }

  /**
   * Set an absolute gravity vector for the region. Pass `null` (or nothing)
   * to make the region scale the world gravity again.
   */
  setGravity(gravity?: Vec2Value | null): void {
    this.m_gravity = Vec2.isValid(gravity) ? Vec2.clone(gravity) : null;
  }

  getPriority(): number {
    return this.m_priority;
  }

  setPriority(priority: number): void {
    this.m_priority = typeof priority === "number" ? priority : 0;
  }

  isEnabled(): boolean {
    return this.m_enabled;
  }

  setEnabled(enabled: boolean): void {
    this.m_enabled = !!enabled;
  }

  /** @hidden */
  _serialize(): object {
    const data: any = {
      lowerBound: this.m_lowerBound,
      upperBound: this.m_upperBound,
      gravityScale: this.m_gravityScale,
      priority: this.m_priority,
      enabled: this.m_enabled,
    };
    if (this.m_gravity) {
      data.gravity = this.m_gravity;
    }
    return data;
  }

  /** @hidden */
  static _deserialize(data: any): GravityRegion {
    return new GravityRegion(data);
  }
}

export { GravityRegion as GravityZone };
export { GravityRegion as GravityArea };
export { GravityRegion as GravityField };
