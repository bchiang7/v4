const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const DURATION = 380;

const isStill = () =>
  document.documentElement.dataset.motion === 'off' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Mixes the letters of a word up for a moment and puts them back one by one, from the left.
 * For words in the monospaced font, which keep their width; the element that holds the word
 * needs an aria-label, so that screen readers never get the mixed letters.
 */
export const scramble = (element, word) => {
  if (isStill() || element.dataset.scrambling) {
    return;
  }

  element.dataset.scrambling = 'true';
  const text = element.firstChild;
  const start = performance.now();
  const step = now => {
    const settled = Math.floor(((now - start) / DURATION) * word.length);
    if (settled >= word.length) {
      text.nodeValue = word;
      delete element.dataset.scrambling;
      return;
    }
    text.nodeValue = [...word]
      .map((letter, i) =>
        i < settled ? letter : LETTERS[Math.floor(Math.random() * LETTERS.length)],
      )
      .join('');
    window.requestAnimationFrame(step);
  };
  window.requestAnimationFrame(step);
};
