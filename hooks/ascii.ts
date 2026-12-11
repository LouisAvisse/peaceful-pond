// A dark pond seen from above, drawn in character blocks: fish swim and play in
// it, and lily pads with pink flowers drift on the surface. Each fish is
// simulated from frame to frame: its head swims forward, steering toward where
// it wants to go and away from the others, and its body is a chain dragged
// behind it whose joints can only bend so far, so it sways and never folds.
// A cell inside a fish or a pad is a filled block in its color, with a glyph
// pressed into it; open water draws the glyph of the ramp " .:-=+*#%@" for the
// faint caustics there, in a dim blue.
import {
  PI,
  abs,
  atan,
  buffer,
  clamp,
  cos,
  dot,
  dt,
  exp,
  first,
  floor,
  fract,
  int,
  length,
  max,
  min,
  mix,
  mod,
  normalize,
  picture,
  pow,
  range,
  shader,
  sin,
  size,
  smoothstep,
  sqrt,
  table,
  time,
  vec2,
  vec3,
  values,
  vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// 5x6 bitmaps, bit = row * 5 + col, row 0 at the top, col 0 at the left.
const GLYPHS = table([0, 134217728, 4194432, 14336, 459200, 145536, 22511061, 11512810, 27070835, 500889134], 'int')

const CELL = vec2(10, 11) // points per character cell, near square like pixel art
const SEGS = 14 // spine segments, nose to tail
const N = 4 // fish

const WATER = vec3(0.23, 0.29, 0.5) // caustics, dim blue

// Set by the mod: the count of prompts sent, wrapping after 7. A new count
// drops a stone. The app rounds a value to 10 bits of its range, so a small
// range keeps the eased steps fine enough to notice on the first frame.
const sent = values({ drops: [0.0, 7.0] })

// Per fish: [wander phase seed, body length in points, kind, pattern seed].
// Kind 0: Kohaku koi, white with red patches. 1: Showa koi, black with red and
// white. 2: Asagi koi, blue-grey scales with orange flanks. 3: common carp,
// bronze with a darker back.
const FISH = table([
  [0.0, 330.0, 0.0, 0.31],
  [3.7, 290.0, 1.0, 0.77],
  [1.9, 250.0, 2.0, 0.12],
  [5.3, 190.0, 3.0, 0.54],
])

function ellipse(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (x - cx) / rx
  const dy = (y - cy) / ry
  return dx * dx + dy * dy
}

function hex(r: number, g: number, b: number): vec3 {
  return vec3(r / 255.0, g / 255.0, b / 255.0)
}

function hash(p: vec2): number {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
}

// Smooth value noise, about 0 to 1: the blotches of a koi's pattern.
function noise(p: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(fract(p))
  const u = vec2(f * f * (vec2(3.0, 3.0) - f * 2.0))
  const a = hash(i)
  const b = hash(vec2(i + vec2(1.0, 0.0)))
  const c = hash(vec2(i + vec2(0.0, 1.0)))
  const d = hash(vec2(i + vec2(1.0, 1.0)))
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y)
}

// The koi colors.
const SHIRO = hex(239.0, 234.0, 225.0) // white skin
const HI = hex(212.0, 68.0, 47.0) // red
const SUMI = hex(59.0, 53.0, 56.0) // black, lifted so it shows on dark water
const FIN_WHITE = hex(228.0, 224.0, 216.0)
const ASAGI = hex(125.0, 147.0, 174.0) // blue-grey back
const ASAGI_NET = hex(94.0, 114.0, 140.0) // the darker edge of each scale
const ASAGI_HI = hex(216.0, 105.0, 62.0) // orange flanks and fin roots
const ASAGI_HEAD = hex(196.0, 205.0, 211.0)
const CARP = hex(147.0, 128.0, 75.0) // bronze
const CARP_BACK = hex(102.0, 88.0, 58.0)
const CARP_FIN = hex(139.0, 91.0, 60.0)

