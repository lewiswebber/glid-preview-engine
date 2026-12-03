<script setup lang="ts">
import { DEFAULT_SCREEN, FRAME_RATIOS, createSettings, gradientCss, mergeSettings, type ScreenSource } from '~/utils/phoneSettings'

const STORAGE_KEY = 'glid-preview-settings'

const settings = reactive(createSettings())
const screen = shallowRef<ScreenSource>(DEFAULT_SCREEN)
const stage = ref<{ exportImage: (options: { scale: number; background: boolean }) => Promise<Blob | null>; replayEntrance: () => void }>()
const controlsVisible = ref(true)
const revealButton = ref(false)
const dropping = ref(false)
const exporting = ref(false)
const message = ref('')
const videoColour = ref('')
let objectUrl = ''
let revealTimer: ReturnType<typeof setTimeout> | undefined
let saveTimer: ReturnType<typeof setTimeout> | undefined
let messageTimer: ReturnType<typeof setTimeout> | undefined

const frameStyle = computed(() => {
	const ratio = FRAME_RATIOS[settings.frame]
	return ratio ? { '--ratio': ratio } : undefined
})
const backgroundStyle = computed(() => {
	const { mode, color, theme, appearance } = settings.background
	if (mode === 'solid') return { background: color }
	if (mode === 'gradient') return { background: gradientCss(theme, appearance) }
	return undefined
})

function notify(text: string) {
	message.value = text
	clearTimeout(messageTimer)
	messageTimer = setTimeout(() => { message.value = '' }, 4000)
}

function useFile(file: File) {
	const kind = file.type.startsWith('video/') ? 'video' : file.type.startsWith('image/') ? 'image' : null
	if (!kind) return notify(`${file.name} isn’t an image or a video.`)
	if (objectUrl) URL.revokeObjectURL(objectUrl)
	objectUrl = URL.createObjectURL(file)
	screen.value = { url: objectUrl, kind, name: file.name }
}
function useDefaultScreen() {
	if (objectUrl) URL.revokeObjectURL(objectUrl)
	objectUrl = ''
	screen.value = DEFAULT_SCREEN
}

async function download() {
	if (!stage.value || exporting.value) return
	exporting.value = true
	try {
		const blob = await stage.value.exportImage(settings.export)
		if (!blob) return notify('The export failed. Try a smaller size.')
		const link = document.createElement('a')
		link.href = URL.createObjectURL(blob)
		link.download = `glid-preview-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`
		link.click()
		setTimeout(() => URL.revokeObjectURL(link.href), 1000)
	} finally {
		exporting.value = false
	}
}

function setControls(visible: boolean) {
	controlsVisible.value = visible
	revealButton.value = false
}

// Hidden mode leaves a clean frame: the show button appears only while the pointer moves.
function onPointerMove() {
	if (controlsVisible.value) return
	revealButton.value = true
	clearTimeout(revealTimer)
	revealTimer = setTimeout(() => { revealButton.value = false }, 1800)
}
function onKeydown(event: KeyboardEvent) {
	const target = event.target as HTMLElement
	if (event.metaKey || event.ctrlKey || event.altKey || target.closest('input, select, textarea')) return
	if (event.key === 'h' || event.key === 'H') setControls(!controlsVisible.value)
}
function onDragOver(event: DragEvent) {
	if (!event.dataTransfer?.types.includes('Files')) return
	event.preventDefault()
	dropping.value = true
}
function onDrop(event: DragEvent) {
	event.preventDefault()
	dropping.value = false
	const file = event.dataTransfer?.files[0]
	if (file) useFile(file)
}
function onPaste(event: ClipboardEvent) {
	const target = event.target as HTMLElement
	if (target.closest?.('input, textarea')) return
	const file = [...(event.clipboardData?.files ?? [])].find(file => file.type.startsWith('image/'))
	if (file) useFile(file)
}

