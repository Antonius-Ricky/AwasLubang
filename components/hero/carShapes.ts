/**
 * Body styles for the hero car. All of them face right and share the wheels, the
 * arches and the front end (headlight, bumper, damage), so only the upper
 * profile differs and the physics in roadHeroFrame.ts stays the same.
 *
 * Keep the hood clearly longer than whatever sits behind the cabin: a long flat
 * rear deck makes the car read as driving backwards.
 */

export type CarShape = {
  body: string;
  glass: string;
  /** Door seams, roof rack and trim, stroked. */
  lines: string;
  handles: string;
  /** Solid dark parts, e.g. the angkot's open sliding door. */
  dark: string;
  /** Solid grey parts: cargo, a passenger, and roof fittings that must show against the sky. */
  cargo: string;
  mirror: readonly [number, number];
  driver: readonly [number, number];
};

/** Nose, underside and wheel arches, continuing from the end of the hood at x=232. */
const frontAndFloor = (hoodY: number) =>
  ` Q246 ${hoodY + 3} 246 -42 L246 -27 Q246 -22 240 -22 L214 -22 A24 24 0 0 0 166 -22 L74 -22 A24 24 0 0 0 26 -22 L14 -22 Q10 -22 10 -26 Z`;

const handle = (x: number, y: number) => `M${x} ${y}h12v3h-12z`;

export const CAR_SHAPES: readonly CarShape[] = [
  // Sedan. Index 0 is also the server-rendered and reduced-motion car.
  {
    body: "M10 -26 L10 -52 Q11 -62 22 -63 L46 -64 L72 -93 Q77 -99 88 -99 L134 -99 Q144 -99 150 -93 L180 -66 L232 -58" + frontAndFloor(-58),
    glass: "M60 -68 L80 -91 L106 -91 L106 -68 Z M112 -91 L142 -91 L170 -68 L112 -68 Z",
    lines: "M109 -66 V-28 M173 -63 V-38",
    handles: handle(80, -58) + handle(114, -58),
    dark: "",
    cargo: "",
    mirror: [166, -74],
    driver: [138, -79],
  },
  // Double-cab pickup
  {
    body: "M10 -26 L10 -62 L66 -62 L72 -94 Q74 -102 84 -102 L142 -102 Q152 -102 158 -95 L184 -66 L232 -60" + frontAndFloor(-60),
    glass: "M80 -70 L82 -94 L112 -94 L112 -70 Z M118 -94 L148 -94 L174 -70 L118 -70 Z",
    lines: "M115 -68 V-28 M67 -60 V-30 M10 -56 H66",
    handles: handle(86, -60) + handle(120, -60),
    dark: "",
    cargo: "M18 -62 V-77 H40 V-62 Z M43 -62 V-72 H60 V-62 Z",
    mirror: [171, -76],
    driver: [142, -81],
  },
  // Angkot, side door open
  {
    body: "M10 -26 L10 -100 Q11 -112 24 -112 L164 -112 Q178 -112 186 -102 L212 -70 L232 -62" + frontAndFloor(-62),
    glass: "M20 -74 L20 -100 L46 -100 L46 -74 Z M52 -100 L74 -100 L74 -74 L52 -74 Z M138 -100 L174 -100 L196 -74 L138 -74 Z",
    lines: "M10 -52 H80 M132 -52 H244",
    handles: handle(138, -64),
    dark: "M82 -28 V-102 H130 V-28 Z",
    cargo: "M106 -88 a8 8 0 1 0 0.1 0 Z M94 -46 Q94 -70 106 -70 Q118 -70 118 -46 Z M150 -112 V-121 H178 V-112 Z",
    mirror: [193, -82],
    driver: [163, -85],
  },
  // Hatchback
  {
    body: "M10 -26 L14 -62 L26 -90 Q30 -99 42 -99 L128 -99 Q139 -99 146 -93 L178 -66 L232 -58" + frontAndFloor(-58),
    glass: "M30 -68 L39 -91 L94 -91 L94 -68 Z M100 -91 L137 -91 L165 -68 L100 -68 Z",
    lines: "M97 -66 V-28 M170 -63 V-38",
    handles: handle(72, -58) + handle(102, -58),
    dark: "",
    cargo: "M24 -97 L44 -104 L48 -99 L28 -95 Z",
    mirror: [162, -74],
    driver: [134, -79],
  },
  // MPV with a rear sliding door
  {
    body: "M10 -26 L12 -90 Q14 -105 30 -105 L116 -106 Q132 -106 144 -97 L190 -68 L232 -59" + frontAndFloor(-59),
    glass: "M22 -74 L23 -91 Q25 -97 33 -97 L54 -97 L54 -74 Z M60 -97 L100 -97 L100 -74 L60 -74 Z M106 -97 L129 -97 Q135 -97 143 -91 L169 -74 L106 -74 Z",
    lines: "M103 -72 V-28 M176 -65 V-38 M24 -61 H98",
    handles: handle(86, -68) + handle(109, -66),
    dark: "",
    cargo: "",
    mirror: [171, -79],
    driver: [136, -85],
  },
  // SUV with a roof rack
  {
    body: "M10 -26 L10 -100 Q11 -110 22 -110 L134 -110 Q144 -110 150 -103 L178 -75 L232 -66" + frontAndFloor(-66),
    glass: "M20 -79 L20 -101 L56 -101 L56 -79 Z M62 -101 L102 -101 L102 -79 L62 -79 Z M108 -101 L142 -101 L165 -79 L108 -79 Z",
    lines: "M105 -76 V-28 M173 -72 V-38",
    handles: handle(78, -66) + handle(110, -66),
    dark: "",
    cargo: "M34 -117 H126 V-113 H117 V-110 H111 V-113 H49 V-110 H43 V-113 H34 Z",
    mirror: [165, -84],
    driver: [135, -89],
  },
];
