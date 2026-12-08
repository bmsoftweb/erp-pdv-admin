import crypto from 'node:crypto';
import { Router } from 'express';
import { masterPool as pool } from './db.js';
import { empresaDa, exigirPaf } from './empresa.js';
import { falha, rota } from './http.js';

/**
 * Caixas do PDV da filial da sessão (pdv_caixas), um por computador do erp-pdv. Veio do BM-Master (Empresas →
 * Configurações → Caixas). O token é digitado uma vez no login do PDV daquele computador ("Registrar"); daí em diante
 * ele só entra nesta filial e, com usuário escolhido, só com esse usuário. Excluir inativa.
 */

/** Token NNNN-NNNN, mesmo formato do erp-pdv (server/caixas.ts) */
const novoToken = () => {
  const s = String(crypto.randomInt(0, 100_000_000)).padStart(8, '0');
  return `${s.slice(0, 4)}-${s.slice(4)}`;
};

/** Quem entra na filial pelo PDV: liberados em sys_usuarios_empresas, ou a empresa principal de quem não tem liberação */
const SQL_USUARIOS = `
  SELECT u.id, u.login FROM sys_usuarios u
   WHERE u.ativo = 1 AND (u.id IN (SELECT ue.usuario_id FROM sys_usuarios_empresas ue WHERE ue.empresa_id = ?)
      OR (u.empresa_id = ? AND NOT EXISTS (SELECT 1 FROM sys_usuarios_empresas x WHERE x.usuario_id = u.id)))
   ORDER BY u.login`;

export const VELOCIDADES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];

const flag = (v: unknown) => (v === true || v === 1 || v === '1' ? 1 : 0);
const texto = (v: unknown, rotulo: string, max: number, obrigatorio = false) => {
  const t = String(v ?? '').trim();
  if (obrigatorio && !t) falha(`Informe ${rotulo.toLowerCase()}.`);
  if (t.length > max) falha(`${rotulo}: no máximo ${max} caracteres.`);
  return t;
};

/** Campos do formulário → colunas de pdv_caixas (sem número, token e ativo) */
async function lerCaixa(b: any, empresa: number, caixaId: number | null) {
  const usuario = b.usuario_id == null || b.usuario_id === '' ? null : Number(b.usuario_id);
  if (usuario !== null) {
    const [us]: any = await pool.query(SQL_USUARIOS, [empresa, empresa]);
    if (!us.some((u: any) => Number(u.id) === usuario)) falha('Usuário não liberado nesta filial.');
  }
  // TEF SiTEF (lido pelo erp-pdv): os três preenchidos ou nenhum; vazio, o cartão é lançado à mão
  const sitef = [texto(b.sitef_ip, 'Servidor SiTEF', 100), texto(b.sitef_loja, 'Loja SiTEF', 8).toUpperCase(), texto(b.sitef_terminal, 'Terminal SiTEF', 8).toUpperCase()];
  if (sitef.some(Boolean) && !sitef.every(Boolean)) falha('TEF SiTEF: preencha servidor, loja e terminal (ou deixe os três vazios).');
  const velocidade = Number(b.balanca_velocidade) || 2400;
  const formato = String(b.balanca_formato || '8N1').toUpperCase();
  if (!VELOCIDADES.includes(velocidade)) falha('Balança: velocidade inválida.');
  if (!/^[78][NEO][12]$/.test(formato)) falha('Balança: formato inválido (ex.: 8N1, 7E1).');
  // Série da NFC-e (RICMS/SC, Anexo 11, art. 96, § 1º, III): única na filial; vazia = série livre da filial
  const serie = b.serie_nfce == null || String(b.serie_nfce).trim() === '' ? null : Number(b.serie_nfce);
  if (serie !== null && !(Number.isInteger(serie) && serie >= 0 && serie <= 999)) falha('Série da NFC-e: número de 0 a 999.');
  if (serie !== null) {
    const [[outro]]: any = await pool.query('SELECT numero FROM pdv_caixas WHERE empresa_id = ? AND serie_nfce = ? AND id <> ? LIMIT 1', [empresa, serie, caixaId ?? 0]);
    if (outro) falha(`A série ${serie} já é do caixa ${outro.numero}: cada caixa tem a sua.`);
  }
  const modo = b.impressora_modo === 'escpos' ? 'escpos' : 'driver';
  const largura = Number(b.impressora_largura) === 58 ? 58 : 80;
  return {
    descricao: texto(b.descricao, 'Descrição', 60, true),
    usuario_id: usuario,
    sitef_ip: sitef[0] || null,
    sitef_loja: sitef[1] || null,
    sitef_terminal: sitef[2] || null,
    teclado_virtual: flag(b.teclado_virtual),
    // Painel à esquerda da tela de venda do erp-pdv: V vitrine, N teclado numérico
    painel_venda: b.painel_venda === 'N' ? 'N' : 'V',
    serie_nfce: serie,
    balanca: flag(b.balanca),
    balanca_velocidade: velocidade,
    balanca_formato: formato,
    balanca_modelo: texto(b.balanca_modelo, 'Modelo da balança', 30),
    impressora_modelo: texto(b.impressora_modelo, 'Modelo da impressora', 40),
    impressora_modo: modo,
    impressora_largura: largura,
    impressora_gaveta: flag(b.impressora_gaveta),
  };
}

