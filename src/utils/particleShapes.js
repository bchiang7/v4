/**
 * The shapes the particles take, see particles.js.
 *
 * A shape is { place, light }, for `count` particles. Place is x, y, size and depth (0, or how far
 * behind the others). Light is red, green and blue: how much light the particle carries, as the
 * brightness it would give to one square pixel, over the square of its size. It is shared out among
 * the particles, so a shape is as bright with many of them as with few.
 */

import { OUTLINE } from './particleShaders';

export const clamp = (value, min = 0, max = 1) => Math.min(Math.max(value, min), max);

// The same numbers on every visit, so the shapes always look the same
export const createRandom = state => () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// The usual size of a particle, in units of uxfront: 0.8 is 1.3 pixels in a window 800 pixels high
export const SIZE = 0.8;
export const WHITE = [0.88, 0.94, 1];
export const SLATE = [0.6, 0.68, 0.9];
const GREEN = [0.25, 1, 0.75];

const createShape = count => ({
  place: new Float32Array(count * 4),
  light: new Float32Array(count * 3),
});

// The numbers from one up to another, in the order of their keys, which are between 0 and 1.
// Close is enough: there are hundreds of thousands of them, too many for sort().
const inOrder = (from, to, keyOf) => {
  const buckets = 4096;
  const keys = new Uint16Array(to - from);
  const starts = new Uint32Array(buckets + 1);
  for (let i = from; i < to; i++) {
    const key = clamp(keyOf(i)) * (buckets - 1);
    keys[i - from] = key;
    starts[Math.floor(key) + 1]++;
  }
  for (let i = 0; i < buckets; i++) {
    starts[i + 1] += starts[i];
  }
  const sorted = new Uint32Array(to - from);
  for (let i = from; i < to; i++) {
    sorted[starts[keys[i - from]]++] = i;
  }
  return sorted;
};

export const mix = (a, b, t) => a + (b - a) * t;

export const smooth = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

// Slow, uneven changes from place to place, between -1 and 1
const createDrift = random => {
  const waves = Array.from({ length: 5 }, () => {
    const angle = random() * Math.PI * 2;
    const pace = 0.7 + random() * 0.8;
    return [Math.cos(angle) * pace, Math.sin(angle) * pace, random() * Math.PI * 2];
  });
  return (x, y) =>
    waves.reduce((sum, [a, b, start]) => sum + Math.sin(x * a + y * b + start), 0) / waves.length;
};

/* ---------- Photo ---------- */

export const PHOTO_RATIO = 3 / 4;
// The middle of the face, and where the head ends, in parts of the photo's width
const FACE = { x: 0.425, y: 0.35, bottom: [0.45, 0.75] };
// Where the jacket ends, little by little
const HEM = [1.1, 1.24];
export const SCENERY_DEPTH = 0.35;
const LIGHT = { person: 0.62, scenery: 0.3 };

// How many particles there are for a tone: a little more than in proportion, tone ** 1.25
const densityOf = tone => tone * Math.sqrt(Math.sqrt(tone));

export const brightnessOf = ([red, green, blue]) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;

// The photo is dark to the left of the person and at their feet, but there are particles there too:
// this bright at most, uneven and without an edge
const FILLED = 0.9;
const filledAt = (x, y, uneven) => {
  const left = (1 - smooth(-0.3, -0.16, x)) * smooth(-0.46, -0.2, y);
  const feet =
    1.2 * smooth(0.14, 0.32, y) * (1 - smooth(0.28, 0.52, Math.abs(x + 0.02) + 0.12 * uneven));
  // Most of them at the bottom, from the left to the middle
  const corner = smooth(0.2, 0.42, y) * (1 - smooth(0, 0.24, x));
  const end = 1 - smooth(0.54, 0.7, y + 0.14 * uneven - 0.08 * corner);
  return FILLED * Math.max(left, feet) * end * clamp(0.68 + 0.6 * uneven + 0.5 * corner);
};

// At most so many particles in a cell of the fine grid
const FULL = 0.95;

// The value between four cells: this one and those to its right and below
const toneAt = (plane, cell, columns, f, g) =>
  (plane[cell] * (1 - f) + plane[cell + 1] * f) * (1 - g) +
  (plane[cell + columns] * (1 - f) + plane[cell + columns + 1] * f) * g;

