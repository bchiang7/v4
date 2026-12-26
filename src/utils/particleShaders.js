/*!
 * The shaders of the particles, see particleRenderer.js.
 *
 * How a particle is drawn, and what is done to the picture after that, come from the source of
 * @uxfront/scene 0.8.1 (dist/gl/glsl.js), https://github.com/uxfront-com/uxfront. What is ours is
 * marked so in the passes; in the vertex shader what is theirs is marked, and the hash functions
 * hashU, rnd and seedOf are theirs too. particleRenderer.js is adapted from the same source
 * (dist/gl/engine.js): its own note is lost in a build, this one is kept for both. Their license:
 *
 * MIT License
 *
 * Copyright (c) 2026 UXFront
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

export const MAX_QUIET = 16;
// How long a letter takes to turn into particles, in parts of the way to the photo
export const FADE = 0.03;
// How much of that way the particles go: just until all of them are there
export const OPEN = 0.782;
// How many rows the outline of the person has, see outlineOf() in particleShapes.js
export const OUTLINE = 64;

// The dust around the photo and the person in it, as the owner of the site has set them
// (variant rbi). Angles in degrees, lengths in parts of the photo's width.
export const DUST = {
  // How many of the particles of the scenery are seen, from 0 to 1, and how bright they are
  share: 0.39,
  light: 1.65,
  // How much they have of the colours of the photo, how strong these are, and how much of the one
  // picked, which is the green of the site
  colours: 0.82,
  strength: 3,
  picked: [100, 255, 218],
  pickedShare: 0.26,
  // How wide the bands are, times the usual; their slant, and that of the rain
  wide: 3,
  slant: 30,
  // How much of it there is in some places, times the usual
  shoulder: 1.05,
  jacket: 1.2,
  right: 0.75,
  above: 1.2,
  // How far up it reaches, times the usual; how large the room around the head is, and how soft the
  // edges are, both from 0 to 1
  height: 0.7,
  head: 0.75,
  edges: 0.49,
  // How much it is a rain, from 0 to 1; how fast all of it moves, where to (0 is up, 90 to the
  // right) and how far
  rain: 0.66,
  pace: 1.85,
  heading: 171,
  drift: 0.06,
};
export const PERSON = { light: 1.1, grain: 0.04 };

// The rain falls in lanes: how many there are in the width of the photo
const LANES = 48;
const radians = degrees => (degrees * Math.PI) / 180;
const SLANT = [Math.sin(radians(DUST.slant)), Math.cos(radians(DUST.slant))];
// The more it is a rain, the more it drifts along its lanes
const DRIFT = [Math.sin(radians(DUST.heading)), -Math.cos(radians(DUST.heading))].map(
  (value, i) => DUST.drift * (value + (SLANT[i] - value) * DUST.rain),
);
// Outside its lanes it also sways a little
const SWAY = 0.17 * Math.hypot(...DRIFT) * (1 - DUST.rain);

// Numbers as the shaders want them
const float = value => value.toFixed(6);
const vec2 = values => `vec2(${values.map(float).join(', ')})`;

// How much of the galaxy's depth is kept: it is much wider than the camera is far
const DEEP = 0.5;

export const VERTEX_SHADER = `#version 300 es
precision highp float;

// x, y, size, depth
layout(location = 0) in vec4 from;
layout(location = 1) in vec4 to;
// the light it carries
layout(location = 2) in vec3 fromLight;
layout(location = 3) in vec3 toLight;
// in the text: when it leaves, in parts of the way
layout(location = 4) in float leave;
// on the way from the photo to the next shape: its place in the text, and the light it carries there
layout(location = 5) in vec4 text;
layout(location = 6) in vec3 textLight;

// the size of the picture in CSS pixels, and how many pixels of the screen there are in one
uniform vec2 view;
uniform float ratio;
uniform float time;
// boxes with text: left, top, right, bottom
uniform vec4 quiet[${MAX_QUIET}];
// how much of a particle in flight is still seen behind a text
uniform float through;
// the box around the cards: left, top, right, bottom
uniform vec4 cards;
// the galaxy: how far it leans away from the one who looks, then how far it is turned, each as
// cosine and sine
uniform vec4 tilt;
// for the shapes: how much of them is still seen behind a text, and how far from it they fade
uniform vec2 fromVeil;
uniform vec2 toVeil;
// centre and scale, in pixels
uniform vec4 fromFrame;
uniform vec4 toFrame;
// the photo, on both ways; where the text starts and where it seems to fly from, in pixels
uniform vec4 photoFrame;
uniform vec2 textCorner;
uniform vec2 textMiddle;
// how far the page has scrolled since the photo is there
uniform float settled;
// how far above the middle of the photo the dust starts to fade, in parts of its width
uniform float dustTop;
// the particles from this one on are the scenery; how many of them are drawn, from 0 to 1
uniform float personCount;
uniform float sceneryShare;
// the outline of the person, from the top of the photo to its bottom, in parts of its width: left,
// where the jacket ends and the shirt starts, right; then how much of the scenery is hidden there
uniform vec4 outline[${OUTLINE}];
// where what is left behind seems to fly from, in pixels
uniform vec2 fromMiddle;
// brightness, whether it is the galaxy, what it is: 0 a shape, 1 the photo, 2 the text
uniform vec3 fromLook;
uniform vec3 toLook;
uniform float morph;
uniform float swirl;
// x, y, strength
uniform vec3 pointer;
// uxfront: the height of the picture over 2 tan(fov / 2), and the brightness of each particle
uniform float uPointScale;
uniform float uIntensity;

out vec3 vColor;

// uxfront: the camera is this far from the shapes, and its field of view is 30 degrees
const float EYE = 9.4;
// Nothing of the text and of the photo is seen behind a text
const vec2 TEXT_VEIL = vec2(0.0, 8.0);

// Set in main(): more random numbers of its own, and whether it is one of those seen in the dust
vec4 more;
bool isDust;

uint hashU(uint x) {
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

float rnd(inout uint s) {
  s = hashU(s);
  return float(s >> 8u) * (1.0 / 16777216.0);
}

uint seedOf(uint id, uint salt) {
  return hashU(id * 0x9E3779B9u ^ salt);
}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// A flow without sources or sinks: neighbours drift together, like smoke
vec2 curl(vec2 p) {
  const float e = 0.1;
  float x = noise(p + vec2(0.0, e)) - noise(p - vec2(0.0, e));
  float y = noise(p + vec2(e, 0.0)) - noise(p - vec2(e, 0.0));
  return vec2(x, -y) / (2.0 * e);
}

float ease(float t) {
  t = clamp(t, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

float isInside(vec4 box, vec2 p, float margin) {
  vec2 outside = max(max(box.xy - p, p - box.zw), 0.0);
  return 1.0 - smoothstep(0.0, margin, length(outside));
}

// Where a particle of a shape is in the picture, how far behind the others, and its colour
struct Spot {
  vec2 position;
  float behind;
  vec3 colour;
};

/* The galaxy turns: the stars closer to its middle are sooner round it, and its two arms turn as
   one. A star stays longer in an arm than between them, so there are more of them there. They are
   brighter there too, and the clouds of the arms turn with them. How it is seen changes as the
   page is scrolled, see drawMoving() in particles.js. */
