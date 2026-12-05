## Gravity Regions

The world has one gravity vector, but a level does not always want every
body to feel it. A **gravity region** is a rectangular patch of the world
that changes the gravity of the bodies inside it: a canopy that holds
cargo up, a ramp that pulls it down faster, or a patch that pulls
sideways.

```js
const world = new World({
  gravity: { x: 0, y: -10 },
  gravityRegions: [
    // under the canopy: do not fall
    { lowerBound: { x: -1, y: 0 }, upperBound: { x: 4, y: 6 }, gravityScale: 0 },
    // on the ramp: fall twice as fast
    { lowerBound: { x: 6, y: 0 }, upperBound: { x: 10, y: 6 }, gravityScale: 2 },
  ],
});
```

Regions can also be added and removed after the world is created:

```js
const canopy = world.createGravityRegion({
  lowerBound: { x: -1, y: 0 },
  upperBound: { x: 4, y: 6 },
  gravityScale: 0,
});

world.destroyGravityRegion(canopy);
```

### Which region applies

At the **start of each time step** the world looks at the center of every
dynamic body (the center of mass, not the body's origin). If that point is
inside a region — the bounds are inclusive — the region's gravity is used
for the whole step, even if the body leaves the region while it moves.
Outside every region the world gravity applies.

A body sliding under a canopy keeps falling for the step in which its
center is still under it; from the next step on, once the center is past
the edge, it falls at the world's acceleration.

### Scale or absolute gravity

A region either **scales** the world gravity or **replaces** it:

```js
// scale the world gravity: 0 stops the fall, 2 doubles it, -1 flips it
world.createGravityRegion({
  lowerBound: { x: 0, y: 0 },
  upperBound: { x: 2, y: 2 },
  gravityScale: 2,
});

// replace the world gravity with an absolute acceleration
world.createGravityRegion({
  lowerBound: { x: 3, y: 0 },
  upperBound: { x: 5, y: 2 },
  gravity: { x: 0, y: -40 },
});
```

The scale applies to all of the world gravity, so with a world gravity of
`{ x: 0, y: -10 }` a scale of `2` gives an acceleration of `20` straight
down. A body's own `gravityScale` multiplies the result, so a body created
with `gravityScale: 0` stays where it is even on a ramp.

### Overlapping regions

When several regions cover the same point, the one with the highest
`priority` wins; with equal priority the one added last wins. A region can
be switched off with `enabled: false`.

```js
world.createGravityRegion({
  lowerBound: { x: 0, y: 0 },
  upperBound: { x: 4, y: 4 },
  gravityScale: 0,
  priority: 10,
});
```

### Field-sheet handover

Gravity regions are saved with the world, so a world written to JSON and
read back keeps its canopy and ramp:

```js
const sheet = Serializer.toJson(world);
// ... store, send, or write the sheet ...
const restored = Serializer.fromJson(JSON.parse(JSON.stringify(sheet)));
```

`Serializer.toJson(world)` writes the regions into `world.gravityRegions`;
the `#GravityRegion` definition of the serializer schema accepts
`lowerBound`, `upperBound`, `gravityScale`, `gravity`, `priority` and
`enabled`.

### Definition aliases

Besides `lowerBound` / `upperBound`, a region definition accepts a nested
`aabb`, `bounds`, `region` or `rect` object, `min` / `max`, scalar
`minX` / `minY` / `maxX` / `maxY` (or `left` / `right` / `bottom` / `top`),
and `x` / `y` as `[min, max]` pairs. `scale`, `factor`, `multiplier` and
`weightScale` are accepted in place of `gravityScale`, and `acceleration`
in place of `gravity`.