// Where the person is, from the top of the photo to its bottom: their left end, where the jacket ends
// and the shirt starts, their right end, and how much of the scenery is hidden there. Under the
// jacket, little by little, nothing is.
const outlineOf = ({ columns, rows, cells, shades }) => {
  const outline = new Float32Array(OUTLINE * 4);
  for (let i = 0; i < OUTLINE; i++) {
    const y = (i + 0.5) / OUTLINE;
    const start = Math.floor(y * rows) * columns;
    const line = cells.subarray(start, start + columns);
    const left = line.findIndex(value => value > 127);
    if (left >= 0) {
      const right = columns - [...line].reverse().findIndex(value => value > 127);
      const hidden = 1 - smooth(HEM[0], HEM[1], y / PHOTO_RATIO);
      // Only the jacket has shades; not further than its buttons
      const squares = Math.floor((y * rows) / 2) * (columns / 2);
      let shirt = left;
      while (
        shirt < Math.min(right, 0.52 * columns) &&
        shades[squares + Math.floor((shirt + 2) / 2)] < 127
      ) {
        shirt++;
      }
      const places = [left, shirt, right].map(column => column / columns - 0.5);
      outline.set([...places, hidden], i * 4);
    }
  }
  return outline;
};

/**
 * The particles are spread evenly, without heaps and gaps, by carrying the error of each cell of a
 * fine grid over to its neighbours (Floyd and Steinberg). In parts of the photo's width, from its
 * centre. Also tells how many belong to the person: these come first, the face before the rest.
 * Only the person is in colour, and each particle is as bright as it would be without. The shades
 * then take some of the light of the suit, but move no particle. What is found here for the scenery
 * only tells how many particles it gets: spreadDust() in particleDust.js gives them their places.
 */
