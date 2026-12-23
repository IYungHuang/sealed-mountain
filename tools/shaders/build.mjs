// fx.glsl → fx.tsl.js。GLSL 好寫好讀，但 WebGPU 只吃節點，所以用 three 附的轉譯器轉。
import { readFileSync, writeFileSync } from 'node:fs'
import GLSLDecoder from 'three/examples/jsm/transpiler/GLSLDecoder.js'
import Transpiler from 'three/examples/jsm/transpiler/Transpiler.js'
import TSLEncoder from 'three/examples/jsm/transpiler/TSLEncoder.js'

const src = new URL('../../client/gfx/fx.glsl', import.meta.url)
const out = new URL('../../client/gfx/fx.tsl.js', import.meta.url)

/** 轉譯器只認得一行一個宣告：把 float a = 1.0, b = 2.0; 拆開 */
function splitDeclarations(code) {
	return code.replace(
		/(^|[;{}\n])(\s*)(float|vec2|vec3|vec4)\s+(\w+\s*=[^;]*);/g,
		(_, lead, ws, type, list) => {
			const parts = []
			let depth = 0
			let from = 0
			for (let i = 0; i <= list.length; i++) {
				if ('([{'.includes(list[i])) depth++
				if (')]}'.includes(list[i])) depth--
				if (i === list.length || (list[i] === ',' && depth === 0)) {
					parts.push(list.slice(from, i).trim())
					from = i + 1
				}
			}
			return lead + ws + parts.map((p) => `${type} ${p};`).join(' ')
		},
	)
}

const glsl = splitDeclarations(
	readFileSync(src, 'utf8')
		.replace(/\/\/.*$/gm, '')
		// WGSL 的 smoothstep 不接受 edge0 > edge1；ss 用自己的公式，兩個方向都成立
		.replaceAll('smoothstep(', 'ss('),
)
let js = new Transpiler(new GLSLDecoder(), new TSLEncoder()).parse(glsl)

// 之後會被改寫的區域變數要宣告成 toVar，否則 assign 沒有作用
js = js
	.split(/(?=export const )/)
	.map((fn) => {
		const written = new Set([...fn.matchAll(/\b(\w+)\.(?:\w+Assign|assign)\(/g)].map((m) => m[1]))
		return fn.replace(/^(\s*const )(\w+) = (.*);$/gm, (line, head, name, expr) =>
			written.has(name) && !expr.endsWith('.toVar()')
				? `${head}${name} = ${/^[\d.]+$/.test(expr) ? `float( ${expr} )` : `( ${expr} )`}.toVar();`
				: line,
		)
	})
	.join('')
if (/\bfloat\(/.test(js) && !/import \{[^}]*\bfloat\b/.test(js))
	js = js.replace('import { ', 'import { float, ')
if (/\bpow2?\([^;]*, 2\.0 \)/.test(js))
	throw new Error('平方請用 sq()：負數底的 pow 在 WGSL 是 NaN')
writeFileSync(out, '// 由 fx.glsl 產生，不要手改；改 fx.glsl 後執行 pnpm shaders\n' + js)
console.log('fx.tsl.js', js.length)
