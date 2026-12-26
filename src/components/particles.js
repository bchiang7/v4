import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { usePrefersReducedMotion } from '@hooks';

/* Hidden until something is drawn on it, see placeCanvas() in utils/particles.js: before that it is
   a small black rectangle */
const StyledCanvas = styled.canvas`
  visibility: hidden;
  position: fixed;
  top: 0;
  left: 0;
  z-index: -1;
  pointer-events: none;
`;

/* At the very edge, next to the line under the email address, where nothing scrolls under it. At
   the top of the page nothing moves yet, so there it only shows when it has the focus. Small screens have no such margin: there the
   switch is on the page, under the photo. */
const StyledSwitch = styled.button`
  ${({ theme }) => theme.mixins.flexCenter};
  position: fixed;
  right: 14px;
  bottom: 20px;
  z-index: 10;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--lightest-navy);
  border-radius: 50%;
  background-color: var(--navy);
  color: var(--light-slate);
  transition: var(--transition);

  &[data-top='true']:not(:focus) {
    opacity: 0;
    pointer-events: none;
  }

  &:hover,
  &:focus {
    border-color: var(--green);
    color: var(--green);
  }

  svg {
    width: 12px;
    height: 12px;
    fill: currentColor;
  }

  @media (max-width: 1080px) {
    right: 4px;
  }
  @media (max-width: 768px) {
    position: absolute;
    top: calc(100% + 10px);
    right: auto;
    bottom: auto;
    left: calc(50% - 16px);
  }
`;

const SMALL_SCREEN = '(max-width: 768px)';
const STORAGE_KEY = 'motion';

// The visitor's own choice, if there is one: 'on' or 'off'
const readChoice = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    return null;
  }
};

const saveChoice = choice => {
  try {
    window.localStorage.setItem(STORAGE_KEY, choice);
  } catch (error) {
    // Without storage the choice lasts until the page is closed
  }
};

const useSmallScreen = () => {
  const [isSmall, setIsSmall] = useState(() => window.matchMedia(SMALL_SCREEN).matches);

  useEffect(() => {
    const query = window.matchMedia(SMALL_SCREEN);
    const listener = event => setIsSmall(event.matches);
    query.addListener(listener);
    return () => query.removeListener(listener);
  }, []);

  return isSmall;
};

const useTop = () => {
  const [isTop, setIsTop] = useState(true);

  useEffect(() => {
    const listener = () => setIsTop(window.scrollY < 10);
    listener();
    window.addEventListener('scroll', listener, { passive: true });
    return () => window.removeEventListener('scroll', listener);
  }, []);

  return isTop;
};

/**
 * The hero text and the photo in About made of particles, behind the page. The photo stays as it
 * is until the particles are ready, and comes back when the browser cannot draw them.
 */
const Particles = () => {
  const canvas = useRef(null);
  const [particles, setParticles] = useState(null);
  const [choice, setChoice] = useState(readChoice);
  const prefersReducedMotion = usePrefersReducedMotion();
  const isSmallScreen = useSmallScreen();
  const isTop = useTop();
  const isMoving = choice ? choice === 'on' : !prefersReducedMotion;
  const wasMoving = useRef(isMoving);

  useEffect(() => {
    let isGone = false;
    let created = null;

    const stop = () => {
      if (created) {
        created.destroy();
        created = null;
      }
      setParticles(null);
    };
    const onStop = reason => (reason === 'slow' ? setChoice('off') : stop());

    const start = async () => {
      try {
        const { createParticles } = await import('@utils/particles');
        created = await createParticles(canvas.current, { isMoving: wasMoving.current, onStop });
      } catch (error) {
        return; // the photo stays
      }
      if (isGone) {
        created.destroy();
      } else {
        setParticles(created);
      }
    };

    // The name comes first
    const timeout = setTimeout(start, 300);

    return () => {
      isGone = true;
      clearTimeout(timeout);
      if (created) {
        created.destroy();
      }
    };
  }, []);

  useEffect(() => {
    if (!particles) {
      return;
    }

    // Hides the photo in About, see there
    document.documentElement.dataset.particles = 'on';
    return () => {
      delete document.documentElement.dataset.particles;
    };
  }, [particles]);

  useEffect(() => {
    if (particles) {
      particles.setMoving(isMoving);
    }
    // Only utils/scramble.js reads this, and nothing uses it now
    document.documentElement.dataset.motion = isMoving ? 'on' : 'off';
  }, [particles, isMoving]);

  const toggle = () => {
    const next = isMoving ? 'off' : 'on';
    saveChoice(next);
    setChoice(next);
  };

  const motionSwitch = particles && (
    <StyledSwitch
      type="button"
      role="switch"
      aria-checked={isMoving}
      aria-label="Motion"
      data-top={isTop && !isSmallScreen}
      title={isMoving ? 'Stop the motion' : 'Start the motion'}
      onClick={toggle}>
      <svg viewBox="0 0 12 12" aria-hidden="true">
        <path d={isMoving ? 'M2 1h3v10H2zM7 1h3v10H7z' : 'M2.5 1l8 5-8 5z'} />
      </svg>
    </StyledSwitch>
  );

  return (
    <>
      <StyledCanvas ref={canvas} aria-hidden="true" />
      {motionSwitch && isSmallScreen
        ? createPortal(motionSwitch, document.querySelector('#about .portrait'))
        : motionSwitch}
    </>
  );
};

export default Particles;
