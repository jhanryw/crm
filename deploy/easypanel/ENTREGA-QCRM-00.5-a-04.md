# Qarvon CRM — relatório consolidado, QCRM-00.5 a QCRM-04

Nada foi commitado, enviado, implantado ou executado na VPS. Nenhuma credencial foi trocada.
Nenhum número real foi conectado.

## O que foi entregue

| Fase | Entrega |
|---|---|
| 00.5 | Redes do EasyPanel, imagens no GHCR, roteiro de credenciais, bloqueio real de empresa suspensa |
| 01 | Conexões WAHA por empresa, limite e bloqueio pela plataforma |
| 02 | Módulos por empresa, acompanhamento de ativação, identidade Qarvon |
| 03 | Ciclo da venda (pendente, confirmada, cancelada), histórico, indicadores, contrato de API |
| 04 | Métricas diárias da Meta, atribuição com grau de confiança, painel de resultados |

Detalhe de 00.5/01 e 02/03: `ENTREGA-QCRM-00.5-E-01.md` e `ENTREGA-QCRM-02-03.md`. Onde eles
listam pendências, vale este arquivo.

### Pendências das fases anteriores

- **Editar venda:** botão "Editar" nas vendas do negócio e do contato (usa `PATCH /api/v1/vendas/[id]`).
- **Tarefas já enfileiradas:** lembrete de agenda e resumo do dia, lembrete de tarefa, recorrência
  financeira, vencimento de proposta, mensagem agendada e texto fixo de follow-up conferem o módulo
  na hora de executar. O item fica guardado e volta quando o módulo é religado.
- **Acesso direto com o token do Supabase (9903):** políticas restritivas nas tabelas que são só de
  um módulo. Contatos e empresas: leitura aberta (outros módulos usam), escrita fechada.
- **Canal público de Realtime:** a transmissão `org:<id>:queue` não tinha quem escutasse; foi removida.
- **WAHA** segue como conexão principal. Nada aqui exige Coexistence ou Cloud API.

### QCRM-04

- **Reaproveitado:** conexão de leitura da Meta por empresa (token cifrado), cliente da Marketing
  API, captura de clique e UTM, Lead Ads, envio pela CAPI e a tabela atual de campanhas.
- **Sincronização:** por anúncio e por dia (campanha, conjunto, anúncio, gasto, impressões, cliques,
  resultados, conversas). Primeira vez: 30 dias; depois relê os 3 últimos. Cron de hora em hora, no
  máximo uma leitura por conta a cada 3 h; botão manual com intervalo de 10 min; após limite da API
  espera 1 h, após erro de token ou permissão, 6 h.
- **Atribuição:** `confirmada` (carimbo de anúncio ou de clique), `inferida` (só UTM, origem de site
  ou dedução por horário), `manual` (informada por pessoa, prevalece), `desconhecida` (sem registro).
  Histórico append-only; anonimização apaga a observação.
- **Painel:** Análise › Resultados de marketing (gestor). Separa o informado pela Meta do medido no
  CRM. Filtros: período, conta, campanha, vendedor. ROI só aparece com margem informada.
- **CAPI:** mantidos os eventos de lead, qualificação e compra, com o `event_id` existente para
  deduplicação. Mudou: negócio com vendas registradas reporta só o valor **confirmado**, e contato que **recusou
  marketing** não tem nada enviado (Meta e Google: venda, etapa, clique e lead); o motivo aparece no
  Histórico de conversões.

## Migrations, em ordem

| Ordem | Arquivo (`supabase/migrations/`) | O que faz | Rollback (`sql/`) |
|---|---|---|---|
| 1 | `20261227000000_9900_…org_parada_sem_acesso_direto` | empresa suspensa sem acesso | `rollback-9900-org-parada.sql` |
| 2 | `20261227010000_9901_…limite_e_bloqueio_de_conexao` | limite de 1 número por empresa | `rollback-9901-limite-whatsapp.sql` |
| 3 | `20261227020000_9902_…ciclo_da_venda_e_indicadores` | status da venda, histórico, indicadores | `rollback-9902-ciclo-da-venda.sql` |
| 4 | `20261227030000_9903_…modulo_desligado_sem_acesso_direto` | módulo fecha o token | `rollback-9903-modulo-acesso-direto.sql` |
| 5 | `20261227040000_9904_…marketing_e_atribuicao` | métricas, atribuição, painel | `rollback-9904-marketing.sql` |

