import React from 'react';
import { graphql, useStaticQuery } from 'gatsby';
import { getImage, getSrc } from 'gatsby-plugin-image';
import { Hero } from '@components';

const STYLE = `
  .loader { display: none !important; }
  body.hidden { overflow: auto !important; }
  .without-script { max-width: 1000px; margin: 0 auto; padding: 0 25px 100px; }
  .without-script > img { display: block; width: 300px; max-width: 100%; height: auto; }
`;

/**
 * What a visitor without JavaScript gets instead of the loader: the introduction and the photo.
 * A plain img, because the image components bring a noscript of their own, which cannot be nested.
 */
const NoScript = () => {
  const { photo } = useStaticQuery(graphql`
    query {
      photo: file(sourceInstanceName: { eq: "images" }, relativePath: { eq: "IMG_0922.jpeg" }) {
        childImageSharp {
          gatsbyImageData(width: 500, quality: 90, formats: [JPG])
        }
      }
    }
  `);
  const { width, height } = getImage(photo);

  return (
    <noscript>
      <style dangerouslySetInnerHTML={{ __html: STYLE }} />
      <div className="without-script">
        <Hero />
        <img src={getSrc(photo)} width={width} height={height} alt="Portrait of Răzvan Bibarț" />
      </div>
    </noscript>
  );
};

export default NoScript;
