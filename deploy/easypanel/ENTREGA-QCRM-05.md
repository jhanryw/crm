# QCRM-05 · Relatório de homologação comercial

## Como foi testado

Ambiente local com o banco real do projeto (`supabase/baseline.sql`), a API e o worker reais, e
**WhatsApp e modelo de IA simulados**. Nada foi executado na Contabo. Ou seja: o isolamento e as
regras do CRM foram exercitados; o comportamento do WhatsApp de verdade e a qualidade das
respostas de um modelo real, não.

## O que foi corrigido

| Problema | Correção |
|---|---|
| Limite de números em `/admin/whatsapp` | A tela escondia empresas sem número conectado (agora mostra todas), mostra "Limite salvo" ou o erro ao lado do botão, e avisa quando o plano de cobrança permite menos que o limite. |
| Recusa do número extra mandava a empresa para "Plano e cobrança" | Quando não há limite de plano, a mensagem manda falar com o administrador da plataforma. |
| OpenRouter sem crédito não era reconhecido | A resposta "Insufficient credits" passa a ser tratada como falta de saldo, sem gastar as tentativas e com aviso à equipe. |

A falha ao **salvar** o limite não foi reproduzida: banco, API e tela gravaram. Se continuar em
produção depois do deploy, anote a mensagem exata que aparece na tela.

## Verificações do código

- Testes relacionados (fila do agente, idiomas, catálogo, conexões, limite de canal, navegação): 1.443 passaram. Antes, `lib/ai`, `lib/channels`, `lib/cobranca` e `lib/messaging` também passaram.
- Tipos: conferidos nos arquivos alterados. A checagem do repositório inteiro não terminou nesta máquina.
- Lint: sem erros; um aviso no arquivo da tela de WhatsApp.
- Suíte unitária completa, testes de banco e e2e **não rodados**: deixe o CI do PR rodá-los.

## Trava de gasto (finalização)

"Liberar atendimento ao público" é recusado enquanto a parada por limite não estiver valendo.
O modo de teste não exige. Números já abertos continuam como estão, e o sistema não impede desligar
o limite depois de liberar. Verificado com 78 testes diretos, lint e tipos dos arquivos alterados;
o teste de tela (e2e) foi ajustado e não rodado.

## Multi-WhatsApp

| Item | Resultado |
|---|---|
| Vários números na mesma empresa | Passou (3 numa empresa, 2 em outra; acima do limite é recusado) |
| Entrada e saída pelo número certo | Passou; mensagem repetida não duplica; assinatura falsa é recusada |
| Vendedores por número | Existe: "Configurar responsáveis por número", com rodízio, menor carga, manual ou atendente fixo |
| Departamentos | Existe: recurso **Setores de atendimento**, desligado por padrão; ligado, cada número ganha "Setor de entrada". Não testado |
| Agentes de IA por número | Cada agente atende **um número** (escolhido na tela). Para vários números, um agente por número |
| Coexistence | Não é obrigatório |
| Segunda integração WAHA | Não foi criada |

### Limites do WAHA instalado (`devlikeapro/waha:latest-2026.11.1`)