// A fish from above, in local units: nose at x = 1, tail tips near x = -1.3, y
// across the body. The pattern is laid in these units, so it rides with the
// body as it bends. Answers its color and coverage (0 outside, 1 inside).
function fish(x: number, y: number, kind: number, seed: number): vec4 {
  const ay = abs(y)
  const isKohaku = kind < 0.5
  const isShowa = kind > 0.5 && kind < 1.5
  const isAsagi = kind > 1.5 && kind < 2.5
  const isCarp = kind > 2.5

  // Blotches: two scales of noise, never mirrored, as on a real koi.
  const n = noise(vec2(x * 2.4 + seed * 17.0, y * 5.0 + seed * 9.0))
  const m = noise(vec2(x * 4.6 - seed * 11.0, y * 8.0 + seed * 5.0))
  // Scales: one per cell or so, in rows offset by half a scale.
  const sx = x * 14.0
  const sy = y * 14.0 + 0.5 * floor(sx)
  const scaleEdge = fract(sx) < 0.22 || fract(sy) < 0.22

  let fin = vec3(FIN_WHITE)
  if (isAsagi) {
    fin = vec3(mix(ASAGI_HI, hex(199.0, 154.0, 128.0), 0.4))
  }
  if (isCarp) {
    fin = CARP_FIN
  }

  let color = vec3(0.0, 0.0, 0.0)
  let cover = 0.0

  // Pectoral fins, out from behind the head.
  if (ellipse(x, ay, 0.36, 0.22, 0.14, 0.075) < 1.0) {
    color = fin
    if (isShowa && ay < 0.25) {
      color = SUMI // the black fin roots of a Showa
    }
    if (isAsagi && ay < 0.24) {
      color = ASAGI_HI
    }
    cover = 1.0
  }
  // Tail: a forked fan behind a slim stalk.
  const tx = -(x + 0.9) // 0 at the stalk, growing toward the tips
  if (tx > 0.0 && tx < 0.42) {
    const span = 0.06 + 0.75 * tx
    const fork = tx > 0.2 && ay < (tx - 0.2) * 0.9
    if (ay < span && !fork) {
      color = fin
      cover = 1.0
    }
  }
  // Body: a rounded spindle, widest a third of the way back, then the stalk.
  const u = (x - 0.15) / 0.85
  const w = max(0.21 * sqrt(max(0.0, 1.0 - u * u)), x > -0.95 && x < -0.4 ? 0.055 : 0.0)
  if (ay < w) {
    cover = 1.0
    if (isKohaku) {
      // White, with red patches running down the back and one on the head;
      // the nose and the tail stalk stay white.
      const red = n + 0.18 * (1.0 - ay / max(w, 0.001)) + 0.12 * (x > 0.5 ? 1.0 : 0.0)
      color = red > 0.62 && x < 0.88 && x > -0.7 ? HI : SHIRO
    }
    if (isShowa) {
      // Black ground, broad red patches, and white breaking through.
      color = SUMI
      if (n > 0.5 && x < 0.9) {
        color = HI
      }
      if (m > 0.68 && n < 0.62) {
        color = SHIRO
      }
    }
    if (isAsagi) {
      // A net of blue-grey scales on the back, orange along the flanks, a pale
      // head.
      color = scaleEdge ? ASAGI_NET : ASAGI
      if (ay > w * 0.62) {
        color = ASAGI_HI
      }
      if (x > 0.66) {
        color = ASAGI_HEAD
      }
    }
    if (isCarp) {
      // Bronze with a darker back and a soft shimmer of scales.
      color = vec3(mix(CARP_BACK, CARP, smoothstep(0.03, 0.13, ay)) * (scaleEdge ? 0.92 : 1.0))
    }
    if (ellipse(x, ay, 0.8, 0.105, 0.05, 0.045) < 1.0) {
      color = hex(22.0, 22.0, 28.0) // eyes
    }
  }
  return vec4(color, cover)
}

