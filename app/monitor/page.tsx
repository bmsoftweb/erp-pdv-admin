import React, { useCallback, useEffect, useState } from 'react';
import { Armchair, Banknote, CircleDot, CreditCard, Monitor, PowerOff, QrCode, Receipt, ShoppingCart, User } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { AvisoErro } from '@/components/AvisoErro';
import { SeletorFilial, useFilial } from '@/components/SeletorFilial';
import { api, moeda } from '@/lib/api';

/**
 * Monitorar Caixas: situação de hoje de todos os caixas da filial (server/monitor.ts), atualizada a cada 30 s.
 * Paleta pastel: cada número no seu tom; o texto fica sempre na tinta do tema, a cor só marca o bloco.
 */

type Hora = { hora: number; qtd: number; total: number };
/** Mesma faixa de horas e mesma escala em todos os gráficos, para comparar os caixas */
type Escala = { de: number; ate: number; maior: number };

interface Movimento {
  qtd: number;
  total: number;
  canceladas: number;
  ticket: number;
  ultima?: string | null;
  ultima_valor?: number;
  dinheiro: number;
  cartao: number;
  pix: number;
  outros: number;
  horas: Hora[];
}
interface CaixaMonitor extends Movimento {
  id: number;
  numero: number;
  descricao: string;
  ativo: boolean;
  ligado: boolean;
  operador: string | null;
  ultimo_acesso: string | null;
  ultimo_sinal: string | null;
}
interface Dados {
  agora: string;
  caixas: CaixaMonitor[];
  semCaixa: Movimento | null;
  total: Movimento & { ligados: number };
  horas: Hora[];
  mesas: { abertas: number; valor: number } | null;
}

const ATUALIZAR_MS = 30_000;
const hora = (v?: string | null) => (v ? v.slice(11, 16) : '');
const R$ = (v: number) => `R$ ${moeda(v)}`;

// Tons pastéis dos blocos (fundo e ícone); o número fica na tinta do tema
const TONS = {
  lavanda: 'bg-violet-100/70 text-violet-500 dark:bg-violet-900/25 dark:text-violet-300',
  menta: 'bg-emerald-100/70 text-emerald-500 dark:bg-emerald-900/25 dark:text-emerald-300',
  pessego: 'bg-orange-100/70 text-orange-400 dark:bg-orange-900/25 dark:text-orange-300',
  ceu: 'bg-sky-100/70 text-sky-500 dark:bg-sky-900/25 dark:text-sky-300',
  rosa: 'bg-pink-100/70 text-pink-400 dark:bg-pink-900/25 dark:text-pink-300',
  manteiga: 'bg-amber-100/70 text-amber-500 dark:bg-amber-900/25 dark:text-amber-300',
};

export default function MonitorPage() {
  const [dados, setDados] = useState<Dados | null>(null);
  const { filiais, filial, setFilial, erro: erroFiliais } = useFilial();
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    if (filial == null) return;
    try {
      setDados(await api<Dados>(`/api/monitor?empresa=${filial}`));
    } catch (e: any) {
      setErro(e.message);
    }
  }, [filial]);
  useRefreshDaTela(carregar);

  useEffect(() => {
    carregar();
    const t = setInterval(carregar, ATUALIZAR_MS);
    return () => clearInterval(t);
  }, [carregar]);

  const t = dados?.total;
  const escala: Escala | null = dados?.horas.length
    ? {
        de: Math.min(...dados.horas.map((h) => h.hora)),
        ate: Math.max(...dados.horas.map((h) => h.hora), Number(dados.agora.slice(11, 13))),
        maior: Math.max(1, ...[...dados.caixas, ...(dados.semCaixa ? [dados.semCaixa] : [])].flatMap((c) => c.horas.map((h) => h.total))),
      }
    : null;
  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5 bg-[#faf8fd] dark:bg-transparent">
      <div className="flex flex-wrap items-center gap-3">
        {filiais && <SeletorFilial filiais={filiais} filial={filial} onChange={(id) => (setDados(null), setFilial(id))} />}
        <span className="text-xs text-stone-500 dark:text-stone-400">{dados ? `Hoje · atualizado às ${dados.agora.slice(11, 16)} (a cada 30 s)` : 'Carregando…'}</span>
      </div>

      {t && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 min-[1800px]:grid-cols-6 gap-3">
          <Bloco tom="lavanda" icone={Monitor} rotulo="Caixas ligados" valor={`${t.ligados} de ${dados!.caixas.filter((c) => c.ativo).length}`} />
          <Bloco tom="ceu" icone={ShoppingCart} rotulo="Vendido hoje" valor={R$(t.total)} detalhe={`${t.qtd} venda(s)${t.canceladas ? ` · ${t.canceladas} cancelada(s)` : ''}`} />
          <Bloco tom="rosa" icone={Receipt} rotulo="Ticket médio" valor={R$(t.ticket)} />
          <Bloco tom="menta" icone={Banknote} rotulo="Dinheiro nos caixas" valor={R$(t.dinheiro)} detalhe="Vendas em dinheiro, sem o troco" />
          <Bloco tom="pessego" icone={CreditCard} rotulo="Cartão / PIX" valor={R$(t.cartao + t.pix)} detalhe={`Cartão ${R$(t.cartao)} · PIX ${R$(t.pix)}`} />
          {dados!.mesas ? (
            <Bloco tom="manteiga" icone={Armchair} rotulo="Mesas abertas" valor={String(dados!.mesas.abertas)} detalhe={`${R$(dados!.mesas.valor)} a receber`} />
          ) : (
            <Bloco tom="manteiga" icone={QrCode} rotulo="Outras formas" valor={R$(t.outros)} />
          )}
        </div>
      )}

      {dados && escala && <VendasPorHora horas={dados.horas} escala={escala} />}

      {dados && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {dados.caixas.map((c) => (
            <CartaoCaixa key={c.id} c={c} escala={escala} />
          ))}
          {dados.semCaixa && <CartaoCaixa c={{ ...dados.semCaixa, id: 0, numero: 0, descricao: 'Vendas sem caixa identificado', ativo: true, ligado: false, operador: null, ultimo_acesso: null, ultimo_sinal: null }} escala={escala} semCaixa />}
          {!dados.caixas.length && <p className="text-sm text-stone-500">Nenhum caixa cadastrado nesta filial.</p>}
        </div>
      )}
      {filiais && !filiais.length && <p className="text-sm text-stone-500">Nenhuma filial ativa para administrar.</p>}
      {(erro || erroFiliais) && <AvisoErro mensagem={erro || erroFiliais} onFechar={() => setErro('')} />}
    </div>
  );
}

