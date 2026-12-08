import React, { useCallback, useEffect, useState } from 'react';
import { ListPlus, Pencil, Trash2, X } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { FormCrm, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { BotaoAcao, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { Toggle } from '@/components/Toggle';
import { api } from '@/lib/api';
import { SeletorFilial, useFilial } from '@/components/SeletorFilial';

/** Mesas do salão (pdv_mesas) da filial bar/restaurante. O número é o da conta no PDV e não muda depois de criado */
interface Mesa {
  id?: number;
  numero: string;
  nome: string | null;
  area: string | null;
  ativo: boolean | number;
  aberta?: number;
}

const NOVA: Mesa = { numero: '', nome: '', area: '', ativo: true };
const sel = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();

export default function MesasPage() {
  const [linhas, setLinhas] = useState<Mesa[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [form, setForm] = useState<Mesa | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [excluir, setExcluir] = useState<Mesa | null>(null);
  const [faixa, setFaixa] = useState<{
    de: string;
    ate: string;
    area: string;
  } | null>(null);
  const { filiais, filial, setFilial, erro: erroFiliais, atual } = useFilial(true);
  const semPaf = !!atual && !atual.paf;
  const q = `?empresa=${filial}`;

  const carregar = useCallback(async () => {
    if (filial == null) return;
    try {
      setLinhas(await api<Mesa[]>(`/api/mesas?empresa=${filial}`));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [filial]);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);

  const muda = (campo: Partial<Mesa>) => setForm((f) => (f ? { ...f, ...campo } : f));
  const abrir = (m: Mesa) => (setErroForm(''), setForm({ ...m, nome: m.nome ?? '', area: m.area ?? '' }));

  const salvar = async () => {
    if (!form) return;
    setSalvando(true);
    setErroForm('');
    try {
      await api(form.id ? `/api/mesas/${form.id}${q}` : `/api/mesas${q}`, form.id ? 'PUT' : 'POST', form);
      setForm(null);
      await carregar();
    } catch (e: any) {
      setErroForm(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const criarFaixa = async () => {
    try {
      const r = await api<{ criadas: number }>(`/api/mesas/faixa${q}`, 'POST', {
        de: Number(faixa!.de),
        ate: Number(faixa!.ate),
        area: faixa!.area,
      });
      setFaixa(null);
      setAviso(r.criadas ? `${r.criadas} mesa(s) criada(s).` : 'Todas as mesas da faixa já existiam.');
      await carregar();
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const confirmarExcluir = async () => {
    try {
      await api(`/api/mesas/${excluir!.id}${q}`, 'DELETE');
      await carregar();
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setExcluir(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      {form ? (
        <FormCrm
          id="mesas"
          onSubmit={(e) => (e.preventDefault(), salvar())}
          onCancel={() => setForm(null)}
          saving={salvando}
          erro={erroForm}
          onFecharErro={() => setErroForm('')}
          rodape={form.id ? `Mesa ${form.numero}` : 'Inclusão'}
        >
          <Campo rotulo="Número" dica="O número que o garçom usa no PDV: letras e números, até 13. Não muda depois de criado.">
            {form.id ? (
              <input disabled value={form.numero} className={INPUT_CLASS} />
            ) : (
              <input
                autoFocus
                required
                maxLength={13}
                value={form.numero}
                onFocus={sel}
                onChange={(e) =>
                  muda({
                    numero: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ''),
                  })
                }
                className={INPUT_CLASS}
              />
            )}
          </Campo>
          <Campo rotulo="Nome" dica="Opcional, ex.: Janela, Varanda 3.">
            <input autoFocus={!!form.id} maxLength={40} value={form.nome ?? ''} onFocus={sel} onChange={(e) => muda({ nome: e.target.value })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Área" dica="Área do salão, para o mapa de mesas do PDV (ex.: Salão, Varanda).">
            <input maxLength={30} value={form.area ?? ''} onFocus={sel} onChange={(e) => muda({ area: e.target.value })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Ativa" dica="Inativa, o PDV não abre conta nesta mesa.">
            <div className="h-[34px] flex items-center">
              <Toggle checked={!!Number(form.ativo)} onChange={(v) => muda({ ativo: v })} />
            </div>
          </Campo>
        </FormCrm>
      ) : (
        <ListaCrm
          className="flex-1"
          id="mesas"
          linhas={linhas}
          carregando={carregando && filiais?.length !== 0}
          chave={(r) => r.id!}
          onNovo={semPaf ? undefined : () => abrir({ ...NOVA })}
          onEditar={abrir}
          vazio={filiais?.length === 0 ? 'Nenhuma filial bar/restaurante.' : 'Nenhuma mesa cadastrada: o PDV abre qualquer número.'}
          barraExtra={
            <>
              {filiais && <SeletorFilial filiais={filiais} filial={filial} onChange={(id) => (setCarregando(true), setLinhas([]), setFilial(id))} />}
              {semPaf && <span className="text-xs text-amber-700 dark:text-amber-300">Filial sem PAF-NFC-e: não cadastra mesas.</span>}
              {!semPaf && (
                <button
                  type="button"
                  onClick={() => setFaixa({ de: '1', ate: '20', area: '' })}
                  title="Criar várias mesas"
                  data-dica-desc="Cria as mesas de um número a outro (as que já existem ficam como estão)"
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium text-violet-700 dark:text-violet-200 bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 cursor-pointer hover:bg-violet-100"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  Criar várias
                </button>
              )}
            </>
          }
          colunas={[
            { key: 'numero', label: 'Número', largura: 90 },
            { key: 'nome', label: 'Nome', largura: 200 },
            { key: 'area', label: 'Área', largura: 160 },
            {
              key: 'aberta',
              label: 'Situação',
              alinhar: 'centro',
              largura: 100,
              render: (m) =>
                Number(m.aberta) ? (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Aberta</span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">Livre</span>
                ),
            },
            {
              key: 'ativo',
              label: 'Ativa',
              alinhar: 'centro',
              largura: 70,
              render: (m) => (Number(m.ativo) ? 'Sim' : 'Não'),
            },
          ]}
          acoes={(m) => (
            <>
              <BotaoAcao icone={Pencil} titulo="Editar" descricao="Nome, área e ativa" onClick={() => abrir(m)} />
              {Number(m.aberta) ? (
                <Vazio icone={Trash2} titulo="Excluir" />
              ) : (
                <BotaoAcao icone={Trash2} titulo="Excluir" descricao="Apaga a mesa do cadastro (pede confirmação)" tom="perigo" onClick={() => setExcluir(m)} />
              )}
            </>
          )}
        />
      )}
      {faixa && (
        <div className="fixed inset-0 z-50 bg-stone-950/40 flex items-center justify-center p-4" onClick={() => setFaixa(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => (e.preventDefault(), criarFaixa())}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-stone-900 border border-violet-100 dark:border-stone-700 shadow-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-800 dark:text-stone-100">Criar várias mesas</h2>
              <button type="button" onClick={() => setFaixa(null)} title="Fechar" className="p-1 rounded text-stone-400 hover:text-stone-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Da mesa">
                <input
                  autoFocus
                  required
                  inputMode="numeric"
                  value={faixa.de}
                  onFocus={sel}
                  onChange={(e) =>
                    setFaixa({
                      ...faixa,
                      de: e.target.value.replace(/\D/g, ''),
                    })
                  }
                  className={`${INPUT_CLASS} text-right`}
                />
              </Campo>
              <Campo rotulo="Até a mesa">
                <input
                  required
                  inputMode="numeric"
                  value={faixa.ate}
                  onFocus={sel}
                  onChange={(e) =>
                    setFaixa({
                      ...faixa,
                      ate: e.target.value.replace(/\D/g, ''),
                    })
                  }
                  className={`${INPUT_CLASS} text-right`}
                />
              </Campo>
              <Campo rotulo="Área" span={2}>
                <input maxLength={30} value={faixa.area} onFocus={sel} onChange={(e) => setFaixa({ ...faixa, area: e.target.value })} className={INPUT_CLASS} />
              </Campo>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFaixa(null)}
                className="h-[34px] px-4 rounded-md text-xs font-medium text-stone-600 border border-stone-200 dark:border-stone-700 dark:text-stone-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button type="submit" className="h-[34px] px-4 rounded-md text-xs font-semibold text-violet-900 bg-violet-200 hover:bg-violet-300 cursor-pointer">
                Criar
              </button>
            </div>
          </form>
        </div>
      )}
      {excluir && (
        <ConfirmDialog
          titulo="Excluir mesa"
          mensagem={`Excluir a mesa ${excluir.numero}? Ela sai do cadastro; as contas já fechadas nela continuam no histórico.`}
          confirmar="Excluir"
          tom="perigo"
          onConfirmar={confirmarExcluir}
          onCancelar={() => setExcluir(null)}
        />
      )}
      {(erro || erroFiliais) && <AvisoErro mensagem={erro || erroFiliais} onFechar={() => setErro('')} />}
      {aviso && <AvisoErro tom="sucesso" mensagem={aviso} onFechar={() => setAviso('')} />}
    </div>
  );
}
