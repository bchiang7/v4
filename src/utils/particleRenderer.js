/**
 * Draws the particles with WebGL2: the light of all of them is added up, then come the trail, the
 * bloom and a filmic composite. What to draw is decided in particles.js.
 *
 * Adapted from the source of @uxfront/scene 0.8.1 (dist/gl/engine.js),
 * https://github.com/uxfront-com/uxfront, with the same steps and the same values. Its license:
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
import {
  VERTEX_SHADER,
  PARTICLE_FRAG,
  QUAD_VERT,
  TRAIL_FRAG,
  BLOOM_PREFILTER_FRAG,
  BLOOM_DOWN_FRAG,
  BLOOM_UP_FRAG,
  COMPOSITE_FRAG,
} from './particleShaders';

/** Particles at the highest quality. Brightness is normalized to this count. */
const BASE_PARTICLES = 262144;
export const PARTICLES = { high: BASE_PARTICLES, medium: 147456, low: 65536 };
const PIXEL_RATIO = { high: 2, medium: 1.5, low: 1.25 };
// How much of the scenery is drawn: some of it is given up, step by step, when the frames come too
// slowly. The person always stays as sharp and as full.
const LEVELS = [1, 0.7, 0.45, 0.25];
export const LAST_LEVEL = LEVELS.length - 1;

const BLOOM_LEVELS = 5;
const BLOOM_STRENGTH = 0.55;
const THRESHOLD = 0.55;
const KNEE = 0.45;
const EXPOSURE = 1;
const FADE_SECONDS = 1.1;
const FOV = 30;
const EYE = 9.4;
const MAX_BUFFER = 4096;
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

// How much light a particle of size 1 gives, in squares of its diameter: PARTICLE_FRAG added up
const SPRITE_LIGHT = 0.1784;

const damp = (value, target, speed, seconds) =>
  target + (value - target) * Math.exp(-speed * seconds);

const detectQuality = () => {
  if (window.innerWidth < 700) {
    return 'low';
  }
  if (window.matchMedia('(pointer: coarse)').matches) {
    return 'medium';
  }
  return (navigator.hardwareConcurrency || 4) <= 4 ? 'medium' : 'high';
};

const createProgram = (gl, vertex, fragment) => {
  const program = gl.createProgram();
  [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ].forEach(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  });
  gl.linkProgram(program);
  return { program, uniforms: {} };
};

// Waits for the browser to finish compiling without blocking the page
const finishPrograms = async (gl, programs) => {
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const isReady = ({ program }) =>
    gl.isContextLost() || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);
  while (parallel && !programs.every(isReady)) {
    await new Promise(resolve => setTimeout(resolve, 16));
  }
  programs.forEach(({ program, uniforms }) => {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const logs = (gl.getAttachedShaders(program) || []).map(it => gl.getShaderInfoLog(it));
      throw new Error([gl.getProgramInfoLog(program), ...logs].join('\n'));
    }
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
    }
  });
};

