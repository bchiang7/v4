import React, { useEffect, useRef, useState } from 'react';
import { useStaticQuery, graphql } from 'gatsby';
import { GatsbyImage, getImage } from 'gatsby-plugin-image';
import styled from 'styled-components';
import { srConfig } from '@config';
import sr from '@utils/sr';
import { Icon } from '@components/icons';
import { usePrefersReducedMotion } from '@hooks';

// The film: how much of the window's height is scrolled from one project to the next
const CUT = 55;
// Fast at first, then a long way to rest
const EASE = 'cubic-bezier(0.19, 1, 0.22, 1)';
// --lightest-slate as a hairline
const LINE = 'rgba(204, 214, 246, 0.14)';

const StyledProjectsSection = styled.section`
  max-width: 1100px;

  .counter,
  .reel {
    display: none;
  }

  /* Without the film it is a list, a project a row, with nothing behind the rows but the page */
  .projects-grid {
    ${({ theme }) => theme.mixins.resetList};
    border-top: 1px solid ${LINE};
  }

  .project {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) minmax(0, 1.2fr) 136px;
    grid-template-rows: auto 1fr;
    grid-template-areas:
      'index title description cover'
      'index address description cover';
    gap: 10px 28px;
    position: relative;
    padding: 28px 0;
    border-bottom: 1px solid ${LINE};

    @media (max-width: 768px) {
      grid-template-columns: 30px minmax(0, 1fr) 96px;
      grid-template-rows: auto;
      grid-template-areas:
        'index title cover'
        'index description description'
        'index address address';
      gap: 12px 14px;
    }

    &:hover,
    &:focus-within {
      .project-title a {
        color: var(--green);
      }
      .project-address svg {
        transform: translate(2px, -2px);
      }
    }
  }

  /* The two halves of a project in the film. In the list their parts are placed one by one. */
  .project-lead,
  .project-side {
    display: contents;
  }

  .project-index {
    grid-area: index;
    color: var(--green);
    font-family: var(--font-mono);
    font-size: var(--fz-xs);
    line-height: 30px;
  }

  .project-title {
    grid-area: title;
    margin: 0;
    font-size: clamp(22px, 2.4vw, 28px);
    line-height: 30px;

    /* The link covers the whole row */
    a {
      position: static;

      &:after {
        content: '';
        position: absolute;
        z-index: 1;
        top: 0;
        right: 0;
        bottom: 0;
        left: 0;
      }
    }
  }

  .project-description {
    grid-area: description;
    color: var(--light-slate);
    font-size: 17px;

    p {
      margin: 0;
    }
  }

  .project-address {
    display: flex;
    grid-area: address;
    align-items: center;
    align-self: start;
    color: var(--slate);
    font-family: var(--font-mono);
    font-size: var(--fz-xs);
    line-height: 1.5;

    svg {
      width: 14px;
      height: 14px;
      margin-left: 8px;
      transition: transform 0.25s;
    }
  }

  .project-cover {
    display: block;
    grid-area: cover;
    align-self: start;
    aspect-ratio: 16 / 10;
    border-radius: 6px;
    overflow: hidden;

    .gatsby-image-wrapper {
      display: block;
      height: 100%;
    }
  }

  /* The film, where the page moves: the section stays in the window while its projects follow
     one another, as the titles of a film do. Each has its name large in the lower left and its
     picture and a few words on the right; the galaxy behind the page has the rest, see
     utils/particles.js. Which one is on depends on how far the page is scrolled; how one goes and
     the next comes does not: a name by its words from under a line, a picture from under an edge. */
  &[data-film='on'] {
    max-width: 1400px;
    height: calc(100vh + var(--cuts) * ${CUT}vh);
    padding: 0;

    .stage {
      position: sticky;
      top: 0;
      height: 100vh;
      /* On a phone: what is left of the window when the browser shows its bars */
      height: 100svh;
    }

    .numbered-heading {
      position: absolute;
      z-index: 2;
      top: clamp(76px, 12vh, 120px);
      left: 0;
      margin: 0;
    }

    /* What is always there comes when the film starts, whatever the heading was told as part
       of the list */
    .numbered-heading,
    .counter,
    .reel {
      opacity: 0 !important;
      transform: none !important;
      transition: opacity 0.9s !important;
    }
    &[data-started] {
      .numbered-heading,
      .counter,
      .reel {
        opacity: 1 !important;
      }
    }

    /* Which project it is, of how many: the number turns like that of a counter */
    .counter {
      display: flex;
      position: absolute;
      top: calc(clamp(76px, 12vh, 120px) + 9px);
      right: 0;
      color: var(--slate);
      font-family: var(--font-mono);
      font-size: var(--fz-sm);
      line-height: 1.5em;
      letter-spacing: 0.14em;
      white-space: pre;

      .counter-now {
        height: 1.5em;
        color: var(--green);
        overflow: hidden;

        span {
          display: block;
        }
        > span {
          transform: translateY(calc(var(--now) * -1.5em));
          transition: transform 0.9s ${EASE};
        }
      }
    }

    .projects-grid {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      border: 0;
    }

    .project {
      grid-template-columns: minmax(0, 1fr) clamp(300px, 31vw, 500px);
      grid-template-rows: none;
      grid-template-areas: none;
      align-items: end;
      gap: 0 clamp(40px, 6vw, 110px);
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      padding: 0 0 clamp(84px, 13vh, 124px);
      border: 0;
      pointer-events: none;

      &[data-state='on'] {
        z-index: 1;

        .project-lead,
        .project-side {
          pointer-events: auto;
        }
      }
    }

    .project-lead,
    .project-side {
      display: block;
    }
    .project-side {
      grid-column: 2;
    }

    /* The counter says which it is */
    .project-index {
      display: none;
    }

    /* The small parts come up a little and out of nothing: the address before the name, the
       words about the project after it */
    .project-address,
    .project-description {
      opacity: 0;
      transform: translateY(18px);
      transition: opacity 0.3s, transform 0.5s ${EASE};
    }
    .project[data-state='past'] {
      .project-address,
      .project-description {
        transform: translateY(-18px);
      }
    }
    .project[data-state='on'] {
      .project-address,
      .project-description {
        opacity: 1;
        transform: none;
        transition: opacity 0.8s 0.12s, transform 1s ${EASE} 0.12s;
      }
      .project-description {
        transition-delay: 0.4s;
      }
    }

    .project-address {
      display: inline-flex;
      margin-bottom: 20px;
      color: var(--green);
      font-size: var(--fz-sm);
      letter-spacing: 0.06em;

      &:hover svg {
        transform: translate(2px, -2px);
      }
    }

    .project-title {
      /* Its last line is on the line of the last words about the project */
      margin-bottom: -0.1em;
      font-size: clamp(42px, 5.6vw, 92px);
      line-height: 1.02;
      letter-spacing: -0.025em;

      a {
        display: inline;

        &:after {
          content: none;
        }
      }
    }
    .project[data-long] .project-title {
      font-size: clamp(32px, 3.7vw, 60px);
      line-height: 1.06;
    }

    /* Each word of the name is behind a window of its own size, and comes into it from below */
    .word {
      display: inline-block;
      margin: -0.06em -0.04em -0.16em;
      padding: 0.06em 0.04em 0.16em;
      overflow: hidden;
      vertical-align: top;

      span {
        display: inline-block;
        transform: translateY(118%);
        transition: transform 0.55s ${EASE} calc(var(--w) * 25ms);
        will-change: transform;
      }
    }
    .project[data-state='past'] .word span {
      transform: translateY(-118%);
    }
    .project[data-state='on'] .word span {
      transform: none;
      transition: transform 1.1s ${EASE} calc(0.14s + var(--w) * 70ms);
    }

    /* The picture is flat and sharp. It is uncovered from its lower edge up while it comes
       closer, and covered the same way when it goes. */
    .project-cover {
      position: relative;
      margin-bottom: 24px;
      border-radius: 10px;
      clip-path: inset(100% 0 0 0 round 10px);
      transition: clip-path 0.6s ${EASE};

      &:after {
        content: '';
        position: absolute;
        top: 0;
        right: 0;
        bottom: 0;
        left: 0;
        border: 1px solid ${LINE};
        border-radius: inherit;
      }

      .gatsby-image-wrapper {
        transform: scale(1.22);
        transition: transform 1.7s ${EASE};
      }
    }
    .project[data-state='past'] .project-cover {
      clip-path: inset(0 0 100% 0 round 10px);
    }
    .project[data-state='on'] .project-cover {
      clip-path: inset(0 0 0 0 round 10px);
      transition: clip-path 1.2s ${EASE} 0.1s;

      .gatsby-image-wrapper {
        transform: none;
      }
      &:hover .gatsby-image-wrapper {
        transform: scale(1.04);
        transition-duration: 0.7s;
      }
    }

    .project-description {
      font-size: clamp(16px, 1.2vw, 19px);
      line-height: 1.5;
    }

    /* Where in the film it is, and a way to the other projects for those who would rather click */
    .reel {
      display: flex;
      position: absolute;
      z-index: 2;
      bottom: clamp(22px, 5vh, 46px);
      left: -5px;

      button {
        padding: 12px 5px;
        border: 0;
        background: none;
        cursor: pointer;

        &:before {
          content: '';
          display: block;
          width: 26px;
          height: 1px;
          background-color: var(--slate);
          opacity: 0.5;
          transition: width 0.7s ${EASE}, background-color 0.3s, opacity 0.3s;
        }
        &:hover:before {
          opacity: 1;
        }
        &[data-on='true']:before {
          width: 58px;
          background-color: var(--green);
          opacity: 1;
        }
      }
    }

    @media (max-width: 768px) {
      /* The line after the heading ends before the counter */
      .numbered-heading {
        right: 92px;
        width: auto;
      }
      .counter {
        top: calc(clamp(76px, 12vh, 120px) + 5px);
      }

      .project {
        grid-template-columns: minmax(0, 1fr);
        align-content: end;
        row-gap: 20px;
        padding-bottom: clamp(70px, 11vh, 96px);
      }
      .project-side {
        grid-column: 1;
      }

      .project-address {
        margin-bottom: 12px;
      }
      .project-title {
        font-size: clamp(34px, 10.5vw, 56px);
      }
      .project[data-long] .project-title {
        font-size: clamp(26px, 7.4vw, 40px);
      }

      .project-cover {
        aspect-ratio: 16 / 9;
        max-height: 24vh;
        margin-bottom: 16px;
      }
    }
  }
`;