export const photoPoints = (photo, count, random) => {
  const { columns, rows, cells, colours, shades } = photo;
  // The two planes apart, or they would mix along the outline
  const person = new Float32Array(cells.length);
  const scenery = new Float32Array(cells.length);
  cells.forEach((value, i) => {
    person[i] = value > 127 ? (value - 128) / 127 : 0;
    scenery[i] = value > 127 ? 0 : value / 127;
  });
  const across = Math.ceil(Math.sqrt(count * 4 * PHOTO_RATIO));
  const down = Math.round(across / PHOTO_RATIO);

  const tones = new Float32Array(across * down);
  const weights = new Float32Array(across * down);
  const drift = createDrift(random);
  for (let j = 0, k = 0; j < down; j++) {
    const y = clamp(((j + 0.5) / down) * rows - 0.5, 0, rows - 1.001);
    const top = Math.floor(y) * columns;
    const g = y % 1;
    // Twice as many on the head, for the face
    const [head, neck] = FACE.bottom;
    const extra = 1 + clamp((neck - j / across) / (neck - head));
    for (let i = 0; i < across; i++, k++) {
      const x = clamp(((i + 0.5) / across) * columns - 0.5, 0, columns - 1.001);
      const cell = top + Math.floor(x);
      const f = x % 1;
      const near = toneAt(person, cell, columns, f, g);
      const [atX, atY] = [(i + 0.5) / across - 0.5, (j + 0.5 - down / 2) / across];
      let far = toneAt(scenery, cell, columns, f, g);
      if (atX < -0.16 || atY > 0.14) {
        const uneven = drift(atX * 6, atY * 6) + 0.5 * drift(atX * 15, atY * 15);
        // Over the person only where they fade, and not along a line
        const isFree = cells[cell] > 127 ? smooth(0.44, 0.64, atY + 0.09 * uneven) : 1;
        far = Math.max(far, filledAt(atX, atY, uneven) * isFree);
        // Next to the text they get fewer little by little, here sooner and there later; under it
        // there is room for more
        const under = smooth(0.26, 0.46, atY);
        far *= smooth(-0.55, -0.37, atX + 0.2 * uneven + 0.11 * under);
      }
      // The scenery is marked by the sign
      tones[k] = near >= far ? near : -far;
      weights[k] = near >= far ? densityOf(near) * extra : densityOf(far) * 0.37;
    }
  }

  // The shades are for squares of 2 x 2 cells
  const shadeAt = (i, j) => {
    const x = clamp((((i + 0.5) / across) * columns) / 2 - 0.5, 0, columns / 2 - 1.001);
    const y = clamp((((j + 0.5) / down) * rows) / 2 - 0.5, 0, rows / 2 - 1.001);
    const square = Math.floor(y) * (columns / 2) + Math.floor(x);
    return toneAt(shades, square, columns / 2, x % 1, y % 1) / 128;
  };

  const found = createShape(count);
  // What does not fit in the full cells goes to the others
  let share = 0;
  for (let tries = 0; tries < 4; tries++) {
    let [full, rest] = [0, 0];
    for (let k = 0; k < weights.length; k++) {
      if (weights[k] * share >= FULL) {
        full += FULL;
      } else {
        rest += weights[k];
      }
    }
    share = (count - full) / rest;
  }
  let [total, personCount] = [0, 0];
  let errors = new Float32Array(across + 2);
  let next = new Float32Array(across + 2);
  for (let j = 0; j < down; j++) {
    // Back and forth, or the particles line up along the diagonals
    const way = j % 2 ? -1 : 1;
    for (let n = 0; n < across; n++) {
      const i = way > 0 ? n : across - 1 - n;
      const k = j * across + i;
      const density = Math.min(weights[k] * share, FULL);
      const wanted = density + errors[i + 1];
      const isOne = density > 0 && wanted > 0.5 + (random() - 0.5) * 0.3 && total < count;
      const error = density > 0 ? wanted - isOne : 0;
      errors[i + 1 + way] += (error * 7) / 16;
      next[i + 1 - way] += (error * 3) / 16;
      next[i + 1] += (error * 5) / 16;
      next[i + 1 + way] += error / 16;
      if (isOne) {
        const tone = Math.abs(tones[k]);
        const isPerson = tones[k] > 0;
        const size = isPerson ? SIZE : SIZE * 1.4;
        const flux =
          ((isPerson ? LIGHT.person : LIGHT.scenery) * tone * tone) /
          (density * across * across * size * size);
        const x = (i + random()) / across - 0.5;
        const y = (j + random() - down / 2) / across;
        // Some of the scenery comes loose to the left and at the bottom
        const loose = isPerson ? 0 : random() ** 2;
        found.place[total * 4] =
          x - 0.12 * loose * (1 - smooth(-0.5, -0.25, x)) * smooth(-0.5, -0.2, y);
        found.place[total * 4 + 1] = y + 0.24 * loose * smooth(0.3, 0.56, y);
        found.place[total * 4 + 2] = size;
        found.place[total * 4 + 3] = isPerson ? 0 : SCENERY_DEPTH;
        const whiteness = isPerson ? clamp(tone * 1.4) : clamp(tone - 0.2);
        const white = WHITE.map((value, c) => SLATE[c] + (value - SLATE[c]) * whiteness);
        const square =
          Math.floor(((j / down) * rows) / 2) * (columns / 2) +
          Math.floor(((i / across) * columns) / 2);
        const [red, blue] = [colours[square * 2], colours[square * 2 + 1]];
        const colour = isPerson ? [red, 255 - red - blue, blue] : white;
        const same = brightnessOf(white) / brightnessOf(colour);
        const shade = isPerson ? shadeAt(i, j) : 1;
        for (let c = 0; c < 3; c++) {
          found.light[total * 3 + c] = flux * colour[c] * same * shade;
        }
        total++;
        personCount += isPerson;
      }
    }
    [errors, next] = [next, errors.fill(0)];
  }

  // The few that are left wait, unseen, behind the others
  for (let i = total; i < count; i++) {
    found.place.copyWithin(i * 4, (i - total) * 4, (i - total + 1) * 4);
    personCount += found.place[i * 4 + 3] === 0;
  }

  const { place, light } = found;
  const order = inOrder(0, count, i =>
    place[i * 4 + 3]
      ? 1
      : Math.hypot(place[i * 4] + 0.5 - FACE.x, place[i * 4 + 1] + 0.5 / PHOTO_RATIO - FACE.y) /
        1.5,
  );
  const shape = createShape(count);
  order.forEach((from, i) => {
    for (let c = 0; c < 4; c++) {
      shape.place[i * 4 + c] = place[from * 4 + c];
    }
    for (let c = 0; c < 3; c++) {
      shape.light[i * 3 + c] = light[from * 3 + c];
    }
  });
  return { ...shape, personCount, outline: outlineOf(photo) };
};