- Segundo a documentação do fornecedor, desde a versão 2026.6.1 o WAHA Core inclui várias sessões
  e mídia ([Plus](https://waha.devlike.pro/docs/how-to/waha-plus/),
  [sessões](https://waha.devlike.pro/docs/how-to/sessions/),
  [changelog](https://waha.devlike.pro/docs/overview/changelog/)).
- Há **uma única instância** para todas as empresas, com teto de 1280 MB de memória. Não há
  medição de quantos números ela aguenta: acompanhe a memória ao acrescentar números.
- Integração não oficial: existe risco de o WhatsApp bloquear o número.
- Não foi testado com dois celulares reais.

## Inteligência artificial

| Item | Situação | Depende de |
|---|---|---|
| Chave por empresa, pelo painel | Funciona; gravada cifrada, a tela mostra só os 4 últimos caracteres | Conta no provedor |
| Provedores | Anthropic, OpenAI, OpenAI por assinatura, Google, OpenRouter, DeepSeek, Requesty, AIMLAPI, endereço personalizado | O provedor |
| Modelos | Catálogo atualizado uma vez por dia (04:15) | Serviço `scheduler` no ar |
| Criar e publicar agente, instruções | Funciona | Chave validada e número conectado |
| Histórico da conversa | 20 mensagens / 8.000 tokens por padrão, ajustável | |
| Base de conhecimento (PDF, MD, TXT) | Implementada; **não testada de ponta a ponta**. Com só OpenRouter, também funciona pelo código | Chave que gere embeddings |
| Áudio (transcrição) | Implementada; **não testada de ponta a ponta**. Usa a chave da empresa (OpenAI ou OpenRouter) | Provedor |
| Imagem | Implementada, ligada por padrão; **não testada de ponta a ponta** | Modelo com visão |
| Automático ou assistido (sugestão) | Existe no agente, em "Operação do agente"; assistido não foi testado | |
| Transferência para pessoa | Funciona ("falar com humano", "atendente", "pessoa real") | |
| Pausa por conversa | Funciona (botão, "Assumir", ou resposta pelo celular, que cala a IA por 1 h) | |
| Limite de gasto por empresa | Funciona. Padrão: só acompanha. **Liberar a IA ao público exige a parada por gasto valendo** | |
| Base compartilhada entre agentes | Já suportado: marque o mesmo material em cada agente | |
| Custos e logs | Chamadas, tokens e custo em "Uso e orçamento" | |

Número novo nasce em **modo de teste sem nenhum telefone autorizado**: a IA não responde ninguém
até você autorizar números ou liberar ao público.

## Segurança e confiabilidade

| Verificação | Resultado |
|---|---|
| Empresa A lendo ou enviando por conversa, número, chave ou agente da empresa B | Recusado (API e acesso direto ao banco) |
| Arquivos de mídia entre empresas | A API recusa; o armazenamento real **não foi testado** |
| Instruções maliciosas do contato | A mensagem vai ao modelo marcada como fala do cliente e há um classificador. A resistência de um modelo real **não foi testada** |
| Resposta duplicada e repetição | Passou |
| Humano assume | IA para |
| Orçamento estourado, no modo de parada | IA não chama o modelo, pausa a conversa e avisa |
| Sem crédito no provedor | O cliente não recebe nada. A correção do OpenRouter tem teste automático, mas não foi repetida de ponta a ponta |
| Provedor fora do ar | 5 tentativas com espera crescente; o cliente fica sem resposta nesse intervalo |
| WAHA fora do ar | As respostas da IA ficam retidas |
| Empresa suspensa ou módulo de IA desligado | Bloqueado, sem chamada ao modelo |
| Cadastro só por convite | O instalador grava `so_convite`. **Confira em produção** e mantenha `DISABLE_SIGNUP=true` no Supabase |

## Troca de credenciais

Siga [CREDENCIAIS.md](CREDENCIAIS.md): backup, `gerar-credenciais.sh`, parar o CRM, trocar,
conferir. Ele lista as chaves que **não podem** ser trocadas (cifram dados já gravados). O
procedimento não foi ensaiado aqui.

O documento não cobre segredos emitidos por terceiros. Se algum deles foi exposto, revogue e gere
outro na origem: token do GHCR (ver [GHCR.md](GHCR.md)), chaves dos provedores de IA (trocar pela
tela de Credenciais) e senha de SMTP.

## Como publicar as correções

1. Commit numa branch, PR e merge na `main`.
2. GitHub → Actions → `qarvon-images` → **Run workflow**.
3. Anote o `QCRM_IMAGE_TAG` atual (para voltar atrás) e coloque o SHA novo no EasyPanel.
4. **Deploy**. Não há migration nova.
5. Confira `/api/v1/health` e repita: salvar o limite em `/admin/whatsapp`.

Mensagem de commit sugerida:

```
feat(qcrm-05): exigir limite de gasto para abrir a IA e corrigir limite de WhatsApp e saldo OpenRouter
```

## Antes da reunião

1. Publicar as correções (ou, se não der, demonstrar com a versão atual).
2. Seguir o [MANUAL-COMERCIAL.md](MANUAL-COMERCIAL.md) numa empresa de demonstração.
3. Testar com celular real: texto, áudio, imagem, um PDF na base de conhecimento, "falar com
   humano" e "Assumir". Esses são os pontos ainda sem prova.
