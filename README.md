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

A landscape of valleys fills the whole page behind the content and fades out
as you scroll past the opening screen. Lower is better and one valley is the
deepest; it sits near the middle, with the other valleys in mirrored pairs so
the picture is balanced. Searchers descend it, some tunnel to deeper valleys,
and the cursor raises a hill they reroute around. A small button in the corner
pauses it. Searchers behind the headline are dimmed so the text stays readable.

The landscape is drawn by `src/scripts/landscape-engine.js`, shared with the
optimization page. It is computed on the graphics card (WebGL 2) at the
screen's full resolution, one evaluation per device pixel, and steps its
resolution down only if a device cannot hold a smooth frame rate. Browsers
without WebGL 2 get a lower-resolution CPU fallback.

## Optimization page

`/optimization/` (`src/pages/optimization.astro`), reached from the button
under the headline and from the Optimization tab in the menu. Four parts, all
on the same six-node max-cut problem:

1. The QUBO, min xᵀQx, with a graph you can click and the matrix Q.
2. The Ising form and the annealing Hamiltonian H(s), with the exact energy
   levels (computed at build time by `src/lib/anneal.js`) and a slider.
3. The landscape walkthrough: problem, descent, tunnelling, result.
4. Honest benchmarking, with a pipeline diagram.

The descent is real; the tunnelling is an illustration, as the page says. The
energy levels are an exact calculation, not a hardware run.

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