Spot galaxyAt(vec4 point, vec3 light, vec4 frame, float brightness) {
  float far = length(point.xy);
  float angle = atan(point.y, point.x) + time * 0.014 / (far + 0.22);
  float turn = time * 0.021;
  float arm = 2.0 * (angle - turn) + 8.0 * log(far + 0.04);
  float hold = smoothstep(0.07, 0.3, far) * (1.0 - smoothstep(0.9, 1.15, far));
  angle -= hold * 0.27 * sin(arm);
  float crest = 0.5 + 0.5 * cos(arm);
  // As seen by one who turns with the arms. There the disc is bent a little, here and there, or
  // the arms would be too even; gently, or two stars would end up in one place.
  vec2 turned = far * vec2(cos(angle - turn), sin(angle - turn));
  turned += 0.11 * hold * (vec2(noise(turned * 2.6 + 11.0), noise(turned * 2.6 + 57.0)) - 0.5);
  float cloud = 0.65 * noise(turned * 6.5 + 40.0) + 0.35 * noise(turned * 17.0 + 80.0);
  // Here and there in the arms a knot of young stars, brighter and a little green
  float knot = hold * crest * crest * smoothstep(0.66, 0.92, noise(turned * 21.0 + 7.0));
  float lit = mix(1.0, (0.3 + 1.3 * pow(crest, 1.5)) * (0.4 + 1.2 * cloud), hold) + 1.7 * knot;
  // The single stars around it are larger than the others, see galaxyPoints(); they twinkle
  float pace = hash(point.xy * 517.0);
  lit *= 1.0 + step(0.81, point.z) * 0.45 * sin(time * (0.7 + 2.6 * pace) + 60.0 * pace);

  // Seen from above its near edge, which is at the bottom
  vec3 at = vec3(mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * turned, point.w);
  float down = at.y * tilt.x - at.z * tilt.y;
  float away = -at.y * tilt.y - at.z * tilt.x;
  vec2 seenAt = vec2(at.x * tilt.z - down * tilt.w, at.x * tilt.w + down * tilt.z);
  // What is closer is larger, and as bright
  float behind = max(away * frame.z * ratio * EYE / uPointScale * ${DEEP.toFixed(2)}, -0.6 * EYE);
  float scale = EYE / (EYE + behind);
  float seen = frame.z * frame.w * scale * scale * tilt.x * brightness * lit;
  vec3 colour = light * mix(vec3(1.0), vec3(0.72, 1.18, 1.0), knot);
  return Spot(frame.xy + seenAt * frame.zw * scale, behind, colour * seen);
}

