/**
 * The dust around the photo in About: soft bands from the upper left to the lower right, in the
 * colours of what is behind the person. It passes behind them, but over the shoulder and the sleeve
 * it melts into the jacket. Its settings, and how it moves, are in particleShaders.js.
 */

import { DUST } from './particleShaders';
import {
  PHOTO_RATIO,
  SCENERY_DEPTH,
  SIZE,
  SLATE,
  WHITE,
  brightnessOf,
  clamp,
  createRandom,
  mix,
  smooth,
} from './particleShapes';

// The light of all of it, over the area of the photo
const LIGHT = 0.04118;
// The room it has, in parts of the photo's width from its centre, and how many cells there are in one
const ROOM = { left: -0.72, top: -1.1, width: 1.34, height: 2.12 };
const CELLS = 128;

const radians = degrees => (degrees * Math.PI) / 180;

// 1 up to `from`, then less and less, over about twice as far as `soft`
const fading = (value, from, soft) => Math.exp(-((Math.max(value - from, 0) / soft) ** 2));

// 1 in the middle of an oval, then less and less
const around = (x, y, [left, top, wide, high]) =>
  Math.exp(-(((x - left) / wide) ** 2) - ((y - top) / high) ** 2);

// Soft uneven patches, between 0 and 1: numbers on a grid, and what is between them
const createNoise = random => {
  const side = 64;
  const numbers = Float32Array.from({ length: side * side }, random);
  const at = (i, j) => numbers[(j & (side - 1)) * side + (i & (side - 1))];
  return (x, y) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [f, g] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
    return (
      (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) +
      (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g
    );
  };
};

/* ---------- Bands ---------- */

// Both ends, how wide, how much dust. These are the main ones, at a slant of about LEAN degrees;
// there are narrower ones all over, up to BAND_COUNT.
const BANDS = [
  [-0.54, -0.12, -0.2, 0.46, 0.1, 0.85],
  [-0.2, -0.72, 0.38, -0.42, 0.1, 0.8],
  [0.08, -0.08, 0.46, 0.46, 0.09, 0.75],
  [-0.62, -0.8, -0.26, -0.22, 0.075, 0.5],
  [-0.5, 0.36, 0.02, 0.76, 0.1, 0.45],
];
const BAND_COUNT = 30;
const LEAN = 35;

const createBands = random => {
  const bands = BANDS.map(([left, top, right, bottom, wide, much]) => ({
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    long: Math.hypot(right - left, bottom - top),
    angle: Math.atan2(right - left, bottom - top),
    wide,
    much,
  }));
  while (bands.length < BAND_COUNT) {
    bands.push({
      x: -0.6 + 1.1 * random(),
      y: -0.85 + 1.6 * random(),
      long: 0.35 + 0.4 * random(),
      angle: radians(LEAN - 9 + 18 * random()),
      wide: 0.02 + 0.035 * random(),
      much: 0.5 + 0.6 * random(),
    });
  }
  // All turned together around the person, to the slant of the rain
  const turn = radians(DUST.slant - LEAN);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return bands.map(({ x, y, angle, wide, ...band }) => ({
    ...band,
    midX: (x + 0.05) * cos + y * sin - 0.05,
    midY: y * cos - (x + 0.05) * sin,
    downX: Math.sin(angle + turn),
    downY: Math.cos(angle + turn),
    wide: wide * DUST.wide,
  }));
};

/* ---------- How much there is at a place ---------- */

const SHOULDER = [-0.3, -0.05];
// Where there is more or less of it than in the bands
const ZONES = [
  {
    times: DUST.shoulder,
    at: (x, y) => Math.min(1.3 * around(x, y, [...SHOULDER, 0.12, 0.13]), 1),
  },
  { times: DUST.right, at: x => smooth(0.12, 0.3, x) },
  { times: DUST.above, at: (x, y) => smooth(0.3, 0.55, -y) },
];

// How much of it is seen over the jacket, `deep` from its left end: less and less towards the shirt
const overJacket = (deep, y) =>
  Math.max(
    Math.exp(-((deep / (0.09 * DUST.jacket ** 1.3)) ** 1.6)) * smooth(-0.16, -0.1, y),
    smooth(0.44, 0.6, y),
  );

