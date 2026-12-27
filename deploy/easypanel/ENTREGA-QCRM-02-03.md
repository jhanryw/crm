# Entrega QCRM-02 (produto e módulos) e QCRM-03 (vendas)

Nada foi commitado, enviado, implantado ou executado na VPS.

## QCRM-02

- **Módulos por empresa:** `/admin/tenants/<id>/modulos`. Áreas em `lib/areas/catalogo.ts`. Desligar
  esconde do menu, dá 404 na tela, 403 `modulo_desativado` na API, filtra ferramentas MCP, pula
  consumidores, jobs, campanhas, prospecção e cadências. WhatsApp desligado bloqueia as conexões.
  Nada é apagado. Sem migração: usa `organization_modules` (`area_<id>`).
- **Onboarding:** criação da empresa e convite do primeiro administrador já existiam; cadastro público
  já vinha fechado. Novo: acompanhamento de ativação, limite de WhatsApp e módulos na mesma tela.
  Limite de usuários segue os planos de cobrança existentes (não foi criado outro).
- **Identidade:** `APP_NAME=Qarvon CRM` e `APP_ACCENT_HEX=#3b4cca` nos composes EasyPanel;
  `/admin/marca` vence. `LICENSE` e copyright intactos. Sem logo nova.
- **Integrações opcionais:** nenhuma virou obrigatória. `NUVEMSHOP_USER_AGENT` passou a ser variável.

## QCRM-03

- Migração `supabase/migrations/20261227020000_9902_qarvon_ciclo_da_venda_e_indicadores.sql`
  (espelhada no `baseline.sql`): status, vendedor, origem, campanha, produto, recorrência,
  cancelamento, histórico e `fn_qarvon_indicadores`.
- Excluir venda agora **cancela** (a rota `DELETE` mudou de comportamento). Venda direto da conversa, mesmo sem negócio.
- Indicadores em Análise › Vendas e em `GET /api/v1/reports/indicadores`.
- Contrato e fonte de verdade: `docs/integracoes/qarvon-api-comercial.md`.
- Funis múltiplos, etapas, responsável, histórico de movimentação, valor previsto, tarefas,
  follow-ups, motivo de perda e ganho já existiam e não foram alterados.

## Aplicar (quando autorizado)

Depois de 9900 e 9901, aplicar 9902 **antes** de subir a imagem nova (a API lê as colunas novas).
Faça backup antes. A migração só acrescenta colunas e tabela; vendas antigas viram `confirmada`.

## Limitações

- O bloqueio por módulo é da aplicação: acesso direto ao PostgREST/Realtime com o token da sessão
  não é barrado por módulo (o isolamento por empresa continua valendo).
- Se a leitura dos módulos falhar, o acesso é liberado (e fica no log).
- Sem verificação de módulo: lembretes de agenda, mensagens agendadas, envio de texto fixo de
  follow-up já enfileirado, callbacks OAuth, rotas de extensões e de mídia de template.
- "Contatos" desligado bloqueia tela e escrita; a leitura segue para as outras áreas.
- Recorrência não gera cobranças. Campanha depende da atribuição já gravada no contato.
- A tela ainda não edita uma venda (só confirma e cancela); a edição está na API (`PATCH`).
- Telas novas não foram testadas em navegador com dados reais.

## Verificação

- `tsc --noEmit`: sem erros. `eslint`: 0 erros (avisos apenas).
- Unitários: bateria completa rodada uma vez (61.788 testes, 416 falhas). Depois das correções,
  os arquivos que falharam e as áreas tocadas foram reexecutados: 5.752 passando e 17 falhando em 4
  arquivos (`outbound-fetch`, `atualizacao-confere-regras-de-isolamento`, `instalador-idioma-da-cli`,
  `pdf-extractor`), que falham com o mesmo total no código original (HEAD) nesta máquina.
  A bateria completa não foi repetida depois das correções.
- Banco (Postgres 18 local, não é o 15 da VPS): baseline aplicado duas vezes e os invariantes de
  venda, indicadores, isolamento e conexões: 190 passando. A suíte de banco inteira não foi rodada.

## Commit sugerido

```
feat(qarvon): módulos por empresa, ciclo da venda e indicadores comerciais
```