Spot spotOf(vec4 point, vec3 light, vec4 frame, vec3 look) {
  if (look.y > 0.0) {
    return galaxyAt(point, light, frame, look.x);
  }
  return Spot(frame.xy + point.xy * frame.zw, point.w, light * frame.z * frame.w * look.x);
}

// They fly in depth, not only across: up past the camera, or down behind the others
float flightOf(vec4 seed) {
  return mix(-0.7, 0.5, seed.w) + 1.3 * pow(seed.x, 7.0);
}

// uxfront: a little brighter while they travel
vec3 glow(float travel) {
  return travel * 0.05 * vec3(0.8, 0.85, 1.0) * uIntensity;
}

struct Particle {
  vec2 position;
  vec3 colour;
  // how much it is in flight
  float away;
  float size;
  float behind;
  // how much it is in the photo
  float isPhoto;
  // see fromVeil
  vec2 veil;
};

// How much of the scenery is seen: it passes behind the person, some of it in front of the shoulder
// and the sleeve, up to the shirt
float besidePerson(vec2 position, bool isFront) {
  vec2 at = (position - photoFrame.xy) / photoFrame.zw;
  float row = clamp((at.y * 0.75 + 0.5) * ${OUTLINE}.0 - 0.5, 0.0, ${OUTLINE - 1}.0 - 0.01);
  vec4 span = mix(outline[int(row)], outline[int(row) + 1], fract(row));
  // No sharp edge on the sleeve; the face has one
  float jacket = smoothstep(0.02, 0.12, span.y - span.x);
  float left = isFront
    ? smoothstep(-0.012 - 0.1 * jacket, 0.004, at.x - span.y)
    : smoothstep(-0.012, 0.004 + 0.07 * jacket, at.x - span.x);
  float right = 1.0 - smoothstep(-0.004, 0.018, at.x - span.z);
  return 1.0 - span.w * left * right;
}

