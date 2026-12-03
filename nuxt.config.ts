// Same Nuxt setup as glid.cash, trimmed to the 3D phone.
export default defineNuxtConfig({
	compatibilityDate: '2025-07-15',
	devtools: {
		enabled: false
	},
	devServer: {
		host: '0.0.0.0',
		port: 3000
	},
	css: ['~/assets/scss/main.scss'],
	app: {
		head: {
			htmlAttrs: {
				lang: 'en'
			},
			charset: 'utf-8',
			viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
			title: 'Glid Preview Engine',
			meta: [{
				name: 'description',
				content: 'Render app screens on a 3D iPhone: swap the screen, drag to change the angle, export a PNG.'
			}, {
				name: 'robots',
				content: 'noindex, nofollow'
			}, {
				name: 'theme-color',
				content: '#111111'
			}, {
				name: 'color-scheme',
				content: 'dark'
			}],
			link: [{
				rel: 'icon',
				href: '/favicon.ico',
				sizes: '48x48'
			}, {
				rel: 'icon',
				href: '/favicon.svg',
				type: 'image/svg+xml'
			}]
		}
	},
	nitro: {
		prerender: {
			routes: ['/']
		}
	}
})
