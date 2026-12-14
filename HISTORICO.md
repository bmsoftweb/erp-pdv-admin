# Histórico de versões

Mais recente primeiro. PATCH a cada envio ao GitHub; MAJOR/MINOR só quando pedido.

## 0.1.5 — 2026-12-14

- Entrada (login e link do Master): o banco do login é procurado sempre a partir do banco padrão. A sessão antiga do navegador ("Manter Conectado" de um banco que não existe mais, como o bmerp_000000) não derruba mais a entrada com "Banco de dados indisponível".
- Banco padrão do ERP passa a ser o bmerp_000001.

## 0.1.4 — 2026-12-10

- Login: "Manter Conectado" (sessão de 30 dias, até Sair), o último usuário já preenchido e a senha lembrada cifrada pelo servidor (o campo mostra só pontinhos; senha trocada pede de novo). Campos que o navegador reconhece para salvar a senha.
- Saiu o "Lembrar neste dispositivo" (guardava a senha só em base64).

## 0.1.3 — 2026-12-10

- Menu e acesso pelo perfil do BM-Master (perfis por grupo): o operador só vê e abre as opções do menu que o perfil libera; sem o módulo no perfil, não entra.

## 0.1.2 — 2026-12-10

- Entrada automática (`/api/entrar`): aceita `ir=/<tela>` e abre o módulo direto nela (cards de tela do organograma do Master).

## 0.1.1 — 2026-12-09

- Banco do ERP pelo login (`server/banco.ts`, cópia do Master): quem está no `bmsoft.login_banco` usa o banco dele (a demonstração é o `bmerp_999999`) na entrada pelo Master, no login e na sessão; os outros continuam no `bmerp_000000`.

## 0.1.0 — 2026-12-08

- Primeira versão do PDV - Admin, aberto pelo BM-Master, só para admin e super.
- Monitorar Caixas: situação, operador, vendido, ticket médio, dinheiro, cartão, PIX e última venda de cada caixa no dia, vendas por hora e mesas abertas.
- Caixas: cadastro dos computadores do PDV (token, usuário, SiTEF, série da NFC-e, balança e impressora), que sai do BM-Master.
- Mesas: cadastro das mesas do salão, nas filiais bar/restaurante.
- Acesso por módulo: só as filiais com o módulo liberado no BM-Master (`sys_empresas_modulos`); sem nenhuma, não entra. Nada marcado = liberado.
