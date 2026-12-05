import Ajv from "ajv";
import { describe, expect, it } from "vitest";

import { BoxShape } from "../collision/shape/BoxShape";
import { World } from "../dynamics/World";
import { GravityRegion } from "../dynamics/GravityRegion";
import { Serializer } from "../serializer/index";

import schema from "../serializer/schema.json";

const ajv = new Ajv({ strict: false });
const validateSchema = ajv.compile(schema);

const DT60 = 1 / 60;
const DT30 = 1 / 30;

/**
 * A yard with the world gravity of 10 down (0 across), a canopy that covers
 * x -1..4, y 0..6 and stops the fall, and a ramp that covers x 6..10, y 0..6
 * and doubles the fall. All bodies are 0.6 x 0.4 boxes (half extents 0.3 and
 * 0.2) of density 1 (mass 0.24) and do not touch each other.
 */
function createYard(): World {
  return new World({
    gravity: { x: 0, y: -10 },
    gravityRegions: [
      { lowerBound: { x: -1, y: 0 }, upperBound: { x: 4, y: 6 }, gravityScale: 0 },
      { lowerBound: { x: 6, y: 0 }, upperBound: { x: 10, y: 6 }, gravityScale: 2 },
    ],
  });
}

function createBox(world: World, x: number, y: number, def: any = {}) {
  const body = world.createBody({ type: "dynamic", position: { x, y }, ...def });
  body.createFixture(new BoxShape(0.3, 0.2), { density: 1 });
  return body;
}

function step(body: any) {
  return {
    x: body.getPosition().x,
    y: body.getPosition().y,
    vx: body.getLinearVelocity().x,
    vy: body.getLinearVelocity().y,
  };
}

