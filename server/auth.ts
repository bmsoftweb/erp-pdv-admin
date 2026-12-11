import { Router, Request, Response } from 'express';
import { abrirSessao, autenticar as autenticarErp, ErroAcesso } from './acessoErp.js';
import { filiaisPermitidas } from './empresa.js';
import { NAO_LIBERADO, opcoesDoPerfil } from './moduloLiberado.js';
import { rota } from './http.js';
import { getIronSession } from 'iron-session';
import { bancoDeQuemEntra } from './banco.js';
import { masterPool } from './db.js';
import { sessionOptions, SessionData } from './session.js';
import { abrirLembrete, cifrarLembrete } from './lembrete.js';
import { lerConfigGrid, salvarConfigGrid, lerConfigListas, salvarConfigListas } from './config-grid.js';

/**
 * Entrada vinda do Master (lançador de módulos), sem a tela de login:
 *   GET /api/entrar?user=base64(login:senha)&e=<empresa>&g=<grupo>&tema=<light|dark>&volta=<endereço do Master>
 * Confere o usuário como o login e abre a sessão (sem filial: cada tela filtra a sua; e e g são ignorados). Deu certo:
 * vai para a tela inicial. Deu erro (usuário inativo, senha trocada, não é admin…): volta para o Master com ?erro=<mensagem>.
 * O endereço de volta só é aceito se for o do Master (MASTER_URL no .env, separado por vírgula; sem ele, localhost),
 * para o link não servir de redirecionamento para outro site.
 */
function voltaPermitida(v: string | null): URL | null {
  if (!v) return null;
  try {
    const url = new URL(v);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const permitidas = (process.env.MASTER_URL || '').split(',').map((s) => s.trim()).filter(Boolean);
    const ok = permitidas.length ? permitidas.some((p) => new URL(p).origin === url.origin) : ['localhost', '127.0.0.1'].includes(url.hostname);
    return ok ? url : null;
  } catch {
    return null;
  }
}

const redirecionar = (res: Response, para: string) => res.redirect(302, para);

/** O autenticar do ERP; sem nenhuma filial com o módulo liberado (BM-Master), recusa */
async function autenticar(login: string, senha: string) {
  const u = await autenticarErp(login, senha);
  const s = { userId: Number(u.id), role: String(u.nivel), grupoId: u.grupo_id == null ? undefined : Number(u.grupo_id) } as SessionData;
  if (!(await filiaisPermitidas(s)).length) throw new ErroAcesso(403, NAO_LIBERADO);
  return u;
}

