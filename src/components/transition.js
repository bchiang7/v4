import React, { cloneElement, useRef } from 'react';
import PropTypes from 'prop-types';
import { CSSTransition } from 'react-transition-group';

// A CSSTransition that is told which element it moves. React no longer lets it find that by itself.
// The child is one element, and takes a ref.
const Transition = ({ children, ...props }) => {
  const nodeRef = useRef(null);

  return (
    <CSSTransition {...props} nodeRef={nodeRef}>
      {cloneElement(children, { ref: nodeRef })}
    </CSSTransition>
  );
};

Transition.propTypes = {
  children: PropTypes.element.isRequired,
};

export default Transition;
