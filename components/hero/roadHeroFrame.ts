/**
 * Pure animation model for <RoadHero />.
 *
 * Every visual value is a function of (loop config, loop time t, world distance
 * travelled before this loop), so the same code renders the SSR/static frame,
 * the reduced-motion frame and every rAF frame. No per-frame React state and
 * no accumulated physics drift.
 *
 * Loops alternate between two scenes:
 *   car    the front wheel drops into the hole, suspension bounce, dented fender
 *          (a different body style and paint every time, see carShapes.ts)
 *   motor  the bike flips over the hole and explodes (fireball, shockwave,
 *          smoke); the rider is thrown clear and lands dazed (never gory)
 */

import { CAR_SHAPES } from "./carShapes";

export const VB_W = 1200;
export const VB_H = 420;
export const GROUND_Y = 372; // tyre contact line, near lane
export const SPEED = 260; // road scroll speed, viewBox px per second
export const PARTICLE_COUNT = 20;
export const BASE_HOLE_RX = 38;

// Car geometry (car-local, origin = ground under rear bumper)
export const CAR_REST_X = 400;
export const WHEEL_R = 22;
export const REAR_WHEEL_X = 50;
export const FRONT_WHEEL_X = 190;
export const WHEELBASE = FRONT_WHEEL_X - REAR_WHEEL_X;

// Motorcycle geometry (bike-local, origin = rear wheel contact point)
export const MOTO_REST_X = 470;
export const M_WHEEL_R = 17;
export const M_FRONT_X = 82;
export const M_CENTER = { x: 41, y: -35 }; // flip pivot: rotating 180° here lands it upside down on the road
export const RIDER_HIP = { x: 30, y: -44 };

export const CAR_ENTER = 1.6;
const CAR_EXIT = 1.6;
const CAR_CRUISE_AFTER_HIT = 2.0;

const MOTO_ENTER = 1.4;
const MOTO_STOP = 0.7; // camera decelerates to a halt after the crash
const MOTO_HOLD = 3.4; // time from impact until the road starts moving again
const MOTO_RAMP = 1.0; // camera accelerates back to SPEED
const MOTO_FLIP = 0.6;
const MOTO_BOOM_AT = 0.65; // seconds after impact
const TILE_W = 1200;

/** Paints: palette-only (no danger red: red is reserved for danger states). */
export const CAR_COLORS = ["#EBEAE5", "#F5B800", "#5B7083", "#9D9F9C", "#3E5C55"] as const;
export const JACKET_COLORS = ["#5B7083", "#9D9F9C", "#3E5C55"] as const;

export type Vehicle = "car" | "motor";

export type Particle = { vx: number; vy: number; size: number; life: number; shade: string };

export type LoopConfig = {
  seed: number;
  vehicle: Vehicle;
  /** Loop time at which the front wheel is centred over the pothole. */
  tHit: number;
  holeRx: number;
  /** Index into CAR_SHAPES. */
  shape: number;
  /** The previous loop's pothole, still scrolling out of view. x is at t = 0. */
  trail: { x: number; holeRx: number } | null;
  color: string;
  jacket: string;
  duration: number;
  caption: string;
  particles: Particle[];
};

export type ParticleFrame = { x: number; y: number; opacity: number; rot: number };

export type CarFrame = {
  x: number;
  bodyY: number;
  pitch: number;
  frontDrop: number;
  rearDrop: number;
  wheelRot: number;
  damage: number;
};

export type Puff = { x: number; y: number; r: number; opacity: number };

export type MotoFrame = {
  bikeX: number;
  bikeY: number;
  bikeRot: number;
  bikeVisible: boolean;
  frontDrop: number;
  wheelRot: number;
  riderX: number;
  riderY: number;
  riderRot: number;
  riding: number;
  sitting: number;
  starsRot: number;
  boomX: number;
  boomY: number;
  flash: number;
  fire: Puff[];
  ringR: number;
  ringOpacity: number;
  smoke: Puff[];
  wreckX: number;
  wreckOpacity: number;
  flame: number;
};

