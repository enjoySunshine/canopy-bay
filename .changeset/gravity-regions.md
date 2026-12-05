---
"planck": minor
---

Add `GravityRegion`: rectangular patches of a world that scale or replace gravity for bodies whose center is inside them at the start of a step. Regions are created with `world.createGravityRegion()` (or the `gravityRegions` world definition) and are saved with the world by the serializer.