// Lily pads drifting on the surface so slowly the eye hardly catches it, two of them in flower: each pad a
// slightly different green, one older and yellowing, one with the wine-red rim
// some water lilies have. Answers color and coverage.
function pads(q: vec2, t: number): vec4 {
  let color = vec3(0.0, 0.0, 0.0)
  let cover = 0.0
  for (const k of range(4)) {
    const kf = k * 1.0
    const fx = k == 0 ? 0.13 : k == 1 ? 0.2 : k == 2 ? 0.8 : 0.44
    const fy = k == 0 ? 0.68 : k == 1 ? 0.6 : k == 2 ? 0.24 : 0.1
    const r = k == 0 ? 96.0 : k == 1 ? 64.0 : k == 2 ? 80.0 : 70.0
    const c = vec2(size.x * fx + 16.0 * sin(t * 0.011 + kf * 2.1), size.y * fy + 12.0 * sin(t * 0.009 + kf * 1.3))
    const d = vec2(q - c)
    const rad = length(d)
    if (rad < r) {
      const rot = t * 0.004 * (k == 2 ? -1.0 : 1.0) + kf * 1.7
      const a = atan(d.y, d.x) - rot
      const notch = abs(mod(a + PI, 2.0 * PI) - PI) < 0.22
      if (!notch) {
        const base = k == 0 ? hex(78.0, 123.0, 60.0) : k == 1 ? hex(140.0, 138.0, 67.0) : k == 2 ? hex(95.0, 140.0, 71.0) : hex(63.0, 107.0, 58.0)
        const mottle = 0.92 + 0.16 * noise(vec2(d.x * 0.05 + kf * 7.0, d.y * 0.05))
        const vein = abs(sin(a * 7.0)) < 0.12 && rad > r * 0.25 ? 1.12 : 1.0
        let pad = vec3(base * mottle * vein)
        if (rad > r * 0.86) {
          pad = k == 2 ? hex(110.0, 59.0, 63.0) : vec3(pad * 0.8)
        }
        color = pad
        cover = 1.0
      }
    }
    // Water lilies on the first and the third pads: a pink one and a white
    // one, paler at the heart, with a yellow center.
    if (k == 0 || k == 2) {
      const f = vec2(c + vec2(r * 0.18, -r * 0.12))
      const e = vec2(q - f)
      const fr = length(e)
      const fa = atan(e.y, e.x) + t * 0.003
      const petal = 34.0 * (0.5 + 0.5 * pow(abs(cos(fa * 3.0)), 0.7))
      if (fr < petal) {
        const tip = k == 0 ? hex(226.0, 120.0, 160.0) : hex(232.0, 220.0, 200.0)
        const heart = k == 0 ? hex(248.0, 214.0, 226.0) : hex(250.0, 248.0, 242.0)
        color = vec3(mix(heart, tip, fr / petal))
        cover = 1.0
      }
      if (fr < 8.0) {
        color = hex(242.0, 205.0, 70.0)
        cover = 1.0
      }
    }
  }
  return vec4(color, cover)
}

// Where the group gathers: a meeting point that drifts slowly over the pond.
function meet(t: number): vec2 {
  return vec2(
    size.x * (0.5 + 0.24 * sin(t * 0.031) + 0.08 * sin(t * 0.083 + 1.0)),
    size.y * (0.5 + 0.22 * sin(t * 0.027 + 2.0) + 0.07 * sin(t * 0.071)),
  )
}

// Where a fish wants to go. Each fish has its own home on a wide ring around
// the middle of the pond, a quarter turn from the next fish's, and the ring
// turns once in about thirteen minutes, so in time every fish roams the whole
// pond. It wanders around its home, and now and then is drawn a little toward
// the shared meeting point, so they sometimes cross paths without bunching up
// on one side. The fish steers toward it; it never jumps there.
function goal(t: number, seed: number, i: number): vec2 {
  const a = i * (PI * 0.5) + t * 0.008 + 0.4
  const home = vec2(size.x * (0.5 + 0.32 * cos(a)), size.y * (0.5 + 0.32 * sin(a)))
  const pull = 0.18 * (0.5 + 0.5 * sin(t * 0.013 + seed))
  return vec2(
    mix(home, meet(t), pull) +
      vec2(
        size.x * (0.14 * sin(t * 0.09 + seed) + 0.042 * sin(t * 0.23 + seed * 2.3)),
        size.y * (0.14 * sin(t * 0.11 + seed * 1.7) + 0.042 * sin(t * 0.19 + seed * 0.6)),
      ),
  )
}

