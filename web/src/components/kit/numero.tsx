// Numero: todo número de componente (fora de campo de digitar) troca dígito a dígito, na direção da mudança.
// Cada dígito é uma "roda": o antigo sai para um lado e o novo entra do outro (de baixo se o número subiu, de cima se desceu).
// Sem passar por todos os dígitos de 0 a 9 (isso girava feio no 9 → 0 e quando se segura o botão +). Rodas contadas
// da direita, então um dígito novo à esquerda não mexe nas que já existem. Sem dependência: só CSS e React.
import { useEffect, useRef, useState } from 'react';
import { cx } from './base';

const soDigitos = (t: string) => Number(t.replace(/[^0-9]/g, '')) || 0;

function Roda({ d, sobe, nova }: { d: string; sobe: boolean; nova: boolean }) {
  const montou = useRef(nova).current; // roda criada depois da primeira pintura = dígito novo (entra com escala)
  const ult = useRef(d);
  const k = useRef(0);
  const [animar, setAnimar] = useState(false);
  const [saindo, setSaindo] = useState<{ d: string; k: number } | null>(null);
  useEffect(() => {
    if (ult.current === d) return;
    k.current += 1;
    setSaindo({ d: ult.current, k: k.current });
    setAnimar(true);
    ult.current = d;
    const t = setTimeout(() => setSaindo(null), 300);
    return () => clearTimeout(t);
  }, [d]);
  return (
    <span className={cx('kw-roda', montou && 'kw-roda-nova')} data-sobe={sobe || undefined}>
      <span key={`d${d}`} className={cx('kw-dig', animar && 'kw-dig-entra')}>{d}</span>
      {saindo && <span key={`s${saindo.k}`} className="kw-dig kw-dig-sai" aria-hidden>{saindo.d}</span>}
    </span>
  );
}

/** Texto com dígitos que trocam com animação. Qualquer formato serve: '1.234,56', '08h', 'R$ 50', '7,2K'. */
export function Numero({ valor, className }: { valor: string | number; className?: string }) {
  const texto = String(valor);
  const ant = useRef(texto);
  const sobe = useRef(true);
  if (ant.current !== texto) { sobe.current = soDigitos(texto) >= soDigitos(ant.current); ant.current = texto; }
  const [pronto, setPronto] = useState(false);
  useEffect(() => setPronto(true), []);
  const chars = [...texto];
  return (
    <span className={cx('kw-numero', className)}>
      <span className="kw-sr">{texto}</span>
      <span className="kw-numero-fita" aria-hidden>
        {chars.map((c, i) => {
          const lugar = chars.length - 1 - i;
          return /[0-9]/.test(c)
            ? <Roda key={`d${lugar}`} d={c} sobe={sobe.current} nova={pronto} />
            : <span key={`s${lugar}`} className="kw-simbolo">{c === ' ' ? ' ' : c}</span>;
        })}
      </span>
    </span>
  );
}