export function createAuthRouter() {
  const router = Router();

  router.get('/entrar', bancoDeQuemEntra(masterPool), async (req: Request, res: Response) => {
    const q = new URL(req.originalUrl, 'http://localhost').searchParams;
    const volta = voltaPermitida(q.get('volta'));
    try {
      const credencial = Buffer.from(q.get('user') || '', 'base64').toString('utf8');
      const i = credencial.indexOf(':');
      if (i < 1) throw new ErroAcesso(400, 'Acesso inválido: abra o módulo pelo Master.');
      await abrirSessao(req, res, await autenticar(credencial.slice(0, i).trim(), credencial.slice(i + 1)));
      // master=1: ao Sair, fecha a aba do Master (lib/origemMaster.ts); tema do Master (light/dark): a tela inicial
      // aplica e guarda (context/ThemeContext.tsx)
      // ir=/<tela>: abre direto numa tela do menu (card do organograma do Master); só caminho simples do próprio app
      const tema = q.get('tema');
      const ir = /^\/[a-z0-9-]{1,40}$/.test(q.get('ir') ?? '') ? q.get('ir') : '/';
      return redirecionar(res, tema === 'light' || tema === 'dark' ? `${ir}?master=1&tema=${tema}` : `${ir}?master=1`);
    } catch (err: any) {
      const mensagem = err instanceof ErroAcesso ? err.message : 'Erro ao entrar no PDV - Admin. Tente novamente.';
      if (!(err instanceof ErroAcesso)) console.error('Entrada pelo Master:', err);
      if (volta) {
        volta.searchParams.set('erro', `PDV - Admin: ${mensagem}`);
        return redirecionar(res, volta.toString());
      }
      return res.status(err instanceof ErroAcesso ? err.status : 500).type('text/plain; charset=utf-8').send(mensagem);
    }
  });

  router.post('/login', bancoDeQuemEntra(masterPool), async (req: Request, res: Response) => {
    try {
      const body = req.body;
      const login = String(body?.login || '').trim();
      // lembrete: a senha lembrada no navegador (cifrada por aqui), no lugar da senha digitada
      const lembrete = typeof body?.lembrete === 'string' ? body.lembrete : '';
      const senha = lembrete ? abrirLembrete(login, lembrete) : typeof body?.senha === 'string' ? body.senha : '';
      if (senha === null) return res.status(401).json({ error: 'A senha lembrada não vale mais: digite a senha.' });
      const session = await abrirSessao(req, res, await autenticar(login, senha), body?.manter === true);
      return res.json({ success: true, role: session.role, lembrete: cifrarLembrete(login, senha) });
    } catch (error: any) {
      if (error instanceof ErroAcesso) return res.status(error.status).json({ error: error.message });
      console.error('Login error:', error);
      return res.status(500).json({ error: 'Erro interno do servidor: ' + error.message });
    }
  });

  router.post('/logout', async (req: Request, res: Response) => {
    try {
      const session = await getIronSession<SessionData>(req, res, sessionOptions);
      session.destroy();
      return res.json({ success: true });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  });

  // Filiais que o usuário administra: cada tela filtra a sua (restaurante: só elas têm mesas)
  router.get('/filiais', rota(async (_req, _res, s) => filiaisPermitidas(s)));

  router.get('/user', async (req: Request, res: Response) => {
    try {
      const session = await getIronSession<SessionData>(req, res, sessionOptions);
      if (!session.isLoggedIn) return res.status(401).json({ isLoggedIn: false });
      if (!(await filiaisPermitidas(session)).length) {
        session.destroy();
        return res.status(401).json({ isLoggedIn: false, error: NAO_LIBERADO });
      }
      return res.json({ ...session, opcoes: await opcoesDoPerfil(Number(session.userId)) });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  });

  router.get('/user/config-grid', async (req: Request, res: Response) => {
    try {
      const session = await getIronSession<SessionData>(req, res, sessionOptions);
      if (!session.isLoggedIn || !session.userId) return res.status(401).json({ error: 'Não autorizado' });
  
      return res.json(await lerConfigGrid(session.userId));
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  });

  router.post('/user/config-grid', async (req: Request, res: Response) => {
    try {
      const session = await getIronSession<SessionData>(req, res, sessionOptions);
      if (!session.isLoggedIn || !session.userId) return res.status(401).json({ error: 'Não autorizado' });
  
      await salvarConfigGrid(session.userId, req.body);
      return res.json({ success: true });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  });

  router.get('/user/config-listas', async (req: Request, res: Response) => {
    try {
      const session = await getIronSession<SessionData>(req, res, sessionOptions);
      if (!session.isLoggedIn || !session.userId) return res.status(401).json({ error: 'Não autorizado' });
      return res.json(await lerConfigListas(session.userId));
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  });

  router.put('/user/config-listas', async (req: Request, res: Response) => {
    try {
      const session = await getIronSession<SessionData>(req, res, sessionOptions);
      if (!session.isLoggedIn || !session.userId) return res.status(401).json({ error: 'Não autorizado' });
      const corpo = req.body;
      if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return res.status(400).json({ error: 'Configuração inválida.' });
      await salvarConfigListas(session.userId, corpo);
      return res.json({ success: true });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  });

  return router;
}