export type Frame = {
  vehicle: Vehicle;
  holeX: number;
  holeScale: number;
  trailX: number;
  trailScale: number;
  caption: number;
  captionScale: number;
  shakeX: number;
  shakeY: number;
  dashOffset: number;
  tileOffset: number;
  skyOffset: number;
  particles: ParticleFrame[];
  car: CarFrame | null;
  moto: MotoFrame | null;
};

/** Small deterministic PRNG so server and client render identical scenery. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export const SMOKE_PUFFS = Array.from({ length: 8 }, (_, i) => {
  const rand = mulberry32(500 + i);
  return {
    angle: -Math.PI + (i / 7) * Math.PI + (rand() - 0.5) * 0.4, // upper half
    reach: 30 + rand() * 50,
    size: 0.7 + rand() * 0.6,
    shade: rand() > 0.5 ? "#2c2d32" : "#3a3b40",
  };
});

/** Fireball blobs. The first is the core; the rest billow out around it. */
export const FIRE_PUFFS = Array.from({ length: 9 }, (_, i) => {
  const rand = mulberry32(700 + i);
  const core = i === 0;
  return {
    angle: -Math.PI * 1.1 + ((i - 1) / 7) * Math.PI * 1.2 + (rand() - 0.5) * 0.5,
    reach: core ? 0 : 45 + rand() * 50,
    size: core ? 1.5 : 0.65 + rand() * 0.55,
    delay: core ? 0 : rand() * 0.12,
    life: core ? 0.6 : 0.45 + rand() * 0.35,
  };
});

/**
 * The part of a loop the next loop needs too. A new pothole must start beyond
 * the right edge (no popping into view), which sets the lower bound of tHit.
 */
function loopTiming(index: number) {
  const rand = mulberry32(1000 + index * 7919);
  const vehicle: Vehicle = index % 2 === 1 ? "motor" : "car";
  const first = index === 0;
  const tHit = first ? 2.7 : vehicle === "car" ? 2.65 + rand() * 0.45 : 2.8 + rand() * 0.4;
  const holeRx = first ? BASE_HOLE_RX : 32 + rand() * 12;
  const duration =
    vehicle === "car" ? tHit + CAR_CRUISE_AFTER_HIT + CAR_EXIT : tHit + MOTO_HOLD + MOTO_RAMP;
  return { rand, vehicle, tHit, holeRx, duration };
}

