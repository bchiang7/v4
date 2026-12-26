/**
 * The page made of particles. As it is scrolled the hero text comes apart, letter by letter, and
 * its particles gather into the photo in About: the person is whole, what is around them is dust
 * that drifts. Then they turn into other shapes: a fingerprint, a galaxy that turns behind the
 * cards, a paper plane.
 *
 * Every particle has a place in each shape. The scroll position says between which two shapes
 * the page is and how far; the vertex shader does the rest, so scrolling back plays it backwards.
 * Wherever there is text, the particles behind it fade out. At the top of the page there are none.
 */
import { MAX_QUIET, FADE, OPEN } from './particleShaders';
import { createRenderer, LAST_LEVEL } from './particleRenderer';
import {
  PHOTO_RATIO,
  clamp,
  createRandom,
  photoPoints,
  readInk,
  textPoints,
  fingerprintPoints,
  galaxyPoints,
  planePoints,
  TAIL,
} from './particleShapes';
import { spreadDust } from './particleDust';

const PHOTO_URL = '/portrait.bin';
const BACKGROUND = [10, 25, 47]; // --navy
const WIDE = '(min-width: 1081px)';
const STACKED = '(max-width: 768px)';
// How far from the still photo there are loose particles
const LOOSE_MARGIN = 360;
// Where the hair starts and the jacket ends in the photo, in parts of its height
const PERSON = [0.14, 0.93];
// How far above the middle of the photo the dust starts to fade, in parts of its width: on a phone
// the text is right above it
const DUST_TOP = { wide: 1, stacked: 0.5 };

// Half of the window beyond the title in Contact is free for the plane
const TITLE_WIDTH = 330;

// The texts at the top of the page: when their right and their left end leave, in parts of the way
// to the photo, and what they become there. The name leaves last and becomes the face.
const HERO_TEXTS = [
  { selector: '#hero h2', leaves: [0.12, 0.23], isPerson: true, share: 0.5 },
  { selector: '#hero h3', leaves: [0.07, 0.17], isPerson: true, share: 0.42 },
  { selector: '#hero h1', leaves: [0.08, 0.14], isPerson: true, share: 0.08 },
  { selector: '#hero p', leaves: [0.05, 0.12], isPerson: false, share: 0.5 },
  { selector: '#hero .hero-location', leaves: [0.035, 0.09], isPerson: false, share: 0.2 },
  { selector: '#hero .resume-link', leaves: [0.045, 0.08], isPerson: false, share: 0.15 },
  { selector: '#hero .email-link', leaves: [0.03, 0.065], isPerson: false, share: 0.15 },
];

// What has to stay easy to read: one box around everything each selector finds
const TEXTS = [
  '#about h2',
  '#about p, #about dt, #about dd',
  '#jobs h2',
  '#jobs .inner',
  '#jobs .inner + div',
  '#contact .overline',
  '#contact .title',
  '#contact p',
  '#contact a',
  'footer',
];

// The texts that stay in the window while the page is scrolled, or move on their own: where they
// are is read for every picture. Those of the cards only in the film, see sections/projects.js.
const MOVING_TEXTS = ['.numbered-heading', '.counter']
  .concat(['address', 'description'].map(part => `[data-film="on"] .project-${part}`))
  .map(selector => `#projects ${selector}`)
  .join(', ');

/* ---------- Page ---------- */

// Where an element is in the document, whatever its reveal animation does to it
const placeOf = element => {
  let [left, top] = [0, 0];
  for (let node = element; node; node = node.offsetParent) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  return { left, top, width: element.offsetWidth, height: element.offsetHeight };
};

// The box around what is inside the elements: for text it ends where the words end
const boxAround = elements => {
  const boxes = elements
    .map(element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { left, top, right, bottom, width, height } = range.getBoundingClientRect();
      // The number in front of a heading is not part of its contents
      const number = element.matches('.numbered-heading') ? 50 : 0;
      return { left: left - number, top, right, bottom, width, height };
    })
    .filter(({ width, height }) => width && height);
  return {
    left: Math.min(...boxes.map(({ left }) => left)),
    top: Math.min(...boxes.map(({ top }) => top)) + window.scrollY,
    right: Math.max(...boxes.map(({ right }) => right)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)) + window.scrollY,
  };
};

