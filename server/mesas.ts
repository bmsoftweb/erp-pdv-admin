import { Router, type Request } from 'express';
import { masterPool as pool } from './db.js';
import type { SessionData } from './session.js';
import { empresaDa, exigirPaf } from './empresa.js';
import { falha, rota } from './http.js';

/**
 * Mesas do salão (pdv_mesas), só na filial bar/restaurante (sys_empresas.paf_restaurante). Mesmas regras do cadastro
 * do erp-pdv (server/contas.ts, Mais → Mesas do salão): com mesa cadastrada, o PDV só abre mesa do cadastro e ativa.
 * Sem chave estrangeira: a conta guarda o número, então apagar a mesa não mexe no histórico.
 */

/** Mesma regra do numeroConta do erp-pdv: letras e dígitos, até 13; só dígitos fica sem zeros à esquerda */
export function numeroMesa(v: unknown): string {
  const s = String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const n = /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s;
  if (!n || n.length > 13) falha('Número da mesa inválido: use até 13 letras e números.');
  return n;
}

export async function ehRestaurante(empresa: number): Promise<boolean> {
  const [[e]]: any = await pool.query('SELECT paf_restaurante FROM sys_empresas WHERE id = ?', [empresa]);
  return Number(e?.paf_restaurante) === 1;
}

/** Filial da tela (conferida) e bar/restaurante: só elas usam mesas */
async function empresaDasMesas(req: Request, s: SessionData): Promise<number> {
  const empresa = await empresaDa(req, s);
  if (!(await ehRestaurante(empresa))) falha('Esta filial não é bar/restaurante: não usa mesas.', 403);
  return empresa;
}

const textoOuNull = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max) || null;

export function createMesasRouter() {
  const r = Router();

  // Situação vem das contas abertas (pdv_contas): mesa aberta não pode ser excluída
  r.get('/mesas', rota(async (req, _res, s) => {
    const [linhas] = await pool.query(
      `SELECT m.id, m.numero, m.nome, m.area, m.ativo,
              EXISTS (SELECT 1 FROM pdv_contas c WHERE c.empresa_id = m.empresa_id AND c.numero_aberta = m.numero) AS aberta
         FROM pdv_mesas m WHERE m.empresa_id = ?
        ORDER BY COALESCE(m.area, ''), LENGTH(m.numero), m.numero`,
      [await empresaDasMesas(req, s)],
    );
    return linhas;
  }));

  r.post('/mesas', rota(async (req, _res, s) => {
    const b = req.body ?? {};
    const numero = numeroMesa(b.numero);
    const empresa = await empresaDasMesas(req, s);
    await exigirPaf(empresa, 'mesas');
    const [res]: any = await pool
      .query('INSERT INTO pdv_mesas (empresa_id, numero, nome, area, ativo, criado_em) VALUES (?, ?, ?, ?, 1, NOW())', [empresa, numero, textoOuNull(b.nome, 40), textoOuNull(b.area, 30)])
      .catch((e: any) => (e?.code === 'ER_DUP_ENTRY' ? falha(`A mesa ${numero} já está cadastrada.`, 409) : Promise.reject(e)));
    return { id: res.insertId };
  }));

  // Várias de uma vez (ex.: de 1 a 40); as que já existem ficam como estão
  r.post('/mesas/faixa', rota(async (req, _res, s) => {
    const [de, ate] = [Number(req.body?.de), Number(req.body?.ate)];
    if (!Number.isInteger(de) || !Number.isInteger(ate) || de < 1 || ate < de) falha('Informe a faixa: do número ao número (ex.: de 1 a 40).');
    if (ate - de >= 300) falha('No máximo 300 mesas de uma vez.');
    const empresa = await empresaDasMesas(req, s);
    await exigirPaf(empresa, 'mesas');
    const area = textoOuNull(req.body?.area, 30);
    const linhas = Array.from({ length: ate - de + 1 }, (_, k) => [empresa, String(de + k), area]);
    const [ins]: any = await pool.query(`INSERT IGNORE INTO pdv_mesas (empresa_id, numero, area, criado_em) VALUES ${linhas.map(() => '(?, ?, ?, NOW())').join(', ')}`, linhas.flat());
    return { criadas: ins.affectedRows };
  }));

  // O número não muda (é o da conta no PDV); só nome, área e ativo
  r.put('/mesas/:id', rota(async (req, _res, s) => {
    const b = req.body ?? {};
    const [res]: any = await pool.query('UPDATE pdv_mesas SET nome = ?, area = ?, ativo = ?, atualizado_em = NOW() WHERE id = ? AND empresa_id = ?', [
      textoOuNull(b.nome, 40), textoOuNull(b.area, 30), b.ativo === false || Number(b.ativo) === 0 ? 0 : 1, Number(req.params.id), await empresaDasMesas(req, s),
    ]);
    if (!res.affectedRows) falha('Mesa não encontrada.', 404);
  }));

  r.delete('/mesas/:id', rota(async (req, _res, s) => {
    const empresa = await empresaDasMesas(req, s);
    const [[m]]: any = await pool.query('SELECT numero FROM pdv_mesas WHERE id = ? AND empresa_id = ?', [Number(req.params.id), empresa]);
    if (!m) falha('Mesa não encontrada.', 404);
    const [[aberta]]: any = await pool.query('SELECT 1 FROM pdv_contas WHERE empresa_id = ? AND numero_aberta = ?', [empresa, m.numero]);
    if (aberta) falha(`A mesa ${m.numero} está aberta: feche ou transfira no PDV antes de excluir.`, 409);
    await pool.query('DELETE FROM pdv_mesas WHERE id = ? AND empresa_id = ?', [Number(req.params.id), empresa]);
  }));

  return r;
}
