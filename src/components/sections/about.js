import React, { useEffect, useRef } from 'react';
import { StaticImage } from 'gatsby-plugin-image';
import styled from 'styled-components';
import { srConfig } from '@config';
import sr from '@utils/sr';
import { usePrefersReducedMotion } from '@hooks';

const StyledAboutSection = styled.section`
  max-width: 1100px;

  .inner {
    display: grid;
    grid-template-columns: 3fr 2fr;
    grid-gap: 50px;

    @media (max-width: 768px) {
      display: block;
    }
  }
`;
const StyledText = styled.div`
  .skills-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-gap: 20px 25px;
    margin: 30px 0 0 0;

    @media (max-width: 480px) {
      grid-template-columns: 1fr;
    }

    dt {
      margin-bottom: 5px;
      color: var(--green);
      font-family: var(--font-mono);
      font-size: var(--fz-xs);
    }

    dd {
      margin: 0;
      font-size: var(--fz-md);
    }
  }

  /* More room, for the text to be as tall as the person next to it; see measure() in particles.js */
  @media (min-width: 769px) {
    .skills-list {
      grid-row-gap: 36px;
      margin-top: 44px;
    }
  }
`;
const StyledPic = styled.div`
  position: relative;
  max-width: 300px;

  /* The particles draw the photo here instead; it keeps its place and its description */
  html[data-particles] & .wrapper {
    opacity: 0;
  }

  @media (max-width: 768px) {
    margin: 50px auto 0;
    max-width: 480px;
  }

  .wrapper {
    ${({ theme }) => theme.mixins.boxShadow};
    display: block;
    position: relative;
    width: 100%;
    border-radius: var(--border-radius);
    background-color: var(--white);

    /*&:hover,
    &:focus {
      background: transparent;
      outline: 0;

      &:after {
        top: 15px;
        left: 15px;
      }

      .img {
        filter: none;
        mix-blend-mode: normal;
      }
    }*/

    .img {
      position: relative;
      border-radius: var(--border-radius);
      mix-blend-mode: multiply;
     /* filter: grayscale(100%) contrast(1);*/
      transition: var(--transition);
    }

    &:before,
    &:after {
      content: '';
      display: block;
      position: absolute;
      width: 100%;
      height: 100%;
      border-radius: var(--border-radius);
      transition: var(--transition);
    }

    &:before {
      top: 0;
      left: 0;
      background-color: var(--navy);
      mix-blend-mode: screen;
    }

    &:after {
      border: 2px solid var(--green);
      top: 20px;
      left: 20px;
      z-index: -1;
    }
  }
`;

const About = () => {
  const revealContainer = useRef(null);
  const prefersReducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    if (prefersReducedMotion) {
      return;
    }

    sr.reveal(revealContainer.current, srConfig());
  }, []);

  const skills = [
    {
      group: 'Incident response',
      items: 'incident handling, tabletop exercises, business continuity, open source intelligence',
    },
    {
      group: 'AI security',
      items: 'AI agents, secure use of language models, AI risk evaluation',
    },
    {
      group: 'Architecture & cloud',
      items: 'security architecture, cloud security, system and network hardening',
    },
    {
      group: 'Identity & Zero Trust',
      items: 'access management, multi-factor authentication, privileged access reviews',
    },
    {
      group: 'Monitoring & endpoint',
      items:
        'security monitoring, endpoint protection, data loss prevention, vulnerability management',
    },
    {
      group: 'Automation & development',
      items: 'security automation, scripting, internal tools, web development',
    },
  ];

  return (
    <StyledAboutSection id="about" ref={revealContainer}>
      <h2 className="numbered-heading">About Me</h2>

      <div className="inner">
        <StyledText>
          <div>
            <p>
              I’m an information security engineer based in Timișoara, Romania. I&nbsp;joined
              Bitdefender in 2019 as a system administrator and moved to information security in
              2021.
            </p>
            <p>
              I work mainly on incident response, security architecture and identity, and I&nbsp;use
              AI agents and scripting to automate recurring tasks.
            </p>
          </div>

          <dl className="skills-list">
            {skills.map(({ group, items }) => (
              <div key={group}>
                <dt>{group}</dt>
                <dd>{items}</dd>
              </div>
            ))}
          </dl>
        </StyledText>

        <StyledPic className="portrait">
          <div className="wrapper">
            <StaticImage
              className="img"
              src="../../images/IMG_0922.jpeg"
              width={500}
              quality={95}
              formats={['AUTO', 'WEBP', 'AVIF']}
              alt="Portrait of Răzvan Bibarț"
            />
          </div>
        </StyledPic>
      </div>
    </StyledAboutSection>
  );
};

export default About;
