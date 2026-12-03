# Glid Preview Engine

A single-page tool that renders an app screen on a 3D iPhone 15 Pro (Three.js), for making mockups of [Glid](https://glid.cash), a self-custody Bitcoin wallet for iPhone. Swap the screen (image or video), drag to change the angle, frame it and export a PNG.

This repository is public, so this file is written for anyone (and any coding agent) working on it. Keep it current: when a convention changes or something non-obvious is learned, update it in the same change. Personal or machine-specific notes go in `CLAUDE.local.md`, which is git-ignored.

## Origin

The phone comes from the glid.cash website's banner (`components/HomeBanner3D.vue` there). Its model loading, island-hole fill, screen-material swap, lighting rig and default settings were copied, not rewritten, so renders match the site. The scroll-driven posing was replaced with pointer controls. When porting a fix between the two, the blocks marked as copied in `PhoneStage.vue` should stay recognisably the same.

## Stack

- Nuxt 3 (Vue 3, `<script setup>`), the same versions and setup as glid.cash. One page, prerendered.
- Three.js 0.187, loaded client-side only, inside `onMounted` via dynamic import.
- SCSS (sass), no CSS framework. Do not add Tailwind or a UI library.
- Node ≥ 20.12. `npm run dev` (http://localhost:3000), `npm run build`, `npm run generate` (static site in `.output/public`).

## Layout of the codebase

- `pages/index.vue`: owns state. A `reactive(createSettings())` object, the current `screen` source, controls visibility (`H` toggles), drag-and-drop / paste of screen files, export download, and saving settings to `localStorage` (`glid-preview-settings`). Also sizes the frame (`fill` or a fixed aspect ratio) and draws the background behind the transparent canvas.
- `components/PhoneStage.vue`: the WebGL renderer. Props `settings` and `screen`; exposes `exportImage({ scale, background })` and `replayEntrance()`. It edits `settings` in place for drags (rotation, position, scale), so the panel stays in sync.
  - Frames run on demand: the loop keeps going only while the entrance plays, the pose is easing, the turntable spins, a video plays or a drag is active. Anything else that changes the picture must call `schedule()`.
  - The camera is fitted to the phone's bounding sphere (`radius`), so framing stays constant at every angle; `scale` and `position` apply on top.
  - Model specifics: the screen is mesh `Object_81`, material `pIJKfZsazmcpEiU`; artwork goes on its `emissiveMap` with `flipY = false` and `repeat (1, -1)`. The screen UVs are 804 × 1748 (`SCREEN_ASPECT`); "cover" crops other ratios via `repeat`.
  - Exports re-render at a higher pixel ratio (capped by the GPU's max texture size), composite the background on a 2D canvas, then restore. The renderer uses `preserveDrawingBuffer` for this.
- `components/PreviewControls.vue`: the panel. Sliders are data (`sections`, each `{ path, label, min, max, step }`), read and written with `getPath` / `setPath`. To expose a new setting: add it to `PhoneSettings` and `createSettings()`, use it in `PhoneStage`, then add a row here.
- `utils/phoneSettings.ts`: types, defaults (glid.cash's banner values), pose presets, frame ratios, background gradients, and `mergeSettings` (copies only known keys of the right type, so stale or pasted JSON can't break the scene).
- Background gradients: Sky, Sunset, Graphite, Forest and Sand, each light or dark. Only the colours come from the Glid app (`ThemeVariant.swift` for the middle colour, `ColorBackground.swift` for the top grey: `#7C7C7C` dark, `#BBBBBB` light); the layout stays glid.cash's banner: vertical, grey at the top, the colour at 50%, black at the bottom. `gradientStops()` feeds both the CSS background and PNG exports, so they match. Dark Sky is the site's own banner gradient and the default.
- Videos on the screen autoplay muted, inline and looping. The render loop runs while the video plays and restarts on its `playing` event; playback resumes when a background tab comes back.
- HDR video (`utils/screenShader.ts`): Chrome uploads HDR video to WebGL as its raw BT.2020 HLG/PQ signal, which reads as grey and washed out if treated as sRGB. The stage reads the transfer from the video's tags (`new VideoFrame(video).colorSpace.transfer`), uploads HDR textures as `NoColorSpace`, and the screen material's patched shader decodes them: inverse HLG (with the 1000-nit OOTF) or PQ, BT.2020 → BT.709, HDR reference white (203 nits) = SDR white, then a soft shoulder above 0.8. The "Video colour" control overrides detection (Auto / SDR / HLG / PQ). Changing a texture's colour space means replacing the texture, as its first upload fixes it. Verified in Chrome against exact BT.2100 test clips (HLG within ~4/255); Safari and Firefox may tone-map on upload themselves, in which case SDR is the right override.
- Controls use Geist Mono on a glass panel (`rgba(0, 0, 0, .2)`, 50px backdrop blur), with translucent white borders and inputs. Sliders are minimal: a 2px `rgba(255, 255, 255, .3)` track, white fill and white knob. WebKit has no progress pseudo-element, so each range input carries its fill as `--progress` (from `progress()`); Firefox uses `::-moz-range-progress`. Keep `-webkit-` and `-moz-` pseudo-elements in separate rules: one unknown pseudo-element drops the whole selector list.
- Phone settings (`settings.phone`): `thickness`; `color`, which replaces the base colour of the body materials listed in `BODY_MATERIALS` in `PhoneStage.vue` (frame, back, camera plateau and rings, buttons; lenses, logo, glass and screen untouched), with an empty value restoring each material's original colour; and `brightness`, which multiplies that base colour (values above 1 are fine in linear light; metal reflects its base colour, so this brightens the frame, while very high values wash out through the ACES tone mapping). Each Phone control shows a ↺ reset to its `createSettings()` default when changed.
- `public/img/iphone_15/`: the glTF model and its licence. `public/img/screen_s.jpg`: the default screen.
- `assets/scss/`: `main.scss` (tokens shared with glid.cash, and Geist Mono, used by all the controls), `reset.scss`, `_variables.scss` (breakpoints `$break-s: 600px`, `$break-l: 1300px`).

## Code style

- Indent with tabs, displayed 4 wide (see `.editorconfig`). JSON, Markdown and YAML use 2 spaces.
- Vue SFC order: `<script setup>`, `<template>`, `<style lang="scss">` (scoped).
- TypeScript in components and utils.
- SCSS is nested BEM: one root block per component, children as `&__element`, modifiers as `&--modifier`, media queries nested inside the rule they change.
- Keep comments short and about why, not what.
- Dispose what you create in Three.js (geometries, materials, textures, video elements); `releaseModel` and `releaseVideo` show the pattern.
- Respect `prefers-reduced-motion`: no entrance animation and no easing.

## Verifying changes

- `npm run generate` must build without errors.
- WebGL can't be checked by headless screenshots reliably; open the page in a real browser and check: the default screen shows the right way up (not mirrored), dragging rotates, a dropped image replaces the screen, `H` hides and shows the panel, and Download PNG saves a picture of the frame at the chosen size.
- Background browser tabs throttle timers and `toBlob`, so exports driven from scripts can look stuck when the tab isn't in front.

## Licence

Code is CC BY-NC 4.0 (`LICENSE`), the same as the Glid app and glid.cash: free to use, change and share with credit, but not commercially. The Glid name, logo, favicons and the default screen image are not covered; the phone model (CC BY 4.0) and Geist Mono (OFL) keep their own licences. Keep the credits in `README.md` when moving or replacing these assets.