onMounted(() => {
	try {
		const saved = localStorage.getItem(STORAGE_KEY)
		if (saved) mergeSettings(settings, JSON.parse(saved))
	} catch {}
	watch(settings, () => {
		clearTimeout(saveTimer)
		saveTimer = setTimeout(() => {
			try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)) } catch {}
		}, 300)
	}, { deep: true })
	window.addEventListener('keydown', onKeydown)
	window.addEventListener('paste', onPaste)
})
onBeforeUnmount(() => {
	window.removeEventListener('keydown', onKeydown)
	window.removeEventListener('paste', onPaste)
	clearTimeout(revealTimer)
	clearTimeout(saveTimer)
	clearTimeout(messageTimer)
	if (objectUrl) URL.revokeObjectURL(objectUrl)
})
</script>

<template>
	<main
		class="preview"
		@pointermove="onPointerMove"
		@dragover="onDragOver"
		@dragleave.self="dropping = false"
		@drop="onDrop"
	>
		<h1 class="preview__title">Glid Preview Engine</h1>
		<div
			class="preview__frame"
			:class="[`preview__frame--${settings.background.mode}`, { 'preview__frame--ratio': settings.frame !== 'fill' }]"
			:style="[frameStyle, backgroundStyle]"
		>
			<ClientOnly>
				<PhoneStage ref="stage" :settings="settings" :screen="screen" @screen-error="notify" @video-colour="videoColour = $event" />
			</ClientOnly>
		</div>

		<PreviewControls
			v-show="controlsVisible"
			:settings="settings"
			:screen="screen"
			:video-colour="videoColour"
			:exporting="exporting"
			@file="useFile"
			@default-screen="useDefaultScreen"
			@export="download"
			@replay="stage?.replayEntrance()"
			@hide="setControls(false)"
		/>
		<button
			v-show="!controlsVisible"
			class="preview__show"
			:class="{ 'is-visible': revealButton }"
			type="button"
			@click="setControls(true)"
			@focus="revealButton = true"
		>
			Show controls <kbd>H</kbd>
		</button>

		<div v-if="dropping" class="preview__drop" aria-hidden="true">Drop to replace the screen</div>
		<p class="preview__message" role="status">{{ message }}</p>
	</main>
</template>

<style scoped lang="scss">
@use '~/assets/scss/variables' as *;

.preview {
	position: fixed;
	inset: 0;
	display: grid;
	place-items: center;
	background: var(--bgcolor);

	&__title {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	&__frame {
		position: absolute;
		inset: 0;
		overflow: hidden;

		&--transparent {
			background: repeating-conic-gradient(#2a2a2a 0 25%, #1c1c1c 0 50%) 0 0 / 24px 24px;
		}

		// Fixed aspect: the largest box of that ratio inside the window, with a margin.
		&--ratio {
			position: relative;
			inset: auto;
			width: min(calc(100vw - 48px), calc((100svh - 48px) * var(--ratio)));
			aspect-ratio: var(--ratio);
		}
	}

	&__show {
		position: fixed;
		z-index: 10;
		top: 12px;
		right: 12px;
		padding: 8px 12px;
		background: rgba(0, 0, 0, .2);
		-webkit-backdrop-filter: blur(50px);
		backdrop-filter: blur(50px);
		color: #eee;
		border: 1px solid rgba(255, 255, 255, .15);
		border-radius: 10px;
		font: 11px/1.4 var(--font-mono);
		letter-spacing: 0;
		cursor: pointer;
		opacity: 0;
		transition: opacity .3s ease;

		&.is-visible, &:hover, &:focus-visible {
			opacity: 1;
		}

		kbd {
			margin-left: 4px;
			padding: 0 4px;
			border: 1px solid rgba(255, 255, 255, .3);
			border-radius: 3px;
			font: inherit;
		}

		// No hover on touch screens: keep it faintly visible.
		@media (hover: none) {
			opacity: .6;
		}
	}

	&__drop {
		position: fixed;
		z-index: 20;
		inset: 12px;
		display: grid;
		place-items: center;
		border: 2px dashed #a4d5f3;
		border-radius: 10px;
		background: #10171bcc;
		color: #eee;
		font-family: var(--font-mono);
		pointer-events: none;
	}

	&__message {
		position: fixed;
		z-index: 20;
		bottom: 12px;
		left: 12px;
		max-width: calc(100vw - 24px);
		color: #de6c2f;
		font: 11px/1.4 var(--font-mono);
		letter-spacing: 0;

		&:empty {
			display: none;
		}
	}
}
</style>