/* ---------- Text ---------- */

const PAPER_SCALE = 2;

// Colours are added up as light, see COMPOSITE_FRAG in particleShaders.js: how much of it gives a
// colour of the page. Not for the very brightest: they would need so much light that the colour
// would no longer be the same once the particles are apart.
const lightOf = (colour, background) => {
  const linear = value => (value / 255) ** 2.2;
  return colour.map((value, i) => {
    const y = clamp(linear(value) - linear(background[i]), 0, 0.8);
    const [a, b] = [2.51 - 2.43 * y, 0.59 * y - 0.03];
    return (b + Math.sqrt(b * b + 4 * a * 0.14 * y)) / (2 * a);
  });
};

const colourOf = value => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);

/**
 * The ink of an element on the page, its letters and its border, column by column from the left:
 * { ink: [x, y, strength...], area, left, width, light }, in pixels from its corner. Nothing when
 * it has no letters or the browser cannot tell.
 */
export const readInk = (element, background) => {
  const corner = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  const letters = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { currentNode } = walker;
    [...currentNode.data].reduce((start, character) => {
      const range = document.createRange();
      range.setStart(currentNode, start);
      range.setEnd(currentNode, start + character.length);
      const { left, top, width } = range.getBoundingClientRect();
      if (character.trim() && width) {
        letters.push({ character, left: left - corner.left, top: top - corner.top, width });
      }
      return start + character.length;
    }, 0);
  }
  if (!letters.length) {
    return null;
  }

  // Written once more on a canvas nobody sees
  const paper = document.createElement('canvas');
  const margin = 8;
  paper.width = Math.ceil((corner.width + margin * 2) * PAPER_SCALE);
  paper.height = Math.ceil((corner.height + margin * 2) * PAPER_SCALE);
  const pen = paper.getContext('2d', { willReadFrequently: true });
  pen.scale(PAPER_SCALE, PAPER_SCALE);
  pen.translate(margin, margin);
  pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  letters.forEach(({ character, left, top }) => {
    pen.fillText(character, left, top + pen.measureText(character).fontBoundingBoxAscent);
  });
  const border = parseFloat(style.borderTopWidth);
  if (border) {
    const radius = parseFloat(style.borderTopLeftRadius) || 0;
    const [right, bottom] = [corner.width - border / 2, corner.height - border / 2];
    pen.lineWidth = border;
    pen.beginPath();
    pen.moveTo(right / 2, border / 2);
    pen.arcTo(right, border / 2, right, bottom, radius);
    pen.arcTo(right, bottom, border / 2, bottom, radius);
    pen.arcTo(border / 2, bottom, border / 2, border / 2, radius);
    pen.arcTo(border / 2, border / 2, right, border / 2, radius);
    pen.closePath();
    pen.stroke();
  }

  const { data, width, height } = pen.getImageData(0, 0, paper.width, paper.height);
  const ink = [];
  let area = 0;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const strength = data[(y * width + x) * 4 + 3] / 255;
      if (strength > 0.1) {
        ink.push(x / PAPER_SCALE - margin, y / PAPER_SCALE - margin, strength);
        area += strength / PAPER_SCALE ** 2;
      }
    }
  }
  if (!ink.length) {
    return null;
  }
  const left = ink[0];
  return {
    ink,
    area,
    left,
    width: ink[ink.length - 3] - left,
    light: lightOf(colourOf(style.color), background),
  };
};

/**
 * The hero text, for particles that go on to the photo. Each text is what readInk() gave, with
 * `x` and `y` for its corner, `leaves` (when its right and its left end leave) and `share`, its
 * part of the particles of the person or of the scenery. Each group goes from left to right in
 * both shapes. Also gives when each particle leaves.
 */
