# Contrato de leitura comercial — Qarvon OS e Santtorini ERP

Preparação de contrato. **Nenhuma integração foi implementada** e nenhum banco é conectado a outro:
o consumidor lê por HTTPS, com um token por empresa.

## Autenticação

`Authorization: Bearer dsk_…` — token criado pela empresa em Configurações, escopo `mcp:read`,
papel `manager`. A empresa sai da linha do token; não existe parâmetro de empresa.

## Fonte de verdade financeira

1. Receita = vendas em `vendas_registradas` com `status = confirmada`, pela `data` da venda.
2. Negócio ganho **sem nenhum registro de venda** entra pelo valor do negócio, pela data do ganho.
3. Negócio com qualquer venda (pendente ou cancelada inclusive) nunca conta pelo valor do negócio.
4. Valor de oportunidade, pendente e cancelado são informados à parte e não são receita.
5. Só a moeda da empresa é somada.

Um ERP deve usar `receita_confirmada_cents` e nunca somar oportunidades a ela.

## GET /api/v1/reports/indicadores

| Query | Formato | Padrão |
|---|---|---|
| `de`, `ate` | `AAAA-MM-DD`, no fuso da empresa | período padrão dos relatórios |
| `vendedor` | UUID | todos |

Resposta `{ "data": { … } }`: `periodo`, `vendedor_user_id`, `moeda`, `leads_recebidos`,
`contatos_atendidos`, `oportunidades_abertas`, `valor_em_oportunidades_cents`,
`oportunidades_ganhas`, `oportunidades_perdidas`, `taxa_de_conversao` (0–1 ou `null`),
`vendas_confirmadas`, `receita_confirmada_cents`, `ticket_medio_cents`, `vendas_pendentes`,
`valor_pendente_cents`, `vendas_canceladas`, `valor_cancelado_cents`,
`tempo_medio_de_atendimento_segundos`, `motivos_de_perda[]`, `receita_por_campanha[]`, `etapas[]`.

Erros: `401 unauthenticated`, `403 forbidden_role` ou `modulo_desativado`, `422 validation_failed`,
`429`.

## Venda (`GET /api/v1/vendas`, hoje só com sessão)

`id, lead_id, contact_id, valor_cents, currency, data, status, vendedor_user_id, origem, campanha,
produto, recorrencia, cancelada_em, motivo_cancelamento, created_at`. Abrir essa rota a token fica
para a fase da integração, junto com paginação por `updated_at`.

`recorrencia` é uma marca; o sistema não gera cobranças futuras.