// Where a particle of the dust is now, and how much of its light is seen. Where it
// has its place in the photo comes from spreadDust() in particleDust.js.
vec3 dustAt(vec2 at, vec4 seed) {
  float clock = time * ${float(DUST.pace)};

  // The rain: lanes at one slant, no two alike, and light that runs down along them
  const vec2 slant = ${vec2(SLANT)};
  const vec2 normal = vec2(slant.y, -slant.x);
  float aside = dot(at, normal) * ${LANES}.0;
  float lane = floor(aside + 0.5);
  float own = hash(vec2(lane, 3.0) + 200.0);
  float pace = hash(vec2(lane, 8.0) + 300.0);
  if (more.w < 0.7) {
    float wide = 0.06 + 0.22 * pace * pace;
    float middle = lane + 0.5 * (hash(vec2(lane, 21.0) + 500.0) - 0.5);
    float away = sqrt(-2.0 * log(1.0 - more.y)) * cos(6.2832 * more.z);
    at += normal * ${float(DUST.rain)} * (middle + wide * away - aside) / ${LANES}.0;
  }
  float trail = 1.0 - fract(clock * (0.05 + 0.05 * pace) - dot(at, slant) * (1.0 + own) + 7.0 * own);
  float light = 0.4 + 2.0 * trail * trail * (1.0 - smoothstep(0.93, 1.0, trail));
  float seen = mix(1.0, light * (0.35 + 1.1 * hash(vec2(lane, 13.0) + 400.0)), ${float(DUST.rain)});

  // It reaches less far up from the forehead: little by little, or a line would show there
  float high = max(0.02 - at.y, 0.0);
  at.y -= ${float(DUST.height - 1)} * (high - 0.25 * (1.0 - exp(-high / 0.25)));

  // It drifts a part of the way, seen only in between, then again; each in its own time
  float turn = fract(clock / (12.0 + 8.0 * seed.z) + seed.y);
  seen *= smoothstep(0.0, 0.3, turn) * (1.0 - smoothstep(0.7, 1.0, turn));
  at += ${vec2(DRIFT)} * (turn - 0.5)
    + ${float(SWAY)} * curl(at * 3.4 + vec2(clock * 0.02, 0.0));

  // Room around the head: fewer of them, not fainter ones
  vec2 fromHead = (at - vec2(-0.05, -0.29)) / vec2(0.2, 0.22) / ${float(DUST.head)};
  seen *= step(0.97 * min(1.5 * exp(-dot(fromHead, fromHead)), 1.0), fract(more.x * 77.0 + more.w));

  // The edges: before the text on the left, further out above it, before the address on the right
  const float soft = ${float(DUST.edges)};
  float uneven = 0.16 * (noise(at * 4.0 + 70.0) - 0.5);
  float left = -0.65 - 0.4 * smoothstep(0.5, 0.8, -at.y);
  float end = dustTop * ${float(DUST.height)};
  seen *= smoothstep(left, left + 0.02 + 1.15 * soft, at.x + 0.9 * uneven);
  seen *= 1.0 - smoothstep(0.54 - 0.42 * soft, 0.55, at.x + 0.3 * uneven);
  seen *= 1.0 - smoothstep(0.98 - 0.9 * soft, 1.0, at.y + uneven);
  seen *= 1.0 - smoothstep(end + 0.36 - 1.2 * soft, end + 0.4, -at.y + 2.0 * uneven);
  return vec3(at, seen);
}

// On the way from the text to the photo. They leave as the letters go out, see fadeTexts() in
// particles.js; the person is there before the scenery.
Particle opening(float way, vec4 text, vec3 textLight, vec4 photo, vec3 photoLight, vec4 seed) {
  bool isScenery = photo.w > 0.0;
  float arrive = isScenery ? 0.72 + 0.06 * seed.x : 0.7 + 0.12 * seed.x;
  // Where it is in the photo, and how much of its light is seen. The person has a little grain: no
  // particle is quite in its place, or quite as bright as the others.
  vec3 place;
  if (isScenery) {
    // In main() the scenery gets brighter when fewer of it are drawn: the dust only has to when some
    // of its own are missing
    place = isDust ? dustAt(photo.xy, seed) : vec3(photo.xy, 0.0);
    place.z *= max(sceneryShare, ${float(DUST.share)});
  } else {
    const float grain = ${float(PERSON.grain)};
    place.xy = photo.xy + grain * 0.007 * (more.yz - 0.5);
    place.z = ${float(PERSON.light)} * (1.0 + 1.7 * grain * (more.w - 0.5));
  }
  float t = ease((way - leave) / (arrive - leave));
  float travel = 4.0 * t * (1.0 - t);
  vec2 position = mix(textCorner + text.xy, photoFrame.xy + place.xy * photoFrame.zw, t);
  vec2 flow = curl((position + vec2(0.0, settled)) * 0.0045 + vec2(0.0, time * 0.05));
  position += flow * 45.0 * (0.4 + seed.y) * travel;
  vec2 middle = mix(textMiddle, photoFrame.xy, t * min(way * 4.0, 1.0));
  position = middle + (position - middle) * exp2(flightOf(seed) * travel);

  float shown = clamp((way - leave) / ${FADE.toFixed(3)} + 1.0, 0.0, 1.0);
  vec3 photoColour = photoLight * photoFrame.z * photoFrame.w * fromLook.x * place.z;
  vec3 colour = mix(textLight * fromLook.x * shown, photoColour, t) + glow(travel);
  if (isScenery) {
    colour *= mix(1.0, besidePerson(position, photo.w < 0.2), smoothstep(0.65, 0.78, way));
  }
  return Particle(position, colour, travel, mix(text.z, photo.z, t), mix(text.w, photo.w, t), t, TEXT_VEIL);
}