export const textPoints = (texts, photo, count, random) => {
  const shape = createShape(count);
  const leaves = new Float32Array(count);
  const planes = [
    { start: 0, size: photo.personCount, isPerson: true },
    { start: photo.personCount, size: count - photo.personCount, isPerson: false },
  ];
  planes.forEach(({ start, size, isPerson }) => {
    const members = texts.filter(text => text.isPerson === isPerson);
    const shares = members.reduce((sum, { share }) => sum + share, 0);
    let before = 0;
    members.forEach(({ ink, area, left, width, light, x, y, leaves: [first, last], share }) => {
      const from = start + Math.round((before / shares) * size);
      before += share;
      const to = start + Math.round((before / shares) * size);
      const group = inOrder(from, to, i => photo.place[i * 4] + 0.5);
      const step = (area * PAPER_SCALE ** 2) / group.length;
      const carried = light.map(value => (value * area) / group.length / SIZE ** 2);
      let [reached, k] = [ink[2], 0];
      group.forEach((particle, i) => {
        while (reached < (i + 0.5) * step && k < ink.length - 3) {
          k += 3;
          reached += ink[k + 2];
        }
        shape.place[particle * 4] = x + ink[k] + random() / PAPER_SCALE;
        shape.place[particle * 4 + 1] = y + ink[k + 1] + random() / PAPER_SCALE;
        shape.place[particle * 4 + 2] = SIZE;
        shape.light.set(carried, particle * 3);
        leaves[particle] = last + ((first - last) * (ink[k] - left)) / Math.max(width, 1);
      });
    });
  });
  return { ...shape, leaves };
};

/* ---------- Dust ---------- */

// The other shapes are made of the same dust as the photo: more of it where there is more light,
// no edges and no lines. In parts of their own height, from their centre. It takes a while to make
// them, so they call `breathe` now and then, for the page to go on.

// Between -1 and 1, most often close to 0
const scattered = random => (random() + random() + random() - 1.5) / 1.5;

// Tries places all over a square, evenly (the R2 sequence of Martin Roberts), and gives the
// particles one after the other to those where `dustAt` finds something: { x, y, depth, size, light,
// tone, isGreen }. Light is what a particle carries for one part of the area.
const settle = async (shape, from, to, area, breathe, dustAt) => {
  let tried = 0;
  for (let i = from; i < to; tried++) {
    if (tried % 1024 === 0) {
      await breathe();
    }
    const dust = dustAt((tried * 0.7548776662466927) % 1, (tried * 0.5698402909980532) % 1);
    if (dust) {
      const { x, y, depth = 0, size = SIZE, light, tone, isGreen } = dust;
      shape.place[i * 4] = x;
      shape.place[i * 4 + 1] = y;
      shape.place[i * 4 + 2] = size;
      shape.place[i * 4 + 3] = depth;
      for (let c = 0; c < 3; c++) {
        const colour = isGreen ? GREEN[c] : mix(SLATE[c], WHITE[c], tone);
        shape.light[i * 3 + c] = (light * colour) / size ** 2;
      }
      i++;
    }
  }
  for (let k = from * 3; k < to * 3; k++) {
    shape.light[k] *= area / tried;
  }
};

// From left to right as in the photo, so that neighbours stay close from shape to shape
const follow = async (photo, { place, light }, count, breathe) => {
  await breathe();
  let [left, right] = [Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    left = Math.min(left, place[i * 4]);
    right = Math.max(right, place[i * 4]);
  }
  await breathe();
  const sorted = inOrder(0, count, i => (place[i * 4] - left) / (right - left));
  await breathe();
  const inPhoto = inOrder(0, count, i => photo.place[i * 4] + 0.5);
  await breathe();
  const shape = createShape(count);
  inPhoto.forEach((particle, i) => {
    for (let c = 0; c < 4; c++) {
      shape.place[particle * 4 + c] = place[sorted[i] * 4 + c];
    }
    for (let c = 0; c < 3; c++) {
      shape.light[particle * 3 + c] = light[sorted[i] * 3 + c];
    }
  });
  return shape;
};

/* ---------- Fingerprint ---------- */

const RIDGES = 54; // from its top to its bottom
// The middle is a short line, not a point
const CORE = { x: 0.015, y: -0.05, long: 0.03 };
// Where the ridges around the core, those over it and those under it meet; from there on they run
// out to the side
const DELTAS = [
  { x: -0.2, y: 0.2, along: [-0.93, 0.36] },
  { x: 0.23, y: 0.23, along: [0.95, 0.31] },
];

const fromCore = (x, y) => {
  const [aside, up] = [x - CORE.x + (y - CORE.y) * 0.12, Math.abs(y - CORE.y) - CORE.long];
  return Math.hypot(aside / 0.8, Math.max(up, 0) / 1.1);
};