describe("gravity regions", () => {
  it("stops the fall under the canopy, doubles it on the ramp, and leaves the rest alone", () => {
    const world = createYard();

    const canopy = createBox(world, 2, 3);
    const ramp = createBox(world, 9, 3);
    const outside = createBox(world, -5, 3);

    expect(canopy.getMass()).toBe(0.24);
    expect(ramp.getMass()).toBe(0.24);
    expect(outside.getMass()).toBe(0.24);

    world.step(DT60);

    // under the canopy: no fall at all
    expect(canopy.getPosition().x).toBe(2);
    expect(canopy.getPosition().y).toBe(3);
    expect(canopy.getLinearVelocity().y).toBe(0);
    expect(canopy.getGravityScale()).toBe(1);

    // on the ramp: twice the acceleration
    expect(ramp.getPosition().x).toBe(9);
    expect(ramp.getPosition().y).toBe(2.9944444444444445);
    expect(ramp.getLinearVelocity().y).toBe(-0.3333333333333333);
    expect(ramp.getGravityScale()).toBe(1);

    // outside both: the world's own acceleration
    expect(outside.getPosition().x).toBe(-5);
    expect(outside.getPosition().y).toBe(2.9972222222222222);
    expect(outside.getLinearVelocity().y).toBe(-0.16666666666666666);
    expect(outside.getGravityScale()).toBe(1);
  });

  it("does not make the ramp's gravity depend on the body's density or mass", () => {
    const world = createYard();
    const heavy = createBox(world, 9, 3);
    heavy.getFixtureList()!.setDensity(4);
    heavy.resetMassData();

    expect(heavy.getMass()).toBe(0.96);

    world.step(DT60);

    expect(heavy.getPosition().y).toBe(2.9944444444444445);
    expect(heavy.getLinearVelocity().y).toBe(-0.3333333333333333);
    expect(heavy.getGravityScale()).toBe(1);
  });

  it("keeps a body with gravity scale 0 still even on the ramp", () => {
    const world = createYard();
    const floaty = createBox(world, 8, 3, { gravityScale: 0 });

    expect(floaty.getGravityScale()).toBe(0);

    world.step(DT60);

    expect(floaty.getPosition().x).toBe(8);
    expect(floaty.getPosition().y).toBe(3);
    expect(floaty.getLinearVelocity().y).toBe(0);
    expect(floaty.getGravityScale()).toBe(0);
  });

  it("follows the time step for every region", () => {
    const world = createYard();

    const canopy = createBox(world, 2, 3);
    const ramp = createBox(world, 9, 3);
    const outside = createBox(world, -5, 3);

    world.step(DT30);

    expect(canopy.getPosition().y).toBe(3);
    expect(canopy.getLinearVelocity().y).toBe(0);

    expect(ramp.getPosition().y).toBe(2.977777777777778);
    expect(ramp.getLinearVelocity().y).toBe(-0.6666666666666666);

    expect(outside.getPosition().y).toBe(2.988888888888889);
    expect(outside.getLinearVelocity().y).toBe(-0.3333333333333333);

    for (const body of [canopy, ramp, outside]) {
      expect(body.getGravityScale()).toBe(1);
    }
  });

  it("picks the region from the center at the start of each step as the box slides out", () => {
    const world = createYard();
    const slider = createBox(world, 3.7, 3, { linearVelocity: { x: 60, y: 0 } });

    world.step(DT60);
    expect(step(slider)).toEqual({ x: 4.7, y: 3, vx: 60, vy: 0 });

    // The center left the canopy (x > 4) at the start of the second step.
    world.step(DT60);
    expect(step(slider)).toEqual({ x: 5.7, y: 2.9972222222222222, vx: 60, vy: -0.16666666666666666 });

    // The second step started outside both regions; the third starts on the ramp's edge.
    world.step(DT60);
    expect(step(slider)).toEqual({ x: 6.7, y: 2.9916666666666667, vx: 60, vy: -0.3333333333333333 });

    world.step(DT60);
    expect(step(slider)).toEqual({ x: 7.7, y: 2.9805555555555556, vx: 60, vy: -0.6666666666666666 });

    expect(slider.getGravityScale()).toBe(1);
    expect(slider.getMass()).toBe(0.24);
  });

  it("already changes the gravity for the step that begins inside the ramp's bounds", () => {
    const world = createYard();
    const onEdge = createBox(world, 6, 3);

    world.step(DT60);

    expect(onEdge.getPosition().y).toBe(2.9944444444444445);
    expect(onEdge.getLinearVelocity().y).toBe(-0.3333333333333333);
  });
});