// From any other shape to the next. Each particle leaves at its own moment.
Particle change(Particle start, vec4 seed) {
  float t = ease((morph - seed.x * 0.4) / 0.6);
  float travel = 4.0 * t * (1.0 - t);
  Spot end = spotOf(to, toLight, toFrame, toLook);
  vec2 position = mix(start.position, end.position, t);
  vec2 flow = curl(position * 0.0045 + vec2(0.0, time * 0.05));
  position += flow * swirl * (0.4 + seed.y) * travel;
  float away = travel * (fromLook.z > 0.0 ? 1.0 : 0.3);
  vec2 middle = mix(fromMiddle, toFrame.xy, t);
  middle = mix(view * vec2(0.5, 0.42), middle, min(morph * 4.0, 1.0));
  position = middle + (position - middle) * exp2(flightOf(seed) * away);

  vec3 colour = mix(start.colour, end.colour, t) + glow(travel);
  return Particle(
    position,
    colour,
    start.away * (1.0 - t) + away,
    mix(start.size, to.z, t),
    mix(start.behind, end.behind, t),
    start.isPhoto * (1.0 - t),
    mix(start.veil, toVeil, t)
  );
}

void main() {
  uint s = seedOf(uint(gl_VertexID), 0x9E3779B9u);
  vec4 seed = vec4(rnd(s), rnd(s), rnd(s), rnd(s));
  bool isScenery = float(gl_VertexID) >= personCount;
  float own = isScenery ? rnd(s) : 0.0;
  if (own >= sceneryShare) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  // Fewer in the photo than in the other shapes
  isDust = isScenery && own < ${float(DUST.share)};
  more = vec4(rnd(s), rnd(s), rnd(s), rnd(s));

  Particle particle;
  if (fromLook.z == 2.0) {
    particle = opening(morph * ${OPEN}, from, fromLight, to, toLight, seed);
  } else {
    if (fromLook.z == 1.0) {
      particle = opening(${OPEN}, text, textLight, from, fromLight, seed);
    } else {
      Spot start = spotOf(from, fromLight, fromFrame, fromLook);
      particle = Particle(start.position, start.colour, 0.0, from.z, start.behind, 0.0, fromVeil);
    }
    particle = change(particle, seed);
  }
  vec2 position = particle.position;
  float away = particle.away;
  float behind = particle.behind;
  float near = exp2(flightOf(seed) * away);
  // The fewer there are of the scenery, the brighter each of them
  vColor = particle.colour / (isScenery ? sceneryShare : 1.0);

  // uxfront: the camera sways a little, so what is further moves against what is closer; ours: not
  // without end, or what is far would leave the window
  position.x += sin(time * 0.11) * 0.06 * clamp(behind, -1.6, 1.6) * uPointScale / ratio / EYE;

  // The pointer only makes the photo a little brighter
  vec2 fromPointer = position - pointer.xy;
  float isPhoto = particle.isPhoto;
  vColor *= 1.0 + 0.6 * isPhoto * pointer.z * exp(-dot(fromPointer, fromPointer) / 9000.0);

  // In flight they fade slowly near a text, or the box around it would show
  float isFlying = min(away * 2.0, 1.0);
  vec2 veil = particle.veil;
  float clear = 1.0;
  for (int i = 0; i < ${MAX_QUIET}; i++) {
    clear *= 1.0 - isInside(quiet[i], position, veil.y + (116.0 - veil.y) * isFlying);
  }
  vColor *= mix(clear, 1.0, max(through * isFlying, veil.x * (1.0 - isFlying)));
  // The cards are see-through and have text on them: behind them a shape is fainter
  vColor *= 1.0 - 0.3 * isInside(cards, position, 12.0);

  // uxfront: Perspective-correct sprite size. Sub-pixel sprites are clamped and dimmed
  // to conserve energy (no shimmer); oversized ones spread into faint bokeh.
  float depth = EYE / near + behind;
  float px = particle.size * 0.0105 * uPointScale / max(depth, 0.05);
  float energy = 1.0;
  if (px < 1.3) {
    energy = (px * px) / 1.69;
    px = 1.3;
  } else if (px > 7.0) {
    energy = (7.0 * 7.0) / (px * px);
  }
  gl_PointSize = min(px, 48.0);
  float fog = exp(-max(depth - 10.0, 0.0) * 0.06);
  vColor *= energy * fog;
  gl_Position = vec4((position / view * 2.0 - 1.0) * vec2(1.0, -1.0), 0.0, 1.0);

  if (dot(vColor, vColor) < 1e-9) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
  }
}
`;

export const PARTICLE_FRAG = `#version 300 es
precision highp float;

