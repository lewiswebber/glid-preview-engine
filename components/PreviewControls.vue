<script setup lang="ts">
import { GRADIENTS, POSES, createSettings, getPath, mergeSettings, setPath, type PhoneSettings, type ScreenSource } from '~/utils/phoneSettings'

// Extends glid.cash's PhoneLightingControls (same row pattern and styling) to
// every setting. Edits write straight into the page's reactive `settings`.
const props = defineProps<{ settings: PhoneSettings; screen: ScreenSource; videoColour: string; exporting: boolean }>()
const emit = defineEmits<{
	file: [file: File]
	defaultScreen: []
	export: []
	replay: []
	hide: []
}>()

type Control = { path: string; label: string; min: number; max: number; step: number }

const sections: { title: string; controls: Control[] }[] = [
	{ title: 'Angle', controls: [
		{ path: 'rotation.x', label: 'Tilt (X)', min: -90, max: 90, step: 1 },
		{ path: 'rotation.y', label: 'Turn (Y)', min: -180, max: 180, step: 1 },
		{ path: 'rotation.z', label: 'Lean (Z)', min: -180, max: 180, step: 1 },
		{ path: 'turntable', label: 'Turntable °/s', min: -90, max: 90, step: 1 },
		{ path: 'smoothing', label: 'Smoothing s', min: 0, max: 1, step: 0.01 },
	] },
	{ title: 'Framing', controls: [
		{ path: 'scale', label: 'Zoom', min: 0.2, max: 4, step: 0.01 },
		{ path: 'position.x', label: 'Move X %', min: -100, max: 100, step: 0.5 },
		{ path: 'position.y', label: 'Move Y %', min: -100, max: 100, step: 0.5 },
		{ path: 'camera.fieldOfView', label: 'Field of view', min: 5, max: 90, step: 1 },
	] },
	{ title: 'Lighting', controls: [
		{ path: 'lighting.exposure', label: 'Exposure', min: 0.1, max: 3, step: 0.01 },
		{ path: 'lighting.environmentIntensity', label: 'Environment', min: 0, max: 2, step: 0.01 },
		{ path: 'lighting.key.intensity', label: 'Key brightness', min: 0, max: 200, step: 1 },
		{ path: 'lighting.key.angle', label: 'Beam angle', min: 5, max: 85, step: 1 },
		{ path: 'lighting.key.penumbra', label: 'Beam softness', min: 0, max: 1, step: 0.01 },
		{ path: 'lighting.key.targetY', label: 'Aim height', min: -2, max: 2, step: 0.05 },
		{ path: 'lighting.fill.intensity', label: 'Fill brightness', min: 0, max: 5, step: 0.01 },
		...(['key', 'fill'] as const).flatMap(light => (['x', 'y', 'z'] as const).map(axis => ({
			path: `lighting.${light}.position.${axis}`, label: `${light} ${axis.toUpperCase()}`, min: -8, max: 8, step: 0.1,
		}))),
	] },
]

const screenControl: Control = { path: 'screen.brightness', label: 'Brightness', min: 0, max: 3, step: 0.01 }
const phoneControls: Control[] = [
	{ path: 'phone.thickness', label: 'Thickness', min: 0.3, max: 1.5, step: 0.01 },
	{ path: 'phone.brightness', label: 'Brightness', min: 0.2, max: 5, step: 0.01 },
]
const defaults = createSettings()
const isDefault = (path: string) => getPath(props.settings, path) === getPath(defaults, path)
const resetPath = (path: string) => setPath(props.settings, path, getPath(defaults, path))
// Shown in the picker while the phone keeps its own finish (close to the model's dark titanium).
const DEFAULT_PHONE_SWATCH = '#3b3c40'

const fileInput = ref<HTMLInputElement>()
const status = ref('Copy settings')
const draft = ref('')
const draftError = ref('')
const json = computed(() => JSON.stringify(props.settings, null, 2))

function update(control: Control, event: Event) {
	const input = event.target as HTMLInputElement
	if (!input.value || !Number.isFinite(input.valueAsNumber)) return
	setPath(props.settings, control.path, Math.min(control.max, Math.max(control.min, input.valueAsNumber)))
	status.value = 'Copy settings'
}
// Filled part of a slider's track, as a percentage.
function progress(control: Control) {
	const value = getPath(props.settings, control.path) as number
	return `${Math.min(100, Math.max(0, (value - control.min) / (control.max - control.min) * 100))}%`
}
function format(value: number) {
	return Math.round(value * 100) / 100
}
function pickFile(event: Event) {
	const input = event.target as HTMLInputElement
	const file = input.files?.[0]
	if (file) emit('file', file)
	input.value = ''
}
function reset() {
	mergeSettings(props.settings, createSettings())
	emit('replay')
	status.value = 'Copy settings'
}
async function copy() {
	try { await navigator.clipboard.writeText(json.value); status.value = 'Copied!' }
	catch { status.value = 'Copy the JSON below' }
}
function apply() {
	try {
		mergeSettings(props.settings, JSON.parse(draft.value))
		draftError.value = ''
	} catch {
		draftError.value = 'That isn’t valid JSON.'
	}
}
</script>