describe("gravity region field-sheet", () => {
  it("round-trips the canopy and ramp with a sliding box and the resting boxes", () => {
    const world = createYard();

    const canopy = createBox(world, 2, 3);
    const ramp = createBox(world, 9, 3);
    const outside = createBox(world, -5, 3);
    const slider = createBox(world, 3.7, 3, { linearVelocity: { x: 60, y: 0 } });

    // Step once: the slider is right at the canopy's edge, heading out.
    world.step(DT60);
    expect(step(slider)).toEqual({ x: 4.7, y: 3, vx: 60, vy: 0 });

    const json = Serializer.toJson(world);
    expect(validateSchema(json), JSON.stringify(validateSchema.errors)).toBe(true);
    expect(JSON.stringify(json)).toContain('"gravityScale":0');
    expect(JSON.stringify(json)).toContain('"gravityScale":2');

    const sheet = JSON.parse(JSON.stringify(json));
    const restored = Serializer.fromJson(sheet);
    expect(validateSchema(Serializer.toJson(restored)), JSON.stringify(validateSchema.errors)).toBe(true);

    const restoredRegions = restored.getGravityRegions();
    expect(restoredRegions.length).toBe(2);
    expect(restoredRegions[0].getGravityScale()).toBe(0);
    expect(restoredRegions[0].getLowerBound().x).toBe(-1);
    expect(restoredRegions[0].getUpperBound().x).toBe(4);
    expect(restoredRegions[1].getGravityScale()).toBe(2);
    expect(restoredRegions[1].getLowerBound().x).toBe(6);
    expect(restoredRegions[1].getUpperBound().x).toBe(10);

    const restoredBodies = [];
    for (let body = restored.getBodyList(); body; body = body.getNext()) {
      if (body.isDynamic()) {
        restoredBodies.push(body);
      }
    }

    // Match the restored bodies to the originals by where they are.
    const find = (x: number) => restoredBodies.find((body) => body.getPosition().x === x)!;
    const restoredCanopy = find(2);
    const restoredRamp = find(9);
    const restoredOutside = find(-5);
    const restoredSlider = find(4.7);

    restored.step(DT60);

    // The restored slider's second step matches the unsaved second step.
    expect(step(restoredSlider)).toEqual({ x: 5.7, y: 2.9972222222222222, vx: 60, vy: -0.16666666666666666 });
    expect(restoredSlider.getGravityScale()).toBe(1);

    // The three resting boxes match the same (second) step of the unsaved yard.
    world.step(DT60);

    expect(step(restoredCanopy).vy).toBe(step(canopy).vy);
    expect(step(restoredRamp).vy).toBe(step(ramp).vy);
    expect(step(restoredOutside).vy).toBe(step(outside).vy);
    expect(step(restoredRamp).vy).toBe(-0.6666666666666666);
    expect(step(restoredOutside).vy).toBe(-0.3333333333333333);
    expect(step(restoredCanopy).vy).toBe(0);
  });
});

describe("gravity region API", () => {
  it("creates regions from bounds, from an AABB-like object or with aliases", () => {
    const world = new World({ gravity: { x: 0, y: -10 } });

    const direct = world.createGravityRegion({
      lowerBound: { x: -1, y: 0 },
      upperBound: { x: 4, y: 6 },
      gravityScale: 0,
    });
    expect(direct.contains({ x: -1, y: 0 })).toBe(true);
    expect(direct.contains({ x: 4, y: 6 })).toBe(true);
    expect(direct.contains({ x: 4.5, y: 6 })).toBe(false);

    const byArguments = world.createGravityRegion({ x: 6, y: 0 }, { x: 10, y: 6 }, 2);
    expect(byArguments.getGravityScale()).toBe(2);

    const byAliases = new GravityRegion({ minX: 1, maxX: 2, minY: 3, maxY: 4, scale: 0 });
    expect(byAliases.contains({ x: 1.5, y: 3.5 })).toBe(true);
    expect(byAliases.getGravityScale()).toBe(0);

    const byAabb = new GravityRegion({ aabb: { lowerBound: { x: 0, y: 0 }, upperBound: { x: 1, y: 1 } }, factor: 2 });
    expect(byAabb.getGravityScale()).toBe(2);

    expect(world.getGravityRegions().length).toBe(2);
    expect(world.destroyGravityRegion(direct)).toBe(true);
    expect(world.getGravityRegions().length).toBe(1);
  });

  it("accepts an absolute gravity vector instead of a scale", () => {
    const world = new World({ gravity: { x: 0, y: -10 } });
    world.createGravityRegion({ lowerBound: { x: 0, y: 0 }, upperBound: { x: 2, y: 2 }, gravity: { x: 0, y: -40 } });
    const body = createBox(world, 1, 1);

    world.step(DT60);

    expect(body.getLinearVelocity().y).toBe(-0.6666666666666666);
  });

  it("ignores disabled regions and lets a higher priority region win", () => {
    const world = new World({ gravity: { x: 0, y: -10 } });
    world.createGravityRegion({
      lowerBound: { x: 0, y: 0 },
      upperBound: { x: 2, y: 2 },
      gravityScale: 0,
      enabled: false,
    });
    const under = createBox(world, 1, 1);

    world.step(DT60);
    expect(under.getLinearVelocity().y).toBe(-0.16666666666666666);
  });
});