Todas só acrescentam; vendas antigas viram `confirmada`; contatos com carimbo entram no histórico.

## Implantação (quando autorizada)

1. Commit e push; GitHub → Actions → `qarvon-images` → Run workflow (`GHCR.md`).
2. **No Mac**, empacote e envie os arquivos do banco (troque `IP_DA_VPS`):

```bash
cd /Users/jhanry/Downloads/qarvon-crm/qarvon-crm && COPYFILE_DISABLE=1 tar czf "$HOME/qarvon-db.tgz" deploy/easypanel/sql supabase/migrations
```

```bash
scp "$HOME/qarvon-db.tgz" root@IP_DA_VPS:/root/
```

```bash
ssh root@IP_DA_VPS
```

3. **Na VPS**, extraia e faça o backup (o comando não pode mostrar erro):

```bash
rm -rf /root/qarvon-db && mkdir -p /root/qarvon-db && tar xzf /root/qarvon-db.tgz -C /root/qarvon-db
```

```bash
set -o pipefail; docker exec qarvon_supabase-crm-db-1 pg_dumpall -U supabase_admin | gzip > /root/qarvon-antes-$(date +%F-%H%M).sql.gz && ls -lh /root/qarvon-antes-*.sql.gz
```

4. Migrations, **antes** da imagem nova. O primeiro comando só lê; confira a lista e aplique. O
   terceiro confirma: tudo `já aplicada` e marcador em `…_9904_…`. Não instala nada no host nem
   publica porta.

```bash
bash /root/qarvon-db/deploy/easypanel/sql/atualizar-qarvon.sh
```

```bash
bash /root/qarvon-db/deploy/easypanel/sql/atualizar-qarvon.sh --aplicar
```

```bash
bash /root/qarvon-db/deploy/easypanel/sql/atualizar-qarvon.sh
```

   Cada migration é uma transação: se uma falhar, ela é desfeita inteira, as anteriores ficam e o
   marcador aponta para a última aplicada. Corrija e rode `--aplicar` de novo. Outro contêiner:
   `--container NOME`.

5. EasyPanel: `docker-compose.easypanel-ghcr.yml`, `QCRM_IMAGE_TAG=<SHA>`, Deploy. Atualize também
   a imagem do `scheduler` (é nela que está o cron `ads-sync`) e a do `worker`. O bloqueio de envio por
   recusa de marketing ou anonimização está no código: só vale com as imagens novas.
6. `/api/v1/health` e o roteiro de homologação abaixo.
7. Troca de credenciais em janela separada (`CREDENCIAIS.md`).

## Voltar atrás

Volte `QCRM_IMAGE_TAG` e faça Deploy. No banco, reverta só o necessário, na ordem inversa
(9904 → 9900), um número por vez:

```bash
bash /root/qarvon-db/deploy/easypanel/sql/atualizar-qarvon.sh --reverter 9904
```

Não rode os arquivos `rollback-*.sql` direto: é o script que atualiza o registro e o marcador.
Nenhum rollback apaga dado; `--aplicar` reaplica depois. **Atenção:** a imagem antiga não conhece o
status da venda e contaria canceladas e pendentes como receita. Antes de reverter a 9902, veja
quantas existem (o `rollback-9902` começa com essa consulta).

## Homologação

- [ ] Empresa nova: convite, primeiro acesso, ativação e limite em `/admin/tenants/<id>`.
- [ ] Suspender a empresa: tela e acesso direto param; reativar devolve.
- [ ] Desligar um módulo: some do menu, tela 404, API 403, consulta direta vazia; religar devolve.
- [ ] Com Agenda desligada, lembrete vencido não sai.
- [ ] WhatsApp de teste (com autorização): QR, receber, enviar, limite, bloqueio pela plataforma.
- [ ] Venda pendente, editar, confirmar, cancelar; indicadores acompanham.
- [ ] Conectar token de leitura da Meta, sincronizar e comparar o gasto com o Gerenciador.
- [ ] Clicar num anúncio de teste até o WhatsApp: conferir se a origem chega como `confirmada`.
- [ ] Link rastreado e formulário: origem e campanha no painel.
- [ ] Informar origem manual num lead sem origem.
- [ ] CAPI com código de teste: lead, qualificação e compra aparecem uma vez cada.
- [ ] Marcar recusa de marketing num contato de teste: nada é enviado e o Histórico diz o motivo.
- [ ] Empresa A não vê número, campanha nem venda da empresa B.