// Where a project leads, in short: 'razvanbibart.com/story'
const getAddress = url => {
  const { hostname, pathname } = new URL(url);
  if (hostname === 'web.archive.org') {
    return 'Archived copy';
  }
  return `${hostname.replace(/^www\./, '')}${pathname.replace(/\/$/, '')}`;
};

const clamp = (value, min = 0, max = 1) => Math.min(Math.max(value, min), max);
const twoDigits = number => String(number).padStart(2, '0');

// Whether the page moves: the visitor's own choice, see components/particles.js, or else what
// their system asks for. Not known before the page is in the browser.
const useMotion = () => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [choice, setChoice] = useState(undefined);

  useEffect(() => {
    const root = document.documentElement;
    const read = () => setChoice(root.dataset.motion || null);
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ['data-motion'] });
    return () => observer.disconnect();
  }, []);

  if (choice === undefined) {
    return undefined;
  }
  return choice ? choice === 'on' : !prefersReducedMotion;
};

const Projects = () => {
  const data = useStaticQuery(graphql`
    query {
      projects: allMarkdownRemark(
        filter: {
          fileAbsolutePath: { regex: "/content/(projects|featured)//" }
          frontmatter: { showInProjects: { ne: false } }
        }
        sort: { fields: [frontmatter___date], order: DESC }
      ) {
        edges {
          node {
            frontmatter {
              title
              cover {
                childImageSharp {
                  gatsbyImageData(width: 700, placeholder: BLURRED, formats: [AUTO, WEBP, AVIF])
                }
              }
              external
            }
            html
          }
        }
      }
    }
  `);

  const section = useRef(null);
  const revealTitle = useRef(null);
  // The project that is on in the film. None before it has started, -1, or after it is over.
  const [current, setCurrent] = useState(-1);
  const prefersReducedMotion = usePrefersReducedMotion();
  const isFilm = useMotion();

  // Those with a picture come first; each group keeps the order of the query
  const hasCover = ({ node }) => Boolean(node.frontmatter.cover);
  const projects = [...data.projects.edges].sort((a, b) => hasCover(b) - hasCover(a));
  const last = projects.length - 1;

  // In the list the heading comes as those of the other sections do. Not in the film: there it
  // does not move with the page, and comes when the film starts.
  useEffect(() => {
    if (prefersReducedMotion || isFilm !== false) {
      return;
    }

    sr.reveal(revealTitle.current, srConfig());
  }, [isFilm]);

  // The film: which project is on follows from how far its section is scrolled
  useEffect(() => {
    if (!isFilm) {
      return;
    }

    let request = 0;

    const update = () => {
      request = 0;
      const { top, height } = section.current.getBoundingClientRect();
      const run = Math.max(height - window.innerHeight, 1);
      // It starts when the section has most of the window, and is over when the next one comes:
      // the last project goes as the others did, and leaves the galaxy to become the plane
      const isStarted = top < window.innerHeight * 0.4;
      const isOver = top + height < window.innerHeight * 0.7;
      setCurrent(isStarted ? (isOver ? last + 1 : Math.round(clamp(-top / run) * last)) : -1);
    };
    const onScroll = () => {
      request = request || window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    return () => {
      window.cancelAnimationFrame(request);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [isFilm, last]);

  // Scrolls the film to a project: to the one that gets the focus, which may not be the one on
  const goTo = i => {
    const { top, height } = section.current.getBoundingClientRect();
    const run = height - window.innerHeight;
    window.scrollTo({ top: window.scrollY + top + (run * i) / Math.max(last, 1) });
  };

  const stateOf = i => (i === current ? 'on' : i < current ? 'past' : 'next');

  return (
    <StyledProjectsSection
      id="projects"
      ref={section}
      data-film={isFilm ? 'on' : 'off'}
      data-started={current >= 0 && current <= last ? '' : undefined}
      style={{ '--cuts': last }}>
      <div className="stage">
        <h2 className="numbered-heading" ref={revealTitle}>
          Side Quests
        </h2>

        <div className="counter" aria-hidden="true">
          <span className="counter-now">
            <span style={{ '--now': clamp(current, 0, last) }}>
              {projects.map(({ node }, i) => (
                <span key={node.frontmatter.external}>{twoDigits(i + 1)}</span>
              ))}
            </span>
          </span>
          <span> / {twoDigits(projects.length)}</span>
        </div>

        <ul className="projects-grid">
          {projects.map(({ node }, i) => {
            const { title, cover, external } = node.frontmatter;
            const link = { href: external, target: '_blank', rel: 'noreferrer' };

            return (
              <li
                key={external}
                className="project"
                // The film only: in the list every project is as it is
                data-state={isFilm ? stateOf(i) : undefined}
                // For the particles, which make room for the text that is there
                data-shown={isFilm ? Number(i === current) : undefined}
                data-long={title.length > 24 ? '' : undefined}>
                <div className="project-lead">
                  <div className="project-index" aria-hidden="true">
                    {twoDigits(i + 1)}
                  </div>

                  <a className="project-address" {...link} tabIndex={-1} aria-hidden="true">
                    {getAddress(external)}
                    <Icon name="External" />
                  </a>

                  <h3 className="project-title">
                    <a {...link} onFocus={isFilm ? () => goTo(i) : undefined}>
                      {title.split(' ').map((word, at) => (
                        <React.Fragment key={at}>
                          {at > 0 && ' '}
                          <span className="word">
                            <span style={{ '--w': at }}>{word}</span>
                          </span>
                        </React.Fragment>
                      ))}
                    </a>
                  </h3>
                </div>

                <div className="project-side">
                  {cover && (
                    // The link is the title: this one, as the address, is for the pointer only
                    <a className="project-cover" {...link} tabIndex={-1} aria-hidden="true">
                      <GatsbyImage
                        image={getImage(cover)}
                        alt={`Preview of the ${title} website`}
                        objectPosition="top"
                      />
                    </a>
                  )}

                  <div
                    className="project-description"
                    dangerouslySetInnerHTML={{ __html: node.html }}
                  />
                </div>
              </li>
            );
          })}
        </ul>

        <div className="reel">
          {projects.map(({ node }, i) => (
            <button
              key={node.frontmatter.external}
              type="button"
              tabIndex={-1}
              aria-label={`Show ${node.frontmatter.title}`}
              data-on={i === current}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
      </div>
    </StyledProjectsSection>
  );
};

export default Projects;
