"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CAR_SHAPES } from "./carShapes";
import {
  CAR_ENTER,
  FIRE_PUFFS,
  FRONT_WHEEL_X,
  GROUND_Y,
  M_CENTER,
  M_FRONT_X,
  M_WHEEL_R,
  PARTICLE_COUNT,
  REAR_WHEEL_X,
  SMOKE_PUFFS,
  STATIC_FRAME,
  STATIC_LOOP,
  VB_H,
  VB_W,
  WHEEL_R,
  computeFrame,
  makeLoop,
  mulberry32,
  worldDist,
  type Frame,
  type LoopConfig,
} from "./roadHeroFrame";
import { USE_MOCK } from "@/lib/config";

/* ------------------------------------------------------------------
   Deterministic scenery (identical on server and client)
------------------------------------------------------------------- */
const skyRand = mulberry32(42);
const BUILDINGS = Array.from({ length: 16 }, (_, i) => {
  const w = 50 + skyRand() * 60;
  const h = 50 + skyRand() * 130;
  const x = i * 75 + skyRand() * 20;
  const windows: { x: number; y: number }[] = [];
  for (let wy = 230 - h + 10; wy < 216; wy += 16) {
    for (let wx = x + 8; wx < x + w - 10; wx += 14) {
      if (skyRand() > 0.82) windows.push({ x: wx, y: wy });
    }
  }
  return { x, w, h, windows };
});

function Skyline() {
  return (
    <g>
      {BUILDINGS.map((b, i) => (
        <g key={i}>
          <rect x={b.x} y={230 - b.h} width={b.w} height={b.h} fill="#16171a" />
          {b.windows.map((w, j) => (
            <rect key={j} x={w.x} y={w.y} width="5" height="7" fill="var(--yellow)" opacity="0.28" />
          ))}
        </g>
      ))}
    </g>
  );
}

