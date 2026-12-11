import type { Request, Response } from 'express';
import { getIronSession } from 'iron-session';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { sessionOptions, SessionData } from './session.js';
import { masterPool, dbConfig } from './db.js';

// Login do ERP, usado pela tela de login (/api/login) e pela entrada vinda do Master (/api/entrar):
// sys_usuarios.login + senha_hash (bcrypt; aceita legado texto/md5/sha e converte; senha vazia = primeiro acesso)

const ehBcrypt = (hash: string) => /^\$2[aby]\$/.test(hash);

function senhaConfere(digitada: string, gravada: string): boolean {
  if (!gravada.trim()) return false;
  if (ehBcrypt(gravada)) {
    try {
      if (bcrypt.compareSync(digitada, gravada)) return true;
    } catch {
      // segue para os demais formatos
    }
  }
  if (digitada === gravada) return true;
  return ['md5', 'sha256', 'sha1'].some((alg) => crypto.createHash(alg).update(digitada).digest('hex') === gravada.toLowerCase());
}

const SQL_USUARIO = `
  SELECT u.id, u.login, u.senha_hash, u.nivel, u.grupo_id,
         (SELECT p.nome FROM sys_perfis p WHERE p.id = u.perfil_id) AS perfil
    FROM sys_usuarios u
   WHERE u.ativo = 1 AND LOWER(TRIM(u.login)) = ? LIMIT 1`;

/** Erro de acesso: a mensagem vai para o usuário */
export class ErroAcesso extends Error {
  constructor(public status: number, mensagem: string) {
    super(mensagem);
  }
}

/** Confere usuário e senha (grava a senha no primeiro acesso). Só admin e super entram: o módulo mexe nos caixas */
export async function autenticar(login: string, senha: string): Promise<any> {
  if (!login) throw new ErroAcesso(400, 'Informe o seu usuário.');
  const [rows]: any = await masterPool.query(SQL_USUARIO, [login.toLowerCase()]);
  if (!rows.length) throw new ErroAcesso(401, `O usuário "${login}" não foi localizado ou está inativo.`);

  const u = rows[0];
  const gravada = String(u.senha_hash ?? '');
  if (!gravada.trim() || gravada.toUpperCase() === 'NULL') {
    // Senha em branco no banco = primeiro acesso: grava o que foi digitado em bcrypt
    if (senha.trim().length < 4) throw new ErroAcesso(401, 'Primeiro acesso: defina uma senha com pelo menos 4 caracteres.');
    await masterPool.query('UPDATE sys_usuarios SET senha_hash = ? WHERE id = ?', [bcrypt.hashSync(senha, 10), u.id]);
  } else {
    if (!senhaConfere(senha, gravada)) throw new ErroAcesso(401, 'Usuário/senha inválido(s).');
    // Senha em formato legado passa para bcrypt
    if (!ehBcrypt(gravada)) await masterPool.query('UPDATE sys_usuarios SET senha_hash = ? WHERE id = ?', [bcrypt.hashSync(senha, 10), u.id]).catch(() => {});
  }
  if (!['admin', 'super'].includes(String(u.nivel))) throw new ErroAcesso(403, 'O PDV - Admin é só para administradores (admin ou super).');
  return u;
}

/** Abre a sessão do usuário, sem filial: cada tela escolhe a filial (server/empresa.ts confere a permissão) */
export async function abrirSessao(req: Request, res: Response, u: any, manter = false) {
  await masterPool.query('UPDATE sys_usuarios SET ultimo_acesso = NOW() WHERE id = ?', [u.id]).catch(() => {});
  const [[g]]: any = await masterPool.query('SELECT nome FROM sys_grupos WHERE id = ?', [u.grupo_id]);
  const session = await getIronSession<SessionData>(req, res, sessionOptions);
  session.userId = Number(u.id);
  session.userName = String(u.login);
  session.grupoId = u.grupo_id == null ? undefined : Number(u.grupo_id);
  session.grupoNome = g?.nome || (u.grupo_id == null ? '' : `Grupo ${u.grupo_id}`);
  session.perfil = u.perfil || '';
  session.role = String(u.nivel);
  session.isLoggedIn = true;
  session.dbConfig = dbConfig;
  // "Manter Conectado": o cookie (e o selo da sessão) dura 30 dias em vez do padrão
  if (manter) session.updateConfig({ ...sessionOptions, ttl: 30 * 24 * 60 * 60 });
  await session.save();
  return session;
}
