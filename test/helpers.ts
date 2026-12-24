import { readFileSync } from 'node:fs'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
// @ts-expect-error three 沒有附型別宣告
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/** 載入一個英雄的模型。測試只要骨架與動作，不解貼圖 */
export async function loadHero(hero: string): Promise<any> {
	const file = readFileSync(`assets/models/${hero}.glb`)
	const loader = new GLTFLoader()
	loader.register(() => ({ name: 'skip', loadTexture: async () => new THREE.Texture() }))
	return loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '')
}