// An angle brought back to -PI..PI.
function wrap(a: number): number {
  return mod(a + PI, 2.0 * PI) - PI
}

// Faint light patterns moving on the pond floor, about 0 to 1.
function caustics(q: vec2, t: number): number {
  const a = sin(q.x * 0.021 + sin(q.y * 0.017 + t * 0.35) * 1.6 + t * 0.2)
  const b = sin(q.y * 0.019 + sin(q.x * 0.015 - t * 0.3) * 1.6 - t * 0.17)
  const v = 1.0 - abs(a + b) * 0.5
  return v * v * v * v
}

// The heads, kept from frame to frame: texel i holds fish i's position (xy),
// heading (z) and speed (w). Each one always swims forward, at least 40 points a
// second, and turns no tighter than its body can bend, so it never stalls,
// reverses or ties itself in a knot. It steers toward where it wants to go and
// away from the other fish; now and then one rolls into a wide playful circle.
const heads: Buffer = buffer({ size: [N, 1], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const row = FISH.at(i)
  const seed = row.x
  const len = row.y
  const s = heads.at(vec2(i, 0.0))
  const step = clamp(dt, 0.0, 0.05)

  // First frame (or a fresh buffer): start spread over the pond.
  const start = vec4(size.x * (0.2 + 0.6 * fract(seed * 0.37 + 0.1)), size.y * (0.2 + 0.6 * fract(seed * 0.61 + 0.3)), seed, 80.0)

  let x = s.x
  let y = s.y
  let th = s.z
  let v = s.w
  const fwd = vec2(cos(th), sin(th))
  const here = vec2(x, y)
  const toGoal = vec2(normalize(goal(time, seed, i) - here + vec2(0.0001, 0.0)))

  // Keep away from the other fish: from where the head is and from just ahead.
  let push = vec2(0.0, 0.0)
  const ahead = vec2(here + fwd * 70.0)
  for (const o of range(N)) {
    const other = o == int(i) ? 0.0 : 1.0
    for (const k of range(8)) {
      const q = vec2(spine.at(vec2(k * 2.0, o)).xy)
      const r1 = vec2(here - q)
      const r2 = vec2(ahead - q)
      const f1 = max(0.0, 1.0 - length(r1) / 180.0)
      const f2 = max(0.0, 1.0 - length(r2) / 180.0)
      push = vec2(push + (normalize(r1 + vec2(0.0001, 0.0)) * f1 * f1 + normalize(r2 + vec2(0.0001, 0.0)) * f2 * f2) * other)
    }
  }
  const want = vec2(toGoal + push * 5.0)

  // Turn toward it, no faster than the body allows; sometimes play.
  const diff = wrap(atan(want.y, want.x) - th)
  const play = pow(max(0.0, sin(time * 0.06 + seed * 1.9)), 2.0)
  let turn = clamp(diff * 1.6, -1.3, 1.3) * (1.0 - play * 0.6) + play * 1.0 * sin(time * 0.11 + seed)
  const tightest = v / (len * 0.23)
  turn = clamp(turn, -tightest, tightest)
  th = wrap(th + turn * step)

  // Speed: a slow ebb, with little darts now and then.
  const dart = pow(max(0.0, sin(time * 0.37 + seed * 3.1)), 8.0)
  const vt = 70.0 + 25.0 * sin(time * 0.2 + seed) + len * 0.05 + 90.0 * dart
  v = max(40.0, v + (vt - v) * min(1.0, step * 1.2))
  x = x + cos(th) * v * step
  y = y + sin(th) * v * step

  return first || s.w < 1.0 ? start : vec4(x, y, th, v)
})