## Testes (locais)

- `tsc --noEmit`: sem erros. `eslint` nas pastas alteradas: 0 erros.
- Unitários, suíte completa uma vez: 40.993 passando, 19 falhas. Cinco eram desta entrega (cron,
  traduções, ponteiro de linha, contrato) e foram corrigidas e reexecutadas. As outras 14 estão em
  `atualizacao-confere-regras-de-isolamento`, `instalador-idioma-da-cli` e `pdf-extractor`, que já
  falhavam no código original nesta máquina. A suíte completa não foi repetida depois.
- Banco: PostgreSQL 18 local (a VPS é 15), baseline aplicado uma e duas vezes, atualização a partir
  do schema original pelo script, rollbacks e reaplicação. Resultado da rodada final no fim deste
  arquivo. A suíte de banco inteira não foi rodada.
- Alterei testes herdados em quatro cercas de política (ignoram `qarvon_area`, que só restringe) e
  em `platform-admin-full` (sobe o limite de números antes de medir).
- Recusa de marketing: nos testes herdados, o contato restrito passou a ser `bloqueado` em vez de
  `recusou marketing` ou anonimizado, que agora têm testes próprios. Os 191 arquivos ligados a
  conversões e traduções passam (2.816 testes na rodada final), com `tsc` e `eslint` limpos.
- Instalador: ensaiado em PostgreSQL 18 local com um `docker` simulado (listar, falha no meio,
  reaplicação, reversões, instalação nova). Não foi rodado com o contêiner real.

## O que não foi validado

- **Telas no navegador:** sem Docker nesta máquina não há Supabase local. Edição de venda e painel
  têm só teste de renderização; administração, módulos e indicadores, nenhum teste visual.
- Meta real (sincronização e CAPI), WhatsApp real, imagens e VPS.

## Limitações da atribuição pelo WAHA

- A origem de anúncio depende do WhatsApp entregar o `referral` na primeira mensagem ao WAHA
  (NOWEB). Não é o contrato da API oficial e pode faltar ou mudar; sem ele o lead fica sem origem.
- O carimbo traz anúncio ou clique, não campanha: a campanha aparece depois que aquele anúncio for
  sincronizado. Sem `ctwa_clid`, a CAPI casa só por dados do contato.
- Link com `[ref:…]` perde o vínculo se a pessoa apagar o código antes de enviar.
- Só o primeiro toque automático é mantido no contato.

## Outros limites e decisões em aberto

- A recusa e a anonimização são conferidas **na hora do envio**, inclusive em evento que já estava
  na fila: nada sai (nem clique, nem telefone em hash). Contato pessoal ou bloqueado sem recusa
  continua reportando, como o produto já fazia.
- A recusa vale para envios novos. O que já foi enviado não é desfeito.
- Venda registrada só no contato (sem negócio) entra no painel, mas não é enviada pela CAPI.
- Venda confirmada depois do ganho precisa de "reenviar" na tela do negócio.
- Investimento do Google Ads não é sincronizado: leads do Google aparecem sem custo nem ROAS.
- Funções de banco com privilégio próprio (RPC) não passam pelas políticas da 9903.
- Links já assinados de mídia valem até expirar. Se a leitura dos módulos falhar, a aplicação libera
  (e registra no log).
- `lib/database.types.ts` não foi regenerado para as tabelas da 9904.

## Commit sugerido

```
feat(qarvon): módulos, ciclo da venda, atribuição e resultados de marketing
```

## Rodada final de banco

317 arquivos (políticas, permissões, funções, contatos, LGPD e os testes Qarvon): 3.529 passando e
8 falhas em 6 arquivos. Uma era desta entrega (a tabela de atribuição sem decisão de LGPD) e foi
corrigida e reexecutada. As demais: `cobranca-tabelas` e `vinculo-do-agente-ao-numero` (mensagem de
erro do PostgreSQL 18), `grants-explicitos` e `travas-de-suporte…-na-instalacao` (falta uma tabela
auxiliar no meu banco improvisado) e `hotelaria-modulo`, que já falhava sem estas mudanças.
