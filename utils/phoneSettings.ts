// Defaults come from glid.cash's HomeBanner3D `phoneSettings`, so the first
// render matches the site's banner. Scroll-only values are dropped; framing,
// screen, background and export values are added for the preview engine.

export type Vec3 = { x: number; y: number; z: number }

export type FrameAspect = 'fill' | '1:1' | '4:5' | '3:4' | '9:16' | '16:9'
export type ScreenFit = 'cover' | 'stretch'
// How a screen video's colours are decoded. 'auto' reads the video's own tags.
export type VideoColour = 'auto' | 'sdr' | 'hlg' | 'pq'
export type BackgroundMode = 'gradient' | 'solid' | 'transparent'
export type GradientTheme = 'sky' | 'sunset' | 'graphite' | 'forest' | 'sand'
export type Appearance = 'dark' | 'light'

export type PhoneSettings = {
	// The handset itself. An empty colour keeps the model's own finish; brightness
	// scales the body's colour (frame, back, camera plateau), not the screen.
	phone: { thickness: number; color: string; brightness: number }
	// Degrees: X = tilt forward/back, Y = turn left/right, Z = lean sideways.
	rotation: Vec3
	// Seconds the pose takes to catch up with drags and slider edits (0 = instant).
	smoothing: number
	// Degrees per second around the vertical axis; 0 = still.
	turntable: number
	entrance: { duration: number; rotationOffset: Vec3 }
	scale: number
	// Offset as a percentage of the frame: positive X = right, positive Y = down.
	position: { x: number; y: number }
	camera: { fieldOfView: number; distance: number; frameFill: number }
	frame: FrameAspect
	screen: { fit: ScreenFit; brightness: number; videoColour: VideoColour }
	background: { mode: BackgroundMode; theme: GradientTheme; appearance: Appearance; color: string }
	lighting: {
		exposure: number
		environmentIntensity: number
		key: { color: string; intensity: number; position: Vec3; targetY: number; angle: number; penumbra: number }
		fill: { color: string; intensity: number; position: Vec3 }
	}
	// Light positions at the start of the entrance; they ease to `lighting` positions.
	lightingEntrance: { key: Vec3; fill: Vec3 }
	export: { scale: number; background: boolean }
}

export type ScreenSource = { url: string; kind: 'image' | 'video'; name: string }

// Aspect ratio of the model's screen UVs (the 804 × 1748 artwork from glid.cash).
export const SCREEN_ASPECT = 804 / 1748

export const DEFAULT_SCREEN: ScreenSource = { url: '/img/screen_s.jpg', kind: 'image', name: 'Glid home (default)' }

export const POSES: { label: string; rotation: Vec3 }[] = [
	{ label: 'Hero', rotation: { x: -28, y: 52, z: -18 } },
	{ label: 'Front', rotation: { x: 0, y: 0, z: 0 } },
	{ label: 'Left', rotation: { x: -8, y: -35, z: 0 } },
	{ label: 'Right', rotation: { x: -8, y: 35, z: 0 } },
	{ label: 'Tilted', rotation: { x: -55, y: 0, z: 0 } },
	{ label: 'Side', rotation: { x: 0, y: 90, z: 0 } },
	{ label: 'Back', rotation: { x: 0, y: 180, z: 0 } },
]

// Middle colours from the Glid app's ThemeVariant.swift (light and dark), and the
// top grey from ColorBackground.swift. The gradient itself keeps glid.cash's banner
// layout: grey at the top, the colour at 50%, black at the bottom.
export const GRADIENTS: Record<GradientTheme, { name: string; light: string; dark: string }> = {
	sky: { name: 'Sky', light: '#517386', dark: '#2b4e64' },
	sunset: { name: 'Sunset', light: '#ac5d31', dark: '#88441e' },
	graphite: { name: 'Graphite', light: '#555562', dark: '#3a3a45' },
	forest: { name: 'Forest', light: '#486650', dark: '#395340' },
	sand: { name: 'Sand', light: '#a77070', dark: '#774646' },
}
const GRADIENT_TOP: Record<Appearance, string> = { light: '#bbbbbb', dark: '#7c7c7c' }

// Stops from top to bottom, shared by the CSS background and PNG exports.
export function gradientStops(theme: GradientTheme, appearance: Appearance): [string, number][] {
	const colours = GRADIENTS[theme] ?? GRADIENTS.sky
	return [[GRADIENT_TOP[appearance] ?? GRADIENT_TOP.dark, 0], [colours[appearance] ?? colours.dark, 0.5], ['#000000', 1]]
}

export function gradientCss(theme: GradientTheme, appearance: Appearance) {
	return `linear-gradient(180deg, ${gradientStops(theme, appearance).map(([colour, at]) => `${colour} ${at * 100}%`).join(', ')})`
}

export const FRAME_RATIOS: Record<FrameAspect, number | null> = {
	'fill': null,
	'1:1': 1,
	'4:5': 4 / 5,
	'3:4': 3 / 4,
	'9:16': 9 / 16,
	'16:9': 16 / 9,
}

export function createSettings(): PhoneSettings {
	return {
		phone: { thickness: 0.8, color: '', brightness: 1 },
		rotation: { x: -28, y: 52, z: -18 },
		smoothing: 0.12,
		turntable: 0,
		entrance: { duration: 1400, rotationOffset: { x: -10, y: 18, z: 4 } },
		scale: 1,
		position: { x: 0, y: 0 },
		camera: { fieldOfView: 28, distance: 10, frameFill: 0.9 },
		frame: 'fill',
		screen: { fit: 'cover', brightness: 1, videoColour: 'auto' },
		background: { mode: 'gradient', theme: 'sky', appearance: 'dark', color: '#111111' },
		lighting: {
			exposure: 1.22,
			environmentIntensity: 0.47,
			key: { color: '#AFBCC5', intensity: 83, position: { x: -4.1, y: 2.5, z: 0.2 }, targetY: 0.35, angle: 15, penumbra: 0.59 },
			fill: { color: '#b8d7ec', intensity: 1.82, position: { x: 3.3, y: -1.8, z: -2.8 } },
		},
		lightingEntrance: {
			key: { x: -4, y: 5, z: 1.5 },
			fill: { x: 4.5, y: 0.5, z: 0.5 },
		},
		export: { scale: 2, background: true },
	}
}

// Copy values from `source` onto `target`, keeping only keys and types the
// defaults know about, so stale or hand-edited JSON can't break the scene.
export function mergeSettings(target: Record<string, any>, source: unknown) {
	if (!source || typeof source !== 'object') return
	for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
		if (!(key in target)) continue
		const current = target[key]
		if (current && typeof current === 'object') mergeSettings(current, value)
		else if (typeof value === typeof current && (typeof value !== 'number' || Number.isFinite(value))) target[key] = value
	}
}

export function getPath(root: Record<string, any>, path: string): any {
	return path.split('.').reduce((value, key) => value?.[key], root)
}

export function setPath(root: Record<string, any>, path: string, value: unknown) {
	const keys = path.split('.')
	const last = keys.pop()!
	keys.reduce((object, key) => object[key], root)[last] = value
}