// How far a ridge is from the core. The softest of the three ways, or it would turn in a corner.
const createSpread = () => {
  const soft = 0.018;
  const deltas = DELTAS.map(delta => ({ ...delta, start: fromCore(delta.x, delta.y) }));
  return (x, y) => {
    let sum = Math.exp(-fromCore(x, y) / soft);
    for (const { x: left, y: top, along, start } of deltas) {
      const far = (x - left) * along[0] + (y - top) * along[1];
      const aside = Math.abs((y - top) * along[0] - (x - left) * along[1]);
      sum += Math.exp(-(start + (far > 0 ? aside : Math.hypot(far, aside))) / soft);
    }
    return -soft * Math.log(sum);
  };
};

/**
 * The ridges are where a wave has its crests: it goes out from the core and turns aside at the two
 * deltas. A ridge ends or splits where the wave is a whole turn ahead on one side (Larkin and
 * Fletcher, "A coherent framework for fingerprint analysis").
 */
export const fingerprintPoints = async (photo, count, random, breathe) => {
  const [warp, wear] = [createDrift(random), createDrift(random)];
  const spreadOf = createSpread();
  const turns = [{ x: CORE.x, y: CORE.y, way: 1 }];
  for (let i = 0; i < 46; i++) {
    const [angle, distance] = [random() * Math.PI * 2, 0.08 + 0.4 * Math.sqrt(random())];
    const [x, y] = [Math.cos(angle) * distance * 0.75, Math.sin(angle) * distance];
    turns.push({ x, y, way: i % 2 ? 1 : -1 });
  }

  // On a grid, for speed: the wave as its cosine and sine, which have no jumps, how worn the finger
  // is, and how much each ridge is turned to the light, which comes from above on the left
  const [across, down] = [260, 320];
  const [width, height] = [0.84, 1.04];
  const cells = across * down;
  const [spreads, crests, slopes, worn] = Array.from({ length: 4 }, () => new Float32Array(cells));
  for (let j = 0, k = 0; j < down; j++) {
    await breathe();
    for (let i = 0; i < across; i++, k++) {
      const [x, y] = [(i / (across - 1) - 0.5) * width, (j / (down - 1) - 0.5) * height];
      if (Math.hypot(x / 0.37, y / 0.5) > 1.15) {
        continue;
      }
      spreads[k] = spreadOf(x, y) + 0.02 * warp(x * 9, y * 9);
      worn[k] = wear(x * 21, y * 21);
      let [cosine, sine] = [
        Math.cos(spreads[k] * RIDGES * Math.PI * 2),
        Math.sin(spreads[k] * RIDGES * Math.PI * 2),
      ];
      for (const turn of turns) {
        const [a, b] = [x - turn.x, (y - turn.y) * turn.way];
        const size = Math.sqrt(a * a + b * b) || 1;
        [cosine, sine] = [(cosine * a - sine * b) / size, (cosine * b + sine * a) / size];
      }
      crests[k] = cosine;
      if (i && j) {
        const light = (spreads[k - 1] - spreads[k]) * 0.75 + (spreads[k - across] - spreads[k]);
        slopes[k] = sine * light * 150;
      }
    }
  }

  const found = createShape(count);
  await settle(found, 0, count, width * height, breathe, (u, v) => {
    const [x, y] = [(u - 0.5) * width, (v - 0.5) * height];
    const [i, j] = [u * (across - 1.001), v * (down - 1.001)];
    const k = Math.floor(j) * across + Math.floor(i);
    const [f, g] = [i % 1, j % 1];
    const edge = Math.hypot(x / 0.37, y / 0.5) + 0.07 * worn[k];
    if (edge > 1.04) {
      return null;
    }
    const rubbed = toneAt(worn, k, across, f, g);
    const ridge = smooth(-0.45, 0.9, toneAt(crests, k, across, f, g)) * (0.78 + 0.35 * rubbed);
    const density = (1 - smooth(0.62, 1.04, edge)) * (0.05 + 0.95 * ridge);
    if (random() > density) {
      return null;
    }
    // Each ridge is round, and so is the finger
    const side = clamp(0.85 + toneAt(slopes, k, across, f, g), 0.35, 1.6);
    const round = clamp(1.05 - 1.1 * (x * 0.75 + y * 0.55) - 0.35 * edge * edge, 0.3, 1.4);
    return {
      x,
      y,
      depth: 1.6 * edge * edge,
      light: 0.34 * (0.12 + ridge) * side * round,
      tone: clamp(ridge * side * round),
      isGreen: random() < 0.3 * smooth(0, 0.5, warp(x * 6 + 3, y * 6)),
    };
  });
  return follow(photo, found, count, breathe);
};

