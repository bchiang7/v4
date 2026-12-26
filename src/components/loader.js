import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { createDrawable, createTimeline } from 'animejs';
import styled from 'styled-components';
import { IconLoader } from '@components/icons';
import { usePrefersReducedMotion } from '@hooks';

const StyledLoader = styled.div`
  ${({ theme }) => theme.mixins.flexCenter};
  position: fixed;
  top: 0;
  bottom: 0;
  left: 0;
  right: 0;
  width: 100%;
  height: 100%;
  background-color: var(--dark-navy);
  z-index: 99;

  .logo-wrapper {
    width: max-content;
    max-width: 100px;
    transition: var(--transition);
    opacity: ${props => (props.$isMounted ? 1 : 0)};
    svg {
      display: block;
      width: 100%;
      height: 100%;
      margin: 0 auto;
      fill: none;
      user-select: none;
      #B {
        opacity: 0;
      }
    }
  }
`;

const Loader = ({ finishLoading }) => {
  const [isMounted, setIsMounted] = useState(false);
  const prefersReducedMotion = usePrefersReducedMotion();

  const animate = () => {
    const loader = createTimeline({
      onComplete: () => finishLoading(),
    });

    loader
      .add(createDrawable('#logo path'), {
        duration: 450,
        ease: 'inOutQuart',
        draw: ['0 0', '0 1'],
      })
      .add('#logo #B', {
        duration: 150,
        ease: 'inOutQuart',
        opacity: 1,
      })
      .add('#logo', {
        delay: 50,
        duration: 150,
        ease: 'inOutQuart',
        opacity: 0,
        scale: 0.1,
      })
      .add('.loader', {
        duration: 100,
        ease: 'inOutQuart',
        opacity: 0,
        zIndex: -1,
      });
  };

  // The page is not scrolled under the loader
  useEffect(() => {
    document.body.classList.add('hidden');
    return () => document.body.classList.remove('hidden');
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) {
      finishLoading();
      return;
    }

    const timeout = setTimeout(() => setIsMounted(true), 10);
    animate();
    return () => clearTimeout(timeout);
  }, []);

  return (
    <StyledLoader className="loader" $isMounted={isMounted}>
      <div className="logo-wrapper">
        <IconLoader />
      </div>
    </StyledLoader>
  );
};

Loader.propTypes = {
  finishLoading: PropTypes.func.isRequired,
};

export default Loader;
