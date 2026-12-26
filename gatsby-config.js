const config = require('./src/config');

module.exports = {
  siteMetadata: {
    title: 'Răzvan Bibarț',
    description:
      'Information Security Engineer in Timișoara, Romania. Incident response, security architecture, identity and automation.',
    siteUrl: 'https://razvanbibart.com', 
    image: '/og.png', 
    twitterUsername: '@bibartr',
  },
  plugins: [
    `gatsby-plugin-styled-components`,
    `gatsby-plugin-image`,
    `gatsby-plugin-sharp`,
    `gatsby-transformer-sharp`,
    {
      resolve: `gatsby-plugin-sitemap`,
      options: {
        output: `/`, 
        query: `
          {
            site {
              siteMetadata {
                siteUrl
              }
            }
            allSitePage {
              nodes {
                path
              }
            }
          }
        `,
        resolvePages: ({ allSitePage: { nodes } }) =>
          nodes.map(node => {
            const path = node.path;
            let priority = 0.5; // default priority
            let changefreq = 'monthly';

            if (path === '/') {
              // Homepage - highest priority
              priority = 1.0;
              changefreq = 'weekly';
            } else if (path === '/about/' || path === '/projects/' || path === '/archive/') {
              // Important pages
              priority = 0.9;
              changefreq = 'weekly';
            } else if (path.startsWith('/projects/') && path !== '/projects/') {
              // Blog posts and individual projects
              priority = 0.8;
              changefreq = 'monthly';
            } else if (path.startsWith('/jobs/')) {
              // Job pages
              priority = 0.6;
              changefreq = 'monthly';
            } else {
              // Other pages
              priority = 0.5;
              changefreq = 'yearly';
            }

            return {
              path,
              priority,
              changefreq,
            };
          }),
        serialize: ({ path, priority, changefreq }) => ({
          url: `https://razvanbibart.com${path}`,
          changefreq,
          priority,
        }),
      },
    },
    {
      resolve: `gatsby-plugin-robots-txt`,
      options: {
        host: null,
        policy: [{ 
          userAgent: '*', 
          allow: '/',
          disallow: ['/__gatsby/', '/page-data/', '/static/'],
        }],
        sitemap: 'https://razvanbibart.com/sitemap-index.xml',
      },
    },
    {
      resolve: `gatsby-plugin-manifest`,
      options: {
        name: 'RazvanBibart',
        short_name: 'RazvanBibart',
        start_url: '/',
        background_color: config.colors.darkNavy,
        theme_color: config.colors.navy,
        display: 'minimal-ui',
        icon: 'src/images/logo.png',
      },
    },
    `gatsby-plugin-offline`,
    {
      resolve: `gatsby-source-filesystem`,
      options: { name: `images`, path: `${__dirname}/src/images` },
    },
    {
      resolve: `gatsby-source-filesystem`,
      options: { name: `content`, path: `${__dirname}/content/` },
    },
    {
      resolve: `gatsby-source-filesystem`,
      options: { name: `projects`, path: `${__dirname}/content/projects` },
    },
    {
      resolve: `gatsby-transformer-remark`,
      options: {
        plugins: [
          {
            resolve: 'gatsby-remark-external-links',
            options: { target: '_blank', rel: 'nofollow noopener noreferrer' },
          },
          {
            resolve: 'gatsby-remark-images',
            options: { maxWidth: 700, linkImagesToOriginal: true, quality: 90, tracedSVG: { color: config.colors.green } },
          },
          { resolve: 'gatsby-remark-code-titles' },
          {
            resolve: `gatsby-remark-prismjs`,
            options: {
              classPrefix: 'language-',
              showLineNumbers: false,
              inlineCodeMarker: null,
              aliases: {},
              noInlineHighlight: false,
            },
          },
        ],
      },
    },
    {
      resolve: `gatsby-plugin-google-analytics`,
      options: { trackingId: 'G-BDHHGZC264', head: true, anonymize: true },
    },
  ],
};
