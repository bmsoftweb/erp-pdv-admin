# Histórico de versões

Mais recente primeiro. PATCH a cada envio ao GitHub; MAJOR/MINOR só quando pedido.

## 0.1.0 — 2026-12-08

- Primeira versão do PDV - Admin, aberto pelo BM-Master, só para admin e super.
- Monitorar Caixas: situação, operador, vendido, ticket médio, dinheiro, cartão, PIX e última venda de cada caixa no dia, vendas por hora e mesas abertas.
- Caixas: cadastro dos computadores do PDV (token, usuário, SiTEF, série da NFC-e, balança e impressora), que sai do BM-Master.
- Mesas: cadastro das mesas do salão, nas filiais bar/restaurante.
- Acesso por módulo: só as filiais com o módulo liberado no BM-Master (`sys_empresas_modulos`); sem nenhuma, não entra. Nada marcado = liberado.
