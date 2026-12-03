<h1 align="center">Glid Preview Engine</h1>

<p align="center">
  Put any app screen on a 3D iPhone, turn it to the angle you want, and export a PNG.<br>
  Built from the phone on <a href="https://glid.cash">glid.cash</a>, the website for <a href="https://github.com/lewiswebber/glid">Glid</a>, a self-custody Bitcoin wallet for iPhone.
</p>

---

## What it does

- **Replace the screen.** Choose an image or video (videos autoplay and loop, and HDR footage from iPhone is converted so its colours stay right), drop one anywhere on the page, or paste an image. Screenshots at the iPhone's 9:19.5 ratio fit exactly; other sizes are cropped to fill (or stretched, if you prefer).
- **Change the angle.** Drag to rotate. Shift-drag or right-drag to move the phone. Scroll or pinch to zoom. Presets for the glid.cash hero pose, front, left, right, tilted, side and back, plus a turntable spin.
- **Frame it.** Fill the window or use a fixed frame (1:1, 4:5, 3:4, 9:16, 16:9). Background: a Glid gradient (Sky, Sunset, Graphite, Forest or Sand, each in light or dark), a solid colour, or transparent.
- **Style the phone.** Change its thickness, colour and brightness (each has a reset; colour resets to the original titanium).
- **Light it.** The same key and fill lights as the site, with every value adjustable.
- **Export.** Download a PNG at 1× to 4× the on-screen size, with or without the background.
- **Hide the controls.** Press <kbd>H</kbd> (or click Hide) for a clean view; move the pointer to bring back the Show button.

Your settings are saved in the browser. Copy them as JSON from the Settings section to share a setup, and paste JSON there to load one.

## Getting started

Requires Node 20.12 or later.

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm run generate   # static site in .output/public
```

The project is a single Nuxt page; see [`CLAUDE.md`](CLAUDE.md) for how it is put together. It is written so that you, or a coding agent, can change it: add a pose, a setting or a frame size.

## Stack

| | |
| --- | --- |
| Framework | [Nuxt 3](https://nuxt.com) (Vue 3), prerendered |
| 3D | [Three.js](https://threejs.org) |
| Styling | SCSS, no CSS framework |
| Font | Geist Mono, self-hosted |

## Licence

The code is under [Creative Commons Attribution-NonCommercial 4.0](LICENSE) (CC BY-NC 4.0), the same licence as the Glid app and
glid.cash. In plain words:

| You can | You can't |
| --- | --- |
| Download, run and learn from the code | Sell it, or sell something built from it |
| Copy it, change it and share your changes | Offer it, or a version of it, as a paid product or service |
| Use it for personal, educational and non-profit projects | Remove the credit, or suggest that we endorse what you made |

Credit the project, link to the licence and say what you changed. The Glid name and logo, the favicons and the default screen
image are not covered: all rights in them are reserved by STUD LONDON LTD, and a fork must use its own. Third-party assets keep
their own licences (see Credits).

### Commercial licensing

Want to use this code in something you sell, or in a paid service? That needs a separate licence. Email **hello@stud.house**
with a few lines on what you have in mind.

## Credits

- The 3D model is based on ["IPhone 15 Pro"](https://sketchfab.com/3d-models/iphone-15-pro-9e045e469d514fea9dda2ccd161f5fa3)
  by [Sketcher](https://sketchfab.com/jnanbr07), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  See the [model attribution](public/img/iphone_15/license.txt).
- Geist Mono by Vercel, in collaboration with basement.studio, is licensed under the
  [SIL Open Font License 1.1](assets/fonts/OFL.txt).
