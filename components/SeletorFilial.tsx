import React, { useEffect, useState } from 'react';
import { INPUT_CLASS } from '@/components/FormCrm';
import { api } from '@/lib/api';

/**
 * Filiais que o usuário administra (GET /api/filiais: super = todas, admin = as do grupo). Não há filial na sessão:
 * cada tela escolhe a sua e manda em ?empresa=. A última escolhida fica neste navegador e vale para as outras telas.
 */
export interface Filial {
  id: number;
  nome: string;
  grupo_id: number;
  grupo_nome: string;
  restaurante: boolean;
  /** Usa PAF-NFC-e (sys_empresas.paf_uf): sem ele não cadastra caixa nem mesa */
  paf: boolean;
}

const CHAVE = 'pdvadmin_filial';
let cache: Promise<Filial[]> | null = null;
export const lerFiliais = () =>
  (cache ??= api<Filial[]>('/api/filiais').catch((e) => {
    cache = null;
    throw e;
  }));

/** Login de outro usuário na mesma aba: a lista guardada era a do anterior */
export const esquecerFiliais = () => {
  cache = null;
};

const lembrada = () => {
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
};

/** soRestaurante: a tela de Mesas só lista as filiais bar/restaurante */
export function useFilial(soRestaurante = false) {
  const [filiais, setFiliais] = useState<Filial[] | null>(null);
  const [filial, setFilialEstado] = useState<number | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    lerFiliais()
      .then((todas) => {
        const lista = soRestaurante ? todas.filter((f) => f.restaurante) : todas;
        setFiliais(lista);
        const guardada = Number(lembrada());
        setFilialEstado(lista.find((f) => f.id === guardada && lembrada() !== null)?.id ?? lista[0]?.id ?? null);
      })
      .catch((e) => setErro(e.message));
  }, [soRestaurante]);

  const setFilial = (id: number) => {
    setFilialEstado(id);
    try {
      localStorage.setItem(CHAVE, String(id));
    } catch {
      /* sem armazenamento: vale só nesta tela */
    }
  };
  return { filiais, filial, setFilial, erro, atual: filiais?.find((f) => f.id === filial) };
}

/** Select da filial: agrupado por grupo quando o usuário (super) vê mais de um */
export const SeletorFilial: React.FC<{ filiais: Filial[]; filial: number | null; onChange: (id: number) => void }> = ({ filiais, filial, onChange }) => {
  const grupos = [...new Set(filiais.map((f) => f.grupo_nome))];
  const opcao = (f: Filial) => (
    <option key={f.id} value={f.id}>
      {f.nome}
    </option>
  );
  return (
    <div className="w-64">
      <select value={filial ?? ''} onChange={(e) => onChange(Number(e.target.value))} title="Filial" className={INPUT_CLASS}>
        {grupos.length > 1
          ? grupos.map((g) => (
              <optgroup key={g} label={g || 'Sem grupo'}>
                {/* Título com a linha ao lado (select customizável); onde não há, vale o label */}
                <legend>{g || 'Sem grupo'}</legend>
                {filiais.filter((f) => f.grupo_nome === g).map(opcao)}
              </optgroup>
            ))
          : filiais.map(opcao)}
      </select>
    </div>
  );
};
