# Chorale project page

Static project page for *Chorale: Scale-Accurate Volumetric Video via Bistatic Radar Ranging in Mobile Camera Networks*
(MobiSys 2027), served by GitHub Pages from `main` at https://krisli210.github.io/chorale/.

No build step: `index.html`, `style.css`, `compare.js` (the before/after slider), `img/`, `videos/`, `fonts/`.
Preview locally with `python -m http.server 4173` in this folder.

- Fonts: Gill Sans from the viewer's machine, falling back to Libertinus Sans (SIL OFL 1.1, `fonts/OFL.txt`).
- Reconstructions use Pi3X (code BSD-3, weights CC BY-NC 4.0), and VGGT-Omega and LoopMap (FAIR Noncommercial Research License) in the single-reconstruction videos (`data-single`: no slider, these models have no metres without radar).
- The page carries `<meta name="robots" content="noindex">` while it is a draft.
