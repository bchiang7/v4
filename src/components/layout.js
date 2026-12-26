import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled, { StyleSheetManager, ThemeProvider } from 'styled-components';
import { Loader, NoScript, Particles, Nav, Social, Email, Footer } from '@components';
import { GlobalStyle, theme } from '@styles';

// https://medium.com/@chrisfitkin/how-to-smooth-scroll-links-in-gatsby-3dc445299558
if (typeof window !== 'undefined') {
  // eslint-disable-next-line global-require
  require('smooth-scroll')('a[href*="#"]');
}

const StyledContent = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 100vh;
`;

// What a visitor does to scroll the page themselves
const VISITOR_EVENTS = ['wheel', 'touchstart', 'mousedown', 'keydown'];

// Goes to the section again when the height of the page changes, in its first seconds: Side Quests
// becomes a film, which is much taller, only after the page is there, and what is below it moves
// down. Ends at once when the visitor does something.
const keepInView = section => {
  const resizes = new ResizeObserver(() => section.scrollIntoView());
  const stop = () => {
    resizes.disconnect();
    VISITOR_EVENTS.forEach(type => window.removeEventListener(type, stop));
  };

  resizes.observe(document.getElementById('content'));
  VISITOR_EVENTS.forEach(type => window.addEventListener(type, stop, { passive: true }));
  setTimeout(stop, 5000);
};

const Layout = ({ children, location }) => {
  const isHome = location.pathname === '/';
  const [isLoading, setIsLoading] = useState(isHome);

  // Sets target="_blank" rel="noopener noreferrer" on external links
  const handleExternalLinks = () => {
    const allLinks = Array.from(document.querySelectorAll('a'));
    if (allLinks.length > 0) {
      allLinks.forEach(link => {
        if (link.host !== window.location.host) {
          link.setAttribute('rel', 'noopener noreferrer');
          link.setAttribute('target', '_blank');
        }
      });
    }
  };

  useEffect(() => {
    if (isLoading) {
      return;
    }

    if (location.hash) {
      const id = location.hash.substring(1); // location.hash without the '#'
      setTimeout(() => {
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView();
          el.focus();
          keepInView(el);
        }
      }, 0);
    }

    handleExternalLinks();
  }, [isLoading]);

  return (
    <>
      <div id="root">
        <StyleSheetManager enableVendorPrefixes>
          <ThemeProvider theme={theme}>
            <GlobalStyle />

            <a className="skip-to-content" href="#content">
              Skip to Content
            </a>

            {isLoading && isHome ? (
              <>
                <Loader finishLoading={() => setIsLoading(false)} />
                <NoScript />
              </>
            ) : (
              <StyledContent>
                <Nav isHome={isHome} />
                <Social isHome={isHome} />
                <Email isHome={isHome} />
                {isHome && <Particles />}

                <div id="content">
                  {children}
                  <Footer />
                </div>
              </StyledContent>
            )}
          </ThemeProvider>
        </StyleSheetManager>
      </div>
    </>
  );
};

Layout.propTypes = {
  children: PropTypes.node.isRequired,
  location: PropTypes.object.isRequired,
};

export default Layout;
