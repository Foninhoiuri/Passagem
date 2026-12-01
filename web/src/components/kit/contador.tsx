// Contador: um componente, dois jeitos. 'campo' (rótulo em cima, − n + grande) e 'botao' ("Adicionar +" que abre num
// "− n +" no próprio lugar quando passa do mínimo; loja, pedido, lista). Os dois repetem ao segurar (cada vez mais rápido),
// avisam o limite e rolam o número pelo <Numero>.
// A variante 'botao' é portada do AddToCartButton de @dorianbaffier / KokonutUI (MIT), sem motion nem Tailwind: o + nunca
// se mexe, então um segundo toque cai onde o primeiro caiu; no último passo antes do mínimo o − vira lixeira; segurar − para
// um passo antes do mínimo em vez de esvaziar a linha; no toque o passo só vale ao levantar o dedo (ou ao segurar), porque
// numa lista o dedo pode estar começando a rolar a tela.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Campo, cx } from './base';
import { limitar } from './formato';
import { Numero } from './numero';

/* Press and hold + or −: wait, then repeat faster and faster. */
const ESPERA = 380, PRIMEIRO = 150, MAIS_RAPIDO = 55;
/* How long the limit notice stays up. */
const LIMITE_MS = 1600;

export function Contador({
  valor, onChange, min = 0, max = 999, passo = 1, unidade, formatar = String, rotulo, dica, variante = 'campo', nome, rotuloAdicionar = 'Adicionar',
  textoLimite = (m) => `Limite de ${m}`, className, name,
}: {
  valor: number; onChange: (v: number) => void; min?: number; max?: number; passo?: number;
  /** Texto pequeno ao lado do número ("pessoas", "h:min"). */
  unidade?: string;
  /** Como o número aparece: horas '08h', tempo '1:30', valor 'R$ 50'. Os dígitos trocam em qualquer formato. */
  formatar?: (v: number) => string;
  /** Texto fixo acima do contador (variante 'campo'). */
  rotulo?: string; dica?: string;
  /** 'campo' ou 'botao' ("Adicionar +" que abre ao passar do mínimo). */
  variante?: 'campo' | 'botao';
  /** Nome usado nos rótulos para leitor de tela ("Croissant"). */
  nome?: string; rotuloAdicionar?: string; textoLimite?: (max: number) => string; className?: string;
  /** Com ele o valor também vai no envio do formulário (FormData). */
  name?: string;
}) {
  const id = useId();
  const botao = variante === 'botao';
  const nomeA = nome ?? rotulo ?? 'valor';
  const ref = useRef(valor); ref.current = valor;
  const seguro = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toque = useRef<number | null>(null);
  const limite = useRef<ReturnType<typeof setTimeout>>(undefined);
  const addRef = useRef<HTMLButtonElement>(null);
  const maisRef = useRef<HTMLButtonElement>(null);
  const foco = useRef<'add' | 'mais' | null>(null);
  const [batidas, setBatidas] = useState(0);
  const [mostraLimite, setMostraLimite] = useState(false);
  const fechado = botao && valor <= min;
  const noMax = valor >= max;
  const lixeira = botao && valor - passo <= min;

  const grava = useCallback((n: number) => {
    const c = limitar(n, min, max, passo);
    if (c === ref.current) return;
    ref.current = c; onChange(c);
  }, [min, max, passo, onChange]);
  const bateuLimite = useCallback(() => {
    setBatidas((b) => b + 1); setMostraLimite(true);
    clearTimeout(limite.current); limite.current = setTimeout(() => setMostraLimite(false), LIMITE_MS);
  }, []);
  /** Um passo; false quando não dá. */
  const dar = useCallback((d: number) => {
    if (d > 0 && ref.current >= max) { bateuLimite(); return false; }
    if (d < 0 && ref.current <= min) return false;
    if (botao && d < 0 && ref.current + d <= min) foco.current = 'add'; // o último saiu: devolve o foco ao "Adicionar"
    grava(ref.current + d);
    return true;
  }, [grava, bateuLimite, max, min, botao]);
  const parar = useCallback(() => { clearTimeout(seguro.current); toque.current = null; }, []);
  const soltar = () => { const d = toque.current; parar(); if (d !== null) dar(d); };

  const segurar = (d: number) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ponteiro sintético ou já solto */ }
    parar();
    let intervalo = PRIMEIRO;
    const piso = botao ? min + passo : min; // segurar − não esvazia a linha: isso pede um toque próprio
    const repete = () => {
      if (d < 0 && ref.current <= piso) return;
      if (!dar(d)) return;
      intervalo = Math.max(MAIS_RAPIDO, intervalo * 0.82);
      seguro.current = setTimeout(repete, intervalo);
    };
    if (e.pointerType === 'touch') {
      toque.current = d;
      seguro.current = setTimeout(() => { toque.current = null; if (dar(d)) seguro.current = setTimeout(repete, PRIMEIRO); }, ESPERA);
      return;
    }
    if (!dar(d)) return;
    seguro.current = setTimeout(repete, ESPERA);
  };
  // Mouse passa no pointerdown, toque ao soltar; Enter e Espaço chegam como click (detail 0).
  const teclado = (d: number) => (e: React.MouseEvent) => { if (e.detail === 0) dar(d); };
  const eventos = (d: number) => ({ onClick: teclado(d), onLostPointerCapture: parar, onPointerCancel: parar, onPointerDown: segurar(d), onPointerUp: soltar });

  useEffect(() => {
    if (foco.current === 'mais' && !fechado) maisRef.current?.focus();
    if (foco.current === 'add' && fechado) requestAnimationFrame(() => addRef.current?.focus());
    foco.current = null;
    if (fechado) clearTimeout(seguro.current);
  }, [fechado]);
  useEffect(() => () => { clearTimeout(seguro.current); clearTimeout(limite.current); }, []);

  const oculto = name && <input type="hidden" name={name} value={valor} />;
  const aviso = mostraLimite && <span className="kw-qtd-aviso" role="status">{textoLimite(max)}</span>;
  const numero = (
    <span key={batidas} aria-hidden className={batidas ? 'kw-qtd-treme' : undefined}><Numero valor={formatar(valor)} /></span>
  );

  if (botao) {
    return (
      <div className={cx('kw-qtd', className)}>
        {oculto}{aviso}
        <div className="kw-qtd-pilula" data-aberto={!fechado || undefined}>
          {!fechado ? (
            <div role="group" aria-label={`Quantidade de ${nomeA}`} className="kw-qtd-grupo">
              <button type="button" className="kw-qtd-botao kw-qtd-menos" aria-label={lixeira ? `Remover ${nomeA}` : `Menos um ${nomeA}`} {...eventos(-passo)}>
                {lixeira
                  ? <svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3" /></svg>
                  : <svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg>}
              </button>
              <output className="kw-qtd-valor" aria-live="polite"><span className="kw-sr">{`${formatar(valor)} ${nomeA}`}</span>{numero}</output>
              <button type="button" ref={maisRef} className="kw-qtd-botao kw-qtd-mais" aria-disabled={noMax} data-max={noMax || undefined} aria-label={`Mais um ${nomeA}`} {...eventos(passo)}>
                <svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14" /></svg>
              </button>
            </div>
          ) : (
            <button type="button" ref={addRef} className="kw-qtd-add" aria-label={`${rotuloAdicionar} ${nomeA}`} onClick={() => { foco.current = 'mais'; grava(min + passo); }}>
              <span className="kw-qtd-rotulo" aria-hidden>{rotuloAdicionar}</span>
              <svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14" /></svg>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <Campo id={id} rotulo={rotulo ?? nomeA} dica={dica} className={className}>
      <div className="kw-qtd">
        {oculto}{aviso}
        <div className="kw-contador">
          <button type="button" className="kw-contador-botao" tabIndex={-1} aria-hidden disabled={valor <= min} {...eventos(-passo)}>
            <svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg>
          </button>
          <div
            id={id} role="spinbutton" tabIndex={0} className="kw-contador-valor"
            aria-valuenow={valor} aria-valuemin={min} aria-valuemax={max} aria-valuetext={formatar(valor) + (unidade ? ` ${unidade}` : '')}
            onKeyDown={(e) => {
              const k: Record<string, number> = { ArrowUp: passo, ArrowRight: passo, ArrowDown: -passo, ArrowLeft: -passo, PageUp: passo * 10, PageDown: -passo * 10 };
              if (e.key in k) { e.preventDefault(); if (k[e.key] > 0 && valor >= max) bateuLimite(); else grava(valor + k[e.key]); }
              if (e.key === 'Home') { e.preventDefault(); onChange(min); }
              if (e.key === 'End') { e.preventDefault(); onChange(max); }
            }}
          >
            <span className="kw-contador-numero">{numero}</span>
            {unidade && <span className="kw-contador-unidade">{unidade}</span>}
          </div>
          <button type="button" className="kw-contador-botao" tabIndex={-1} aria-hidden aria-disabled={noMax} data-max={noMax || undefined} {...eventos(passo)}>
            <svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14" /></svg>
          </button>
        </div>
      </div>
    </Campo>
  );
}
