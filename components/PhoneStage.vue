<script setup lang="ts">
import type { Object3D, Mesh, Material, Texture, MeshStandardMaterial } from 'three'
import { SCREEN_ASPECT, gradientStops, type PhoneSettings, type ScreenSource } from '~/utils/phoneSettings'
import { SCREEN_COLOUR_GLSL, SCREEN_EMISSIVE_GLSL } from '~/utils/screenShader'

// Ported from glid.cash components/HomeBanner3D.vue. The model loading, island
// fill, screen swap and lighting are kept as they are there; scroll-driven
// posing is replaced by pointer controls. `settings` is a reactive object owned
// by the page and edited in place (drags write rotation, scale and position).
const props = defineProps<{ settings: PhoneSettings; screen: ScreenSource }>()
const emit = defineEmits<{
	screenError: [message: string]
	// What the current screen video's tags say about its colour ('' for images).
	videoColour: [label: string]
}>()

type ExportOptions = { scale: number; background: boolean }

const stage = ref<HTMLDivElement>()
const canvas = ref<HTMLCanvasElement>()
const ready = ref(false)
const dragging = ref(false)
let disposed = false
let cleanup = () => {}
let frame = 0
let stopWatches: (() => void)[] = []
let exportImage: (options: ExportOptions) => Promise<Blob | null> = async () => null
let replayEntrance = () => {}

defineExpose({
	ready,
	exportImage: (options: ExportOptions) => exportImage(options),
	replayEntrance: () => replayEntrance(),
})

onBeforeUnmount(() => {
	disposed = true
	cancelAnimationFrame(frame)
	stopWatches.forEach(stop => stop())
	cleanup()
})

const wrapDegrees = (value: number) => ((value + 180) % 360 + 360) % 360 - 180
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

