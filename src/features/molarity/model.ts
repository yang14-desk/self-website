export const fields = ['mass', 'mw', 'concentration', 'volume'] as const
export type Field = typeof fields[number]
export const names = { mass: '质量', mw: '摩尔质量', concentration: '摩尔浓度', volume: '溶液终体积' }

const scales = [1, 1e-3, 1e-6, 1e-9]
export const units = {
  mass: ['g', 'mg', 'µg', 'ng'],
  mw: ['g/mol'],
  concentration: ['M', 'mM', 'µM', 'nM'],
  volume: ['L', 'mL', 'µL'],
}

// 换单位时保留未舍入的基准值，手动编辑后重新从文本解析。
type Entry = { text: string, unit: number, base?: number }
export type Inputs = Record<Field, Entry>
export const initial: Inputs = {
  mass: { text: '', unit: 1 }, mw: { text: '', unit: 0 },
  concentration: { text: '', unit: 1 }, volume: { text: '', unit: 1 },
}
export const rangeError = '超出计算范围，请调整数值或单位'
const positive = (n: number) => Number.isFinite(n) && n > 0
export function format(value: number) {
  const n = Number(value.toPrecision(6))
  return n >= 1e6 || n < 1e-4 ? n.toExponential() : String(n)
}

function read(entry: Entry): number | string {
  if (entry.base !== undefined) return entry.base
  const text = entry.text.trim()
  if (!/^\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return '请输入不带单位的正数'
  const value = Number(text)
  if (!value && !/[1-9]/.test(text.split(/e/i)[0])) return '数值必须大于 0'
  const base = value * scales[entry.unit]
  return positive(base) ? base : rangeError
}

export function convert(entry: Entry, unit: number): Entry | string {
  if (!entry.text.trim()) return { text: '', unit }
  const base = read(entry)
  if (typeof base === 'string') return base
  const value = base / scales[unit]
  return positive(value) ? { text: format(value), unit, base } : rangeError
}

export function targetOf(inputs: Inputs) {
  const empty = fields.filter(key => !inputs[key].text.trim())
  return empty.length === 1 ? empty[0] : undefined
}

const labels = { mass: '质量', mw: '摩尔质量', concentration: '浓度', volume: '终体积' }
function expression(target: Field, values: Record<Field, string>) {
  const { mass, mw, concentration, volume } = values
  if (target === 'mass') return concentration + ' × ' + volume + ' × ' + mw
  const factors = (['concentration', 'volume', 'mw'] as const).filter(key => key !== target)
  return mass + ' ÷ (' + factors.map(key => values[key]).join(' × ') + ')'
}
export function formula(target: Field = 'mass') {
  return labels[target] + ' = ' + expression(target, labels)
}

export type Result = { target: Field, amount: string, value: string, detail: string }
export type Issue = { field: Field, message: string }
export function calculate(inputs: Inputs): Result | Issue {
  const numbers = { mass: 0, mw: 0, concentration: 0, volume: 0 }
  const empty: Field[] = []
  for (const key of fields) {
    if (!inputs[key].text.trim()) { empty.push(key); continue }
    const value = read(inputs[key])
    if (typeof value === 'string') return { field: key, message: value }
    numbers[key] = value
  }
  if (empty.length !== 1) return {
    field: empty[0] ?? 'mass',
    message: empty.length ? '还需填写 ' + (empty.length - 1) + ' 项' : '请清空要计算的一项',
  }
  const target = empty[0]
  const { mass, mw, concentration, volume } = numbers
  let base: number
  switch (target) {
    case 'mass': base = concentration * volume * mw; break
    case 'mw': base = mass / (concentration * volume); break
    case 'concentration': base = mass / (volume * mw); break
    case 'volume': base = mass / (concentration * mw); break
  }
  const unit = inputs[target].unit
  const value = base / scales[unit]
  if (!positive(value)) return { field: target, message: rangeError }
  const display = { mass: '', mw: '', concentration: '', volume: '' }
  const symbols = { mass: 'g', mw: 'g/mol', concentration: 'mol/L', volume: 'L' }
  numbers[target] = base
  for (const key of fields) display[key] = format(numbers[key]) + ' ' + symbols[key]
  const rounded = fields.some(key => Number(format(numbers[key])) !== numbers[key])
  const amount = format(value)
  return {
    target, amount, value: amount + ' ' + units[target][unit],
    detail: expression(target, display) + (rounded ? ' ≈ ' : ' = ') + display[target],
  }
}