// The format is described in scripts/make-portrait.js
const loadPhoto = async () => {
  const response = await fetch(PHOTO_URL);
  if (!response.ok) {
    throw new Error(`${PHOTO_URL}: ${response.status}`);
  }
  const data = new Uint8Array(await response.arrayBuffer());
  const [columns] = data;
  const rows = columns / PHOTO_RATIO;
  const cells = columns * rows;
  if (!columns || data.length !== 1 + cells * 1.75) {
    throw new Error(`${PHOTO_URL}: not a photo`);
  }
  return {
    columns,
    rows,
    cells: data.subarray(1, 1 + cells),
    colours: data.subarray(1 + cells, 1 + cells * 1.5),
    shades: data.subarray(1 + cells * 1.5),
  };
};

const fontsReady = () =>
  Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1500))]);

// The particles are placed in several goes, so that the page never waits long
let restedAt = 0;
const idle = async (timeout = 500) => {
  await new Promise(resolve =>
    window.requestIdleCallback
      ? window.requestIdleCallback(resolve, { timeout })
      : setTimeout(resolve, Math.min(timeout, 50)),
  );
  restedAt = performance.now();
};
// For work that takes long: nothing, until it has kept the page waiting for 8 ms
const breathe = () => (performance.now() - restedAt < 8 ? null : idle(30));

/**
 * Draws on the canvas until destroy() is called. Rejects when the browser cannot do it.
 * onStop is called when it has to give up: 'lost' (no more WebGL) or 'slow'.
 */