/** One 1200-wide strip of roadside + road-surface detail; rendered twice for seamless scrolling. */
function RoadTile() {
  return (
    <g>
      {/* Street lamps. The second one is out. Of course it is. */}
      {[150, 750].map((x, i) => (
        <g key={x}>
          <rect x={x} y={120} width="5" height="118" fill="#34353b" />
          <path d={`M${x + 2} 124 Q${x + 2} 112 ${x + 30} 112`} stroke="#34353b" strokeWidth="5" fill="none" />
          <rect x={x + 24} y={110} width="22" height="7" rx="1" fill={i === 0 ? "var(--yellow)" : "#2a2b30"} />
        </g>
      ))}
      {/* Old patches (tambalan) layered on each other */}
      <path d="M260 276 L352 272 L360 300 L270 304 Z" fill="#2e2f35" />
      <path d="M296 282 L338 280 L342 296 L300 298 Z" fill="#33343a" />
      {/* Alligator cracking, far lane */}
      <path
        d="M420 280 l14 6 l10 -5 l12 7 l9 -4 M428 292 l10 -6 M444 281 l4 12 l14 3 M456 288 l6 10 M432 298 l16 -3 l10 4"
        stroke="#0B0C0E"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      {/* Longitudinal crack, near lane */}
      <path d="M840 352 q30 -3 60 2 t60 -1 t55 3" stroke="#0B0C0E" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {/* Transverse crack */}
      <path d="M640 334 l6 10 l-3 9 l7 11 l-2 10 l5 9" stroke="#0B0C0E" strokeWidth="2" fill="none" strokeLinecap="round" />
      {/* Manhole, slightly sunk */}
      <ellipse cx="1060" cy="290" rx="24" ry="6" fill="#1b1c20" />
      <ellipse cx="1060" cy="289" rx="18" ry="4" fill="none" stroke="#34353b" strokeWidth="1.5" />
      {/* Small crack, far lane */}
      <path d="M60 286 l18 4 l8 -3 l14 5" stroke="#0B0C0E" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Wheel({ r = WHEEL_R, rim = 12 }: { r?: number; rim?: number }) {
  return (
    <>
      <circle r={r} fill="#0B0C0E" />
      <circle r={r - 4} fill="none" stroke="#1d1e22" strokeWidth="2" />
      <circle r={rim} fill="#9D9F9C" />
      {[0, 72, 144, 216, 288].map((a) => (
        <rect key={a} x="-1.5" y={-rim + 1} width="3" height={rim * 0.55} fill="#1d1e22" transform={`rotate(${a})`} />
      ))}
      <circle r="3.5" fill="#1d1e22" />
    </>
  );
}

/** Pothole drawn for rx=38, centred on 0,0 and scaled per loop. */
function Pothole() {
  return (
    <>
      <path
        d="M-46 0 Q-44 -11 -20 -12 Q0 -14 22 -11 Q46 -9 45 1 Q44 11 18 12 Q-4 14 -26 11 Q-47 9 -46 0 Z"
        fill="#1a1b1f"
      />
      <ellipse cx="0" cy="1" rx="38" ry="8" fill="#0B0C0E" />
      <path d="M-20 6 Q0 9 22 5" stroke="#34353b" strokeWidth="1.5" fill="none" />
      <path
        d="M-46 0 l-14 -4 l-8 3 M45 1 l12 5 l10 -2 M-10 -13 l-4 -8 M14 12 l5 8"
        stroke="#0B0C0E"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
    </>
  );
}

/* ------------------------------------------------------------------
   Imperative frame application (no React re-render per frame)
------------------------------------------------------------------- */
type ElMap = Record<string, SVGElement | HTMLElement | null>;

const tf = {
  hole: (x: number, scale: number) => `translate(${x.toFixed(2)} ${GROUND_Y + 2}) scale(${scale.toFixed(3)} 1)`,
  point: ([x, y]: readonly [number, number]) => `translate(${x} ${y})`,
  wheel: (x: number, y: number, rot: number) => `translate(${x} ${y.toFixed(2)}) rotate(${rot.toFixed(1)})`,
};

function setAttr(m: ElMap, key: string, attr: string, value: string) {
  m[key]?.setAttribute(attr, value);
}

/** Swaps the body style. Runs once per loop, not per frame. */
function applyShape(m: ElMap, index: number) {
  const car = m.car;
  const shape = CAR_SHAPES[index];
  if (!car || !shape || car.getAttribute("data-shape") === String(index)) return;
  car.setAttribute("data-shape", String(index));
  setAttr(m, "shell", "d", shape.body);
  setAttr(m, "glass", "d", shape.glass);
  setAttr(m, "lines", "d", shape.lines);
  setAttr(m, "handles", "d", shape.handles);
  setAttr(m, "dark", "d", shape.dark);
  setAttr(m, "cargo", "d", shape.cargo);
  setAttr(m, "mirror", "transform", tf.point(shape.mirror));
  setAttr(m, "driver", "transform", tf.point(shape.driver));
}

function applyFrame(m: ElMap, f: Frame, cfg: LoopConfig) {
  setAttr(m, "shake", "transform", `translate(${f.shakeX.toFixed(2)} ${f.shakeY.toFixed(2)})`);
  setAttr(m, "dash", "stroke-dashoffset", f.dashOffset.toFixed(2));
  setAttr(m, "tile", "transform", `translate(${(-f.tileOffset).toFixed(2)} 0)`);
  setAttr(m, "sky", "transform", `translate(${(-f.skyOffset).toFixed(2)} 0)`);
  setAttr(m, "hole", "transform", tf.hole(f.holeX, f.holeScale));
  setAttr(m, "trail", "transform", tf.hole(f.trailX, f.trailScale));

  // Car scene
  setAttr(m, "car", "display", f.car ? "inline" : "none");
  if (f.car) {
    const c = f.car;
    applyShape(m, cfg.shape);
    setAttr(m, "car", "transform", `translate(${c.x.toFixed(2)} ${GROUND_Y})`);
    (m.car as SVGElement | null)?.style.setProperty("--car", cfg.color);
    setAttr(m, "body", "transform", `translate(0 ${c.bodyY.toFixed(2)}) rotate(${c.pitch.toFixed(3)} 120 -50)`);
    setAttr(m, "frontWheel", "transform", tf.wheel(FRONT_WHEEL_X, -WHEEL_R + c.frontDrop, c.wheelRot));
    setAttr(m, "rearWheel", "transform", tf.wheel(REAR_WHEEL_X, -WHEEL_R + c.rearDrop, c.wheelRot));
    setAttr(m, "damage", "opacity", c.damage.toFixed(3));
    setAttr(m, "beam", "opacity", (0.11 * (1 - c.damage)).toFixed(3));
  }

  // Motorcycle scene
  setAttr(m, "moto", "display", f.moto ? "inline" : "none");
  if (f.moto) {
    const o = f.moto;
    (m.moto as SVGElement | null)?.style.setProperty("--moto", cfg.color);
    (m.moto as SVGElement | null)?.style.setProperty("--jacket", cfg.jacket);
    setAttr(m, "bike", "display", o.bikeVisible ? "inline" : "none");
    setAttr(
      m,
      "bike",
      "transform",
      `translate(${o.bikeX.toFixed(2)} ${(GROUND_Y + o.bikeY).toFixed(2)}) rotate(${o.bikeRot.toFixed(2)} ${M_CENTER.x} ${M_CENTER.y})`,
    );
    setAttr(m, "mFront", "transform", tf.wheel(M_FRONT_X, -M_WHEEL_R + o.frontDrop, o.wheelRot));
    setAttr(m, "mRear", "transform", tf.wheel(0, -M_WHEEL_R, o.wheelRot));
    setAttr(m, "rider", "transform", `translate(${o.riderX.toFixed(2)} ${o.riderY.toFixed(2)}) rotate(${o.riderRot.toFixed(1)})`);
    setAttr(m, "riding", "opacity", o.riding.toFixed(3));
    setAttr(m, "sitting", "opacity", o.sitting.toFixed(3));
    setAttr(m, "stars", "transform", `translate(-4 -52) scale(1 0.4) rotate(${o.starsRot.toFixed(1)})`);
    setAttr(m, "wreck", "transform", `translate(${o.wreckX.toFixed(2)} ${GROUND_Y})`);
    setAttr(m, "wreck", "opacity", o.wreckOpacity.toFixed(3));
    setAttr(m, "flames", "transform", `translate(0 -28) scale(1 ${o.flame.toFixed(3)}) translate(0 28)`);
    setAttr(m, "boom", "transform", `translate(${o.boomX.toFixed(2)} ${o.boomY.toFixed(2)})`);
    setAttr(m, "ring", "r", o.ringR.toFixed(1));
    setAttr(m, "ring", "opacity", o.ringOpacity.toFixed(3));
    o.fire.forEach((p, i) => {
      const el = m[`f${i}`];
      el?.setAttribute("cx", p.x.toFixed(1));
      el?.setAttribute("cy", p.y.toFixed(1));
      el?.setAttribute("r", p.r.toFixed(1));
      el?.setAttribute("opacity", p.opacity.toFixed(3));
    });
    setAttr(m, "flash", "opacity", o.flash.toFixed(3));
    o.smoke.forEach((p, i) => {
      const el = m[`s${i}`];
      el?.setAttribute("cx", p.x.toFixed(1));
      el?.setAttribute("cy", p.y.toFixed(1));
      el?.setAttribute("r", p.r.toFixed(1));
      el?.setAttribute("opacity", p.opacity.toFixed(3));
    });
  }

  const cap = m.caption as HTMLElement | null;
  if (cap) {
    if (cap.textContent !== cfg.caption) cap.textContent = cfg.caption;
    cap.style.opacity = f.caption.toFixed(3);
    cap.style.transform = `scale(${f.captionScale.toFixed(3)})`;
  }

  f.particles.forEach((p, i) => {
    const el = m[`p${i}`];
    if (!el) return;
    el.setAttribute("fill", cfg.particles[i]?.shade ?? "#9D9F9C");
    el.setAttribute("opacity", p.opacity.toFixed(3));
    el.setAttribute("transform", `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.rot.toFixed(0)})`);
  });
}

/* ------------------------------------------------------------------
   Component
------------------------------------------------------------------- */
export function RoadHero({ className = "" }: { className?: string }) {
  const els = useRef<ElMap>({});
  const bind = (key: string) => (el: SVGElement | HTMLElement | null) => {
    els.current[key] = el;
  };
  const rootRef = useRef<HTMLElement>(null);
  const controlRef = useRef<{ setUserPaused: (p: boolean) => void } | null>(null);
  const [userPaused, setUserPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const m = els.current;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");

    let raf = 0;
    let running = false;
    let last: number | null = null;
    // Start with the car already in place: it matches the server-rendered frame,
    // so hydration does not make the car vanish and drive in again.
    let t = CAR_ENTER;
    let baseDist = 0; // world distance travelled in all previous loops
    let loopIndex = 0;
    let cfg = makeLoop(0);

    const state = { reduced: mq.matches, hidden: document.hidden, onscreen: true, userPaused: false };

    const tick = (ts: number) => {
      // Clamp dt so a stalled frame never teleports anything.
      const dt = last === null ? 0 : Math.min(0.05, (ts - last) / 1000);
      last = ts;
      t += dt;
      if (t >= cfg.duration) {
        baseDist += worldDist(cfg, cfg.duration);
        t -= cfg.duration;
        loopIndex += 1;
        cfg = makeLoop(loopIndex);
      }
      applyFrame(m, computeFrame(cfg, t, baseDist), cfg);
      raf = requestAnimationFrame(tick);
    };

    const update = () => {
      const shouldRun = !state.reduced && !state.hidden && state.onscreen && !state.userPaused;
      if (shouldRun && !running) {
        running = true;
        last = null;
        raf = requestAnimationFrame(tick);
      } else if (!shouldRun && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
      if (state.reduced) applyFrame(m, STATIC_FRAME, STATIC_LOOP);
    };

    const onMotion = () => {
      state.reduced = mq.matches;
      setReducedMotion(mq.matches);
      update();
    };
    const onVisibility = () => {
      state.hidden = document.hidden;
      update();
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        state.onscreen = entry?.isIntersecting ?? true;
        update();
      },
      { threshold: 0 },
    );

    // Demo-only freeze frame for visual QA: /?heroLoop=1&heroT=3.2 (loop 1 = motorcycle).
    if (USE_MOCK) {
      const q = new URLSearchParams(window.location.search);
      const freezeT = q.get("heroT");
      if (freezeT !== null) {
        const freezeCfg = makeLoop(Number(q.get("heroLoop") ?? 0) || 0);
        applyFrame(m, computeFrame(freezeCfg, Number(freezeT) || 0, 0), freezeCfg);
        return;
      }
    }

    setReducedMotion(mq.matches);
    if (!mq.matches) applyFrame(m, computeFrame(cfg, t, 0), cfg);
    mq.addEventListener("change", onMotion);
    document.addEventListener("visibilitychange", onVisibility);
    if (rootRef.current) io.observe(rootRef.current);
    controlRef.current = {
      setUserPaused: (p) => {
        state.userPaused = p;
        update();
      },
    };
    update();

    return () => {
      cancelAnimationFrame(raf);
      mq.removeEventListener("change", onMotion);
      document.removeEventListener("visibilitychange", onVisibility);
      io.disconnect();
      controlRef.current = null;
    };
  }, []);

  useEffect(() => controlRef.current?.setUserPaused(userPaused), [userPaused]);

  // Initial markup = static damaged-car frame (SSR, no-JS and reduced-motion users).
  const f = STATIC_FRAME;
  const c = f.car!;
  const shape = CAR_SHAPES[STATIC_LOOP.shape]!;

  return (
    <figure ref={rootRef} className={`relative w-full overflow-hidden bg-asphalt ${className}`}>
      <svg
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 h-full w-full"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <radialGradient id="hero-fire">
            <stop offset="0" stopColor="#FFF4CC" />
            <stop offset="0.35" stopColor="#F5B800" />
            <stop offset="0.7" stopColor="#C2571B" stopOpacity="0.95" />
            <stop offset="1" stopColor="#C2571B" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="hero-flash">
            <stop offset="0" stopColor="#FFF4CC" stopOpacity="0.9" />
            <stop offset="1" stopColor="#F5B800" stopOpacity="0" />
          </radialGradient>
        </defs>

        <g ref={bind("shake")}>
          <rect x="-20" y="-20" width={VB_W + 40} height={VB_H + 40} fill="var(--black)" />

          {/* Skyline (slow parallax) */}
          <g ref={bind("sky")} transform={`translate(${-f.skyOffset} 0)`}>
            <Skyline />
            <g transform={`translate(${VB_W} 0)`}>
              <Skyline />
            </g>
          </g>

          {/* Sidewalk + road */}
          <rect x="-20" y="222" width={VB_W + 40} height="28" fill="var(--dark)" />
          <rect x="-20" y="246" width={VB_W + 40} height="4" fill="#34353b" />
          <rect x="-20" y="250" width={VB_W + 40} height="154" fill="var(--asphalt)" />
          <rect x="-20" y="262" width={VB_W + 40} height="3" fill="var(--ivory)" opacity="0.3" />
          <rect x="-20" y="394" width={VB_W + 40} height="3" fill="var(--ivory)" opacity="0.3" />
          <rect x="-20" y="404" width={VB_W + 40} height="40" fill="var(--dark)" />

          {/* Road detail strip (scrolls with the road) */}
          <g ref={bind("tile")} transform={`translate(${-f.tileOffset} 0)`}>
            <RoadTile />
            <g transform={`translate(${VB_W} 0)`}>
              <RoadTile />
            </g>
          </g>

          {/* Dashed yellow centre line */}
          <line
            ref={bind("dash")}
            x1="-100"
            x2={VB_W + 100}
            y1="318"
            y2="318"
            stroke="var(--yellow)"
            strokeWidth="6"
            strokeDasharray="60 40"
            strokeDashoffset={f.dashOffset}
          />

          {/* Potholes: the one ahead, and the previous one leaving the frame */}
          <g ref={bind("trail")} transform={tf.hole(f.trailX, f.trailScale)}>
            <Pothole />
          </g>
          <g ref={bind("hole")} transform={tf.hole(f.holeX, f.holeScale)}>
            <Pothole />
          </g>

          {/* ================= CAR SCENE ================= */}
          <g
            ref={bind("car")}
            transform={`translate(${c.x} ${GROUND_Y})`}
            style={{ "--car": STATIC_LOOP.color } as CSSProperties}
          >
            <ellipse cx="128" cy="3" rx="126" ry="6" fill="#000" opacity="0.55" />

            <g ref={bind("body")} transform={`translate(0 ${c.bodyY}) rotate(${c.pitch} 120 -50)`}>
              {/* Headlight beam: goes out when the lamp breaks */}
              <path ref={bind("beam")} d="M245 -52 L420 -38 L420 4 L245 -44 Z" fill="#FFF4CC" opacity="0" />
              <path ref={bind("shell")} d={shape.body} fill="var(--car)" stroke="#0B0C0E" strokeWidth="2" />
              <path ref={bind("glass")} d={shape.glass} fill="#0B0C0E" opacity="0.88" />
              <path ref={bind("dark")} d={shape.dark} fill="#1d1e22" />
              {/* Truck-bed cargo, or the passenger inside the angkot's open door */}
              <path ref={bind("cargo")} d={shape.cargo} fill="#5c5d61" />
              <g ref={bind("driver")} transform={tf.point(shape.driver)} fill="#9D9F9C">
                <path d="M-9 11 Q-9 2 -1 2 Q7 2 7 11 Z" />
                <circle cx="0" cy="-3" r="6" />
                <path d="M4 -5 L9 -2 L4 0 Z" />
              </g>
              <path ref={bind("lines")} d={shape.lines} stroke="#0B0C0E" strokeWidth="1.8" fill="none" opacity="0.45" />
              <path ref={bind("handles")} d={shape.handles} fill="#0B0C0E" opacity="0.55" />
              <g ref={bind("mirror")} transform={tf.point(shape.mirror)}>
                <path d="M0 0 h7 q4 0 4 4 v4 h-11 z" fill="var(--car)" stroke="#0B0C0E" strokeWidth="1.5" />
              </g>
              <rect x="235" y="-53" width="11" height="9" rx="2" fill="#FFF4CC" stroke="#0B0C0E" strokeWidth="1.5" />
              {/* Tail light: deep orange, since red is reserved for danger states */}
              <rect x="9" y="-57" width="6" height="12" rx="1.5" fill="#C2571B" stroke="#0B0C0E" strokeWidth="1.5" />
              <rect x="236" y="-32" width="14" height="8" rx="2" fill="#1d1e22" />
              <rect x="6" y="-32" width="12" height="8" rx="2" fill="#1d1e22" />

              {/* Damage: appears after impact */}
              <g ref={bind("damage")} opacity={c.damage}>
                <path d="M196 -54 Q206 -49 200 -40 Q211 -45 217 -38" stroke="#0B0C0E" strokeWidth="2.2" fill="none" opacity="0.75" />
                <path d="M199 -52 Q207 -48 203 -42" stroke="#0B0C0E" strokeWidth="5" fill="none" opacity="0.18" />
                <rect x="235" y="-53" width="11" height="9" rx="2" fill="#9D9F9C" stroke="#0B0C0E" strokeWidth="1.5" />
                <path d="M237 -52 L240.5 -49 L238.5 -46 M240.5 -49 L245 -51 M240.5 -49 L244 -46" stroke="#0B0C0E" strokeWidth="1" fill="none" />
                <rect x="236" y="-30" width="14" height="8" rx="2" fill="#34353b" transform="rotate(7 236 -30)" />
              </g>
            </g>

            <g ref={bind("rearWheel")} transform={tf.wheel(REAR_WHEEL_X, -WHEEL_R + c.rearDrop, c.wheelRot)}>
              <Wheel />
            </g>
            <g ref={bind("frontWheel")} transform={tf.wheel(FRONT_WHEEL_X, -WHEEL_R + c.frontDrop, c.wheelRot)}>
              <Wheel />
            </g>
          </g>

          {/* ================= MOTORCYCLE SCENE ================= */}
          <g ref={bind("moto")} display="none" style={{ "--moto": "#F5B800", "--jacket": "#5B7083" } as CSSProperties}>
            {/* Burnt-out wreck, upside down where the bike landed */}
            <g ref={bind("wreck")} opacity="0">
              <ellipse cx="41" cy="2" rx="62" ry="5" fill="#000" opacity="0.6" />
              <path d="M-6 0 L10 -20 L40 -26 L70 -18 L90 0 Z" fill="#1d1e22" stroke="#0B0C0E" strokeWidth="2" />
              <path d="M8 -4 L30 -16 M52 -18 L74 -6" stroke="#34353b" strokeWidth="3" />
              <line x1="0" y1="-20" x2="0" y2="-53" stroke="#34353b" strokeWidth="4" />
              <line x1="82" y1="-14" x2="82" y2="-53" stroke="#34353b" strokeWidth="4" />
              <circle cx="0" cy="-53" r={M_WHEEL_R} fill="#0B0C0E" stroke="#34353b" strokeWidth="3" />
              <circle cx="82" cy="-53" r={M_WHEEL_R} fill="#0B0C0E" stroke="#34353b" strokeWidth="3" strokeDasharray="14 6" />
              <g ref={bind("flames")}>
                {[18, 41, 64].map((x, i) => (
                  <g key={x} transform={`translate(${x} ${-24 - (i === 1 ? 6 : 0)})`}>
                    <path d="M-9 4 Q-8 -12 0 -26 Q8 -12 9 4 Z" fill="var(--yellow)" />
                    <path d="M-4 4 Q-4 -5 0 -13 Q4 -5 4 4 Z" fill="var(--ivory)" />
                  </g>
                ))}
              </g>
            </g>

            {/* The bike (wheels flip with it) */}
            <g ref={bind("bike")}>
              <line x1="0" y1="-17" x2="32" y2="-28" stroke="#1d1e22" strokeWidth="5" />
              <path d="M30 -24 L-6 -28" stroke="#9D9F9C" strokeWidth="5" strokeLinecap="round" />
              <rect x="24" y="-38" width="26" height="16" rx="2" fill="#34353b" stroke="#0B0C0E" strokeWidth="1.5" />
              <path d="M-8 -36 L14 -44 L46 -44 L56 -34 L30 -30 L2 -31 Z" fill="var(--moto)" stroke="#0B0C0E" strokeWidth="2" />
              <path d="M12 -45 Q24 -50 40 -49 L40 -44 L14 -42 Z" fill="#1d1e22" />
              <path d="M38 -46 Q48 -59 62 -55 L67 -46 L44 -40 Z" fill="var(--moto)" stroke="#0B0C0E" strokeWidth="2" />
              <line x1={M_FRONT_X} y1="-17" x2="66" y2="-60" stroke="#9D9F9C" strokeWidth="4" />
              <line x1="60" y1="-62" x2="73" y2="-64" stroke="#1d1e22" strokeWidth="4" strokeLinecap="round" />
              <circle cx="75" cy="-51" r="5" fill="#FFF4CC" stroke="#0B0C0E" strokeWidth="1.5" />
              <path d="M70 -31 Q82 -41 95 -31" stroke="var(--moto)" strokeWidth="4" fill="none" />
              <g ref={bind("mRear")} transform={tf.wheel(0, -M_WHEEL_R, 0)}>
                <Wheel r={M_WHEEL_R} rim={9} />
              </g>
              <g ref={bind("mFront")} transform={tf.wheel(M_FRONT_X, -M_WHEEL_R, 0)}>
                <Wheel r={M_WHEEL_R} rim={9} />
              </g>
            </g>

            {/* Explosion: smoke behind, then flash, shockwave and fireball */}
            {SMOKE_PUFFS.map((p, i) => (
              <circle key={i} ref={bind(`s${i}`)} cx="0" cy="0" r="0" fill={p.shade} opacity="0" />
            ))}
            <g ref={bind("boom")}>
              <circle ref={bind("flash")} r="190" fill="url(#hero-flash)" opacity="0" />
              <circle ref={bind("ring")} r="24" fill="none" stroke="#FFF4CC" strokeWidth="3" opacity="0" />
            </g>
            {FIRE_PUFFS.map((_, i) => (
              <circle key={i} ref={bind(`f${i}`)} cx="0" cy="0" r="0" fill="url(#hero-fire)" opacity="0" />
            ))}

            {/* Rider: thrown clear, lands dazed but in one piece */}
            <g ref={bind("rider")}>
              <g ref={bind("riding")}>
                <path d="M0 0 L17 3 L15 19" stroke="#2f3540" strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M0 0 L13 -25" stroke="var(--jacket)" strokeWidth="13" strokeLinecap="round" />
                <path d="M13 -24 L34 -18" stroke="var(--jacket)" strokeWidth="6" strokeLinecap="round" />
                <circle cx="17" cy="-36" r="10" fill="var(--ivory)" stroke="#0B0C0E" strokeWidth="1.5" />
                <path d="M19 -39 Q27 -38 27 -32 L19 -33 Z" fill="#0B0C0E" />
              </g>
              <g ref={bind("sitting")} opacity="0">
                <path d="M0 4 L28 9" stroke="#2f3540" strokeWidth="8" strokeLinecap="round" />
                <path d="M0 0 L-3 -24" stroke="var(--jacket)" strokeWidth="13" strokeLinecap="round" />
                <path d="M-3 -20 L-14 6" stroke="var(--jacket)" strokeWidth="6" strokeLinecap="round" />
                <g transform="rotate(-14 -4 -36)">
                  <circle cx="-4" cy="-36" r="10" fill="var(--ivory)" stroke="#0B0C0E" strokeWidth="1.5" />
                  <path d="M-2 -39 Q6 -38 6 -32 L-2 -33 Z" fill="#0B0C0E" />
                </g>
                <g ref={bind("stars")}>
                  {[0, 120, 240].map((a) => (
                    <path
                      key={a}
                      transform={`rotate(${a}) translate(16 0)`}
                      d="M0 -5 L1.5 -1.5 L5 0 L1.5 1.5 L0 5 L-1.5 1.5 L-5 0 L-1.5 -1.5 Z"
                      fill="var(--yellow)"
                    />
                  ))}
                </g>
              </g>
            </g>
          </g>

          {/* Debris pool (dust for the car, sparks and parts for the bike) */}
          {Array.from({ length: PARTICLE_COUNT }, (_, i) => {
            const size = STATIC_LOOP.particles[i]?.size ?? 3;
            return (
              <rect
                key={i}
                ref={bind(`p${i}`)}
                x={-size / 2}
                y={-size / 2}
                width={size}
                height={size}
                fill="#9D9F9C"
                opacity="0"
              />
            );
          })}
        </g>
      </svg>

      {/* Caption sign */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[9%] flex justify-center px-4">
        <div
          ref={bind("caption")}
          style={{ opacity: f.caption, transform: `scale(${f.captionScale})` }}
          className="rounded-sign bg-signal px-4 py-2 font-display text-2xl font-extrabold uppercase leading-none text-asphalt shadow-[0_0_0_3px_var(--black),0_0_0_5px_var(--yellow)] sm:text-4xl"
        >
          {STATIC_LOOP.caption}
        </div>
      </div>

      <figcaption className="sr-only">
        Ilustrasi bergantian: sebuah mobil menghantam lubang di jalan aspal yang retak hingga lampu depannya retak,
        lalu sebuah sepeda motor terjungkal karena lubang yang sama, meledak, dan pengendaranya terlempar. Satu lubang, satu
        kerusakan, satu kecelakaan.
      </figcaption>

      {!reducedMotion && (
        <button
          type="button"
          onClick={() => setUserPaused((p) => !p)}
          aria-pressed={userPaused}
          className="absolute bottom-3 right-3 inline-flex h-9 items-center gap-2 rounded-sign border border-line bg-asphalt px-3 font-mono text-xs uppercase tracking-wider text-ivory hover:border-signal"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            {userPaused ? <path d="M2 1 L11 6 L2 11 Z" fill="currentColor" /> : <path d="M2 1h3v10H2zM7 1h3v10H7z" fill="currentColor" />}
          </svg>
          {userPaused ? "Putar animasi" : "Jeda animasi"}
        </button>
      )}
    </figure>
  );
}