<template>
	<aside class="preview-controls" aria-label="Preview controls">
		<div class="preview-controls__head">
			<strong>Glid Preview</strong>
			<button type="button" title="Hide controls (H)" @click="emit('hide')">Hide <kbd>H</kbd></button>
		</div>
		<div class="preview-controls__body">
			<details open>
				<summary>Screen</summary>
				<p class="name" :title="screen.name">{{ screen.name }}</p>
				<div class="actions">
					<button type="button" @click="fileInput?.click()">Choose image or video…</button>
					<button type="button" @click="emit('defaultScreen')">Default</button>
				</div>
				<input ref="fileInput" type="file" accept="image/*,video/*" hidden @change="pickFile">
				<p>Or drop a file anywhere, or paste an image. 804 × 1748 (or any 9:19.5 screenshot) fits exactly.</p>
				<label class="field">Fit
					<select v-model="settings.screen.fit"><option value="cover">Cover (crop)</option><option value="stretch">Stretch</option></select>
				</label>
				<template v-if="screen.kind === 'video'">
					<label class="field">Video colour
						<select v-model="settings.screen.videoColour">
							<option value="auto">Auto</option>
							<option value="sdr">SDR</option>
							<option value="hlg">HDR (HLG)</option>
							<option value="pq">HDR (PQ)</option>
						</select>
					</label>
					<p v-if="videoColour">{{ videoColour }}. iPhone HDR video is HLG; if colours still look off, try the other options.</p>
				</template>
				<div class="row">
					<label :for="`control-${screenControl.path}`">{{ screenControl.label }}</label>
					<input :id="`control-${screenControl.path}`" type="range" :min="screenControl.min" :max="screenControl.max" :step="screenControl.step" :value="getPath(settings, screenControl.path)" :style="{ '--progress': progress(screenControl) }" @input="update(screenControl, $event)">
					<input type="number" :aria-label="`${screenControl.label} value`" :min="screenControl.min" :max="screenControl.max" :step="screenControl.step" :value="format(getPath(settings, screenControl.path))" @input="update(screenControl, $event)">
				</div>
			</details>

			<details open>
				<summary>Phone</summary>
				<div v-for="control in phoneControls" :key="control.path" class="row">
					<span class="row__label">
						<label :for="`control-${control.path}`">{{ control.label }}</label>
						<button v-if="!isDefault(control.path)" class="reset" type="button" :title="`Reset ${control.label.toLowerCase()} to default`" :aria-label="`Reset ${control.label.toLowerCase()} to default`" @click="resetPath(control.path)">↺</button>
					</span>
					<input :id="`control-${control.path}`" type="range" :min="control.min" :max="control.max" :step="control.step" :value="getPath(settings, control.path)" :style="{ '--progress': progress(control) }" @input="update(control, $event)">
					<input type="number" :aria-label="`${control.label} value`" :min="control.min" :max="control.max" :step="control.step" :value="format(getPath(settings, control.path))" @input="update(control, $event)">
				</div>
				<div class="row">
					<span class="row__label">
						<label for="control-phone-color">Colour</label>
						<button v-if="!isDefault('phone.color')" class="reset" type="button" title="Reset colour to the original finish" aria-label="Reset colour to the original finish" @click="resetPath('phone.color')">↺</button>
					</span>
					<span class="colour">
						<input id="control-phone-color" class="swatch" type="color" :value="settings.phone.color || DEFAULT_PHONE_SWATCH" @input="settings.phone.color = ($event.target as HTMLInputElement).value">
						<span class="hint">{{ settings.phone.color || 'Original' }}</span>
					</span>
				</div>
			</details>

			<details open>
				<summary>Pose</summary>
				<div class="poses">
					<button v-for="pose in POSES" :key="pose.label" type="button" @click="Object.assign(settings.rotation, pose.rotation)">{{ pose.label }}</button>
				</div>
				<p>Drag to rotate. Shift-drag or right-drag to move. Scroll or pinch to zoom.</p>
			</details>

			<details v-for="section in sections" :key="section.title" :open="section.title !== 'Lighting'">
				<summary>{{ section.title }}</summary>
				<div v-for="control in section.controls" :key="control.path" class="row">
					<label :for="`control-${control.path}`">{{ control.label }}</label>
					<input :id="`control-${control.path}`" type="range" :min="control.min" :max="control.max" :step="control.step" :value="getPath(settings, control.path)" :style="{ '--progress': progress(control) }" @input="update(control, $event)">
					<input type="number" :aria-label="`${control.label} value`" :min="control.min" :max="control.max" :step="control.step" :value="format(getPath(settings, control.path))" @input="update(control, $event)">
				</div>
				<template v-if="section.title === 'Angle'">
					<button class="link" type="button" @click="emit('replay')">Replay entrance</button>
				</template>
				<template v-if="section.title === 'Framing'">
					<label class="field">Frame
						<select v-model="settings.frame">
							<option value="fill">Fill window</option>
							<option value="1:1">1:1 square</option>
							<option value="4:5">4:5 portrait</option>
							<option value="3:4">3:4 portrait</option>
							<option value="9:16">9:16 story</option>
							<option value="16:9">16:9 landscape</option>
						</select>
					</label>
					<label class="field">Background
						<select v-model="settings.background.mode">
							<option value="gradient">Glid gradient</option>
							<option value="solid">Solid colour</option>
							<option value="transparent">Transparent</option>
						</select>
						<input v-if="settings.background.mode === 'solid'" v-model="settings.background.color" class="swatch" type="color" aria-label="Background colour">
					</label>
					<template v-if="settings.background.mode === 'gradient'">
						<div class="poses" role="group" aria-label="Gradient theme">
							<button
								v-for="(gradient, id) in GRADIENTS"
								:key="id"
								type="button"
								:class="{ 'is-active': settings.background.theme === id }"
								:aria-pressed="settings.background.theme === id"
								@click="settings.background.theme = id"
							>
								<span class="dot" :style="{ background: gradient[settings.background.appearance] }" />{{ gradient.name }}
							</button>
						</div>
						<div class="poses" role="group" aria-label="Appearance">
							<button
								v-for="appearance in (['dark', 'light'] as const)"
								:key="appearance"
								type="button"
								:class="{ 'is-active': settings.background.appearance === appearance }"
								:aria-pressed="settings.background.appearance === appearance"
								@click="settings.background.appearance = appearance"
							>
								{{ appearance === 'dark' ? 'Dark' : 'Light' }}
							</button>
						</div>
					</template>
				</template>
				<template v-if="section.title === 'Lighting'">
					<label v-for="light in (['key', 'fill'] as const)" :key="light" class="field">{{ light }} colour <input v-model="settings.lighting[light].color" class="swatch" type="color"></label>
				</template>
			</details>

			<details open>
				<summary>Export</summary>
				<label class="field">Size
					<select v-model.number="settings.export.scale">
						<option :value="1">1× view</option>
						<option :value="2">2× view</option>
						<option :value="3">3× view</option>
						<option :value="4">4× view</option>
					</select>
				</label>
				<label class="field"><input v-model="settings.export.background" type="checkbox"> Include background</label>
				<div class="actions">
					<button type="button" class="primary" :disabled="exporting" @click="emit('export')">{{ exporting ? 'Exporting…' : 'Download PNG' }}</button>
				</div>
			</details>

			<details>
				<summary>Settings</summary>
				<div class="actions">
					<button type="button" @click="copy">{{ status }}</button>
					<button type="button" @click="reset">Reset all</button>
				</div>
				<p>Settings are saved in this browser. Paste JSON from someone else to load their setup.</p>
				<textarea v-model="draft" :placeholder="json" aria-label="Settings JSON" spellcheck="false" />
				<div class="actions">
					<button type="button" :disabled="!draft" @click="apply">Apply JSON</button>
					<span v-if="draftError" class="error">{{ draftError }}</span>
				</div>
			</details>
		</div>
	</aside>