onMounted(async () => {
	try {
		// Keep Three.js out of SSR and load it separately from the initial page bundle.
		const [THREE, { GLTFLoader }, { RoomEnvironment }] = await Promise.all([
			import('three'),
			import('three/addons/loaders/GLTFLoader.js'),
			import('three/addons/environments/RoomEnvironment.js'),
		])
		if (disposed || !canvas.value || !stage.value) return
		const s = props.settings

		const releaseModel = (root: Object3D) => {
			const materials = new Set<Material>()
			const textures = new Set<Texture>()
			root.traverse((object) => {
				const mesh = object as Mesh
				if (!mesh.isMesh) return
				mesh.geometry.dispose()
				for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
					materials.add(material)
					for (const value of Object.values(material)) {
						if (value?.isTexture) textures.add(value)
					}
				}
			})
			textures.forEach((texture) => {
				texture.dispose()
				texture.source.data?.close?.()
			})
			materials.forEach((material) => material.dispose())
		}

		// preserveDrawingBuffer lets exports read the canvas after a render.
		const renderer = new THREE.WebGLRenderer({ canvas: canvas.value, alpha: true, antialias: true, preserveDrawingBuffer: true })
		cleanup = () => renderer.dispose()
		renderer.setClearColor(0x000000, 0)
		const basePixelRatio = Math.min(window.devicePixelRatio, 2)
		renderer.setPixelRatio(basePixelRatio)
		renderer.toneMapping = THREE.ACESFilmicToneMapping
		renderer.toneMappingExposure = s.lighting.exposure

		const scene = new THREE.Scene()
		const camera = new THREE.PerspectiveCamera(s.camera.fieldOfView, 1, 0.1, 100)
		camera.position.z = s.camera.distance

		// Low studio reflections leave the sides dark; the overhead spotlight adds falloff.
		const pmrem = new THREE.PMREMGenerator(renderer)
		const room = new RoomEnvironment()
		const environment = pmrem.fromScene(room, 0.04)
		room.dispose()
		pmrem.dispose()
		scene.environment = environment.texture
		scene.environmentIntensity = s.lighting.environmentIntensity
		const { key: keySettings, fill: fillSettings } = s.lighting
		const key = new THREE.SpotLight(keySettings.color, keySettings.intensity, 0, THREE.MathUtils.degToRad(keySettings.angle), keySettings.penumbra, 2)
		key.position.set(keySettings.position.x, keySettings.position.y, keySettings.position.z)
		const fill = new THREE.DirectionalLight(fillSettings.color, fillSettings.intensity)
		fill.position.set(fillSettings.position.x, fillSettings.position.y, fillSettings.position.z)
		key.target.position.set(0, keySettings.targetY, 0)
		scene.add(key, key.target, fill)

		let model: Object3D | undefined
		let screenMaterial: MeshStandardMaterial | undefined
		let screenVideo: HTMLVideoElement | undefined
		let screenToken = 0
		// Half the diagonal of the normalised phone: it fits the frame at any angle.
		let radius = 1.4
		let bufferWidth = 0
		let bufferHeight = 0
		let contextLost = false
		// Replaced once the model and loop exist; the observer or an unmount can call these earlier.
		let schedule = () => {}
		let removePointerListeners = () => {}
		let removeVisibilityListener = () => {}
		const pose = new THREE.Group()
		scene.add(pose)

		const render = () => {
			if (disposed || contextLost || !stage.value) return
			const width = stage.value.clientWidth
			const height = stage.value.clientHeight
			if (!width || !height) return
			// Assigning canvas width/height resets its drawing buffer, even at the same size.
			if (width !== bufferWidth || height !== bufferHeight) {
				renderer.setSize(width, height, false)
				bufferWidth = width
				bufferHeight = height
			}
			camera.aspect = width / height
			camera.fov = s.camera.fieldOfView
			camera.position.z = s.camera.distance
			const visibleHeight = 2 * s.camera.distance * Math.tan(THREE.MathUtils.degToRad(s.camera.fieldOfView / 2))
			camera.zoom = s.camera.frameFill * Math.min(visibleHeight, visibleHeight * camera.aspect) / (2 * radius) * s.scale
			camera.setViewOffset(width, height, -s.position.x / 100 * width, -s.position.y / 100 * height, width, height)
			camera.updateProjectionMatrix()
			renderer.render(scene, camera)
		}

		const lost = (event: Event) => {
			event.preventDefault()
			contextLost = true
			cancelAnimationFrame(frame)
			frame = 0
			ready.value = false
		}
		const restored = () => {
			contextLost = false
			bufferWidth = 0
			ready.value = !!model
			schedule()
		}
		const element = canvas.value
		element.addEventListener('webglcontextlost', lost)
		element.addEventListener('webglcontextrestored', restored)
		const observer = new ResizeObserver(() => schedule())
		observer.observe(stage.value)
		cleanup = () => {
			observer.disconnect()
			element.removeEventListener('webglcontextlost', lost)
			element.removeEventListener('webglcontextrestored', restored)
			removePointerListeners()
			removeVisibilityListener()
			releaseVideo(screenVideo)
			if (model) releaseModel(model)
			environment.dispose()
			renderer.dispose()
		}

		const gltf = await new GLTFLoader().loadAsync('/img/iphone_15/scene.gltf')
		if (disposed) { releaseModel(gltf.scene); return }
		model = gltf.scene
		// This asset faces -Z; align its display to +Z for the existing animation poses.
		model.rotation.y = Math.PI
		// Replace the display artwork, preserving the model's screen UVs and glass.
		const screen = model.getObjectByName('Object_81') as Mesh | undefined
		// Remove the front sensor/island assembly, keeping the earpiece and bezel.
		for (const name of ['Object_76', 'Object_78', 'Object_85', 'Object_90', 'Object_92', 'Object_94', 'Object_96', 'Object_98', 'Object_101']) {
			const part = model.getObjectByName(name)
			if (part) part.visible = false
		}
		if (screen?.geometry.index) {
			// Fill the island's actual mesh hole. Reuse boundary vertices so UVs,
			// normals, and the rounded outer screen remain exactly as authored.
			const geometry = screen.geometry
			const positions = geometry.attributes.position
			const indices = Array.from(geometry.index!.array)
			const edges = new Map<string, { a: number; b: number; count: number }>()
			for (let i = 0; i < indices.length; i += 3) {
				for (const [a, b] of [[indices[i], indices[i + 1]], [indices[i + 1], indices[i + 2]], [indices[i + 2], indices[i]]]) {
					const key = `${Math.min(a, b)}:${Math.max(a, b)}`
					const edge = edges.get(key)
					if (edge) edge.count++
					else edges.set(key, { a, b, count: 1 })
				}
			}
			const neighbours = new Map<number, number[]>()
			const isIsland = (i: number) => Math.abs(positions.getX(i)) < 1.2
				&& positions.getY(i) > 6.5 && positions.getY(i) < 7.6
			for (const { a, b, count } of edges.values()) {
				if (count !== 1 || !isIsland(a) || !isIsland(b)) continue
				neighbours.set(a, [...(neighbours.get(a) ?? []), b])
				neighbours.set(b, [...(neighbours.get(b) ?? []), a])
			}
			const first = neighbours.keys().next().value
			if (first !== undefined) {
				const boundary = [first]
				let previous = -1
				let current = first
				while (boundary.length <= neighbours.size) {
					const next = neighbours.get(current)?.find(index => index !== previous)
					if (next === undefined || next === first) break
					boundary.push(next)
					previous = current
					current = next
				}
				const contour = boundary.map(index => new THREE.Vector2(positions.getX(index), positions.getY(index)))
				for (const face of THREE.ShapeUtils.triangulateShape(contour, [])) {
					const [a, b, c] = face.map(index => boundary[index])
					// The unrotated screen faces -Z: use clockwise winding.
					const cross = (positions.getX(b) - positions.getX(a)) * (positions.getY(c) - positions.getY(a))
						- (positions.getY(b) - positions.getY(a)) * (positions.getX(c) - positions.getX(a))
					indices.push(...(cross > 0 ? [a, c, b] : [a, b, c]))
				}
				geometry.setIndex(indices)
			}
		}
		const material = screen && (Array.isArray(screen.material)
			? screen.material.find(material => material.name === 'pIJKfZsazmcpEiU')
			: screen.material) as MeshStandardMaterial | undefined
		if (material?.isMeshStandardMaterial) screenMaterial = material
		// The body's materials (frame, back, camera plateau and rings, buttons), for the phone colour.
		// The colour replaces each one's base colour; textured parts keep their texture's detail.
		const BODY_MATERIALS = ['eShKpuMNVJTRrgg', 'dxCVrUCvYhjVxqy', 'mvjnAONQuIshyfX', 'oZRkkORNzkufnGD', 'yhcAXNGcJWCqtIS', 'bCgzXjHOanGdTFV', 'PpwUTnTFZJXxCoE', 'kUhjpatHUvkBwfM']
		const bodyMaterials = new Map<MeshStandardMaterial, InstanceType<typeof THREE.Color>>()
		model.traverse((object) => {
			const mesh = object as Mesh
			if (!mesh.isMesh) return
			for (const part of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshStandardMaterial[]) {
				if (part.isMeshStandardMaterial && BODY_MATERIALS.includes(part.name) && !bodyMaterials.has(part)) bodyMaterials.set(part, part.color.clone())
			}
		})
		const applyPhoneColour = () => {
			for (const [part, original] of bodyMaterials) {
				if (s.phone.color) part.color.set(s.phone.color)
				else part.color.copy(original)
				// Metal reflects its base colour, so scaling it brightens the finish; above 1 is fine in linear light.
				part.color.multiplyScalar(s.phone.brightness)
			}
			schedule()
		}
		applyPhoneColour()
		// Decode HDR video colours in the screen's shader (see utils/screenShader.ts).
		const hdrMode = { value: 0 }
		if (screenMaterial) {
			screenMaterial.onBeforeCompile = (shader) => {
				shader.uniforms.glidHdrMode = hdrMode
				shader.fragmentShader = shader.fragmentShader
					.replace('#include <common>', `#include <common>\n${SCREEN_COLOUR_GLSL}`)
					.replace('#include <emissivemap_fragment>', SCREEN_EMISSIVE_GLSL)
			}
			screenMaterial.customProgramCacheKey = () => 'glid-screen'
		}

		// Normalise to 2.5 units tall and centre. Measured detached from `pose`,
		// so the current rotation doesn't change the bounds. Re-run on thickness edits.
		const normaliseModel = () => {
			if (!model) return
			pose.remove(model)
			model.scale.set(1, 1, s.phone.thickness)
			model.position.set(0, 0, 0)
			const bounds = new THREE.Box3().setFromObject(model)
			const size = bounds.getSize(new THREE.Vector3())
			const center = bounds.getCenter(new THREE.Vector3())
			const scale = 2.5 / size.y
			model.scale.multiplyScalar(scale)
			model.position.copy(center).multiplyScalar(-scale)
			radius = size.multiplyScalar(scale).length() / 2
			pose.add(model)
		}
		normaliseModel()

		// Screen artwork: image or video, mapped onto the screen's emissive map.
		function releaseVideo(video?: HTMLVideoElement) {
			if (!video) return
			video.removeEventListener('playing', onVideoPlaying)
			video.pause()
			video.removeAttribute('src')
			video.load()
		}
		// Frames only run while something moves, so restart them whenever the video (re)starts.
		function onVideoPlaying() { schedule() }
		// Browsers may pause media in background tabs; carry on when the page is back.
		const onVisibility = () => {
			if (document.visibilityState === 'visible' && screenVideo?.paused) screenVideo.play().catch(() => {})
		}
		document.addEventListener('visibilitychange', onVisibility)
		removeVisibilityListener = () => document.removeEventListener('visibilitychange', onVisibility)
		// The video's transfer function from its own tags ('hlg', 'pq', 'bt709'…), or null if unknown.
		let videoTransfer: string | null = null
		const detectTransfer = (video: HTMLVideoElement) => {
			try {
				const frame = new VideoFrame(video)
				const transfer = frame.colorSpace.transfer
				frame.close()
				return transfer ?? null
			} catch {
				return null
			}
		}
		const applyVideoColour = () => {
			const detected = videoTransfer === 'hlg' || videoTransfer === 'pq' ? videoTransfer : 'sdr'
			const chosen = s.screen.videoColour === 'auto' ? detected : s.screen.videoColour
			const mode = screenVideo ? chosen : 'sdr'
			hdrMode.value = mode === 'hlg' ? 1 : mode === 'pq' ? 2 : 0
			// HDR signals are decoded in the shader, so they must reach it raw.
			const colorSpace = hdrMode.value ? THREE.NoColorSpace : THREE.SRGBColorSpace
			if (screenVideo && screenMaterial && screenTexture && screenTexture.colorSpace !== colorSpace) {
				// A texture's colour space is fixed by its first upload: replace the texture.
				const previous = screenTexture
				const texture = new THREE.VideoTexture(screenVideo)
				texture.flipY = false
				texture.colorSpace = colorSpace
				texture.anisotropy = previous.anisotropy
				texture.center.copy(previous.center)
				texture.repeat.copy(previous.repeat)
				screenTexture = texture
				screenMaterial.emissiveMap = texture
				screenMaterial.needsUpdate = true
				previous.dispose()
			}
			const names: Record<string, string> = { hlg: 'HDR (HLG)', pq: 'HDR (PQ)' }
			emit('videoColour', !screenVideo ? '' : videoTransfer
				? `Detected ${names[videoTransfer] ?? `SDR (${videoTransfer})`}`
				: 'Colour tags not readable in this browser')
			schedule()
		}
		let screenTexture: Texture | undefined
		let screenSize = { width: 804, height: 1748 }
		const applyFit = () => {
			if (!screenTexture) return
			const imageAspect = screenSize.width / screenSize.height
			screenTexture.center.set(0.5, 0.5)
			// Preserve the corrected vertical orientation without mirroring horizontally.
			screenTexture.repeat.set(1, -1)
			if (s.screen.fit === 'cover') {
				if (imageAspect > SCREEN_ASPECT) screenTexture.repeat.x = SCREEN_ASPECT / imageAspect
				else screenTexture.repeat.y = -imageAspect / SCREEN_ASPECT
			}
			schedule()
		}
		const loadScreen = async (source: ScreenSource) => {
			if (!screenMaterial) return
			const token = ++screenToken
			let texture: Texture
			let video: HTMLVideoElement | undefined
			let size: { width: number; height: number }
			try {
				if (source.kind === 'video') {
					// Muted, inline and autoplaying, as attributes too: Safari only autoplays
					// a video that is muted and inline in its markup.
					video = document.createElement('video')
					video.muted = true
					video.defaultMuted = true
					video.loop = true
					video.autoplay = true
					video.playsInline = true
					video.preload = 'auto'
					video.crossOrigin = 'anonymous'
					for (const name of ['muted', 'loop', 'autoplay', 'playsinline']) video.setAttribute(name, '')
					video.addEventListener('playing', onVideoPlaying)
					video.src = source.url
					await new Promise((resolve, reject) => {
						video!.addEventListener('loadeddata', resolve, { once: true })
						video!.addEventListener('error', () => reject(new Error('This video could not be decoded.')), { once: true })
						video!.play().catch(() => {})
					})
					await video.play().catch(() => {})
					texture = new THREE.VideoTexture(video)
					size = { width: video.videoWidth, height: video.videoHeight }
					if (token === screenToken) videoTransfer = detectTransfer(video)
				} else {
					texture = await new THREE.TextureLoader().loadAsync(source.url)
					const image = texture.image as { width: number; height: number }
					size = { width: image.width, height: image.height }
				}
			} catch (error) {
				releaseVideo(video)
				if (token === screenToken) emit('screenError', error instanceof Error ? error.message : 'This file could not be loaded.')
				return
			}
			if (disposed || token !== screenToken) { texture.dispose(); releaseVideo(video); return }
			// glTF UVs use a top-left origin, unlike TextureLoader's default orientation.
			texture.flipY = false
			texture.colorSpace = THREE.SRGBColorSpace
			texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
			const previous = screenMaterial.emissiveMap
			const previousVideo = screenVideo
			screenTexture = texture
			screenSize = size
			screenVideo = video
			screenMaterial.emissiveMap = texture
			screenMaterial.emissive.set(0xffffff)
			screenMaterial.emissiveIntensity = s.screen.brightness
			screenMaterial.needsUpdate = true
			applyFit()
			applyVideoColour()
			previous?.dispose()
			previous?.source.data?.close?.()
			releaseVideo(previousVideo)
		}

		// Pose: the entrance turns in from an offset; afterwards the pose eases towards
		// `settings.rotation` with the smoothing time constant.
		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
		let entranceProgress = reducedMotion ? 1 : 0
		let entranceStart: number | undefined
		let settled = true
		const target = new THREE.Quaternion()
		const start = new THREE.Quaternion()
		const euler = new THREE.Euler()
		const toQuaternion = (out: InstanceType<typeof THREE.Quaternion>, x: number, y: number, z: number) => out.setFromEuler(euler.set(
			THREE.MathUtils.degToRad(x), THREE.MathUtils.degToRad(y), THREE.MathUtils.degToRad(z), 'YXZ'))
		// dt in ms since the last frame; without it, jump straight to the target.
		const updatePose = (dt?: number) => {
			renderer.toneMappingExposure = s.lighting.exposure
			scene.environmentIntensity = s.lighting.environmentIntensity
			for (const [light, settings] of [[key, s.lighting.key], [fill, s.lighting.fill]] as const) {
				light.color.set(settings.color)
				light.intensity = settings.intensity
			}
			key.angle = THREE.MathUtils.degToRad(s.lighting.key.angle)
			key.penumbra = s.lighting.key.penumbra
			key.target.position.y = s.lighting.key.targetY
			if (screenMaterial) screenMaterial.emissiveIntensity = s.screen.brightness

			const { x, y, z } = s.rotation
			toQuaternion(target, x, y, z)
			const eased = 1 - Math.pow(1 - entranceProgress, 3)
			if (entranceProgress < 1) {
				const offset = s.entrance.rotationOffset
				toQuaternion(start, x + offset.x, y + offset.y, z + offset.z)
				pose.quaternion.slerpQuaternions(start, target, eased)
			} else {
				const smoothing = reducedMotion ? 0 : s.smoothing * 1000
				if (dt === undefined || smoothing <= 0) pose.quaternion.copy(target)
				else pose.quaternion.slerp(target, 1 - Math.exp(-dt / smoothing))
				if (pose.quaternion.angleTo(target) < 0.0005) pose.quaternion.copy(target)
			}
			settled = entranceProgress >= 1 && pose.quaternion.equals(target)
			for (const [light, name] of [[key, 'key'], [fill, 'fill']] as const) {
				const from = s.lightingEntrance[name]
				const resting = s.lighting[name].position
				light.position.set(
					THREE.MathUtils.lerp(from.x, resting.x, eased),
					THREE.MathUtils.lerp(from.y, resting.y, eased),
					THREE.MathUtils.lerp(from.z, resting.z, eased),
				)
			}
		}

		// Frames run only while something moves: entrance, easing, turntable, video or a drag.
		let lastTime: number | undefined
		const animate = (time: number) => {
			frame = 0
			if (disposed || contextLost) return
			// Assume one frame when (re)starting, and cap long gaps (background tabs).
			const dt = lastTime === undefined ? 1000 / 60 : Math.min(time - lastTime, 100)
			lastTime = time
			if (entranceProgress < 1) {
				entranceStart ??= time
				entranceProgress = Math.min((time - entranceStart) / s.entrance.duration, 1)
			}
			if (s.turntable && !dragging.value) s.rotation.y = wrapDegrees(s.rotation.y + s.turntable * dt / 1000)
			updatePose(dt)
			render()
			const videoPlaying = !!screenVideo && !screenVideo.paused
			if (!settled || s.turntable || videoPlaying || dragging.value) frame = requestAnimationFrame(animate)
			else lastTime = undefined
		}
		schedule = () => {
			if (!frame && !disposed && !contextLost) frame = requestAnimationFrame(animate)
		}
		replayEntrance = () => {
			if (reducedMotion) return
			entranceProgress = 0
			entranceStart = undefined
			schedule()
		}

		// Pointer controls: drag rotates; shift-, right- or middle-drag moves;
		// wheel or pinch zooms; two fingers also move.
		const pointers = new Map<number, { x: number; y: number }>()
		let panning = false
		const onPointerDown = (event: PointerEvent) => {
			element.setPointerCapture(event.pointerId)
			pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
			panning = event.shiftKey || event.button === 1 || event.button === 2
			dragging.value = true
			// Finish the entrance, so the drag starts from the resting pose.
			entranceProgress = 1
			schedule()
		}
		const onPointerMove = (event: PointerEvent) => {
			const previous = pointers.get(event.pointerId)
			if (!previous) return
			const width = element.clientWidth || 1
			const height = element.clientHeight || 1
			if (pointers.size === 1) {
				const dx = event.clientX - previous.x
				const dy = event.clientY - previous.y
				if (panning) {
					s.position.x += dx / width * 100
					s.position.y += dy / height * 100
				} else {
					s.rotation.y = wrapDegrees(s.rotation.y + dx * 0.4)
					s.rotation.x = clamp(s.rotation.x + dy * 0.4, -90, 90)
				}
			} else if (pointers.size === 2) {
				const [other] = [...pointers].filter(([id]) => id !== event.pointerId).map(([, point]) => point)
				const before = Math.hypot(previous.x - other.x, previous.y - other.y)
				const after = Math.hypot(event.clientX - other.x, event.clientY - other.y)
				if (before > 0) s.scale = clamp(s.scale * after / before, 0.2, 4)
				// Each finger moves the midpoint by half its own movement.
				s.position.x += (event.clientX - previous.x) / 2 / width * 100
				s.position.y += (event.clientY - previous.y) / 2 / height * 100
			}
			pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
		}
		const onPointerUp = (event: PointerEvent) => {
			pointers.delete(event.pointerId)
			dragging.value = pointers.size > 0
		}
		const onWheel = (event: WheelEvent) => {
			event.preventDefault()
			// Trackpad pinches arrive as ctrl+wheel with small deltas: zoom faster.
			s.scale = clamp(s.scale * Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)), 0.2, 4)
		}
		const onContextMenu = (event: Event) => event.preventDefault()
		element.addEventListener('pointerdown', onPointerDown)
		element.addEventListener('pointermove', onPointerMove)
		element.addEventListener('pointerup', onPointerUp)
		element.addEventListener('pointercancel', onPointerUp)
		element.addEventListener('wheel', onWheel, { passive: false })
		element.addEventListener('contextmenu', onContextMenu)
		removePointerListeners = () => {
			element.removeEventListener('pointerdown', onPointerDown)
			element.removeEventListener('pointermove', onPointerMove)
			element.removeEventListener('pointerup', onPointerUp)
			element.removeEventListener('pointercancel', onPointerUp)
			element.removeEventListener('wheel', onWheel)
			element.removeEventListener('contextmenu', onContextMenu)
		}

		exportImage = async ({ scale, background }) => {
			if (!stage.value || contextLost) return null
			entranceProgress = 1
			updatePose()
			const width = stage.value.clientWidth
			const height = stage.value.clientHeight
			// Stay within the GPU's limits for very large exports.
			const limit = Math.min(renderer.capabilities.maxTextureSize, 8192)
			const ratio = Math.min(scale, limit / Math.max(width, height))
			renderer.setPixelRatio(ratio)
			bufferWidth = 0
			render()
			const out = document.createElement('canvas')
			out.width = element.width
			out.height = element.height
			const context = out.getContext('2d')!
			if (background && s.background.mode === 'gradient') {
				// Same stops as the page's CSS background.
				const gradient = context.createLinearGradient(0, 0, 0, out.height)
				for (const [colour, at] of gradientStops(s.background.theme, s.background.appearance)) gradient.addColorStop(at, colour)
				context.fillStyle = gradient
				context.fillRect(0, 0, out.width, out.height)
			} else if (background && s.background.mode === 'solid') {
				context.fillStyle = s.background.color
				context.fillRect(0, 0, out.width, out.height)
			}
			context.drawImage(element, 0, 0)
			renderer.setPixelRatio(basePixelRatio)
			bufferWidth = 0
			render()
			return new Promise(resolve => out.toBlob(resolve, 'image/png'))
		}

		stopWatches = [
			watch(() => props.settings, () => schedule(), { deep: true }),
			watch(() => s.phone.thickness, () => { normaliseModel(); schedule() }),
			watch(() => s.screen.fit, applyFit),
			watch(() => [s.phone.color, s.phone.brightness], applyPhoneColour),
			watch(() => s.screen.videoColour, applyVideoColour),
			watch(() => props.screen, source => loadScreen(source)),
		]
		await loadScreen(props.screen)
		if (disposed) return
		updatePose()
		render()
		ready.value = true
		schedule()
	} catch (error) {
		cleanup()
		cleanup = () => {}
		ready.value = false
		if (!disposed) console.warn('Unable to display the 3D iPhone.', error)
	}
})
</script>

<template>
	<div ref="stage" class="phone-stage">
		<canvas
			ref="canvas"
			class="phone-stage__canvas"
			:class="{ 'is-ready': ready, 'is-dragging': dragging }"
			role="img"
			aria-label="3D iPhone 15 showing the selected screen. Drag to rotate, scroll to zoom."
		/>
	</div>
</template>

<style scoped lang="scss">
.phone-stage {
	position: absolute;
	inset: 0;

	&__canvas {
		display: block;
		width: 100%;
		height: 100%;
		cursor: grab;
		touch-action: none;
		opacity: 0;
		transition: opacity 250ms ease-out;

		@media (prefers-reduced-motion: reduce) {
			transition: none;
		}

		&.is-ready {
			opacity: 1;
		}

		&.is-dragging {
			cursor: grabbing;
		}
	}
}
</style>
