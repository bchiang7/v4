/**
 * Makes static/portrait.bin, the picture the particles are drawn from:
 *   node scripts/make-portrait.js
 *
 * Only small grids of numbers leave the photo, so none of its metadata (location included) does.
 * Format: the number of columns, then one byte per cell; there are 4 rows for every 3 columns.
 * 0 to 127 is the light of the scenery, 128 to 255 that of the person. Then the colours, one for
 * every 2 x 2 cells: two bytes, how much of the light is red and how much is blue. Then the shades,
 * a byte for every 2 x 2 cells: 128 leaves the light as it is, 64 halves it. Only the suit has them.
 * Towards its margins the picture comes apart, so that nothing shows where the photo ends.
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SOURCE = path.join(__dirname, '../src/images/IMG_0922.jpeg');
const TARGET = path.join(__dirname, '../static/portrait.bin');

// The photo is 1200 x 1600 here, whatever its size in pixels
const WIDTH = 1200;
const HEIGHT = 1600;
const COLUMNS = 240;
const ROWS = 320;

// The outline of the person, traced by hand, clockwise from the left end of the bottom edge
const PERSON = `
  298,1610 282,1560 272,1530 266,1498 238,1503 243,1458 225,1390 212,1350 200,1320 185,1290
  172,1230 156,1175 164,1130 155,1095 160,1040 163,980 163,930 172,870 185,800 190,750 210,725
  260,700 310,680 350,660 375,645 400,620 408,600 412,585 428,578 427,560 425,528 415,510 400,490
  388,462 387,445 392,440 380,425 372,390 371,350 380,310 400,285 430,262 470,248 505,245 550,252
  590,262 615,278 630,298 634,320 633,345 638,370 648,398 650,425 644,450 648,475 642,500 640,530
  641,560 638,580 622,592 600,598 580,605 578,622 588,625 598,640 640,655 690,672 708,690 718,730
  722,770 727,798 757,806 755,825 742,850 737,870 740,940 735,1000 748,1040 745,1100 745,1150
  760,1215 752,1270 772,1300 778,1335 768,1375 756,1400 757,1450 748,1510 740,1560 735,1610
`;

// What is not the suit: the shirt with the tie, the end of the tie, the handkerchief, the hand
const NOT_SUIT = [
  '0,0 1200,0 1200,560 600,560 590,625 598,650 600,700 640,740 680,790 698,860 697,910 660,1005',
  '645,1055 638,1062 605,980 580,920 545,860 500,780 440,660 408,612 408,560 0,560',
];
const NOT_SUIT_EITHER = [
  '640,1170 650,1200 665,1290 673,1340 668,1382 645,1386 641,1300',
  '712,795 760,800 757,830 735,876 717,872',
  '326,1610 330,1565 345,1545 402,1503 403,1530 375,1580 350,1610',
];
// These stay as they are drawn, only darker: the lapels, the buttons, the sleeve, the edge below
const SEAMS = `
  M372,690 L450,830 L530,950 L625,1075 M610,700 L690,800 L712,900 L690,980 L655,1070
  M333,860 L345,1000 L325,1120 L318,1200 L345,1330 L375,1400 L405,1500
  M640,1390 L620,1500 L560,1560 L470,1562 M635,1085 v30 M628,1250 v24
`;
// How much of its light the suit keeps, and how much of the folds goes away
const SUIT_LIGHT = 0.75;
const SMOOTHER = 0.94;

// The photo was taken in the evening and is a little blue: red, green and blue are multiplied by
// these, which take away most of what the white collar has too much of, not all of it
const WHITE_BALANCE = [1.28, 1, 0.66];
// Less of it for the scenery, which keeps the colours of the evening
const SCENERY_BALANCE = [1.08, 1, 0.85];
// Added to all three, or the dark hair and suit, drawn lighter than they are, would be bright blue
const GREY = 0.014;
const SCENERY_GREY = 0.003;
// Points of light on a dark page look paler than the photo: how much further from grey they are
const SCENERY_VIVID = 1.4;
const MOST_RED = 0.46;

const clamp = value => Math.min(Math.max(value, 0), 1);
const smoothstep = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

// Slow, uneven changes from place to place, between 0 and 1: x and y in parts of the photo's width
const WAVES = [
  [9, 4, 1],
  [-5, 11, 4],
  [17, -13, 2],
  [12, 23, 5],
  [-31, 19, 3],
];
const unevenAt = (x, y) =>
  clamp(0.5 + WAVES.reduce((sum, [a, b, c]) => sum + Math.sin(x * a + y * b + c), 0) * 0.17);

// How much is left of a cell: the scenery goes on all sides, the person only at the bottom
const leftAt = (cell, isPerson) => {
  const x = ((cell % COLUMNS) + 0.5) / COLUMNS - 0.5;
  const y = (Math.floor(cell / COLUMNS) + 0.5) / COLUMNS - 0.5 / (WIDTH / HEIGHT);
  const uneven = unevenAt(x, y);
  if (isPerson) {
    return 1 - smoothstep(0.2, 1, (y - 0.51) / 0.155 + 0.5 * uneven);
  }
  // Between an oval and the frame of the photo: there is sky in a corner
  const out = ((x / 0.5) ** 4 + (y / 0.667) ** 4) ** 0.25;
  return 1 - smoothstep(0.62, 1, out + 0.22 * uneven);
};

const main = async () => {
  const grid = { width: COLUMNS, height: ROWS, fit: 'fill' };
  const raw = { raw: { width: COLUMNS, height: ROWS, channels: 1 } };
  const read = async image =>
    Float32Array.from(await image.greyscale().raw().toBuffer(), value => value / 255);
  const figure = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
    <polygon points="${PERSON}" fill="#fff"/></svg>`;

  const light = await read(sharp(SOURCE).resize(grid));
  const drawn = await read(sharp(Buffer.from(figure)).flatten({ background: '#000' }).resize(grid));
  const person = drawn.map(value => +(value > 0.7));
  const scenery = person.map(value => 1 - value);
  const blurred = (values, radius) =>
    read(sharp(Buffer.from(values.map(value => value * 255)), raw).blur(radius));
  // The average around each cell, over the same plane only
  const average = async (values, plane, radius) => {
    const [sum, share] = await Promise.all([
      blurred(
        values.map((value, i) => value * plane[i]),
        radius,
      ),
      blurred(plane, radius),
    ]);
    return sum.map((value, i) => value / Math.max(share[i], 0.01));
  };
  const averageOver = (plane, radius) => average(light, plane, radius);
  const [near, around, behind, farBehind, edge] = await Promise.all([
    averageOver(person, 4),
    averageOver(person, 9),
    averageOver(scenery, 5),
    averageOver(scenery, 30),
    blurred(person, 1.8),
  ]);

  const drawnCells = light.map((value, i) => {
    if (person[i]) {
      const isDark = 1 - smoothstep(0.1, 0.32, near[i]);
      // On the outline some of the light comes from what is behind
      const here = edge[i] < 0.9 && isDark > 0.5 ? Math.min(value, near[i] + 0.012) : value;
      // Lift the dark suit and hair, then bring out the local detail, more of it where it is dark
      const lifted = here ** 0.8;
      const detail =
        (lifted - around[i] ** 0.8) * 1.2 * (1 - isDark) +
        Math.max((here - near[i]) * 9, -0.14) * isDark;
      return 128 + Math.round(127 * clamp(Math.max(0.12 + 1.02 * lifted + detail, 0.04)));
    }
    // Fainter than the person, with a narrow gap around them
    const tone =
      0.08 + 1.1 * value ** 0.62 + (value - behind[i]) * 4 + (value - farBehind[i]) * 0.3;
    return Math.round(127 * clamp(tone) * (1 - smoothstep(0.02, 0.2, edge[i])));
  });

  // Where the outline crosses a square, only the person counts: the scenery ends before it
  const photo = await sharp(SOURCE).resize(grid).removeAlpha().raw().toBuffer();
  const colours = [];
  for (let row = 0; row < ROWS; row += 2) {
    for (let column = 0; column < COLUMNS; column += 2) {
      const first = row * COLUMNS + column;
      const square = [first, first + 1, first + COLUMNS, first + COLUMNS + 1];
      const ofPerson = square.filter(cell => person[cell]);
      const counted = ofPerson.length ? ofPerson : square;
      const [balance, grey] = ofPerson.length
        ? [WHITE_BALANCE, GREY]
        : [SCENERY_BALANCE, SCENERY_GREY];
      const [red, green, blue] = balance.map(
        (gain, c) =>
          grey +
          counted.reduce((sum, cell) => sum + gain * (photo[cell * 3 + c] / 255) ** 2.2, 0) /
            counted.length,
      );
      const vivid = ofPerson.length ? 1 : SCENERY_VIVID;
      const shares = [red, blue].map(value =>
        clamp(1 / 3 + (value / (red + green + blue) - 1 / 3) * vivid),
      );
      // No redder than the face: the ear would glow
      const excess = Math.max(shares[0] - MOST_RED, 0);
      colours.push(
        Math.round(255 * (shares[0] - excess)),
        Math.round(255 * (shares[1] + excess / 2)),
      );
    }
  }

  // The suit is almost without folds, and darker. The second is kept apart from the light in the
  // cells, which also says where the particles are: there are as many of them on a dark suit.
  const draw = shapes =>
    read(
      sharp(
        Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
          <rect width="100%" height="100%"/>${shapes}</svg>`),
      ).resize(grid),
    );
  const others = [NOT_SUIT.join(' '), ...NOT_SUIT_EITHER];
  // Wider than they are, for no shade to reach them
  const [other, seams] = await Promise.all([
    draw(
      others
        .map(it => `<polygon points="${it}" fill="#fff" stroke="#fff" stroke-width="30"/>`)
        .join(''),
    ),
    draw(`<path d="${SEAMS}" fill="none" stroke="#fff" stroke-width="26"/>`),
  ]);
  const suit = person.map((value, i) => +(value && other[i] < 0.05));
  const tones = drawnCells.map(value => Math.max(value - 128, 0) / 127);
  const [even, seam] = await Promise.all([average(tones, suit, 14), blurred(seams, 1.5)]);
  const cells = tones.map((tone, i) => {
    if (!person[i]) {
      return Math.round(drawnCells[i] * leftAt(i, false));
    }
    const smoother = suit[i] * SMOOTHER * (1 - clamp(seam[i] * 1.2));
    return 128 + Math.round(127 * (tone + (even[i] - tone) * smoother) * leftAt(i, true));
  });

  const [down, across] = [ROWS / 2, COLUMNS / 2];
  const squares = Array.from({ length: down * across }, (_, i) => {
    const first = Math.floor(i / across) * 2 * COLUMNS + (i % across) * 2;
    return [first, first + 1, first + COLUMNS, first + COLUMNS + 1];
  });
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const ofSuit = squares.map(square => {
    const isOnlySuit =
      square.some(cell => suit[cell]) && square.every(cell => suit[cell] || !person[cell]);
    return isOnlySuit ? SUIT_LIGHT : 0;
  });
  // Right outside the outline too, or its edge would stay light
  const shades = ofSuit.map((shade, i) => {
    if (shade || squares[i].some(cell => person[cell])) {
      return shade || 1;
    }
    const near = [-1, 0, 1]
      .flatMap(row => [-1, 0, 1].map(column => ofSuit[i + row * across + column]))
      .filter(Boolean);
    return near.length ? mean(near) : 1;
  });

  await fs.promises.writeFile(
    TARGET,
    Buffer.from([COLUMNS, ...cells, ...colours, ...shades.map(shade => Math.round(128 * shade))]),
  );
};

main();