const createDustAt = jacketAt => {
  const noise = createNoise(createRandom(2));
  const bands = createBands(createRandom(11));
  // The grain of the dust runs along the bands
  const grain = radians(DUST.slant - LEAN) + 0.6435;
  const [across, down] = [Math.sin(grain), Math.cos(grain)];
  return (x, y) => {
    // The bands are bent, and uneven
    const atX = x + 0.1615 * (noise(x * 3 + 9, y * 3 + 5) - 0.5);
    const atY = y + 0.1615 * (noise(x * 3 + 30, y * 3 + 40) - 0.5);
    // In parts of a band: how far from its middle, towards its ends and across
    let inBands = 0;
    bands.forEach(({ midX, midY, downX, downY, long, wide, much }) => {
      const along = ((atX - midX) * downX + (atY - midY) * downY) / long;
      const aside = ((atX - midX) * downY - (atY - midY) * downX) / wide;
      const beyond = Math.max(Math.abs(along) - 0.2, 0) / 0.3;
      inBands += much * Math.exp(-(beyond * beyond) - aside * aside);
    });
    const uneven =
      0.6 * noise((across * atX + down * atY) * 2.4 + 20, (down * atX - across * atY) * 9 + 20) +
      0.4 * noise(x * 11, y * 11 + 30);
    const fog = 0.05 + 0.07 * fading(-y, 0.5, 0.3);
    let dust =
      inBands * (0.25 + 1.3 * smooth(0.2, 0.85, uneven)) +
      0.5 * around(x, y, [...SHOULDER, 0.1, 0.12]) +
      fog * 2 * uneven;

    // A zone with more of it also gets some where there was none; not up to the edges
    const deep = jacketAt(x, y);
    let extra = deep && y < 0.6 ? 0.8 * (DUST.jacket - 1) : 0;
    ZONES.forEach(({ times, at }) => {
      const zone = at(x, y);
      dust *= 1 + zone * (times - 1) * (times > 1 ? 0.5 : 1);
      extra += zone * Math.max(times - 1, 0);
    });
    extra *=
      (0.3 + 1.4 * smooth(0.2, 0.8, uneven)) *
      fading(x + 0.16 * (uneven - 0.5), 0.33, 0.1) *
      fading(-x - 0.16 * (uneven - 0.5), 0.4, 0.13);
    const ends = fading(-y, 0.6, 0.3) * fading(y, 0.6, 0.24);
    return (dust + 0.2 * extra) * (deep ? overJacket(deep, y) : 1) * ends;
  };
};

/* ---------- Colours ---------- */

// The colours of what is behind the person, and none of them bright: leaves, pebbles lower down, a
// little of the evening sky at the top. They change slowly from one to the other.
const LEAVES = [0.285, 0.395, 0.32];
const PEBBLES = [0.35, 0.335, 0.315];
const SKY = [0.27, 0.33, 0.4];
const colourAt = (x, y) => {
  const low = smooth(-0.16, 0.24, y - 0.5 * Math.max(x, 0));
  const high = 0.7 * smooth(0.02, 0.36, x) * smooth(0.36, 0.7, -y);
  return LEAVES.map((leaves, c) => mix(mix(leaves, PEBBLES[c], low), SKY[c], high));
};

// The same colour, with a brightness of 1
const even = colour => {
  const same = 1 / brightnessOf(colour);
  return colour.map(value => value * same);
};
// Without the colours of the photo it would be silver, in two tones
const SILVER = [0.1, 0.5].map(t => even(SLATE.map((value, c) => mix(value, WHITE[c], t))));
const PICKED = even(DUST.picked.map(value => (value / 255) ** 2.2));

/**
 * Gives the particles of the scenery, those from personCount on, their places in the dust and the
 * light they carry there. The more dust there is in a place, the more of them get there.
 */
export const spreadDust = async ({ place, light, personCount, outline }, breathe) => {
  // How far a place is from the left end of the jacket; 0 beside the person
  const rows = outline.length / 4;
  const jacketAt = (x, y) => {
    const row = clamp(Math.floor((y * PHOTO_RATIO + 0.5) * rows), 0, rows - 1) * 4;
    const isBeside = !outline[row + 3] || x < outline[row] || x > outline[row + 2];
    return isBeside ? 0 : Math.max(x - outline[row], 1e-4);
  };

  const dustAt = createDustAt(jacketAt);
  const [across, down] = [ROOM.width, ROOM.height].map(size => Math.round(size * CELLS));
  const dust = new Float32Array(across * down);
  let sum = 0;
  for (let j = 0, k = 0; j < down; j++) {
    await breathe();
    for (let i = 0; i < across; i++, k++) {
      dust[k] = dustAt(ROOM.left + (i + 0.5) / CELLS, ROOM.top + (j + 0.5) / CELLS);
      sum += dust[k];
    }
  }

  const random = createRandom(7);
  const total = place.length / 4 - personCount;
  let [k, reached] = [0, dust[0]];
  for (let i = 0; i < total; i++) {
    if (i % 1024 === 0) {
      await breathe();
    }
    while (((i + 0.5) / total) * sum > reached && k < dust.length - 1) {
      k++;
      reached += dust[k];
    }
    // Evenly in the cell (the R2 sequence of Martin Roberts)
    const x = ROOM.left + ((k % across) + ((i * 0.7548776662466927) % 1)) / CELLS;
    const y = ROOM.top + (Math.floor(k / across) + ((i * 0.5698402909980532) % 1)) / CELLS;
    const isFront = jacketAt(x, y) || random() < 0.5;
    const flux = ((LIGHT * DUST.light) / total / SIZE ** 2) * (0.55 + random() ** 2);
    const size = SIZE * (1.2 + 0.4 * random());
    place.set([x, y, size, isFront ? 0.12 : SCENERY_DEPTH], (personCount + i) * 4);

    const silver = SILVER[random() < 0.5 ? 0 : 1];
    const colour = even(colourAt(x, y));
    for (let c = 0; c < 3; c++) {
      const stronger = mix(1, mix(silver[c], colour[c], DUST.colours), DUST.strength);
      light[(personCount + i) * 3 + c] =
        flux * mix(Math.max(stronger, 0), PICKED[c], DUST.pickedShare);
    }
  }
};
