import { expect, test } from 'vitest'
import { calculate, convert, fields, initial, rangeError, units, type Field, type Inputs } from '../src/features/molarity/model'

function inputs(...values: string[]): Inputs {
  const data = { ...initial }
  fields.forEach((key, i) => { data[key] = { ...initial[key], text: values[i] } })
  return data
}

test.each([
  ['', '500', '10', '2', '10 mg'],
  ['5', '250', '', '10', '2 mM'],
  ['.05', '500', '0.2', '', '0.5 mL'],
  ['3', '', '2', '5', '300 g/mol'],
  [' 1e-3 ', '2.5e+2', ' ', '1', '0.004 mM'],
  ['1', '3', '1', '', '333.333 mL'],
])('手填 %s mg、%s g/mol、%s mM、%s mL', (m, mw, c, v, value) => {
  expect(calculate(inputs(m, mw, c, v))).toMatchObject({ value })
})

test('纳摩尔、微升、纳克和反算', () => {
  const data = inputs('', '400', '50', '100')
  data.concentration.unit = 3
  data.volume.unit = 2
  data.mass.unit = 3
  expect(calculate(data)).toMatchObject({ value: '2 ng' })
  data.mass = { unit: 2, text: '50' }
  data.mw.text = '500'
  data.concentration = { unit: 2, text: '200' }
  data.volume.text = ''
  expect(calculate(data)).toMatchObject({ value: '500 µL', detail: expect.stringContaining('mol/L') })
})

test('每种单位往返不累积显示舍入误差', () => {
  for (const key of fields) {
    let entry: Inputs[Field] = { text: '1.234567891', unit: 0 }
    for (const index of [...units[key].keys(), 0]) {
      const next = convert(entry, index)
      if (typeof next === 'string') throw Error(next)
      expect(next.base).toBe(1.234567891)
      expect(Number(next.text)).toBeCloseTo(1.23457 * 1000 ** index, 4)
      entry = next
    }
  }
  expect(convert({text:'bad', unit:0}, 1)).toMatch(/正数/)
  expect(convert(initial.mass, 2)).toEqual({text:'',unit:2})
})

test.each(['-1', '0', 'x', '1e', '3mg', '1 2', 'Infinity', '1e-400', '1e309'])('拒绝无效数值 %s', text => {
  expect(calculate(inputs('', text, '1', '1'))).toMatchObject({field:'mw'})
})

test('缺项、全填和结果溢出', () => {
  expect(calculate(initial)).toMatchObject({message:'还需填写 3 项'})
  expect(calculate(inputs('1','2','',''))).toMatchObject({message:'还需填写 1 项'})
  expect(calculate(inputs('1','2','3','4'))).toMatchObject({message:'请清空要计算的一项'})
  for (const exponent of ['1e300','1e-300']) {
    expect(calculate(inputs('',exponent,exponent,'1'))).toMatchObject({message:rangeError})
  }
})