// The tail beats, kept from frame to frame: texel i holds the phase of fish
// i's beat, advanced each frame at a rate that grows with its speed. Adding it
// up keeps the beat smooth when a fish darts; a rate times the clock would make
// the phase leap and the tail shiver.
const beats: Buffer = buffer({ size: [N, 1], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const h = heads.at(vec2(i, 0.0))
  const step = clamp(dt, 0.0, 0.05)
  const phase = first ? FISH.at(i).x : beats.at(vec2(i, 0.0)).x + step * (3.0 + h.w * 0.03)
  return vec4(mod(phase, 2.0 * PI), 0.0, 0.0, 1.0)
})

// The bodies, kept from frame to frame: texel (j, i) holds point j of fish i,
// nose (j = 0) to tail, a fixed distance apart. Each point is dragged after the
// one before it like a chain, and no joint bends more than MAXB, so a body keeps
// its length and its shape whatever the head does. xy is the chain, zw the
// point as drawn, with the travelling wave of the tail beat.
const MAXB = 0.3
const spine: Buffer = buffer({ size: [SEGS + 1, N], float: 32, filter: 'nearest' }, p => {
  const j = p.cell.x
  const i = p.cell.y
  const row = FISH.at(i)
  const seed = row.x
  const len = row.y
  const seg = len / SEGS
  const h = heads.at(vec2(i, 0.0))
  const old0 = vec2(spine.at(vec2(0.0, i)).xy)
  const reset = first || length(old0 - h.xy) > 300.0

  let prev = vec2(h.xy)
  let pd = vec2(cos(h.z), sin(h.z))
  for (const k of range(SEGS)) {
    if (k + 1.0 <= j) {
      const old = vec2(spine.at(vec2(k + 1.0, i)).xy)
      let d = vec2(normalize(prev - old + vec2(0.0001, 0.0)))
      if (reset) {
        d = pd
      }
      if (dot(d, pd) < cos(MAXB)) {
        const sgn = pd.x * d.y - pd.y * d.x > 0.0 ? MAXB : -MAXB
        d = vec2(pd.x * cos(sgn) - pd.y * sin(sgn), pd.x * sin(sgn) + pd.y * cos(sgn))
      }
      prev = vec2(prev - d * seg)
      pd = d
    }
  }

  // The tail beat: faster when the fish swims faster.
  const nrm = vec2(-pd.y, pd.x)
  const s01 = j / SEGS
  const beat = beats.at(vec2(i, 0.0)).x
  const wave = sin(s01 * 6.0 - beat) * len * (0.01 + 0.08 * s01 * s01)
  return vec4(prev, prev + nrm * wave)
})

// The pond at low resolution (8 points a texel): rgb the color, a 1 inside a
// fish or a pad, else half the density of the water there.
const pool: Buffer = buffer({ scale: 0.125, filter: 'linear' }, p => {
  const t = time
  let color = vec3(WATER)
  let a = caustics(p.point, t) * 0.11

  for (const i of range(N)) {
    const row = FISH.at(i)
    const len = row.y
    const kind = row.z
    const h0 = vec2(spine.at(vec2(0.0, i)).zw)

    // Quick reject: far from the head, skip the spine walk.
    if (length(p.point - h0) < len * 1.3) {
      let best = 1.0e9
      let bestS = 0.0
      let pastEnd = 0.0
      let bestV = 0.0
      let acc = 0.0
      let prev = h0
      for (const j of range(SEGS)) {
        const cur = vec2(spine.at(vec2(j + 1.0, i)).zw)
        const ab = vec2(cur - prev)
        const ap = vec2(p.point - prev)
        const hh = clamp(dot(ap, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0)
        const dd = length(ap - ab * hh)
        if (dd < best) {
          best = dd
          bestS = acc + hh * length(ab)
          pastEnd = j == SEGS - 1 && hh > 0.999 ? 1.0 : 0.0
          // Left of travel (travel runs from cur toward prev) is +.
          bestV = -(ab.x * ap.y - ab.y * ap.x) >= 0.0 ? dd : -dd
        }
        acc = acc + length(ab)
        prev = cur
      }
      const k = 2.32 / max(acc, 1.0)
      const f = fish(1.0 - bestS * k, bestV * k, kind, row.w)
      if (f.w > 0.5 && pastEnd < 0.5) {
        color = vec3(f.xyz)
        a = 1.0
      }
    }
  }

  // Pads float over the fish.
  const pad = pads(p.point, t)
  if (pad.w > 0.5) {
    color = vec3(pad.xyz)
    a = 1.0
  }
  return vec4(color, a)
})

// The last splash, kept from frame to frame: x the count it answered, y the
// seconds since it. The app eases a changed value toward its new number over
// a few frames, so waiting for it to arrive would start the ripple late:
// instead the ripple starts on the first frame the count rises past the one
// answered. A count that falls (it wraps after 7) is followed down quietly.
const splash: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, p => {
  const last = splash.at(vec2(0.0, 0.0))
  const step = clamp(dt, 0.0, 0.05)
  if (first) {
    return vec4(floor(sent.drops + 0.5), 99.0, 0.0, 1.0)
  }
  if (sent.drops > last.x + 0.004) {
    return vec4(last.x + 1.0, 0.0, 0.0, 1.0)
  }
  if (sent.drops < last.x - 0.5) {
    return vec4(floor(sent.drops + 0.5), last.y + step, 0.0, 1.0)
  }
  return vec4(last.x, min(last.y + step, 99.0), 0.0, 1.0)
})

