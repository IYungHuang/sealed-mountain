import { expect, it } from 'vitest'
import golden from './trace.json'
import { traces } from './trace.js'

it('整場結果與紀錄一致', () => expect(traces()).toEqual(golden))