export const createParticles = async (canvas, { isMoving, onStop }) => {
  const [renderer, photo] = await Promise.all([
    createRenderer(canvas, BACKGROUND),
    loadPhoto(),
    fontsReady(),
  ]);
  const { count } = renderer;
  // Its places in the photo, for the other shapes to follow
  const photoShape = photoPoints(photo, count, createRandom(7));
  await spreadDust(photoShape, breathe);
  const { personCount, outline } = photoShape;

  const slot = document.querySelector('#about .portrait');
  const about = document.querySelector('#about');
  const contact = document.querySelector('#contact');
  const sections = ['#jobs', '#projects', '#contact'].map(id => document.querySelector(id));
  const sideElements = [...document.querySelectorAll('.side')];
  const wideQuery = window.matchMedia(WIDE);
  const stackedQuery = window.matchMedia(STACKED);

  let moving = isMoving;
  let page = null; // sizes and places, see measure()
  let texts = []; // the hero texts that have particles
  const shapes = []; // { key, place, light, leaves }
  const makings = []; // { key, points }, of those that are being made
  let ways = []; // from each shape to the next
  let isReady = false;
  let buildNumber = 0;
  let request = 0;
  let measureTimeout = 0;
  let lastTime = 0;
  let time = 0;
  let progress = null;
  let flown = 0; // how far the page is through the cards, from 0 to 1
  let lastScroll = 0;
  let isGone = false;
  let warmup = 2.5;
  let slowFor = 0;
  const pointer = { x: 0, y: 0, strength: 0, target: 0 };
  const rooms = new WeakMap(); // how much room each moving text has now, from 0 to 1

  const measure = () => {
    const isWide = wideQuery.matches;
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    const end = document.documentElement.scrollHeight - height;

    // The whole photo, next to the text or under it
    const aboutPlace = placeOf(about);
    const place = placeOf(slot);
    let frame = place;
    if (!stackedQuery.matches) {
      const column = placeOf(slot.previousElementSibling);
      const left = column.left + column.width + 25;
      const right = width - (isWide ? 90 : 64);
      // The person is as tall as the text where there is room for that, or else halfway down it
      const [hair, hem] = PERSON;
      const tall = (column.height / (hem - hair)) * PHOTO_RATIO;
      const frameWidth = Math.max(Math.min(right - left, tall), place.width);
      const middle = ((hair + hem) / 2) * (frameWidth / PHOTO_RATIO);
      frame = {
        left: (left + right - frameWidth) / 2,
        top: column.top + column.height / 2 - middle,
        width: frameWidth,
      };
    }
    const photoPlace = {
      x: frame.left + frame.width / 2,
      y: frame.top + frame.width / PHOTO_RATIO / 2,
      width: frame.width,
      height: frame.width / PHOTO_RATIO,
    };

    // Large, on the right and partly out of the window
    const fingerprint = stackedQuery.matches
      ? { x: width * 0.66, y: height * 0.5, size: Math.min(height * 0.85, width * 1.9) }
      : { x: width * 0.83, y: height * 0.53, size: height * 1.16 };

    // In the film, see sections/projects.js, the galaxy has the window, a little to the upper left
    // of its middle: the name of a project is under it and the picture to the right of it. Where
    // they are one above the other it is above them all. Without the film it is behind the whole
    // list and wider than it is, its middle above it when the section comes.
    const quests = placeOf(sections[1]);
    const cards = placeOf(sections[1].querySelector('.projects-grid'));
    const isFilm = sections[1].dataset.film === 'on';
    const isStacked = stackedQuery.matches;
    const galaxy = isFilm
      ? {
        x: width * (isStacked ? 0.5 : 0.41),
        y: height * (isStacked ? 0.2 : 0.42),
        size: isStacked ? width * 0.72 : Math.min(width * 0.36, height * 0.64),
      }
      : {
        x: width * (isStacked ? 0.5 : 0.6),
        y: height * (isStacked ? 0.21 : 0.33),
        size: Math.max(width * 0.7, height * 0.6),
      };

    // The plane is to the right of the title where there is room for it. Or else it is above the
    // text and flies to the left, and its dust goes round the text. It comes from the button.
    const [overline, title, button] = ['.overline', '.title', 'a'].map(selector =>
      placeOf(contact.querySelector(selector)),
    );
    const beside = width / 2 - 100 - TITLE_WIDTH / 2;
    // In the film the last card ends before its section does
    const cardsEnd = isFilm ? quests.top + quests.height - height * 0.2 : cards.top + cards.height;
    const above = overline.top - cardsEnd;
    const isTurned = beside < 280;
    const plane = isTurned
      ? { x: width / 2 - 15, y: overline.top - above * 0.52, size: Math.min(above, 190) }
      : {
        x: width / 2 + TITLE_WIDTH / 2 + beside * 0.66,
        y: title.top - 45,
        size: Math.min(beside * 0.85, 330),
      };
    const seenFrom = (x, y) => [
      ((isTurned ? -1 : 1) * (x - plane.x)) / plane.size,
      (y - plane.y) / plane.size,
    ];
    const from = seenFrom(
      button.left + button.width + (isTurned ? 14 : 0),
      button.top + button.height / 2,
    );
    const aside = seenFrom(width / 2 + Math.min(width / 2 + 30, 420), 0)[0];
    const bends = isTurned
      ? [
        [aside, from[1] * 0.85],
        [aside, from[1] * 0.2],
      ]
      : [
        [TAIL[0] + 0.15, from[1] + 0.22],
        [TAIL[0] - 0.12, TAIL[1] + 0.3],
      ];
    const flight = { start: from, bends, isTurned };

    // Fixed to the window, unlike the texts
    const sides = sideElements
      .map(element => element.getBoundingClientRect())
      .filter(box => box.width && box.height)
      .map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));
    const boxes = TEXTS.map(selector => [...document.querySelectorAll(selector)])
      .filter(elements => elements.length)
      .map(boxAround);

    // Where in the scroll each change starts and ends. The photo would close when the title of its
    // section gets where a link to it would put it; under the text, when the photo is in view.
    const gathered = stackedQuery.matches
      ? photoPlace.y - height * 0.55
      : Math.min(aboutPlace.top, photoPlace.y - height * 0.45) - 20;
    const start = height * 0.02;
    const steps = [[start, start + (Math.min(gathered, end - 10) - start) * OPEN]];
    const [jobsTop, projectsTop, contactTop] = sections.map(section => placeOf(section).top);
    steps.push(
      [Math.max(jobsTop - height * 0.75, gathered + 60), jobsTop - height * 0.2],
      [projectsTop - height * 0.75, projectsTop - height * 0.25],
      [contactTop - height * 0.7, Math.min(contactTop - height * 0.15, end - 10)],
    );
    const heroPlace = placeOf(document.querySelector('#hero'));
    const heroEnd = heroPlace.top + heroPlace.height;
    page = {
      width,
      height,
      heroEnd,
      photoPlace,
      fingerprint,
      galaxy,
      // Not in the film: there no card is in front of the galaxy
      cards: isFilm ? null : cards,
      movers: [...document.querySelectorAll(MOVING_TEXTS)],
      plane,
      flight,
      steps,
      sides,
      boxes,
    };
  };

  /* ---------- Shapes ---------- */

  const heroTexts = () =>
    HERO_TEXTS.map(text => ({ ...text, element: document.querySelector(text.selector) })).filter(
      ({ element }) => element,
    );

  const isText = element => element.getClientRects().length > 0;

  // Each shape: what it depends on, and how it is made
  const makers = [
    {
      keyOf: () =>
        heroTexts().map(({ element }) => [
          ...Object.values(placeOf(element)),
          element.textContent,
          window.getComputedStyle(element).font,
        ]),
      make: () => {
        texts = heroTexts()
          .filter(({ element }) => isText(element))
          .map(text => {
            const { left, top } = placeOf(text.element);
            const ink = readInk(text.element, BACKGROUND);
            return ink && { ...text, ...ink, x: left, y: top };
          })
          .filter(Boolean);
        const points = textPoints(texts, photoShape, count, createRandom(5));
        texts.forEach(text => delete text.ink);
        return points;
      },
    },
    { keyOf: () => 0, make: () => photoShape },
    { keyOf: () => 0, make: () => fingerprintPoints(photoShape, count, createRandom(11), breathe) },
    { keyOf: () => 0, make: () => galaxyPoints(photoShape, count, createRandom(13), breathe) },
    {
      keyOf: ({ flight }) => flight,
      make: () => planePoints(page.flight, photoShape, count, createRandom(3), breathe),
    },
  ];

  const forgetShape = shape =>
    [shape.place, shape.light, shape.leaves]
      .filter(Boolean)
      .forEach(buffer => renderer.deleteBuffer(buffer));

  // Makes the shapes that have changed, or only the first ones
  const build = async (most = makers.length) => {
    const number = ++buildNumber;
    const needed = Math.min(moving ? makers.length : 2, most);
    for (let i = 0; i < needed; i++) {
      await idle();
      if (isGone || number !== buildNumber) {
        return;
      }
      const key = JSON.stringify(makers[i].keyOf(page));
      if (!shapes[i] || shapes[i].key !== key) {
        // The page may be measured again meanwhile: what is still right is not started again
        if (!makings[i] || makings[i].key !== key) {
          makings[i] = { key, points: makers[i].make() };
        }
        const { place, light, leaves } = await makings[i].points;
        if (isGone || number !== buildNumber) {
          return;
        }
        if (shapes[i]) {
          forgetShape(shapes[i]);
        }
        shapes[i] = {
          key,
          place: renderer.createBuffer(place),
          light: renderer.createBuffer(light),
          leaves: leaves && renderer.createBuffer(leaves),
        };
        ways.forEach(way => renderer.deleteWay(way));
        ways = shapes
          .slice(1)
          .map((shape, j) => renderer.createWay(shapes[j], shape, j === 1 ? shapes[0] : null));
        // The frames that waited for this say nothing about the graphics card
        [warmup, slowFor] = [2.5, 0];
      }
      makings[i] = null;
    }
    isReady = true;
  };

  /* ---------- Hero text ---------- */

  // Each letter goes out just as its particles start to leave, from right to left
  const fadeTexts = way => {
    texts.forEach(({ element, left, width, leaves: [first, last] }) => {
      const { style } = element;
      const placeWhere = leave => left + (width * (last - leave)) / (last - first);
      const [solid, gone] = [placeWhere(way + FADE / 2), placeWhere(way - FADE / 2)];
      const isWhole = solid >= left + width || element.matches(':focus-visible');
      const mask = isWhole
        ? ''
        : `linear-gradient(90deg, #000 ${solid.toFixed(1)}px, transparent ${gone.toFixed(1)}px)`;
      if (element.dataset.mask !== mask) {
        element.dataset.mask = mask;
        style.webkitMaskImage = mask;
        style.maskImage = mask;
        style.pointerEvents = !isWhole && gone <= left ? 'none' : '';
      }
    });
  };

  const showTexts = () => {
    fadeTexts(0);
    texts.forEach(({ element }) => delete element.dataset.mask);
  };

  /* ---------- Pictures ---------- */

  // Puts the canvas over the window, or over a part of the page that scrolls along with it
  const placeCanvas = ({ left, top, width, height }, position) =>
    Object.assign(canvas.style, {
      position,
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
      visibility: 'visible',
    });

  const hide = () => {
    canvas.style.visibility = 'hidden';
    renderer.forgetTrail();
  };

  // The boxes with text, in a picture that starts `top` pixels from the top of the page
  const quietAt = (top, height, others) => {
    const near = page.boxes
      .map(box => [box.left, box.top - top, box.right, box.bottom - top])
      .filter(box => box[3] > -120 && box[1] < height + 120);
    const quiet = new Float32Array(MAX_QUIET * 4).fill(-1e4);
    quiet.set([...others, ...near].slice(0, MAX_QUIET).flat());
    return quiet;
  };

  // The boxes around the texts that move, in the window. The room for a text grows as the text
  // comes and closes after it has gone, in about the time the text takes.
  const movingBoxes = seconds =>
    page.movers
      .map(element => {
        const card = element.closest('[data-shown]');
        const target = card ? Number(card.dataset.shown) : 1;
        const was = rooms.has(element) ? rooms.get(element) : target;
        const now = was + (target - was) * (1 - Math.exp(-seconds / 0.22));
        rooms.set(element, now);
        const shown = now < 0.02 ? 0 : now;
        // Most of them are of projects that are not there: those are not looked at
        if (!shown) {
          return null;
        }
        const range = document.createRange();
        range.selectNodeContents(element);
        const box = range.getBoundingClientRect();
        if (!box.width || box.bottom < -120 || box.top > page.height + 120) {
          return null;
        }
        // The number in front of a heading is not part of its contents
        const left = box.left - (element.matches('.numbered-heading') ? 50 : 0);
        const [x, y] = [(left + box.right) / 2, (box.top + box.bottom) / 2];
        return [left, box.top, box.right, box.bottom].map(
          (edge, i) => (i % 2 ? y + (edge - y) * shown : x + (edge - x) * shown),
        );
      })
      .filter(Boolean);

  // The text and the photo, in such a picture. From where the photo is there, `settled` pixels ago,
  // it all moves with the page.
  const openingAt = (top, settled, closer = 1) => {
    const { width, height, photoPlace } = page;
    const size = photoPlace.width * closer;
    return {
      textCorner: [0, -top],
      textMiddle: [width / 2, height * 0.42 - settled],
      photoFrame: [photoPlace.x, photoPlace.y - top, size, size],
      settled,
      dustTop: stackedQuery.matches ? DUST_TOP.stacked : DUST_TOP.wide,
    };
  };

  const drawStill = () => {
    if (!isReady) {
      return;
    }
    showTexts();
    const { width, height: windowHeight, heroEnd, photoPlace, steps } = page;
    const top = Math.max(photoPlace.y - photoPlace.height / 2 - LOOSE_MARGIN, 0);
    // Below it too: there is dust there
    const height = photoPlace.y + photoPlace.height / 2 + photoPlace.width * 0.35 - top;
    const opening = openingAt(top, top - steps[0][1]);
    placeCanvas({ left: 0, top, width, height }, 'absolute');
    renderer.forgetTrail();
    renderer.render({
      width,
      height,
      windowHeight,
      array: ways[0],
      count,
      personCount,
      outline,
      values: {
        ...opening,
        // The hero is right above, and stays: the dust is gone before it
        dustTop: Math.min(opening.dustTop, (photoPlace.y - heroEnd) / photoPlace.width - 0.42),
        morph: 1,
        pointer: [0, 0, 0],
        cards: [-1e4, -1e4, -1e4, -1e4],
        through: 0,
      },
      // Not under the hero either: its text is still there
      quiet: quietAt(top, height, [[0, -1e4, width, heroEnd - top]]),
      looks: { fromLook: [1, 0, 2], toLook: [1, 0, 1] },
      time: 0,
      seconds: 0,
      speed: 0,
      scrolled: 0,
      isFilm: false,
    });
  };

  const drawMoving = (seconds, speed, scroll, scrolled) => {
    const { width, height, fingerprint, galaxy, cards, plane, steps, sides } = page;
    const step = Math.min(Math.floor(progress), ways.length - 1);
    const morph = Math.min(progress - step, 1);
    // The camera goes round the galaxy while the cards go by: from above it down to its side,
    // and closer
    const [lean, turned] = [0.78 + 0.44 * flown, -0.12 - 0.3 * flown];
    const galaxySize = galaxy.size * (1 + 0.22 * flown);
    // The camera comes closer while the photo is left behind
    const closer = step === 1 ? 1 + 0.25 * morph : 1;
    const opening = openingAt(scroll, Math.max(scroll - steps[0][1], 0), closer);
    const stops = [
      { frame: [0, -scroll, 1, 1], look: [1, 0, 2], veil: [0, 8] },
      { frame: opening.photoFrame, look: [1, 0, 1], veil: [0, 8] },
      {
        frame: [fingerprint.x, fingerprint.y, fingerprint.size, fingerprint.size],
        look: [1, 0, 0],
        // On a phone there is text all over it
        veil: [stackedQuery.matches ? 0.15 : 0.17, 90],
      },
      {
        frame: [galaxy.x, galaxy.y, galaxySize, galaxySize],
        look: [1, 1, 0],
        veil: [0.07, 56],
      },
      {
        frame: [plane.x, plane.y - scroll, plane.size, plane.size],
        look: [1, 0, 0],
        veil: [0, 24],
      },
    ];
    const [from, to] = [stops[step], stops[step + 1]];

    const fixed = sides.map(({ left, top, right, bottom }) => [left, top, right, bottom]);

    // The browser scrolls the page before the next picture is ready. Until then the text, the photo
    // and the plane have to move with the page, the shapes of the window have to stay.
    const isOfPage = [0, 1, 4].includes(morph < 0.5 ? step : step + 1);
    const top = isOfPage ? scroll : 0;
    placeCanvas({ left: 0, top, width, height }, isOfPage ? 'absolute' : 'fixed');
    renderer.render({
      width,
      height,
      windowHeight: height,
      array: ways[step],
      count,
      personCount,
      outline,
      values: {
        ...opening,
        fromFrame: from.frame,
        toFrame: to.frame,
        fromVeil: from.veil,
        toVeil: to.veil,
        fromMiddle: from.frame.slice(0, 2),
        morph,
        swirl: 110,
        pointer: [pointer.x, pointer.y, pointer.strength],
        tilt: [Math.cos(lean), Math.sin(lean), Math.cos(turned), Math.sin(turned)],
        cards: cards
          ? [
            cards.left,
            cards.top - scroll,
            cards.left + cards.width,
            cards.top + cards.height - scroll,
          ]
          : [-1e4, -1e4, -1e4, -1e4],
        // On a phone the text fills the window: without them there would be nothing to follow
        through: stackedQuery.matches ? 0.2 * clamp((1 - progress) * 4) : 0,
      },
      quiet: quietAt(scroll, height, [...fixed, ...movingBoxes(seconds)]),
      looks: { fromLook: from.look, toLook: to.look },
      time,
      seconds,
      speed,
      scrolled,
      isFilm: true,
    });
  };

  const update = seconds => {
    const scroll = window.scrollY;
    const { steps, height } = page;
    const towards = (value, target, duration) =>
      value + (target - value) * (1 - Math.exp(-seconds / duration));
    const target = steps.reduce(
      (sum, [start, end]) => sum + clamp((scroll - start) / Math.max(end - start, 1)),
      0,
    );
    // After a jump the page is in its new place at once
    const isJump = progress === null || Math.abs(scroll - lastScroll) > height / 2;
    const before = isJump ? target : progress;
    progress = towards(before, target, 0.14);
    if (Math.abs(progress - target) < 0.0005) {
      progress = target;
    }
    // The galaxy is whole between the end of one change and the start of the next
    const [whole, leaving] = [steps[2][1], steps[3][0]];
    const through = clamp((scroll - whole) / Math.max(leaving - whole, 1));
    flown = isJump ? through : towards(flown, through, 0.3);
    const scrolled = isJump ? 0 : scroll - lastScroll;
    lastScroll = scroll;
    time += seconds;
    pointer.strength = towards(pointer.strength, pointer.target, 0.2);

    fadeTexts(Math.min(progress, 1) * OPEN);
    if (!progress || !isReady) {
      hide();
      return false;
    }
    const speed = seconds ? Math.abs(progress - before) / seconds : 0;
    // The way to the photo is only a part of one
    drawMoving(seconds, progress < 1 ? speed * OPEN : speed, scroll, scrolled);
    return true;
  };

  // Gives up some quality when the frames keep coming slowly, and the motion when that is not enough
  const checkSpeed = seconds => {
    if (seconds > 0.25 || makings.some(Boolean)) {
      return; // the page was busy or in the background
    }
    if (warmup > 0) {
      warmup -= seconds;
      return;
    }
    const isLast = renderer.getLevel() === LAST_LEVEL;
    const isSlow = seconds > (isLast ? 0.05 : 0.028);
    slowFor = isSlow ? slowFor + seconds : Math.max(0, slowFor - seconds * 0.5);
    if (slowFor > 1.5) {
      [warmup, slowFor] = [2.5, 0];
      if (isLast) {
        onStop('slow');
      } else {
        renderer.lowerLevel();
      }
    }
  };

  const tick = now => {
    request = window.requestAnimationFrame(tick);
    const seconds = lastTime ? (now - lastTime) / 1000 : 0;
    lastTime = now;
    if (update(Math.min(seconds, 0.1))) {
      checkSpeed(seconds);
    }
  };

  const run = () => {
    window.cancelAnimationFrame(request);
    request = 0;
    lastTime = 0;
    if (isGone) {
      return;
    }
    if (moving && !document.hidden) {
      request = window.requestAnimationFrame(tick);
    } else if (!moving) {
      drawStill();
    }
  };

  const refresh = async () => {
    measure();
    await build();
    if (!moving && !isGone) {
      drawStill();
    }
  };
  const onResize = () => {
    clearTimeout(measureTimeout);
    measureTimeout = setTimeout(refresh, 100);
  };
  const onPointerMove = event => {
    if (event.pointerType === 'mouse') {
      Object.assign(pointer, { x: event.clientX, y: event.clientY, target: 1 });
    }
  };
  const onPointerLeave = () => {
    pointer.target = 0;
  };
  const onLost = () => onStop('lost');

  canvas.addEventListener('webglcontextlost', onLost);
  canvas.style.visibility = 'hidden';
  measure();
  // The text and the photo are enough to start with. The other shapes come with the first resize
  // that is observed, which is at once.
  await build(2);

  const resizes = new ResizeObserver(onResize);
  [document.querySelector('#content'), ...sideElements].forEach(it => resizes.observe(it));
  // The hero text comes in after the page
  const arrivals = new MutationObserver(onResize);
  arrivals.observe(document.querySelector('#hero'), { childList: true });
  window.addEventListener('resize', onResize);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onPointerLeave);
  document.addEventListener('visibilitychange', run);
  document.fonts.addEventListener('loadingdone', onResize);

  return {
    setMoving: value => {
      moving = value;
      run();
      refresh();
    },
    destroy: () => {
      isGone = true;
      window.cancelAnimationFrame(request);
      clearTimeout(measureTimeout);
      resizes.disconnect();
      arrivals.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', run);
      document.fonts.removeEventListener('loadingdone', onResize);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.style.visibility = 'hidden';
      showTexts();
      ways.forEach(way => renderer.deleteWay(way));
      shapes.forEach(forgetShape);
      renderer.destroy();
    },
  };
};
