# ERP-PDV Admin

@../../_claude/web.md

Módulo "PDV - Admin" do ERP BMsoft (sigla `PDVA` no `sys_modulos`): gestão dos PDVs da filial. Modelo 1 (Vite + React +
Express), esqueleto copiado do erp-compras (`D:\projetos\erp-compras\code`). Mesmo banco do ERP (`bmerp_000000`, ou o do login: `server/banco.ts`, regras no CLAUDE.md do erp-master),
aberto pelo erp-master.

## Telas
- **Monitorar Caixas** (`app/monitor`, `server/monitor.ts`): tela inicial. Todos os caixas da filial com situação
  (ligado/desligado/inativo), operador, vendido, ticket médio, dinheiro, cartão, PIX e última venda de hoje; totais,
  vendas por hora e mesas abertas (filial restaurante). Atualiza a cada 30 s.
  - Ligado = `pdv_caixas.ultimo_sinal` nos últimos 3 min (o erp-pdv renova a cada minuto).
  - Por caixa = `mov_nfce.caixa_id` (gravado pelo erp-pdv). Vendas sem caixa (antigas) aparecem em "Sem caixa".
  - Dinheiro = `mov_nfce_pagamentos` tpag 01 das vendas não canceladas (o PDV grava sem o troco). O PDV ainda não tem
    abertura, sangria nem suprimento: quando tiver, entram aqui.
- **Caixas** (`app/caixas`, `server/caixas.ts`): cadastro de `pdv_caixas`, que saiu do erp-master em 02/12/2026.
  Número sequencial, usuário opcional, token `NNNN-NNNN` (vale para um computador; "Gerar novo" desliga o registrado),
  SiTEF (os três ou nenhum), série da NFC-e (única na filial), teclado virtual, tela de venda (`painel_venda`: vitrine
  ou teclado numérico à esquerda, no erp-pdv), balança (modelo, velocidade, formato)
  e impressora não fiscal (modelo, driver/ESC-POS, bobina, gaveta). Excluir inativa. O erp-pdv só confere o token
  (`server/caixas.ts` de lá).
- **Mesas** (`app/mesas`, `server/mesas.ts`): `pdv_mesas`, só na filial com `sys_empresas.paf_restaurante = 1` (o select só
  lista essas; o menu só mostra Mesas se o usuário tiver alguma). Mesmas regras do cadastro do erp-pdv (Mais → Mesas do salão): número = da conta
  (letras e dígitos, até 13, sem zeros à esquerda), não muda; "Criar várias" faz uma faixa; mesa aberta não sai.

## Acesso
- Entrada pelo Master em `/api/entrar?user=…&e=…&g=…&tema=…&volta=…` (`server/auth.ts`), como no erp-compras.
- Só `sys_usuarios.nivel` admin ou super entram (`autenticar` em `server/acessoErp.ts`). Sem filial no login (o `e` do
  Master é ignorado).
- Filial por tela: cada tela tem o select (`components/SeletorFilial.tsx`, lembra a última no navegador) e manda
  `?empresa=` em toda chamada; o servidor confere com `empresaDa` (`server/empresa.ts`): super = todas as filiais
  ativas, admin = as do grupo dele (`GET /api/filiais`).
- Perfil do operador (`sys_perfis.acessos`, cadastrado no Master, só vale para `nivel = user`): limita o módulo (`server/moduloLiberado.ts`) e as opções do menu (`opcoesDoPerfil`, vai em `opcoes` no `/api/user`; `Sidebar` esconde e `LayoutApp` redireciona). Chaves = `TELAS_MODULOS.PDVA` do Master.
- Sessão `iron-session`, cookie `bm_pdvadmin_sessao` (usuário, grupo e nível; sem filial).
- Preferências de lista em `sys_usuarios.config_listas`, chaves `pdvadmin_listas` e `pdvadmin_grid`.
- Ícone `MonitorCog` em lavanda (`violet-400`), igual ao card do Master (`erp-master/code/src/utils/apps.ts`).
- Paleta pastel: lavanda (marca e menu), céu, rosa, menta, pêssego e manteiga nos blocos do monitor; os números ficam na
  tinta do tema, a cor só marca o bloco.

## Banco
- O app **nunca** cria nem altera tabela: DDL em `../extras/` com o par `_reversao.sql`.
  `2026-12-02_pdv_admin.sql`: `pdv_caixas.ultimo_sinal`, `balanca_modelo`, `impressora_*`, `mov_nfce.caixa_id` e a linha
  do `sys_modulos`. Depende do `erp-pdv/code/extras/2026-12-01_pdv_caixas_serie.sql` (`serie_nfce`).
- Testes na empresa 0 (grupo 0), nunca na 1.
- Login: "Manter Conectado" (`pdvadmin_manter`; ligado, cookie e selo da sessão de 30 dias via `abrirSessao(..., manter)`), último usuário (`pdvadmin_ultimo_login`) e senha lembrada: o login devolve `lembrete` (senha cifrada AES-GCM por `server/lembrete.ts`, chave do `SESSION_SECRET`, presa ao login), guardado em `pdvadmin_lembrete` e enviado no lugar da `senha`. Sair não apaga os dois últimos.
