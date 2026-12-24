import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Calculator, Check, ChevronDown, Copy, FlaskConical, RotateCcw, X } from 'lucide-react'
import { calculate, convert, fields, formula, initial, names, targetOf, units,
  type Field, type Inputs, type Issue, type Result } from './model'
import './molarity.css'

export function Molarity({ menu }: { menu: RefObject<HTMLButtonElement | null> }) {
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [inputs, setInputs] = useState(initial)
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState<Issue>()
  const [copy, setCopy] = useState<{ result: Result, ok: boolean }>()
  const target = targetOf(inputs)

  function focus(key: Field) {
    dialog.current?.querySelector<HTMLInputElement>('#mol-' + key)?.focus()
  }
  useLayoutEffect(() => {
    if (open) {
      dialog.current?.showModal()
      focus('mass')
    }
  }, [open])

  function update(next: Inputs) {
    setInputs(next)
    setError(undefined)
    setResult(undefined)
    setCopy(undefined)
  }
  function solve(next: Inputs) {
    const answer = calculate(next)
    setCopy(undefined)
    if ('message' in answer) {
      setError(answer)
      setResult(undefined)
      focus(answer.field)
    } else {
      setError(undefined)
      setResult(answer)
    }
  }
  function changeUnit(field: Field, unit: number) {
    const entry = convert(inputs[field], unit)
    if (typeof entry === 'string') {
      setError({ field, message: entry })
      setResult(undefined)
      focus(field)
      return
    }
    const next = { ...inputs, [field]: entry }
    update(next)
    if (result) solve(next)
  }
  async function copyResult(answer: Result) {
    try {
      await navigator.clipboard.writeText(names[answer.target] + ' ' + answer.value)
      setCopy({ result: answer, ok: true })
    } catch {
      setCopy({ result: answer, ok: false })
    }
  }
  const copied = copy?.result === result ? copy?.ok : undefined

  return <>
    <button ref={trigger} className="mol-trigger" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Calculator/>摩尔浓度计算器
    </button>
    {open && createPortal(
      <dialog ref={dialog} className="molarity" aria-labelledby="mol-title" aria-describedby="mol-hint"
        onKeyDown={event => {
          if (event.key !== 'Tab') return
          const first = dialog.current?.querySelector('button')
          const last = dialog.current?.querySelector<HTMLButtonElement>('button[type=submit]')
          if (!first || !last || event.target !== (event.shiftKey ? first : last)) return
          event.preventDefault()
          const next = event.shiftKey ? last : first
          next.focus()
        }}
        onClose={() => {
          setOpen(false)
          setCopy(undefined)
          const button = trigger.current
          const back = button?.getClientRects().length ? button : menu.current
          back?.focus({ preventScroll: true })
        }}>
        <div className="mol-heading">
          <div className="mol-icon"><FlaskConical size={23}/></div>
          <div>
            <h2 id="mol-title">摩尔浓度计算器</h2>
            <p id="mol-hint">填写任意三项，留空要计算的一项。</p>
          </div>
          <button aria-label="关闭计算器" onClick={() => dialog.current?.close()}><X size={20}/></button>
        </div>
        <div className="mol-formula">{formula(target)}</div>
        <form autoComplete="off" onSubmit={e => { e.preventDefault(); solve(inputs) }}>
          {fields.map(key => {
            const entry = inputs[key]
            const issue = error?.field === key
            // 只投影结果，保留求解目标的空输入，避免再次计算时变成四项全填。
            const computed = result?.target === key
            return <div className="mol-field" key={key} data-target={key === target}>
              <label htmlFor={'mol-' + key}>{names[key]}{key === 'mw' && <small aria-hidden="true">MW</small>}</label>
              <div className="mol-control">
                <input id={'mol-' + key} inputMode="decimal" spellCheck={false}
                  aria-invalid={issue} aria-describedby={issue ? 'mol-error' : undefined}
                  placeholder={key === target && !computed ? '待计算' : ''}
                  value={computed ? result.amount : entry.text}
                  onFocus={e => { if (computed) e.currentTarget.select() }}
                  onChange={e => update({ ...inputs, [key]: { text: e.target.value, unit: entry.unit } })}/>
                {key === 'mw' ? <span>g/mol</span> :
                  <div className="mol-unit">
                    <select aria-label={names[key] + '单位'} value={entry.unit}
                      onChange={e => changeUnit(key, Number(e.target.value))}>
                      {units[key].map((unit, i) => <option value={i} key={unit}>{unit}</option>)}
                    </select>
                    <ChevronDown size={16} aria-hidden="true"/>
                  </div>}
              </div>
              {issue && <p id="mol-error" role="alert">{error.message}</p>}
            </div>
          })}
          <div aria-live="polite">
            {result && <div className="mol-result">
              <div>{names[result.target]}<strong>{result.value}</strong></div>
              <button type="button" onClick={() => void copyResult(result)}>
                {copied ? <Check size={16}/> : <Copy size={16}/>}{copied ? '已复制' : '复制结果'}
              </button>
              <p>{result.detail}</p>
              {copied === false && <p>无法自动复制，请选中结果手动复制。</p>}
            </div>}
          </div>
          <div className="mol-actions">
            <button type="button" onClick={() => { update(initial); focus('mass') }}><RotateCcw size={16}/>重置</button>
            <button type="submit"><Calculator size={17}/>计算</button>
          </div>
        </form>
      </dialog>, document.body)}
  </>
}
