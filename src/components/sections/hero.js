import React, { useState, useEffect } from 'react';
import { TransitionGroup } from 'react-transition-group';
import styled from 'styled-components';
import { email } from '@config';
import { navDelay, loaderDelay } from '@utils';
import { Transition } from '@components';
import { usePrefersReducedMotion } from '@hooks';

const StyledHeroSection = styled.section`
  ${({ theme }) => theme.mixins.flexCenter};
  flex-direction: column;
  align-items: flex-start;
  min-height: 100vh;
  padding: 0;

  @media (max-width: 480px) and (min-height: 700px) {
    padding-bottom: 10vh;
  }

  h1 {
    margin: 0 0 30px 4px;
    color: var(--green);
    font-family: var(--font-mono);
    font-size: clamp(var(--fz-sm), 5vw, var(--fz-md));
    font-weight: 400;

    @media (max-width: 480px) {
      margin: 0 0 20px 2px;
    }
  }

  /* The letters go out behind a mask as the page is scrolled, see utils/particles.js. It ends with
     the box: this leaves room for what stands out of the line. */
  .big-heading {
    margin: -0.1em 0 -0.2em;
    padding: 0.1em 0 0.2em;
  }

  h3.big-heading {
    margin-top: calc(10px - 0.1em);
    color: var(--slate);
    line-height: 0.9;
  }

  /* Twice the class: p:last-child in GlobalStyle weighs as much as one, and would take the margin
     away whenever its styles come after these. */
  && p {
    margin: 20px 0 0;
    max-width: 540px;
  }

  .hero-location {
    color: var(--light-slate);
    font-family: var(--font-mono);
    font-size: var(--fz-sm);
  }

  .hero-links {
    display: flex;
    flex-wrap: wrap;
    gap: 15px;
    margin-top: 40px;
  }

  .resume-link,
  .email-link {
    ${({ theme }) => theme.mixins.bigButton};
  }
`;

const Hero = () => {
  const [isMounted, setIsMounted] = useState(false);
  const prefersReducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    if (prefersReducedMotion) {
      return;
    }

    const timeout = setTimeout(() => setIsMounted(true), navDelay);
    return () => clearTimeout(timeout);
  }, []);

  const one = <h1>Hi, my name is</h1>;
  const two = <h2 className="big-heading">Răzvan Bibarț</h2>;
  const three = <h3 className="big-heading">Information Security Engineer</h3>;
  const four = (
    <p>
      I work in incident response, security architecture, identity and security automation.
    </p>
  );
  const five = <p className="hero-location">Timișoara, Romania · Remote</p>;
  const six = (
    <div className="hero-links">
      <a href="/resume.pdf" target="_blank" rel="noopener noreferrer" className="resume-link">
        View Resume
      </a>
      <a href={`mailto:${email}`} className="email-link">
        Get In Touch
      </a>
    </div>
  );

  const items = [one, two, three, four, five, six];

  return (
    <StyledHeroSection id="hero">
      {prefersReducedMotion ? (
        <>
          {items.map((item, i) => (
            <div key={i}>{item}</div>
          ))}
        </>
      ) : (
        <TransitionGroup component={null}>
          {isMounted &&
            items.map((item, i) => (
              <Transition key={i} classNames="fadeup" timeout={loaderDelay}>
                <div style={{ transitionDelay: `${i * 50}ms` }}>{item}</div>
              </Transition>
            ))}
        </TransitionGroup>
      )}
    </StyledHeroSection>
  );
};

export default Hero;