</template>

<style scoped lang="scss">
@use '~/assets/scss/variables' as *;

// Layout carried over from glid.cash's PhoneLightingControls; glass and Geist Mono for Glid's look.
.preview-controls {
	position: fixed;
	z-index: 10;
	top: 12px;
	right: 12px;
	display: flex;
	flex-direction: column;
	width: min(370px, calc(100vw - 24px));
	max-height: calc(100svh - 24px);
	background: rgba(0, 0, 0, .2);
	-webkit-backdrop-filter: blur(50px);
	backdrop-filter: blur(50px);
	color: #eee;
	// border: 1px solid rgba(255, 255, 255, .15);
	border-radius: 20px;
	font: 13px/1.4 var(--font-mono);
	letter-spacing: 0;
	text-align: left;

	@media (max-width: $break-s) {
		top: auto;
		bottom: 12px;
		max-height: 50svh;
	}

	&__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 12px;
		border-bottom: 1px solid rgba(255, 255, 255, .15);
	}

	&__body {
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 12px 12px;
	}

	details {
		border-bottom: 1px solid rgba(255, 255, 255, .1);
		padding: 10px 0;

		&:last-child {
			border-bottom: 0;
		}
	}

	summary {
		cursor: pointer;
		text-transform: uppercase;
		letter-spacing: .04em;
		color: rgba(255, 255, 255, .6);
	}

	p {
		color: rgba(255, 255, 255, .6);
		margin: 8px 0;
	}

	.name {
		color: #eee;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row {
		display: grid;
		grid-template-columns: 110px minmax(0, 1fr) 60px;
		align-items: center;
		gap: 8px;
		margin: 8px 0;
	}

	input {
		min-width: 0;
		width: 100%;
		accent-color: #a4d5f3;
	}

	input[type=checkbox] {
		width: auto;
	}

	// Minimal slider: a 2px track, white fill up to the value, white knob.
	input[type=range] {
		-webkit-appearance: none;
		appearance: none;
		height: 14px;
		background: transparent;
		cursor: pointer;

		&::-webkit-slider-runnable-track {
			height: 2px;
			border-radius: 1px;
			background: linear-gradient(to right, #fff var(--progress, 0%), rgba(255, 255, 255, .3) var(--progress, 0%));
		}

		&::-webkit-slider-thumb {
			-webkit-appearance: none;
			width: 10px;
			height: 10px;
			margin-top: -4px;
			border: 0;
			border-radius: 50%;
			background: #fff;
		}

		&::-moz-range-track {
			height: 2px;
			border-radius: 1px;
			background: rgba(255, 255, 255, .3);
		}

		&::-moz-range-progress {
			height: 2px;
			border-radius: 1px;
			background: #fff;
		}

		&::-moz-range-thumb {
			width: 10px;
			height: 10px;
			border: 0;
			border-radius: 50%;
			background: #fff;
		}

		&:focus-visible {
			outline: none;

			&::-webkit-slider-thumb {
				box-shadow: 0 0 0 3px rgba(255, 255, 255, .3);
			}

			&::-moz-range-thumb {
				box-shadow: 0 0 0 3px rgba(255, 255, 255, .3);
			}
		}
	}

	input[type=number], select, textarea {
		background: rgba(255, 255, 255, .08);
		color: white;
		border: 1px solid rgba(255, 255, 255, .15);
		border-radius: 4px;
		padding: 4px;
		font: inherit;
	}

	.field {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 8px 0;
		text-transform: capitalize;
	}

	.swatch {
		-webkit-appearance: none;
		appearance: none;
		width: 28px;
		height: 18px;
		padding: 0;
		border: 1px solid rgba(255, 255, 255, .3);
		border-radius: 4px;
		background: none;
		cursor: pointer;

		&::-webkit-color-swatch-wrapper {
			padding: 0;
		}

		// Separate rules: a browser drops a whole selector list with a pseudo-element it doesn't know.
		&::-webkit-color-swatch {
			border: 0;
			border-radius: 3px;
		}

		&::-moz-color-swatch {
			border: 0;
			border-radius: 3px;
		}
	}

	button {
		color: inherit;
		background: transparent;
		border: 0;
		font: inherit;
		cursor: pointer;

		&:disabled {
			opacity: .5;
			cursor: default;
		}
	}

	kbd {
		margin-left: 4px;
		padding: 0 4px;
		border: 1px solid rgba(255, 255, 255, .3);
		border-radius: 3px;
		font: inherit;
	}

	.actions, .poses {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin: 8px 0;

		button {
			border: 1px solid rgba(255, 255, 255, .15);
			border-radius: 4px;
			padding: 6px 10px;

			&:hover:not(:disabled) {
				background: rgba(255, 255, 255, .1);
			}

			&.is-active {
				border-color: #fff;
				background: rgba(255, 255, 255, .12);
			}
		}

		.primary {
			background: #a4d5f3;
			border-color: #a4d5f3;
			color: #10171b;

			&:hover:not(:disabled) {
				background: #c4e5f8;
			}
		}
	}

	.poses button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 8px;
	}

	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		box-shadow: 0 0 0 1px rgba(255, 255, 255, .3);
	}

	option {
		background: #111;
	}

	.row__label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		min-width: 0;
	}

	.reset {
		padding: 0 2px;
		color: rgba(255, 255, 255, .6);
		font-size: 13px;
		line-height: 1;

		&:hover {
			color: #fff;
		}
	}

	.colour {
		display: flex;
		align-items: center;
		gap: 8px;
		grid-column: span 2;
	}

	.hint {
		color: rgba(255, 255, 255, .6);
		text-transform: none;
	}

	.link {
		text-decoration: underline;
		color: rgba(255, 255, 255, .6);
	}

	.error {
		color: #de6c2f;
	}

	textarea {
		width: 100%;
		height: 160px;
		margin-top: 8px;
		resize: vertical;
	}
}
</style>
