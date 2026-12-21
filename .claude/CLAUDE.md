# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Node version is pinned in `.nvmrc` (14.16.0, run `nvm install`); the project uses Gatsby 3 and yarn (`yarn.lock`).

- `yarn`: install dependencies
- `npm start` / `npm run develop`: dev server (http://localhost:8000, GraphiQL at `/___graphql`)
- `npm run build`: static production build into `public/`
- `npm run serve`: preview the production build
- `npm run clean`: clear the Gatsby cache (`.cache/`, `public/`); try this first when GraphQL/schema or image errors look stale
- `npm run format`: Prettier over all js/jsx/json/md
- Lint: `npx eslint <file>` (config `@upstatement/eslint-config/react`, plus Prettier via `@upstatement/prettier-config`)

There is no test suite. A Husky pre-commit hook runs `lint-staged`, which applies `prettier --write` and `eslint --fix` to staged files.

## Architecture

A Gatsby static site: a single-page portfolio (`/`), a project archive (`/archive`) and a blog called "Pensieve" (`/pensieve`). Deployed on Netlify.

**Content lives in Markdown under `content/`, not in components.** `gatsby-source-filesystem` loads `content/`, and `gatsby-transformer-remark` turns it into `MarkdownRemark` nodes. Each consumer selects its content type by filtering on `fileAbsolutePath` with a regex:

- `content/jobs/<Company>/index.md`: Experience tabs (`sections/jobs.js`). Frontmatter: `date`, `title`, `company`, `location`, `range`, `url`; the body is a bullet list.
- `content/featured/<Name>/index.md`: Featured projects with a `cover` image next to the file (`sections/featured.js`). Ordered by `date`, which here is just a sort key such as `'1'`.
- `content/projects/*.md`: Project grid on the home page (`sections/projects.js`, hides those with `showInProjects: false`) and the full table in `pages/archive.js`. Frontmatter: `tech`, `github`, `external`, `company`.
- `content/posts/<slug>/index.md`: Pensieve posts. The `slug` frontmatter is the full URL path (e.g. `/pensieve/clickable-cards`).

To change what the site shows, edit or add Markdown; components rarely need to change.

**Programmatic pages (`gatsby-node.js`)**: it creates a page per post (`src/templates/post.js`) and per tag at `/pensieve/tags/<kebab-tag>/` (`src/templates/tag.js`). `draft: true` posts are hidden from the Pensieve listing and tag index, but `gatsby-node` still creates their pages. `gatsby-node.js` also:

- defines the webpack import aliases `@components`, `@config`, `@fonts`, `@hooks`, `@images`, `@pages`, `@styles`, `@utils`. Use these instead of relative paths.
- null-loads `scrollreveal`, `animejs` and `miniraf` during SSR builds, because they touch `window`.

**Site config**: `src/config.js` holds the email, social links, nav links, brand colors and `srConfig()` (ScrollReveal options). `gatsby-config.js` holds the site metadata (title, description, siteUrl, twitter), the manifest, the remark plugin chain (`gatsby-remark-code-titles` must come before `gatsby-remark-prismjs`) and the Google Analytics ID. Personal identity is spread across `src/config.js`, `gatsby-config.js`, `src/components/sections/{hero,about}.js`, `src/images/me.jpg`, `static/resume.pdf` and `static/og.png`.

**Layout and animation**: every page wraps itself in `<Layout location={location}>` (`src/components/layout.js`). Layout provides the styled-components `ThemeProvider`, `GlobalStyle`, `Head` (SEO through react-helmet), Nav, the fixed side Social/Email rails and the Footer. On `/` it first shows the animated `Loader` (animejs) and mounts the content when the animation finishes, then scrolls to `location.hash`. Sections reveal on scroll through the shared `sr` instance (`src/utils/sr.js`, null during SSR) and `sr.reveal(ref.current, srConfig())`, skipped when `usePrefersReducedMotion()` is true. Keep this guard pattern in new animated components.

**Styling**: styled-components only. Design tokens are CSS custom properties in `src/styles/variables.js` (colors `--navy`, `--slate`, `--green`…, font sizes `--fz-*`, fonts). Reusable CSS snippets are in `src/styles/mixins.js` and are used as `${({ theme }) => theme.mixins.flexCenter}`. Breakpoints are in `theme.bp`. Shared classes (`.numbered-heading`, `.big-heading`, etc.) live in `GlobalStyle.js`.

Components are re-exported through barrel files (`src/components/index.js`, `src/components/icons/index.js`, `src/hooks/index.js`, `src/styles/index.js`, `src/utils/index.js`). Add new modules to the matching barrel.

## Attribution

The upstream README asks forks to credit the original author (brittanychiang.com, linking back) and not to present the design as their own. Keep that credit when rebranding the site.