export function createCaixasRouter() {
  const r = Router();

  r.get('/caixas', rota(async (req, _res, s) => {
    const [linhas] = await pool.query(
      `SELECT c.id, c.numero, c.descricao, c.usuario_id, u.login, c.token, c.ativo, c.sitef_ip, c.sitef_loja, c.sitef_terminal,
              c.teclado_virtual, c.painel_venda, c.serie_nfce, c.balanca, c.balanca_velocidade, c.balanca_formato, c.balanca_modelo,
              c.impressora_modelo, c.impressora_modo, c.impressora_largura, c.impressora_gaveta,
              DATE_FORMAT(c.registrado_em, '%Y-%m-%d %H:%i') AS registrado_em, DATE_FORMAT(c.ultimo_acesso, '%Y-%m-%d %H:%i') AS ultimo_acesso,
              ul.login AS ultimo_login, c.ultimo_ip
         FROM pdv_caixas c
         LEFT JOIN sys_usuarios u ON u.id = c.usuario_id
         LEFT JOIN sys_usuarios ul ON ul.id = c.ultimo_usuario_id
        WHERE c.empresa_id = ? ORDER BY c.numero`,
      [await empresaDa(req, s)],
    );
    return linhas;
  }));

  r.get('/caixas/usuarios', rota(async (req, _res, s) => {
    const empresa = await empresaDa(req, s);
    return (await pool.query(SQL_USUARIOS, [empresa, empresa]))[0];
  }));

  r.post('/caixas', rota(async (req, _res, s) => {
    const empresa = await empresaDa(req, s);
    await exigirPaf(empresa, 'caixas');
    const dados = await lerCaixa(req.body ?? {}, empresa, null);
    // Número sequencial na filial; o índice único (empresa_id, numero) segura duas inclusões ao mesmo tempo
    const [[m]]: any = await pool.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM pdv_caixas WHERE empresa_id = ?', [empresa]);
    const [res]: any = await pool.query('INSERT INTO pdv_caixas SET ?, criado_em = NOW()', [{ ...dados, empresa_id: empresa, numero: m.n, token: novoToken(), ativo: 1 }]);
    return { id: res.insertId };
  }));

  r.put('/caixas/:id', rota(async (req, _res, s) => {
    const empresa = await empresaDa(req, s);
    const id = Number(req.params.id);
    const dados = await lerCaixa(req.body ?? {}, empresa, id);
    // Token novo desliga o computador registrado com o anterior e fica livre para um registro (o erp-pdv consome o
    // token no registro, marcando registrado_em)
    const token = req.body?.novo_token ? novoToken() : null;
    const [res]: any = await pool.query(
      'UPDATE pdv_caixas SET ?, ativo = ?, token = COALESCE(?, token), registrado_em = IF(? IS NULL, registrado_em, NULL), atualizado_em = NOW() WHERE id = ? AND empresa_id = ?',
      [dados, flag(req.body?.ativo), token, token, id, empresa],
    );
    if (!res.affectedRows) falha('Caixa não encontrado.', 404);
  }));

  r.delete('/caixas/:id', rota(async (req, _res, s) => {
    const [res]: any = await pool.query('UPDATE pdv_caixas SET ativo = 0, atualizado_em = NOW() WHERE id = ? AND empresa_id = ?', [Number(req.params.id), await empresaDa(req, s)]);
    if (!res.affectedRows) falha('Caixa não encontrado.', 404);
  }));

  return r;
}
