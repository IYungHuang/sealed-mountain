import { defineConfig } from 'vite'

export default defineConfig({
	root: 'client',
	publicDir: '../assets',
	appType: 'spa',
	build: { outDir: '../dist', emptyOutDir: true, target: 'esnext', chunkSizeWarningLimit: 2000 },
	optimizeDeps: {
		include: [
			'three/webgpu',
			'three/tsl',
			'three/examples/jsm/loaders/GLTFLoader.js',
			'three/examples/jsm/tsl/display/BloomNode.js',
			'three/examples/jsm/tsl/display/GTAONode.js',
			'three/examples/jsm/tsl/display/GodraysNode.js',
		],
	},
})
