import { defineConfig } from 'vite'

export default defineConfig({
	root: 'client',
	publicDir: '../assets',
	appType: 'spa',
	build: { outDir: '../dist', emptyOutDir: true, target: 'esnext', chunkSizeWarningLimit: 2000 },
	optimizeDeps: { include: ['three', 'three/examples/jsm/loaders/GLTFLoader.js'] },
})
