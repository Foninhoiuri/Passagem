import type { ReactNode } from 'react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export type Base = { rotulo: string; dica?: string; erro?: string; className?: string };

/** Moldura comum: rótulo em cima, dica à direita, erro embaixo. */
export function Campo({ id, rotulo, dica, erro, className, children }: Base & { id: string; children: ReactNode }) {
  return (
    <div className={cx('kw-campo', className)}>
      <div className="kw-campo-topo">
        <label className="kw-rotulo" htmlFor={id}>{rotulo}</label>
        {dica && <span className="kw-dica">{dica}</span>}
      </div>
      {children}
      {erro && <p id={`${id}-erro`} className="kw-erro" role="alert">{erro}</p>}
    </div>
  );
}

