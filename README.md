# Aquoral Canada

Website and launch assets for Aquoral protective oral spray in Canada.

> **Status: preview, not launch.** Checkout is a placeholder, and several product facts (canister size,
> CAD price, storage and shelf life, Canadian adverse-event contact) still need confirmation before go-live.
> The site sends `X-Robots-Tag: noindex` until then (see `netlify.toml`).

## Layout

| Folder | What it is |
| --- | --- |
| `site/` | The website. `src/pages/**/*.html` are page bodies with a JSON header; `assets/` holds CSS, JS (three.js stage), images, 3D models and How-it-works clips; `build.py` wraps pages in the shared layout. |
| `design-system/` | Colour and type tokens (`aquoral-tokens.css` is the source of truth the site build copies in), components, swirl and spoke-wheel motifs. `v2/` is the liquid-glass layer and specimen page. |
| `hero/` | Stand-alone droplet-to-3D hero prototype (`index.html`); loads models from `../3d-models/`. |
| `3d-models/` | Bottle, box and Canadian carton GLBs, the textures and source pages used to build them, and reference renders. |
| `how-it-works/` | Integration snippet and processing scripts for the How-it-works video loops (the finished clips live in `site/assets/video/`). |

## Build and run locally

Needs Python 3.12 or newer, standard library only.

```bash
python3 site/build.py              # writes the static site to site/dist/
python3 -m http.server -d site/dist 8000
```

Then open http://localhost:8000. Useful query flags on any page with the 3D stage: `?q=low|high`, `?still`, `?debug`, `?review` (outlines claims that still need verifying).

`python3 site/build.py --artifact` is the variant used for the claude.ai artifact preview (inlines the GLBs); you do not need it for Netlify.

## What the build does to assets

- `fingerprint()` in `site/build.py` joins and minifies the shared CSS, minifies the scripts, and copies CSS, JS, models
  and images used by pages to `assets/h/<name>.<hash>.<ext>`. `netlify.toml` caches that folder for a year, so repeat
  visits download only the HTML. Edit the originals in `site/assets/`; never link to `assets/h/` by hand.
- `check_css()` stops the build on a CSS syntax error (an unclosed brace, a leftover merge marker).
- The contact form posts to the Netlify form named `contact`, like the assessment. `site/shop.json` `"open"` decides
  what the order page shows, at build time.
- `404.html` and `fr/404.html` are the not-found pages.

## French (fr-CA)

The build writes every page twice: English at `/` and Canadian French at `/fr/` (same file names), with
`hreflang` alternates, an EN/FR switch in the header and mobile menu, and first-visit browser-language detection
(`netlify/edge-functions/lang.ts`). French comes from the translation catalog in `site/i18n/fr/`. When you change
English text, update the French in the same change: see [`site/i18n/README.md`](site/i18n/README.md)
(`python3 site/i18n.py status` lists what is missing or stale).

## Deploy

Netlify builds from `netlify.toml`: command `python3 site/build.py`, publish directory `site/dist`.

## Not in this repo

Large working media is kept in the project files rather than git: the commercial (masters, raw clips, audio, keyframes), raw Meshy GLBs and renders, How-it-works raw generations and keyframes, and design-system screenshots.