/** Loop 0 (car) is fixed: it is the SSR frame and the reduced-motion frame. Odd loops are motorcycles. */
export function makeLoop(index: number): LoopConfig {
  const { rand, vehicle, tHit, holeRx, duration } = loopTiming(index);
  const n = Math.floor(index / 2);
  const shape = n % CAR_SHAPES.length;
  const color = CAR_COLORS[n % CAR_COLORS.length] ?? CAR_COLORS[0];
  const jacket = JACKET_COLORS[n % JACKET_COLORS.length] ?? JACKET_COLORS[0];

  const prev = index > 0 ? loopTiming(index - 1) : null;
  const trail = prev
    ? { x: hitX(prev) + worldDist(prev, prev.tHit) - worldDist(prev, prev.duration), holeRx: prev.holeRx }
    : null;

  const particles: Particle[] = Array.from({ length: PARTICLE_COUNT }, () =>
    vehicle === "car"
      ? {
          vx: -170 + rand() * 230, // dust, biased backwards (the world moves left)
          vy: -140 - rand() * 220,
          size: 2.5 + rand() * 4,
          life: 0.45 + rand() * 0.4,
          shade: rand() > 0.5 ? "#9D9F9C" : "#5c5d61",
        }
      : {
          vx: -340 + rand() * 680, // sparks and parts from the burst
          vy: -180 - rand() * 380,
          size: 3 + rand() * 6,
          life: 0.8 + rand() * 0.7,
          shade: ["#F5B800", "#C2571B", "#EBEAE5", "#5c5d61"][Math.floor(rand() * 4)] ?? "#F5B800",
        },
  );

  const caption = vehicle === "car" ? "Satu lubang. Satu kerusakan." : "Satu lubang. Satu kecelakaan.";
  return { seed: index, vehicle, tHit, holeRx, shape, trail, color, jacket, duration, caption, particles };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smoothstep = (x: number) => x * x * (3 - 2 * x);
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInCubic = (x: number) => x * x * x;
const easeOutQuad = (x: number) => 1 - (1 - x) * (1 - x);
const easeInOutQuad = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const mod = (v: number, m: number) => ((v % m) + m) % m;

/** Damped oscillation used for suspension; 0 before the impact. */
function spring(tau: number, damping = 5.5, freq = 17) {
  if (tau < 0) return 0;
  return Math.exp(-damping * tau) * Math.sin(freq * tau);
}

/** How far a wheel at screen x sinks into a hole centred at holeX. */
function wheelDrop(wheelX: number, holeX: number, holeRx: number) {
  const dx = (holeX - wheelX) / (holeRx * 0.9);
  const depth = 7 * (holeRx / BASE_HOLE_RX);
  return depth * Math.max(0, 1 - dx * dx);
}

/**
 * World distance the camera has travelled within a loop (analytic integral of speed).
 * Car: constant speed. Motor: constant until the crash, decelerate to 0, hold, ramp back up.
 */
export function worldDist(cfg: Pick<LoopConfig, "vehicle" | "tHit">, t: number): number {
  if (cfg.vehicle === "car" || t <= cfg.tHit) return SPEED * t;
  const d1 = SPEED * cfg.tHit;
  const tau = t - cfg.tHit;
  if (tau <= MOTO_STOP) return d1 + SPEED * (tau - (tau * tau) / (2 * MOTO_STOP));
  const d2 = d1 + (SPEED * MOTO_STOP) / 2;
  const tResume = cfg.tHit + MOTO_HOLD;
  if (t <= tResume) return d2;
  const r = Math.min(MOTO_RAMP, t - tResume);
  return d2 + (SPEED * r * r) / (2 * MOTO_RAMP);
}

/** Screen x where the front wheel meets the hole. */
function hitX(cfg: Pick<LoopConfig, "vehicle">) {
  return cfg.vehicle === "car" ? CAR_REST_X + FRONT_WHEEL_X : MOTO_REST_X + M_FRONT_X;
}

function shake(tau: number, window: number, amp: number) {
  if (tau <= 0 || tau >= window) return { x: 0, y: 0 };
  const a = amp * (1 - tau / window) ** 2;
  return { x: a * Math.sin(tau * 48), y: a * 0.6 * Math.sin(tau * 37) };
}

function carFrame(cfg: LoopConfig, t: number, dist: number, holeX: number): CarFrame {
  const exitStart = cfg.duration - CAR_EXIT;
  let x = CAR_REST_X;
  if (t < CAR_ENTER) x = -320 + (CAR_REST_X + 320) * easeOutCubic(t / CAR_ENTER);
  else if (t > exitStart) x = CAR_REST_X + (VB_W + 120 - CAR_REST_X) * easeInCubic(clamp01((t - exitStart) / CAR_EXIT));

  const frontDrop = wheelDrop(x + FRONT_WHEEL_X, holeX, cfg.holeRx);
  const rearDrop = wheelDrop(x + REAR_WHEEL_X, holeX, cfg.holeRx);
  const tRear = cfg.tHit + WHEELBASE / SPEED;
  const sFront = spring(t - cfg.tHit);
  const sRear = spring(t - tRear);
  // Weight transfer: the nose dips while braking in and lifts while accelerating out.
  const brake = 1.6 * Math.sin(Math.PI * clamp01((t - 0.7) / 1.2)) ** 2;
  const squat = -1.6 * smoothstep(clamp01((t - exitStart) / 0.5));
  const idle = 0.6 * Math.sin(t * 9);

  return {
    x,
    // Positive = down. Positive pitch = clockwise = nose down (car faces right).
    bodyY: (frontDrop + rearDrop) * 0.5 + 9 * sFront + 5 * sRear + idle,
    pitch: (Math.atan2(frontDrop - rearDrop, WHEELBASE) * 180) / Math.PI + 2.6 * sFront - 2 * sRear + brake + squat,
    frontDrop,
    rearDrop,
    // Road speed only. Adding the car's own travel on entry and exit turns the
    // spokes so far per frame that they appear to rotate backwards.
    wheelRot: ((dist / WHEEL_R) * 180) / Math.PI,
    damage: clamp01((t - cfg.tHit - 0.08) / 0.1),
  };
}

function motoFrame(cfg: LoopConfig, t: number, dist: number, holeX: number): MotoFrame {
  const tau = t - cfg.tHit;
  const shift = dist - worldDist(cfg, cfg.tHit); // how far the world moved since impact
  const tBoom = cfg.tHit + MOTO_BOOM_AT;
  const tauB = t - tBoom;
  const tClean = cfg.tHit + MOTO_HOLD;
  const cleanup = 1 - clamp01((t - (tClean - 0.7)) / 0.7); // smoke clears, scene resets

  // Bike
  let bikeX: number;
  let bikeY: number;
  let bikeRot: number;
  let frontDrop = 0;
  if (tau < 0) {
    bikeX = t < MOTO_ENTER ? -160 + (MOTO_REST_X + 160) * easeOutCubic(t / MOTO_ENTER) : MOTO_REST_X;
    frontDrop = wheelDrop(bikeX + M_FRONT_X, holeX, cfg.holeRx);
    bikeY = 0.5 * Math.sin(t * 14); // road buzz
    bikeRot = (Math.atan2(frontDrop, M_FRONT_X) * 180) / Math.PI;
  } else {
    // Flip forward over the hole, landing upside down.
    const u = clamp01((tau - 0.03) / MOTO_FLIP);
    bikeX = MOTO_REST_X + 70 * easeOutQuad(u) - shift;
    bikeY = -70 * 4 * u * (1 - u);
    bikeRot = 180 * easeInOutQuad(u);
  }
  const wheelRot =
    tau < 0
      ? ((dist / M_WHEEL_R) * 180) / Math.PI
      : ((worldDist(cfg, cfg.tHit) / M_WHEEL_R) * 180) / Math.PI + tau * 900; // spins freely in the air

  // Rider: rides along, then is thrown clear, tumbles once and lands sitting, dazed.
  let riderX: number;
  let riderY: number;
  let riderRot = 0;
  let riding = 1;
  let sitting = 0;
  if (tau < 0) {
    riderX = bikeX + RIDER_HIP.x;
    riderY = GROUND_Y + RIDER_HIP.y + bikeY + frontDrop * 0.5;
  } else {
    const u = clamp01(tau / 0.85);
    riderX = MOTO_REST_X + RIDER_HIP.x + 300 * easeOutQuad(clamp01(tau / 1.1)) - shift;
    const baseY = GROUND_Y + RIDER_HIP.y + (-RIDER_HIP.y - 14) * u;
    riderY = baseY - 120 * 4 * u * (1 - u);
    if (u < 1) {
      riderRot = 360 * easeOutQuad(u);
    } else {
      const tl = tau - 0.85;
      riderY -= 8 * Math.exp(-7 * tl) * Math.abs(Math.sin(12 * tl));
      riding = 0;
      sitting = 1;
    }
    riding *= cleanup;
    sitting *= cleanup;
  }

  // Explosion at the landing spot.
  const shiftAtBoom = worldDist(cfg, tBoom) - worldDist(cfg, cfg.tHit);
  const wreckX = MOTO_REST_X + 70 - shiftAtBoom - (dist - worldDist(cfg, tBoom));
  const boomX = MOTO_REST_X + 70 + M_CENTER.x - shiftAtBoom;
  const boomY = GROUND_Y + M_CENTER.y;
  const flash = tauB >= 0 ? Math.max(0, 1 - tauB / 0.18) : 0;
  const ring = clamp01(tauB / 0.45);
  const ringOpacity = tauB < 0 ? 0 : 0.8 * (1 - ring);

  const fire: Puff[] = FIRE_PUFFS.map((p) => {
    const u = clamp01((tauB - p.delay) / p.life);
    if (u <= 0) return { x: boomX, y: boomY, r: 0, opacity: 0 };
    const spread = easeOutCubic(u);
    return {
      x: boomX + Math.cos(p.angle) * p.reach * spread,
      y: boomY + Math.sin(p.angle) * p.reach * 0.8 * spread - 34 * u,
      r: (16 + 46 * spread) * p.size,
      opacity: 1 - easeInCubic(u),
    };
  });

  const smoke: Puff[] = SMOKE_PUFFS.map((p) => {
    if (tauB < 0) return { x: boomX, y: boomY, r: 0, opacity: 0 };
    const spread = easeOutCubic(clamp01(tauB / 0.8));
    return {
      x: boomX + Math.cos(p.angle) * p.reach * spread,
      y: boomY + Math.sin(p.angle) * p.reach * 0.6 * spread - 22 * tauB,
      r: (12 + 34 * easeOutCubic(clamp01(tauB / 1.2))) * p.size,
      opacity: 0.9 * clamp01(tauB / 0.06) * cleanup,
    };
  });

  return {
    bikeX,
    bikeY,
    bikeRot,
    bikeVisible: t < tBoom,
    frontDrop,
    wheelRot,
    riderX,
    riderY,
    riderRot,
    riding,
    sitting,
    starsRot: t * 240,
    boomX,
    boomY,
    flash,
    fire,
    ringR: 24 + 190 * easeOutCubic(ring),
    ringOpacity,
    smoke,
    wreckX,
    wreckOpacity: t >= tBoom ? cleanup : 0,
    flame: 0.75 + 0.25 * Math.sin(t * 31) * Math.sin(t * 17),
  };
}

export function computeFrame(cfg: LoopConfig, t: number, baseDist: number): Frame {
  const dist = worldDist(cfg, t);
  const total = baseDist + dist;

  // The pothole scrolls with the road and lines up with the resting front wheel at tHit.
  const holeX = hitX(cfg) + worldDist(cfg, cfg.tHit) - dist;

  const car = cfg.vehicle === "car" ? carFrame(cfg, t, total, holeX) : null;
  const moto = cfg.vehicle === "motor" ? motoFrame(cfg, t, dist, holeX) : null;

  // Caption sign
  const tCaption = cfg.tHit + (car ? 0.35 : 1.25);
  const captionIn = clamp01((t - tCaption) / 0.18);
  const outStart = car ? cfg.duration - 0.5 : cfg.tHit + MOTO_HOLD - 0.7;
  const captionOut = 1 - clamp01((t - outStart) / 0.4);
  const caption = captionIn * captionOut;
  const captionScale = 0.85 + 0.15 * easeOutBack(clamp01((t - tCaption) / 0.25));

  // Screen shake: small bump on impact, bigger one for the motorcycle burst.
  const s1 = shake(t - cfg.tHit, 0.4, 3);
  const s2 = moto ? shake(t - cfg.tHit - MOTO_BOOM_AT, 0.5, 8) : { x: 0, y: 0 };

  // Particles: dust from the hole (car) or sparks/parts from the burst (motor).
  const originX = moto ? moto.boomX : CAR_REST_X + FRONT_WHEEL_X + 6;
  const originY = moto ? moto.boomY : GROUND_Y - 2;
  const tStart = moto ? cfg.tHit + MOTO_BOOM_AT : cfg.tHit + 0.02;
  const drift = moto ? 0 : SPEED * 0.6;
  const particles = cfg.particles.map((p): ParticleFrame => {
    const tau = t - tStart;
    if (tau < 0 || tau > p.life) return { x: originX, y: GROUND_Y, opacity: 0, rot: 0 };
    const x = originX + (p.vx - drift) * tau;
    const y = Math.min(GROUND_Y + 3, originY + p.vy * tau + 0.5 * 1100 * tau * tau);
    return { x, y, opacity: 1 - tau / p.life, rot: p.vx * tau * 4 };
  });

  return {
    vehicle: cfg.vehicle,
    holeX,
    holeScale: cfg.holeRx / BASE_HOLE_RX,
    trailX: cfg.trail ? cfg.trail.x - dist : -200,
    trailScale: (cfg.trail?.holeRx ?? BASE_HOLE_RX) / BASE_HOLE_RX,
    caption,
    captionScale,
    shakeX: s1.x + s2.x,
    shakeY: s1.y + s2.y,
    dashOffset: mod(total, 100),
    tileOffset: mod(total, TILE_W),
    skyOffset: mod(total * 0.15, TILE_W),
    particles,
    car,
    moto,
  };
}

/** Frame shown to reduced-motion users and before hydration: car already damaged. */
export const STATIC_LOOP = makeLoop(0);
export const STATIC_T = STATIC_LOOP.tHit + 1.4;
export const STATIC_FRAME = computeFrame(STATIC_LOOP, STATIC_T, 0);
