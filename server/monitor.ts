import { Router } from 'express';
import { masterPool as pool } from './db.js';
import { empresaDa } from './empresa.js';
import { rota } from './http.js';
import { ehRestaurante } from './mesas.js';

/**
 * Monitorar Caixas: situação de hoje de todos os caixas da filial da sessão.
 * - Ligado: o PDV aberto renova pdv_caixas.ultimo_sinal a cada minuto; sem sinal há mais de 3 min, desligado.
 * - Vendas por caixa pelo mov_nfce.caixa_id (gravado pelo erp-pdv); as de antes da coluna ficam em "Sem caixa".
 * - Dinheiro = pagamentos em dinheiro (tpag 01) das vendas não canceladas, já sem o troco (como o erp-pdv grava).
 *   ponytail: o PDV ainda não tem abertura, sangria nem suprimento; quando tiver, somar aqui o fundo e os movimentos.
 */

type Hora = { hora: number; qtd: number; total: number };

const n = (v: unknown) => Math.round(Number(v || 0) * 100) / 100;

/** tpag da NFC-e → grupo mostrado no monitor */
const grupoPagamento = (tpag: string) => (tpag === '01' ? 'dinheiro' : tpag === '03' || tpag === '04' ? 'cartao' : tpag === '17' ? 'pix' : 'outros');

export function createMonitorRouter() {
  const r = Router();

  r.get('/monitor', rota(async (req, _res, s) => {
    const empresa = await empresaDa(req, s);
    const [caixas]: any = await pool.query(
      `SELECT c.id, c.numero, c.descricao, c.ativo, ul.login AS operador,
              DATE_FORMAT(c.ultimo_acesso, '%Y-%m-%d %H:%i') AS ultimo_acesso,
              DATE_FORMAT(c.ultimo_sinal, '%Y-%m-%d %H:%i') AS ultimo_sinal,
              COALESCE(c.ultimo_sinal >= NOW() - INTERVAL 3 MINUTE, 0) AS ligado
         FROM pdv_caixas c LEFT JOIN sys_usuarios ul ON ul.id = c.ultimo_usuario_id
        WHERE c.empresa_id = ? ORDER BY c.numero`,
      [empresa],
    );
    const [vendas]: any = await pool.query(
      `SELECT caixa_id, SUM(cancelado <> 'S') AS qtd, SUM(IF(cancelado = 'S', 0, valor)) AS total, SUM(cancelado = 'S') AS canceladas,
              DATE_FORMAT(MAX(IF(cancelado = 'S', NULL, date_update)), '%H:%i') AS ultima,
              SUBSTRING_INDEX(GROUP_CONCAT(IF(cancelado = 'S', NULL, valor) ORDER BY date_update DESC), ',', 1) AS ultima_valor
         FROM mov_nfce WHERE empresa_id = ? AND data = CURDATE() GROUP BY caixa_id`,
      [empresa],
    );
    const [pagamentos]: any = await pool.query(
      `SELECT v.caixa_id, p.tpag, SUM(p.valor) AS valor
         FROM mov_nfce v JOIN mov_nfce_pagamentos p ON p.mov_nfce_id_app = v.id_app
        WHERE v.empresa_id = ? AND v.data = CURDATE() AND v.cancelado <> 'S'
        GROUP BY v.caixa_id, p.tpag`,
      [empresa],
    );
    const [horas]: any = await pool.query(
      `SELECT caixa_id, HOUR(date_update) AS hora, COUNT(*) AS qtd, SUM(valor) AS total
         FROM mov_nfce WHERE empresa_id = ? AND data = CURDATE() AND cancelado <> 'S' GROUP BY caixa_id, HOUR(date_update) ORDER BY hora`,
      [empresa],
    );

    const vazio = () => ({ qtd: 0, total: 0, canceladas: 0, ticket: 0, ultima: null as string | null, ultima_valor: 0, dinheiro: 0, cartao: 0, pix: 0, outros: 0, horas: [] as Hora[] });
    const porCaixa = new Map<number | null, ReturnType<typeof vazio>>();
    const de = (id: unknown) => {
      const k = id == null ? null : Number(id);
      if (!porCaixa.has(k)) porCaixa.set(k, vazio());
      return porCaixa.get(k)!;
    };
    for (const v of vendas) Object.assign(de(v.caixa_id), { qtd: Number(v.qtd), total: n(v.total), canceladas: Number(v.canceladas), ultima: v.ultima, ultima_valor: n(v.ultima_valor) });
    for (const p of pagamentos) {
      const t = de(p.caixa_id);
      const g = grupoPagamento(String(p.tpag));
      t[g] = n(t[g] + Number(p.valor));
    }
    for (const t of porCaixa.values()) t.ticket = t.qtd ? n(t.total / t.qtd) : 0;
    // Vendas por hora: de cada caixa (linha do cartão) e somadas na filial (barras)
    const daFilial = new Map<number, Hora>();
    for (const h of horas) {
      const hora = { hora: Number(h.hora), qtd: Number(h.qtd), total: n(h.total) };
      de(h.caixa_id).horas.push(hora);
      const f = daFilial.get(hora.hora) ?? { hora: hora.hora, qtd: 0, total: 0 };
      daFilial.set(hora.hora, { hora: hora.hora, qtd: f.qtd + hora.qtd, total: n(f.total + hora.total) });
    }

    const linhas = caixas.map((c: any) => ({
      id: Number(c.id),
      numero: Number(c.numero),
      descricao: c.descricao as string,
      ativo: Number(c.ativo) === 1,
      ligado: Number(c.ligado) === 1,
      operador: (c.operador as string) || null,
      ultimo_acesso: c.ultimo_acesso as string | null,
      ultimo_sinal: c.ultimo_sinal as string | null,
      ...de(c.id),
    }));
    const semCaixa = porCaixa.get(null);

    const total = [...porCaixa.values()].reduce(
      (a, t) => ({ qtd: a.qtd + t.qtd, total: n(a.total + t.total), canceladas: a.canceladas + t.canceladas, dinheiro: n(a.dinheiro + t.dinheiro), cartao: n(a.cartao + t.cartao), pix: n(a.pix + t.pix), outros: n(a.outros + t.outros) }),
      { qtd: 0, total: 0, canceladas: 0, dinheiro: 0, cartao: 0, pix: 0, outros: 0 },
    );

    let mesas = null;
    if (await ehRestaurante(empresa)) {
      const [[m]]: any = await pool.query(
        `SELECT COUNT(DISTINCT c.id) AS abertas, COALESCE(SUM(i.quantidade * i.valor_unitario), 0) AS valor
           FROM pdv_contas c
           LEFT JOIN pdv_contas_itens i ON i.conta_id = c.id AND i.cancelar_em IS NULL AND i.mov_nfce_id_app IS NULL
          WHERE c.empresa_id = ? AND c.situacao = 'A'`,
        [empresa],
      );
      mesas = { abertas: Number(m.abertas), valor: n(m.valor) };
    }

    const [[agora]]: any = await pool.query("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS agora");
    return {
      agora: agora.agora as string,
      caixas: linhas,
      semCaixa: semCaixa && semCaixa.qtd + semCaixa.canceladas > 0 ? semCaixa : null,
      total: { ...total, ticket: total.qtd ? n(total.total / total.qtd) : 0, ligados: linhas.filter((c: any) => c.ligado).length },
      horas: [...daFilial.values()].sort((x, y) => x.hora - y.hora),
      mesas,
    };
  }));

  return r;
}
