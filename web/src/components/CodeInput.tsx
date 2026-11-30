// Base: input-otp do shadcn/ui (MIT), com as casas desenhadas para 6 números.
import { OTPInput } from 'input-otp'
import { Check } from '@untitledui/icons'
import type { CSSProperties, Ref } from 'react'

/** testando: uma onda passa pelas casas. certo: elas se fundem numa só. errado: se juntam, batem e voltam. */
export type CodeState = '' | 'testando' | 'certo' | 'errado'
type Props = { value: string; onChange: (v: string) => void; onComplete: (v: string) => void; state: CodeState; disabled?: boolean; invalid?: boolean; autoFocus?: boolean; ref?: Ref<HTMLInputElement> }

export function CodeInput({ value, onChange, onComplete, state, disabled, invalid, autoFocus, ref }: Props) {
  return <div className="code-box" data-state={state || undefined}>
    <OTPInput ref={ref} maxLength={6} value={value} onChange={onChange} onComplete={onComplete} disabled={disabled} autoFocus={autoFocus} inputMode="numeric" pattern="^\d+$" autoComplete="off"
      aria-label="Código da sala, 6 números" aria-invalid={invalid} aria-describedby="join-error" containerClassName="code-input"
      render={({ slots }) => <>{slots.map((s, i) => <span key={i} className="code-slot" style={{ '--i': i, '--d': 2.5 - i } as CSSProperties} data-active={(s.isActive && !state) || undefined} data-invalid={invalid || undefined} data-filled={s.char ? true : undefined}><b>{s.char}</b>{s.hasFakeCaret && <i className="code-caret" />}</span>)}</>} />
    <Check className="code-ok" aria-hidden="true" />
    <span className="kw-sr" role="status">{state === 'certo' ? 'Código certo, entrando' : state === 'testando' ? 'Conferindo o código' : ''}</span>
  </div>
}