/* ---------- Galaxy ---------- */

// A disc of stars around a bright middle, lying flat: x and y are the place in the disc, one unit
// from its middle to where it ends, and the depth is the height above it. How it turns, where its
// arms are and how it is seen are in particleShaders.js: the stars go through the arms, so the arms
// cannot be made here.
const DISC = 0.4; // how far from the middle its light is down to a third
const EDGE = 1.12;
// The middle is a small bright ball in a larger, fainter one: how wide each is
const BALLS = [0.026, 0.085];

// Most often close to 0, as chance has it; 1 is the usual distance from it
const createBell = random => () =>
  Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(Math.PI * 2 * random());

/**
 * No place is tried in turn here, as for the other shapes: the stars closer to the middle go round
 * faster, and whatever order they had would be drawn out into lines.
 */
export const galaxyPoints = async (photo, count, random, breathe) => {
  const bell = createBell(random);
  const found = createShape(count);
  const middle = Math.round(count * 0.13);
  const around = Math.round(count * 0.07);
  const disc = count - middle - around;

  await settle(found, 0, disc, 4 * EDGE * EDGE, breathe, () => {
    const [x, y] = [(random() * 2 - 1) * EDGE, (random() * 2 - 1) * EDGE];
    const far = Math.hypot(x, y);
    // Half of what makes it fainter further out is that there are fewer stars, half that each is
    // fainter
    const fall = Math.exp(-far / (2 * DISC));
    const density = fall * (1 - smooth(0.82, EDGE, far));
    if (random() > density) {
      return null;
    }
    return {
      x,
      y,
      depth: bell() * 0.012,
      light: 0.3 * fall,
      tone: 0.1 + 0.75 * random() ** 1.5,
      isGreen: random() < 0.09,
    };
  });

  // The area is 1 for these: their light is all there is of it, shared out among them
  await settle(found, disc, disc + middle, 1, breathe, () => {
    const wide = BALLS[random() < 0.38 ? 0 : 1];
    return {
      x: bell() * wide,
      y: bell() * wide,
      depth: bell() * wide * 0.7,
      light: 0.017,
      tone: 0.75 + 0.25 * random(),
    };
  });

  // Single stars all around it, a few of them large. All are a little larger than the others: by
  // that the shader knows them.
  await settle(found, disc + middle, count, 1, breathe, () => {
    const far = 0.2 + 1.5 * random();
    const up = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const flat = far * Math.sqrt(1 - up * up);
    return {
      x: flat * Math.cos(angle),
      y: flat * Math.sin(angle),
      depth: far * up,
      size: SIZE * (1.04 + 1.6 * random() ** 5),
      light: 0.07,
      tone: 0.3 + 0.7 * random(),
      isGreen: random() < 0.16,
    };
  });
  return follow(photo, found, count, breathe);
};

/* ---------- Paper plane ---------- */

// Its nose is at the front, x; y is up and z to the side. The wing further away is in the light, the
// fold under them in the shade.
const NOSE = [1, 0, 0];
const FOLD = [-0.72, -0.02, 0];
const PLANE = [
  { corners: [NOSE, [-0.8, 0.2, -0.78], FOLD], shade: 0.95 },
  { corners: [NOSE, [-0.8, 0.2, 0.78], [-0.72, -0.02, 0.1]], shade: 0.5 },
  { corners: [NOSE, FOLD, [-0.62, -0.42, 0.02]], shade: 0.2 },
];
// Where its dust comes out, as seen
export const TAIL = [-0.27, 0.2];
// How it is held: turned to the side, nose up, leaning towards the one who looks
const HELD = { turn: 0.35, climb: 0.62, lean: 0.8 };

const held = ([x, y, z]) => {
  const [lean, climb, turn] = [HELD.lean, HELD.climb, HELD.turn];
  [y, z] = [y * Math.cos(lean) - z * Math.sin(lean), y * Math.sin(lean) + z * Math.cos(lean)];
  [x, z] = [x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn)];
  [x, y] = [x * Math.cos(climb) - y * Math.sin(climb), x * Math.sin(climb) + y * Math.cos(climb)];
  return [x, y, z];
};