in vec3 vColor;
out vec4 outColor;

void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  outColor = vec4(vColor * (exp(-r2 * 4.0) - 0.0183), 1.0);
}
`;

export const QUAD_VERT = `#version 300 es
out vec2 vUv;

void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const TRAIL_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uScene;
uniform sampler2D uPrevious;
uniform float uDecay;
// ours: how far the page has scrolled since the last picture; the trail stays with the page
uniform vec2 uShift;

in vec2 vUv;
out vec4 outColor;

void main() {
  vec3 current = texture(uScene, vUv).rgb;
  vec3 previous = texture(uPrevious, vUv - uShift).rgb * uDecay;
  outColor = vec4(max(current, previous), 1.0);
}
`;

export const BLOOM_PREFILTER_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uSource;
uniform vec2 uTexel;
uniform vec4 uThreshold;

in vec2 vUv;
out vec4 outColor;

void main() {
  vec4 o = uTexel.xyxy * vec4(-1.0, -1.0, 1.0, 1.0);
  vec3 c = texture(uSource, vUv + o.xy).rgb + texture(uSource, vUv + o.zy).rgb
    + texture(uSource, vUv + o.xw).rgb + texture(uSource, vUv + o.zw).rgb;
  c *= 0.25;
  // Soft-knee threshold.
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - uThreshold.y, 0.0, uThreshold.z);
  rq = uThreshold.w * rq * rq;
  c *= max(rq, br - uThreshold.x) / max(br, 1e-4);
  outColor = vec4(c, 1.0);
}
`;

export const BLOOM_DOWN_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uSource;
uniform vec2 uTexel;

in vec2 vUv;
out vec4 outColor;

void main() {
  vec3 sum = texture(uSource, vUv).rgb * 4.0;
  sum += texture(uSource, vUv - uTexel).rgb;
  sum += texture(uSource, vUv + uTexel).rgb;
  sum += texture(uSource, vUv + vec2(uTexel.x, -uTexel.y)).rgb;
  sum += texture(uSource, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
  outColor = vec4(sum * 0.125, 1.0);
}
`;

export const BLOOM_UP_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uSource;
uniform vec2 uTexel;

in vec2 vUv;
out vec4 outColor;

void main() {
  vec2 h = uTexel;
  vec3 sum = texture(uSource, vUv + vec2(-h.x * 2.0, 0.0)).rgb;
  sum += texture(uSource, vUv + vec2(-h.x, h.y)).rgb * 2.0;
  sum += texture(uSource, vUv + vec2(0.0, h.y * 2.0)).rgb;
  sum += texture(uSource, vUv + vec2(h.x, h.y)).rgb * 2.0;
  sum += texture(uSource, vUv + vec2(h.x * 2.0, 0.0)).rgb;
  sum += texture(uSource, vUv + vec2(h.x, -h.y)).rgb * 2.0;
  sum += texture(uSource, vUv + vec2(0.0, -h.y * 2.0)).rgb;
  sum += texture(uSource, vUv + vec2(-h.x, -h.y)).rgb * 2.0;
  outColor = vec4(sum / 12.0, 1.0);
}
`;

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
uniform float uExposure;
uniform float uTime;
uniform float uAberration;
uniform float uFade;
uniform vec3 uBackground;
// ours: 0 for the still picture, which is a part of the page and must not show where it ends
uniform float uFilm;

in vec2 vUv;
out vec4 outColor;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float grain(vec2 p) {
  uvec2 q = uvec2(p) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return float(n) * (1.0 / 4294967295.0);
}

void main() {
  vec2 dc = vUv - 0.5;
  float r2 = dot(dc, dc);
  vec2 off = dc * r2 * uAberration;
  vec3 col = vec3(
    texture(uScene, vUv - off).r,
    texture(uScene, vUv).g,
    texture(uScene, vUv + off).b
  );
  col += texture(uBloom, vUv).rgb * uBloomStrength;
  col = aces(col * uExposure);
  col *= 1.0 - smoothstep(0.25, 0.95, sqrt(r2) * 1.25) * 0.55 * uFilm;
  col = col * uFade + uBackground;
  col = pow(col, vec3(1.0 / 2.2));
  // Animated grain doubles as dither against banding in the dark gradients.
  col += (grain(gl_FragCoord.xy + fract(uTime * 7.3) * 1024.0) - 0.5) * 0.028 * uFilm;
  outColor = vec4(col, 1.0);
}
`;
