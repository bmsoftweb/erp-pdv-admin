import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { FormCrm, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { BotaoAcao, SeparadorAcoes, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { Toggle } from '@/components/Toggle';
import { api } from '@/lib/api';
import { SeletorFilial, useFilial } from '@/components/SeletorFilial';

/**
 * Caixas do PDV da filial (pdv_caixas): um por computador do erp-pdv, com as configurações dele (TEF, série da NFC-e,
 * teclado virtual, balança e impressora não fiscal). O token é digitado uma vez no login do PDV ("Registrar").
 */

interface Caixa {
  id?: number;
  numero?: number;
  descricao: string;
  usuario_id: number | null;
  login?: string | null;
  token?: string;
  ativo: boolean | number;
  novo_token?: boolean;
  sitef_ip: string;
  sitef_loja: string;
  sitef_terminal: string;
  teclado_virtual: boolean | number;
  /** Painel à esquerda da tela de venda do erp-pdv: V vitrine (imagens), N teclado numérico */
  painel_venda: 'V' | 'N';
  /** Só dígitos; vazio = série livre da filial */
  serie_nfce: string | number | null;
  balanca: boolean | number;
  balanca_velocidade: number;
  balanca_formato: string;
  balanca_modelo: string;
  impressora_modelo: string;
  impressora_modo: 'driver' | 'escpos';
  impressora_largura: number;
  impressora_gaveta: boolean | number;
  registrado_em?: string | null;
  ultimo_acesso?: string | null;
  ultimo_login?: string | null;
  ultimo_ip?: string;
}

const NOVO: Caixa = {
  descricao: '',
  usuario_id: null,
  ativo: true,
  sitef_ip: '',
  sitef_loja: '',
  sitef_terminal: '',
  teclado_virtual: false,
  painel_venda: 'V',
  serie_nfce: '',
  balanca: false,
  balanca_velocidade: 2400,
  balanca_formato: '8N1',
  balanca_modelo: '',
  impressora_modelo: '',
  impressora_modo: 'driver',
  impressora_largura: 80,
  impressora_gaveta: false,
};

const VELOCIDADES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
const FORMATOS = ['8N1', '8E1', '8O1', '7E1', '7O1', '7N1', '8N2', '7E2'];
// Todas falam o protocolo ENQ → STX peso ETX que o erp-pdv lê (lib/balanca.ts de lá)
const BALANCAS = ['Toledo', 'Filizola', 'Elgin', 'Urano', 'Ramuza', 'Outra compatível'];
const IMPRESSORAS = ['Epson TM-T20X', 'Epson TM-T88', 'Elgin i9', 'Elgin i7', 'Bematech MP-4200 TH', 'Daruma DR800', 'Tanca TP-650', 'Outra'];

/** 'aaaa-mm-dd hh:mm' → 'dd/mm/aaaa hh:mm' */
const dataHora = (v?: string | null) => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)} ${v.slice(11, 16)}` : '');
const sim = (v: unknown) => (Number(v) ? 'Sim' : 'Não');
const sel = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();

export default function CaixasPage() {
  const [linhas, setLinhas] = useState<Caixa[]>([]);
  const [usuarios, setUsuarios] = useState<{ id: number; login: string }[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [form, setForm] = useState<Caixa | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');
  const [erro, setErro] = useState('');
  const [toast, setToast] = useState('');
  const [excluir, setExcluir] = useState<Caixa | null>(null);
  const [trocarToken, setTrocarToken] = useState(false);
  const { filiais, filial, setFilial, erro: erroFiliais, atual } = useFilial();
  const semPaf = !!atual && !atual.paf;
  const q = `?empresa=${filial}`;

  const carregar = useCallback(async () => {
    if (filial == null) return;
    try {
      const [cx, us] = await Promise.all([api<Caixa[]>(`/api/caixas?empresa=${filial}`), api<{ id: number; login: string }[]>(`/api/caixas/usuarios?empresa=${filial}`)]);
      setLinhas(cx);
      setUsuarios(us);
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [filial]);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);

  const muda = (campo: Partial<Caixa>) => setForm((f) => (f ? { ...f, ...campo } : f));
  const abrir = (c: Caixa) => (setErroForm(''), setForm({ ...c, serie_nfce: c.serie_nfce ?? '', novo_token: false }));

  const salvar = async () => {
    if (!form) return;
    setSalvando(true);
    setErroForm('');
    try {
      await api(form.id ? `/api/caixas/${form.id}${q}` : `/api/caixas${q}`, form.id ? 'PUT' : 'POST', form);
      setForm(null);
      await carregar();
    } catch (e: any) {
      setErroForm(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const copiar = (token?: string) =>
    navigator.clipboard.writeText(token ?? '').then(
      () => setToast(`Token ${token} copiado.`),
      () => setErro('Não foi possível copiar o token.'),
    );

  const confirmarExcluir = async () => {
    try {
      await api(`/api/caixas/${excluir!.id}${q}`, 'DELETE');
      setExcluir(null);
      await carregar();
    } catch (e: any) {
      setExcluir(null);
      setErro(e.message);
    }
  };

  const f = form;
  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      {f ? (
        <FormCrm
          id="caixas"
          onSubmit={(e) => (e.preventDefault(), salvar())}
          onCancel={() => setForm(null)}
          saving={salvando}
          erro={erroForm}
          onFecharErro={() => setErroForm('')}
          rodape={f.id ? `Caixa ${f.numero}` : 'Inclusão (o número é o próximo da filial)'}
        >
          <Campo rotulo="Descrição" span={2} dica="Ex.: Caixa da frente, Caixa 2 do balcão.">
            <input autoFocus required maxLength={60} value={f.descricao} onFocus={sel} onChange={(e) => muda({ descricao: e.target.value })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Usuário" span={2} dica="Escolhido, o computador só aceita este usuário, e ele só entra pelo computador deste caixa.">
            <select value={f.usuario_id ?? ''} onChange={(e) => muda({ usuario_id: e.target.value === '' ? null : Number(e.target.value) })} className={INPUT_CLASS}>
              <option value="">Qualquer usuário liberado na filial</option>
              {usuarios.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.login}
                </option>
              ))}
            </select>
          </Campo>
          {f.id && (
            <>
              <Campo rotulo="Token" span={2} dica="Vale para um computador só: digitado uma vez no login do PDV (Registrar). Para outro computador, gere um novo.">
                <div className="h-[34px] flex items-center gap-2">
                  <span className="font-mono text-sm font-bold tracking-widest text-stone-800 dark:text-stone-100">{f.novo_token ? '(novo ao salvar)' : f.token}</span>
                  {!f.novo_token && (
                    <button
                      type="button"
                      onClick={() => setTrocarToken(true)}
                      title="Gerar novo token"
                      data-dica-desc="O computador registrado com o token atual deixa de entrar até ser registrado de novo"
                      className="inline-flex items-center gap-1.5 h-[34px] px-3 rounded-md text-xs font-medium text-violet-700 dark:text-violet-200 bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 cursor-pointer hover:bg-violet-100 dark:hover:bg-violet-900/40"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Gerar novo
                    </button>
                  )}
                </div>
              </Campo>
              <Campo rotulo="Ativo" dica="Inativo, o computador deste caixa deixa de entrar no PDV.">
                <div className="h-[34px] flex items-center">
                  <Toggle checked={!!Number(f.ativo)} onChange={(v) => muda({ ativo: v })} />
                </div>
              </Campo>
            </>
          )}

          <Campo
            rotulo="Série NFC-e"
            dica="Série das NFC-e deste caixa (RICMS/SC, Anexo 11, art. 96, § 1º, III), cadastrada e ativa no erp-nfe (Séries, modelo 65). Vazia, usa a menor série ativa que não seja de outro caixa. Não troque depois que o caixa já emitiu."
          >
            <input
              inputMode="numeric"
              maxLength={3}
              value={f.serie_nfce ?? ''}
              onFocus={sel}
              onChange={(e) => muda({ serie_nfce: e.target.value.replace(/\D/g, '') })}
              className={`${INPUT_CLASS} text-right`}
            />
          </Campo>
          <Campo
            rotulo="Servidor SiTEF"
            span={2}
            dica="IP ou nome do servidor SiTEF (vários separados por ;). Com servidor, loja e terminal, o PDV passa cartão e PIX pelo TEF; vazios, o cartão é lançado à mão."
          >
            <input maxLength={100} value={f.sitef_ip ?? ''} onFocus={sel} onChange={(e) => muda({ sitef_ip: e.target.value })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Loja SiTEF" dica="Código da loja no SiTEF (8 caracteres), passado pela Software Express.">
            <input maxLength={8} value={f.sitef_loja ?? ''} onFocus={sel} onChange={(e) => muda({ sitef_loja: e.target.value.toUpperCase() })} className={`${INPUT_CLASS} font-mono`} />
          </Campo>
          <Campo rotulo="Terminal SiTEF" dica="Código do terminal deste caixa no SiTEF (8 caracteres, ex.: SE000001).">
            <input maxLength={8} value={f.sitef_terminal ?? ''} onFocus={sel} onChange={(e) => muda({ sitef_terminal: e.target.value.toUpperCase() })} className={`${INPUT_CLASS} font-mono`} />
          </Campo>
          <Campo rotulo="Teclado virtual" dica="Para computador com tela touch, sem teclado físico: o PDV abre com o teclado na tela (login inclusive).">
            <div className="h-[34px] flex items-center">
              <Toggle checked={!!Number(f.teclado_virtual)} onChange={(v) => muda({ teclado_virtual: v })} />
            </div>
          </Campo>
          <Campo rotulo="Tela de venda" dica="O que fica à esquerda da tela de venda, embaixo do código de barras: a vitrine (imagens do BM-Master → Imagens do PDV) ou um teclado numérico grande, para caixa com tela touch.">
            <select value={f.painel_venda ?? 'V'} onChange={(e) => muda({ painel_venda: e.target.value as 'V' | 'N' })} className={INPUT_CLASS}>
              <option value="V">Vitrine (imagens)</option>
              <option value="N">Teclado numérico</option>
            </select>
          </Campo>

          <Campo
            rotulo="Balança"
            dica="Balança de checkout na porta serial ou USB do computador do caixa: o PDV lê o peso dos produtos vendidos por kg. A porta é escolhida no próprio caixa (Mais → Configurar balança), no Chrome ou Edge."
          >
            <div className="h-[34px] flex items-center">
              <Toggle checked={!!Number(f.balanca)} onChange={(v) => muda({ balanca: v })} />
            </div>
          </Campo>
          <Campo rotulo="Modelo da balança" dica="Todas as da lista usam o protocolo ENQ/STX que o PDV lê.">
            <select disabled={!Number(f.balanca)} value={f.balanca_modelo} onChange={(e) => muda({ balanca_modelo: e.target.value })} className={INPUT_CLASS}>
              <option value="">Não informado</option>
              {BALANCAS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Velocidade da balança" dica="Velocidade da porta (bps), como no manual ou na configuração da balança.">
            <select disabled={!Number(f.balanca)} value={f.balanca_velocidade} onChange={(e) => muda({ balanca_velocidade: Number(e.target.value) })} className={INPUT_CLASS}>
              {VELOCIDADES.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Formato da balança" dica="Bits de dados, paridade e bits de parada (o mais comum é 8N1; algumas usam 7E1).">
            <select disabled={!Number(f.balanca)} value={f.balanca_formato} onChange={(e) => muda({ balanca_formato: e.target.value })} className={INPUT_CLASS}>
              {FORMATOS.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Campo>

          <Campo rotulo="Impressora não fiscal" span={2} dica="Impressora térmica do caixa (cupom, comprovante do TEF, pedidos da mesa).">
            <select value={f.impressora_modelo} onChange={(e) => muda({ impressora_modelo: e.target.value })} className={INPUT_CLASS}>
              <option value="">Não informado</option>
              {IMPRESSORAS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Comunicação da impressora" dica="Driver: pela impressora do Windows. ESC/POS: comandos diretos pelo agente BMsoft Impressão (texto nativo, corte e gaveta).">
            <select value={f.impressora_modo} onChange={(e) => muda({ impressora_modo: e.target.value as Caixa['impressora_modo'] })} className={INPUT_CLASS}>
              <option value="driver">Driver do Windows</option>
              <option value="escpos">ESC/POS (agente)</option>
            </select>
          </Campo>
          <Campo rotulo="Bobina" dica="Largura do papel da impressora.">
            <select value={f.impressora_largura} onChange={(e) => muda({ impressora_largura: Number(e.target.value) })} className={INPUT_CLASS}>
              <option value={80}>80 mm</option>
              <option value={58}>58 mm</option>
            </select>
          </Campo>
          <Campo rotulo="Gaveta" dica="Gaveta de dinheiro ligada na impressora: abre ao receber em dinheiro.">
            <div className="h-[34px] flex items-center">
              <Toggle checked={!!Number(f.impressora_gaveta)} onChange={(v) => muda({ impressora_gaveta: v })} />
            </div>
          </Campo>
        </FormCrm>
      ) : (
        <ListaCrm
          className="flex-1"
          id="caixas"
          linhas={linhas}
          carregando={carregando}
          chave={(r) => r.id!}
          onNovo={semPaf ? undefined : () => abrir({ ...NOVO })}
          barraExtra={
            <>
              {filiais && <SeletorFilial filiais={filiais} filial={filial} onChange={(id) => (setCarregando(true), setLinhas([]), setFilial(id))} />}
              {semPaf && <span className="text-xs text-amber-700 dark:text-amber-300">Filial sem PAF-NFC-e: não cadastra caixas.</span>}
            </>
          }
          onEditar={abrir}
          vazio="Nenhum caixa cadastrado nesta filial."
          colunas={[
            { key: 'numero', label: 'Nº', alinhar: 'numero', largura: 60 },
            { key: 'descricao', label: 'Descrição', largura: 200 },
            { key: 'login', label: 'Usuário', largura: 150, render: (c) => c.login ?? 'Qualquer' },
            { key: 'token', label: 'Token', largura: 110, render: (c) => <span className="font-mono">{c.token}</span> },
            { key: 'serie_nfce', label: 'Série NFC-e', alinhar: 'numero', largura: 100, render: (c) => (c.serie_nfce == null ? 'Livre' : c.serie_nfce) },
            { key: 'sitef_terminal', label: 'TEF', largura: 110, render: (c) => (c.sitef_terminal ? `SiTEF ${c.sitef_terminal}` : 'À mão') },
            { key: 'balanca', label: 'Balança', largura: 150, render: (c) => (Number(c.balanca) ? `${c.balanca_modelo || 'Sim'} · ${c.balanca_velocidade} ${c.balanca_formato}` : 'Não') },
            { key: 'impressora_modelo', label: 'Impressora', largura: 180, render: (c) => (c.impressora_modelo ? `${c.impressora_modelo} · ${c.impressora_largura} mm` : '') },
            { key: 'teclado_virtual', label: 'Teclado virtual', alinhar: 'centro', largura: 110, render: (c) => sim(c.teclado_virtual) },
            { key: 'painel_venda', label: 'Tela de venda', largura: 140, render: (c) => (c.painel_venda === 'N' ? 'Teclado numérico' : 'Vitrine') },
            { key: 'registrado_em', label: 'Registrado em', alinhar: 'centro', largura: 130, render: (c) => dataHora(c.registrado_em) },
            { key: 'ultimo_acesso', label: 'Último acesso', alinhar: 'centro', largura: 130, render: (c) => dataHora(c.ultimo_acesso) },
            { key: 'ultimo_login', label: 'Último usuário', largura: 140 },
            { key: 'ultimo_ip', label: 'Último IP', largura: 120 },
            { key: 'ativo', label: 'Ativo', alinhar: 'centro', largura: 70, render: (c) => sim(c.ativo) },
          ]}
          acoes={(c) => (
            <>
              <BotaoAcao icone={Copy} titulo="Copiar token" descricao="Copia o token para digitar no computador do caixa" onClick={() => copiar(c.token)} />
              <SeparadorAcoes />
              <BotaoAcao icone={Pencil} titulo="Editar" descricao="Abre o caixa e as configurações dele" onClick={() => abrir(c)} />
              {Number(c.ativo) ? (
                <BotaoAcao icone={Trash2} titulo="Excluir" descricao="Inativa o caixa (pede confirmação)" tom="perigo" onClick={() => setExcluir(c)} />
              ) : (
                <Vazio icone={Trash2} titulo="Excluir" />
              )}
            </>
          )}
        />
      )}
      {trocarToken && (
        <ConfirmDialog
          titulo="Gerar novo token?"
          mensagem="Ao salvar, o computador registrado com o token atual deixa de entrar no PDV até ser registrado de novo com o token novo."
          confirmar="Gerar novo"
          tom="normal"
          onConfirmar={() => (muda({ novo_token: true }), setTrocarToken(false))}
          onCancelar={() => setTrocarToken(false)}
        />
      )}
      {excluir && (
        <ConfirmDialog
          titulo="Excluir caixa"
          mensagem={`Excluir o caixa ${excluir.numero} (${excluir.descricao})? Ele fica inativo e o computador dele deixa de entrar no PDV.`}
          confirmar="Excluir"
          tom="perigo"
          onConfirmar={confirmarExcluir}
          onCancelar={() => setExcluir(null)}
        />
      )}
      {(erro || erroFiliais) && <AvisoErro mensagem={erro || erroFiliais} onFechar={() => setErro('')} />}
      {toast && <AvisoErro tom="sucesso" mensagem={toast} onFechar={() => setToast('')} />}
    </div>
  );
}