const facesOfPlane = () =>
  PLANE.map(({ corners, shade }) => {
    const [a, b, c] = corners.map(held);
    const [p, q] = [b, c].map(corner => corner.map((value, i) => value - a[i]));
    return { a, p, q, area: p[0] * q[1] - p[1] * q[0], shade };
  });

// The face that is seen at a place, and where on it: how far from the nose, and how far across
const seenAt = (faces, x, y) => {
  let seen = null;
  faces.forEach(face => {
    const { a, p, q, area } = face;
    const [dx, dy] = [x - a[0], y - a[1]];
    const s = (dx * q[1] - dy * q[0]) / area;
    const t = (p[0] * dy - p[1] * dx) / area;
    if (s >= 0 && t >= 0 && s + t <= 1) {
      const z = a[2] + p[2] * s + q[2] * t;
      if (!seen || z > seen.z) {
        seen = { face, z, back: s + t, inward: t / Math.max(s + t, 1e-6) };
      }
    }
  });
  return seen;
};

/**
 * The plane, half of the unit to each side, and the dust it leaves behind on its way from `start`,
 * bending at two places, all as seen from its centre. It flies to the right, or to the left when it
 * is `isTurned`; the places are for the first.
 */
export const planePoints = async ({ start, bends, isTurned }, photo, count, random, breathe) => {
  const faces = facesOfPlane();
  const found = createShape(count);
  // The rest is the dust behind it
  const body = Math.round(count * 0.62);
  const corners = PLANE.flatMap(face => face.corners.map(held));
  const [left, right, low, high] = [0, 1].flatMap(c => {
    const values = corners.map(corner => corner[c]);
    return [Math.min(...values), Math.max(...values)];
  });
  const drift = createDrift(random);
  await settle(found, 0, body, ((right - left) * (high - low)) / 4, breathe, (u, v) => {
    const [x, y] = [mix(left, right, u), mix(low, high, v)];
    const seen = seenAt(faces, x, y);
    if (!seen) {
      return null;
    }
    const { face, z, back, inward } = seen;
    // The paper is a little curved: lighter towards the edge of the wing and the nose
    const shade = face.shade * (1.1 - 0.5 * inward ** 2) * (1.15 - 0.45 * back);
    const density = clamp(0.25 + 0.85 * shade);
    if (random() > density) {
      return null;
    }
    // The back of the wings comes apart into dust
    const loose = random() < 0.5 * smooth(0.72, 1, back) ? random() ** 3 : 0;
    const blur = 0.022 + 0.05 * loose;
    return {
      x: (x - loose * 0.6 + scattered(random) * blur) / 2,
      y: -(y - loose * 0.42 + scattered(random) * (blur + loose * 0.1)) / 2,
      depth: 0.5 - 0.5 * z,
      light: (0.46 * shade * (1 - 0.6 * loose) * (1 + 0.25 * drift(x * 6, y * 6))) / density,
      tone: clamp(shade * 1.25),
      isGreen: random() < 0.05 + 0.25 * loose,
    };
  });

  const wayAt = (t, c) =>
    (1 - t) ** 3 * start[c] +
    3 * (1 - t) ** 2 * t * bends[0][c] +
    3 * (1 - t) * t * t * bends[1][c] +
    t ** 3 * TAIL[c];
  await settle(found, body, count, 1, breathe, u => {
    const t = 1 - u ** 1.15;
    const wide = 0.03 + 0.12 * (1 - t) ** 0.8 * t ** 0.3;
    const puff = 0.65 + 0.35 * drift(t * 16, 2);
    return {
      x: wayAt(t, 0) + scattered(random) * wide * 1.4,
      y: wayAt(t, 1) + scattered(random) * wide,
      depth: 0.4 * random(),
      light: 0.014 * puff * smooth(0, 0.12, t) * (1 - 0.85 * smooth(0.7, 1, t)),
      tone: 0.3 + 0.6 * t,
      isGreen: random() < 0.55 - 0.4 * t,
    };
  });
  if (isTurned) {
    for (let i = 0; i < count; i++) {
      found.place[i * 4] *= -1;
    }
  }
  return follow(photo, found, count, breathe);
};
