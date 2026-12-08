import type { Request } from 'express';
import { masterPool as pool } from './db.js';
import { falha } from './http.js';
import { empresasComModulo } from './moduloLiberado.js';
import type { SessionData } from './session.js';

/**
 * Filiais que o usuário administra: super = todas as ativas; admin = as ativas do grupo dele (mesma regra do
 * BM-Master), com o módulo liberado (moduloLiberado.ts). Não há filial na sessão: cada tela escolhe a sua e manda em ?empresa=.
 */
export type Filial = { id: number; nome: string; grupo_id: number; grupo_nome: string; restaurante: boolean; paf: boolean };

export async function filiaisPermitidas(s: SessionData): Promise<Filial[]> {
  const ehSuper = s.role === 'super';
  const [linhas]: any = await pool.query(
    `SELECT e.id, COALESCE(NULLIF(e.nome_fantasia, ''), e.razao_social) AS nome, e.grupo_id, g.nome AS grupo_nome, e.paf_restaurante, e.paf_uf
       FROM sys_empresas e LEFT JOIN sys_grupos g ON g.id = e.grupo_id
      WHERE COALESCE(e.ativo, 1) = 1 ${ehSuper ? '' : 'AND e.grupo_id = ?'}
      ORDER BY g.nome, nome`,
    ehSuper ? [] : [s.grupoId ?? -1],
  );
  const comModulo = await empresasComModulo(Number(s.userId), linhas.map((f: any) => Number(f.id)));
  return linhas.filter((f: any) => comModulo.includes(Number(f.id))).map((f: any) => ({ id: Number(f.id), nome: f.nome, grupo_id: Number(f.grupo_id), grupo_nome: f.grupo_nome || '', restaurante: Number(f.paf_restaurante) === 1, paf: !!f.paf_uf }));
}

/** Filial pedida pela tela (?empresa=), conferida contra as permitidas. A 0 é a de demonstração: vale */
export async function empresaDa(req: Request, s: SessionData): Promise<number> {
  const v = req.query.empresa;
  const id = Number(v);
  if (v === undefined || v === '' || !Number.isInteger(id)) falha('Escolha a filial.');
  if (!(await filiaisPermitidas(s)).some((f) => f.id === id)) falha('Filial não liberada para este usuário.', 403);
  return id;
}

/** Caixa e mesa novos só em filial com PAF-NFC-e (sys_empresas.paf_uf, no cadastro de Empresas do Master) */
export async function exigirPaf(empresa: number, oque: string) {
  const [[e]]: any = await pool.query('SELECT paf_uf FROM sys_empresas WHERE id = ?', [empresa]);
  if (!e?.paf_uf) falha(`Esta filial não usa PAF-NFC-e: não pode cadastrar ${oque}.`);
}