const Bloco: React.FC<{ tom: keyof typeof TONS; icone: React.ElementType; rotulo: string; valor: string; detalhe?: string }> = ({ tom, icone: Icone, rotulo, valor, detalhe }) => (
  <div className="rounded-xl bg-white dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800 p-4 flex gap-3 items-start min-w-0">
    <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${TONS[tom]}`}>
      <Icone className="w-[18px] h-[18px]" />
    </div>
    <div className="min-w-0">
      <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">{rotulo}</div>
      <div className="text-lg font-bold text-stone-800 dark:text-stone-100 tabular-nums truncate">{valor}</div>
      {detalhe && <div className="text-[11px] text-stone-400 dark:text-stone-500 truncate">{detalhe}</div>}
    </div>
  </div>
);

/** Vendas da filial por hora: uma série só (sem legenda), barra lavanda; o valor exato vai na dica */
/** Todas as horas da escala, com zero nas que não venderam */
const faixaDe = (horas: Hora[], e: Escala): Hora[] => Array.from({ length: e.ate - e.de + 1 }, (_, k) => horas.find((h) => h.hora === e.de + k) ?? { hora: e.de + k, qtd: 0, total: 0 });
const dicaHora = (h: Hora) => `${String(h.hora).padStart(2, '0')}h: ${R$(h.total)}`;

const VendasPorHora: React.FC<{ horas: Hora[]; escala: Escala }> = ({ horas, escala }) => {
  const faixa = faixaDe(horas, escala);
  const maior = Math.max(...faixa.map((h) => h.total), 1);
  return (
    <div className="rounded-xl bg-white dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800 p-4">
      <div className="text-xs font-semibold text-stone-600 dark:text-stone-300 mb-3">Vendas por hora</div>
      <div className="flex items-end gap-[2px] h-28 border-b border-stone-200 dark:border-stone-700">
        {faixa.map((h) => (
          <div key={h.hora} className="flex-1 h-full flex items-end group" title={dicaHora(h)} data-dica-desc={`${h.qtd} venda(s)`}>
            <div className="w-full rounded-t-[4px] bg-violet-300 group-hover:bg-violet-400 dark:bg-violet-400/70 transition-colors" style={{ height: `${h.total ? Math.max(3, (h.total / maior) * 100) : 0}%` }} />
          </div>
        ))}
      </div>
      <div className="flex gap-[2px] mt-1">
        {faixa.map((h) => (
          <div key={h.hora} className="flex-1 text-center text-[10px] text-stone-400 tabular-nums">
            {h.hora}h
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Vendas por hora do caixa: linha de 2px em lavanda com área bem clara embaixo, uma série só (sem legenda).
 * Passando o mouse, a coluna da hora acende e a dica mostra o valor e as vendas.
 */
const LinhaHoras: React.FC<{ horas: Hora[]; escala: Escala }> = ({ horas, escala }) => {
  const faixa = faixaDe(horas, escala);
  const passo = faixa.length > 1 ? 100 / (faixa.length - 1) : 0;
  const pontos = faixa.map((h, i) => `${faixa.length > 1 ? i * passo : 50},${38 - (h.total / escala.maior) * 34}`);
  return (
    <div>
      <div className="relative h-12">
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
          <polygon points={`0,40 ${pontos.join(' ')} ${faixa.length > 1 ? 100 : 50},40`} className="fill-violet-100/70 dark:fill-violet-400/10" />
          <polyline points={pontos.join(' ')} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-violet-400 dark:stroke-violet-300" />
          <line x1="0" x2="100" y1="40" y2="40" vectorEffect="non-scaling-stroke" strokeWidth={1} className="stroke-stone-200 dark:stroke-stone-700" />
        </svg>
        <div className="absolute inset-0 flex">
          {faixa.map((h) => (
            <div key={h.hora} className="flex-1 hover:bg-violet-200/30 dark:hover:bg-violet-400/10 rounded-sm" title={dicaHora(h)} data-dica-desc={`${h.qtd} venda(s)`} />
          ))}
        </div>
      </div>
      <div className="flex justify-between mt-0.5 text-[10px] text-stone-400 tabular-nums">
        <span>{escala.de}h</span>
        <span>{escala.ate}h</span>
      </div>
    </div>
  );
};

const Linha: React.FC<{ rotulo: string; valor: string; forte?: boolean }> = ({ rotulo, valor, forte }) => (
  <div className="flex justify-between gap-2 text-xs">
    <span className="text-stone-500 dark:text-stone-400">{rotulo}</span>
    <span className={`tabular-nums ${forte ? 'font-bold text-stone-800 dark:text-stone-100' : 'text-stone-700 dark:text-stone-300'}`}>{valor}</span>
  </div>
);

const CartaoCaixa: React.FC<{ c: CaixaMonitor; escala: Escala | null; semCaixa?: boolean }> = ({ c, escala, semCaixa }) => {
  // Situação com ícone e texto (nunca só a cor)
  const situacao = semCaixa
    ? null
    : !c.ativo
      ? { Icone: PowerOff, texto: 'Inativo', classe: 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400' }
      : c.ligado
        ? { Icone: CircleDot, texto: 'Ligado', classe: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200' }
        : { Icone: PowerOff, texto: 'Desligado', classe: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-200' };
  return (
    <div className={`rounded-xl bg-white dark:bg-stone-900 border p-4 space-y-3 ${c.ligado ? 'border-emerald-200 dark:border-emerald-900/60' : 'border-stone-200/70 dark:border-stone-800'} ${!c.ativo ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-bold text-stone-800 dark:text-stone-100 truncate">{semCaixa ? c.descricao : `Caixa ${c.numero}`}</div>
          {!semCaixa && <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">{c.descricao}</div>}
        </div>
        {situacao && (
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${situacao.classe}`} title={c.ultimo_sinal ? `Último sinal às ${hora(c.ultimo_sinal)}` : 'Sem sinal do PDV'}>
            <situacao.Icone className="w-3 h-3" />
            {situacao.texto}
          </span>
        )}
      </div>
      {!semCaixa && (
        <div className="flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
          <User className="w-3.5 h-3.5" />
          <span className="truncate">{c.operador ? `${c.operador}${c.ultimo_acesso ? ` · entrou ${c.ultimo_acesso.slice(8, 10)}/${c.ultimo_acesso.slice(5, 7)} ${hora(c.ultimo_acesso)}` : ''}` : 'Ninguém entrou ainda'}</span>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Mini tom="ceu" rotulo="Vendido" valor={R$(c.total)} />
        <Mini tom="rosa" rotulo="Ticket médio" valor={R$(c.ticket)} />
        <Mini tom="menta" rotulo="Dinheiro" valor={R$(c.dinheiro)} />
      </div>
      {escala && <LinhaHoras horas={c.horas} escala={escala} />}
      <div className="space-y-1">
        <Linha rotulo="Vendas" valor={`${c.qtd}${c.canceladas ? ` (+${c.canceladas} cancelada${c.canceladas > 1 ? 's' : ''})` : ''}`} />
        <Linha rotulo="Cartão" valor={R$(c.cartao)} />
        <Linha rotulo="PIX" valor={R$(c.pix)} />
        {c.outros > 0 && <Linha rotulo="Outras formas" valor={R$(c.outros)} />}
        <Linha rotulo="Última venda" valor={c.ultima ? `${c.ultima} · ${R$(c.ultima_valor ?? 0)}` : '—'} />
      </div>
    </div>
  );
};

const Mini: React.FC<{ tom: keyof typeof TONS; rotulo: string; valor: string }> = ({ tom, rotulo, valor }) => (
  <div className={`rounded-lg px-2.5 py-2 ${TONS[tom].split(' ').filter((c) => c.startsWith('bg-') || c.startsWith('dark:bg-')).join(' ')}`}>
    <div className="text-[10px] text-stone-500 dark:text-stone-400">{rotulo}</div>
    <div className="text-sm font-bold text-stone-800 dark:text-stone-100 tabular-nums truncate">{valor}</div>
  </div>
);
