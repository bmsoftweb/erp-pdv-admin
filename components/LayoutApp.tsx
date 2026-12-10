import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Sidebar from '@/components/Sidebar';
import { TelaHeader } from '@/components/TelaHeader';
import { RodapeSistema } from '@/components/RodapeSistema';
import { lerFiliais } from '@/components/SeletorFilial';

/**
 * Casca das telas logadas, como no Romaneio e no crmWeb: menu, cabeçalho e barra de status ficam aqui, uma vez só,
 * e não são refeitos ao trocar de opção. Cada tela desenha apenas o conteúdo; o título vem da rota.
 */

const TELAS: Record<string, { titulo: string; subtitulo: string; semCabecalho?: boolean }> = {
  '/monitor': { titulo: 'Monitorar Caixas', subtitulo: 'Caixas ligados, vendas, ticket médio e dinheiro de hoje na filial' },
  '/caixas': { titulo: 'Caixas', subtitulo: 'Computadores do PDV da filial: token, usuário, TEF, série, balança e impressora' },
  '/mesas': { titulo: 'Mesas', subtitulo: 'Mesas do salão (bar/restaurante): o PDV só abre mesa do cadastro' },
};

/** O botão de recarregar do cabeçalho chama o que a tela ativa registrou */
const RefreshCtx = createContext<{ registrar: (fn: (() => void) | null) => void }>({ registrar: () => {} });

/** A tela registra como se recarrega (o botão só aparece nas que registram) */
export function useRefreshDaTela(fn: () => void) {
  const { registrar } = useContext(RefreshCtx);
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    registrar(() => ref.current());
    return () => registrar(null);
  }, [registrar]);
}

export const LayoutApp: React.FC = () => {
  const { pathname } = useLocation();
  const [nome, setNome] = useState('');
  const [restaurante, setRestaurante] = useState(false);
  // Opções do menu liberadas pelo perfil (BM-Master); null = todas
  const [opcoes, setOpcoes] = useState<string[] | null>(null);
  const [carregou, setCarregou] = useState(false);
  const [refresh, setRefresh] = useState<(() => void) | null>(null);
  const registrar = useCallback((fn: (() => void) | null) => setRefresh(() => fn), []);

  useEffect(() => {
    fetch('/api/user')
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (!u) return;
        setNome(u.userName || '');
        setOpcoes(u.opcoes ?? null);
      })
      .catch(() => {})
      .finally(() => setCarregou(true));
    // Mesas só aparece se alguma filial do usuário for bar/restaurante
    lerFiliais().then((fs) => setRestaurante(fs.some((f) => f.restaurante)), () => {});
  }, []);

  const tela = TELAS[pathname] ?? { titulo: '', subtitulo: '' };
  // Tela do catálogo que o perfil não libera: vai para a primeira liberada (ou avisa que não há nenhuma)
  const bloqueada = !!opcoes && !opcoes.includes(pathname) && pathname in TELAS;
  const primeira = Object.keys(TELAS).find((k) => opcoes?.includes(k));
  if (carregou && bloqueada && primeira) return <Navigate to={primeira} replace />;
  return (
    <RefreshCtx.Provider value={{ registrar }}>
      <div className="min-h-screen bg-elegant-bg font-sans text-elegant-text">
        <Sidebar userName={nome || 'Admin'} restaurante={restaurante} opcoes={opcoes} />
        <div className="lg:ml-[var(--larg-menu)] h-screen flex flex-col min-w-0 overflow-hidden">
          {!tela.semCabecalho && <TelaHeader titulo={tela.titulo} subtitulo={tela.subtitulo} onRefresh={refresh ?? undefined} />}
          <div className="flex-1 min-h-0 flex flex-col">
            {bloqueada ? (
              <p className="p-6 text-sm text-stone-500">Nenhuma opção deste módulo liberada para o seu perfil.</p>
            ) : (
              <Outlet />
            )}
          </div>
          <RodapeSistema />
        </div>
      </div>
    </RefreshCtx.Provider>
  );
};