// Three faint rings spreading from the prompt box at the bottom of the window,
// fading out within about three seconds. About 0 to 1.
function ripple(q: vec2): number {
  const age = splash.at(vec2(0.0, 0.0)).y
  if (age > 3.2) {
    return 0.0
  }
  const d = length(q - vec2(size.x * 0.5, 56.0))
  const fade = 1.0 - smoothstep(0.3, 3.2, age)
  let v = 0.0
  for (const k of range(3)) {
    const r = age * 210.0 - k * 34.0
    const band = (d - r) / 6.5
    v = max(v, r > 0.0 ? exp(-band * band) * (1.0 - k * 0.3) : 0.0)
  }
  return v * fade
}

export default shader({
  fps: 60,
  passes: [
    heads,
    beats,
    splash,
    spine,
    pool,
    picture(p => {
      // The character cell this pixel draws, and the pond at its center.
      const cell = floor(p.point / CELL)
      const c = vec2((cell + 0.5) * CELL)
      const s = pool.sample(vec2(c / size))
      const solid = s.a > 0.72 ? 1.0 : 0.0
      const local = vec2(fract(p.point / CELL))

      // In a fish or a pad: a block, its glyph pressed in a darker shade and
      // picked by how light the color is. In open water: the caustics glyph.
      const lum = dot(s.rgb, vec3(0.3, 0.59, 0.11))
      const ring = ripple(c)
      const density = solid > 0.5 ? clamp(0.3 + lum * 0.75, 0.0, 1.0) : clamp(s.a * 2.0 + ring * 0.48, 0.0, 1.0)
      const level = floor(density * 9.99)
      const glyph = GLYPHS.at(level)
      const col = int(floor(local.x * 7.0)) - 1
      const row = 5 - (int(floor(local.y * 8.0)) - 1)
      const inside = col >= 0 && col <= 4 && row >= 0 && row <= 5
      const bit = inside ? (glyph >> (row * 5 + col)) & 1 : 0

      const block = local.x > 0.07 && local.x < 0.93 && local.y > 0.07 && local.y < 0.93 ? 1.0 : 0.0
      const blockTone = (bit > 0 ? s.rgb * 0.68 : s.rgb * 0.94) * (1.0 + 0.09 * ring)
      const waterA = bit > 0 ? 0.25 + 0.9 * density : 0.0
      const tone = solid > 0.5 ? blockTone : vec3(mix(WATER, vec3(0.5, 0.58, 0.82), ring * 0.9))
      const alpha = solid > 0.5 ? block * 0.96 : waterA
      return vec4(tone * alpha, alpha)
    }),
  ],
})