/** Rejects when the browser cannot do it, or could only do it without a graphics card. */
export const createRenderer = async (canvas, background) => {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) {
    throw new Error('No WebGL2');
  }
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  if (
    SOFTWARE_RENDERER.test(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  ) {
    throw new Error('No graphics card');
  }

  const particles = createProgram(gl, VERTEX_SHADER, PARTICLE_FRAG);
  const [trail, prefilter, down, up, composite] = [
    TRAIL_FRAG,
    BLOOM_PREFILTER_FRAG,
    BLOOM_DOWN_FRAG,
    BLOOM_UP_FRAG,
    COMPOSITE_FRAG,
  ].map(fragment => createProgram(gl, QUAD_VERT, fragment));
  await finishPrograms(gl, [particles, trail, prefilter, down, up, composite]);

  let isHdr = !!gl.getExtension('EXT_color_buffer_float');
  const maxBuffer = Math.min(MAX_BUFFER, gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const linearBackground = background.map(channel => (channel / 255) ** 2.2);
  const quality = detectQuality();
  const quads = gl.createVertexArray();
  let level = 0;
  let targets = null; // { width, height, scene, trails, bloom }
  let boost = 0; // the length of the trail
  let isFresh = true; // whether there is no trail yet
  let fade = 0; // it all appears slowly, the first time

  /* ---------- Targets ---------- */

  const createTarget = (width, height) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const [format, type] = isHdr ? [gl.RGBA16F, gl.HALF_FLOAT] : [gl.RGBA8, gl.UNSIGNED_BYTE];
    gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { buffer, texture, width, height };
  };

  const deleteTarget = ({ buffer, texture }) => {
    gl.deleteFramebuffer(buffer);
    gl.deleteTexture(texture);
  };

  const forgetTargets = () => {
    if (targets) {
      [targets.scene, ...targets.trails, ...targets.bloom].forEach(deleteTarget);
      targets = null;
    }
  };

  if (isHdr) {
    const probe = createTarget(4, 4);
    isHdr = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    deleteTarget(probe);
  }

  const resize = (cssWidth, cssHeight) => {
    const wanted = Math.min(window.devicePixelRatio || 1, PIXEL_RATIO[quality]);
    const ratio = Math.min(wanted, maxBuffer / Math.max(cssWidth, cssHeight));
    const width = Math.max(1, Math.round(cssWidth * ratio));
    const height = Math.max(1, Math.round(cssHeight * ratio));
    if (!targets || targets.width !== width || targets.height !== height) {
      canvas.width = width;
      canvas.height = height;
      forgetTargets();
      const bloom = [];
      for (let i = 1; i <= BLOOM_LEVELS; i++) {
        bloom.push(createTarget(Math.max(1, width >> i), Math.max(1, height >> i)));
      }
      const [scene, ...trails] = Array.from({ length: 3 }, () => createTarget(width, height));
      targets = { width, height, scene, trails, bloom };
      isFresh = true;
    }
    return ratio;
  };

  /* ---------- Drawing ---------- */

  const drawQuad = ({ program, uniforms }, target, textures, values) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.buffer : null);
    const { width, height } = target || targets;
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    Object.entries(textures).forEach(([name, { texture }], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(uniforms[name], unit);
    });
    Object.entries(values).forEach(([name, value]) => {
      const numbers = [].concat(value);
      gl[`uniform${numbers.length}f`](uniforms[name], ...numbers);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /**
   * One picture, `width` x `height` in CSS pixels. `windowHeight` gives the size of the particles,
   * `values` go to the vertex shader, `speed` (in shapes per second) makes the trail and
   * `scrolled` moves it along with the page. The film look is only for a picture over the window.
   */
  const render = ({
    width,
    height,
    windowHeight,
    array,
    count,
    personCount,
    outline,
    values,
    quiet,
    looks,
    time,
    seconds,
    speed,
    scrolled,
    isFilm,
  }) => {
    const ratio = resize(width, height);
    const { scene, trails, bloom } = targets;
    const pointScale = (windowHeight * ratio) / (2 * Math.tan((FOV * Math.PI) / 360));
    // From the light a particle carries to the brightness of its middle
    const unit = (0.0105 * pointScale) / ratio / EYE;
    const gain = (isHdr ? 1 : 0.6) / (SPRITE_LIGHT * unit * unit);
    fade = isFilm ? Math.min(fade + seconds / FADE_SECONDS, 1) : 1;
    boost = damp(boost, Math.min(speed * 0.9, 0.8), 6, seconds);

    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.buffer);
    gl.viewport(0, 0, scene.width, scene.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const { program, uniforms } = particles;
    gl.useProgram(program);
    gl.uniform2f(uniforms.view, width, height);
    gl.uniform1f(uniforms.ratio, ratio);
    gl.uniform1f(uniforms.time, time);
    gl.uniform1f(uniforms.uPointScale, pointScale);
    gl.uniform1f(uniforms.uIntensity, (BASE_PARTICLES / count) * (isHdr ? 1 : 0.6));
    gl.uniform1f(uniforms.personCount, personCount);
    gl.uniform1f(uniforms.sceneryShare, LEVELS[level]);
    gl.uniform4fv(uniforms.outline, outline);
    gl.uniform4fv(uniforms.quiet, quiet);
    Object.entries(looks).forEach(([name, [brightness, ...rest]]) =>
      gl.uniform3f(uniforms[name], brightness * gain, ...rest),
    );
    Object.entries(values).forEach(([name, value]) => {
      const numbers = [].concat(value);
      gl[`uniform${numbers.length}f`](uniforms[name], ...numbers);
    });
    gl.bindVertexArray(array);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(quads);
    gl.disable(gl.BLEND);

    const [previous, current] = trails;
    trails.reverse();
    drawQuad(
      trail,
      current,
      { uScene: scene, uPrevious: previous },
      { uDecay: isFresh ? 0 : boost, uShift: [0, scrolled / height] },
    );
    isFresh = false;

    drawQuad(
      prefilter,
      bloom[0],
      { uSource: current },
      {
        uTexel: [1 / current.width, 1 / current.height],
        uThreshold: [THRESHOLD, THRESHOLD - KNEE, 2 * KNEE, 0.25 / KNEE],
      },
    );
    const texelOf = source => ({ uTexel: [0.5 / source.width, 0.5 / source.height] });
    for (let i = 1; i < bloom.length; i++) {
      drawQuad(down, bloom[i], { uSource: bloom[i - 1] }, texelOf(bloom[i - 1]));
    }
    gl.enable(gl.BLEND);
    for (let i = bloom.length - 1; i > 0; i--) {
      drawQuad(up, bloom[i - 1], { uSource: bloom[i] }, texelOf(bloom[i]));
    }
    gl.disable(gl.BLEND);

    drawQuad(
      composite,
      null,
      { uScene: current, uBloom: bloom[0] },
      {
        uBloomStrength: BLOOM_STRENGTH,
        uExposure: EXPOSURE,
        uTime: time,
        // uxfront adds 0.012: at rest it would colour the particles, which have to stay white
        uAberration: isFilm ? boost * 0.03 : 0,
        uFade: fade * fade * (3 - 2 * fade),
        uBackground: linearBackground,
        uFilm: +isFilm,
      },
    );
  };

  /* ---------- Shapes ---------- */

  const createBuffer = data => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  };

  // The way from one shape to the next, each { place, light, leaves } as buffers. The photo is open,
  // a part of the way from the text: the way that starts there needs the text too.
  const createWay = (from, to, text) => {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    [
      [from.place, 4],
      [to.place, 4],
      [from.light, 3],
      [to.light, 3],
      [(text || from).leaves, 1],
      [text && text.place, 4],
      [text && text.light, 3],
    ].forEach(([buffer, size], location) => {
      if (buffer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      }
    });
    gl.bindVertexArray(null);
    return array;
  };

  return {
    render,
    createBuffer,
    createWay,
    deleteBuffer: buffer => gl.deleteBuffer(buffer),
    deleteWay: array => gl.deleteVertexArray(array),
    // The trail must not come from another place or another time
    forgetTrail: () => {
      isFresh = true;
      boost = 0;
    },
    count: PARTICLES[quality],
    getLevel: () => level,
    lowerLevel: () => {
      level++;
    },
    destroy: () => {
      forgetTargets();
      gl.deleteVertexArray(quads);
      [particles, trail, prefilter, down, up, composite].forEach(({ program }) =>
        gl.deleteProgram(program),
      );
    },
  };
};
