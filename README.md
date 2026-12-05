# shrey708.github.io

Personal website of Shrey Upadhyay, live at https://shrey708.github.io.

Static site for GitHub Pages, built with Astro. All interactivity is client-side.

## Run it

```
npm install
npm run dev      # local preview
npm test         # solver checks
npm run build    # output in dist/
```

## Edit content

Everything visible lives in `src/data/`:

- `site.json`: name, tagline, about text, email, links, resume button
- `experience.json`, `publications.json`, `projects.json`

Items with `"confirm": true` show a yellow "confirm" tag while `"draft": true`
is set in `site.json`. Draft mode also adds a banner and a `noindex` tag.
Set `"draft": false` before launch.

To enable the resume button, put the PDF in `public/resume.pdf` and set
`resume.ready` to `true`.

## The hero

A general optimization problem fills the whole page behind the content and fades out as you scroll past the opening screen: a landscape of
valleys where lower is better and one valley is the deepest. It plays on its
own in four beats and then loops with a new landscape:

1. Problem: the landscape forms and searchers are scattered across it.
2. Neural network descent: the searchers follow the slope downhill.
3. Quantum tunnelling: stuck searchers may pass through a narrow ridge.
4. Result: the share that reached the deepest valley, before and after.

The cursor (anywhere on the page) or a touch on the opening screen raises a
hill, and the searchers reroute around it. Searchers passing behind the
headline are dimmed so the text stays readable.

A button under the headline opens a short section on how quantum computers
approach optimization, including where classical solvers still win.

What is real and what is illustration, as the page itself says:

- The descent is real gradient descent with momentum, run live.
- The tunnelling is an illustration. A simple rule imitates it. Nothing
  quantum runs or is simulated.

Files:

- `src/lib/landscape.js`: the landscape, its slope, and the descent step
- `src/scripts/hero.js`: timing, captions, cursor input, and drawing
- `test/solver.test.js`: checks the slope against a numerical derivative and
  that descent goes downhill

To change pacing, edit `MS` at the top of `hero.js`.

Fallback: with reduced motion or JavaScript off, the hero shows a still
gradient in the scheme's colours and a one-line explanation.

## Colour scheme

Aurora: a blue-black ground with pink, violet and electric blue. All colours
are tokens in the `:root` block at the top of the `<style>` in
`src/pages/index.astro`, and the hero landscape reads the same tokens.

## Deploy

1. Create a repo named `shrey708.github.io` and push this folder to `main`.
2. In the repo: Settings, Pages, Source: GitHub Actions.
3. The workflow in `.github/workflows/deploy.yml` tests, builds, and deploys.

For a repo with any other name, add a repository variable `SITE_BASE` set to
`/<repo-name>`.

## Design system

- Three colours each mean one thing everywhere: pink is machine learning,
  blue is quantum, yellow is quant finance.
- Fonts: Hepta Slab for headings, Hanken Grotesk for text, both self-hosted
  through `@fontsource-variable`, so there are no third-party requests.
- Contrast was measured: body text is above 9:1 and every track colour is
  above 7:1 on both grounds.
- Motion happens in four places: the hero landscape, the headline's entrance
  on load, the statement in About that lights up as you scroll, and the hover
  and press layer. All of it is off under reduced motion.

