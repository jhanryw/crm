# Qarvon CRM · Como colocar um cliente para funcionar

Manual para quem não é desenvolvedor. Siga na ordem. Os endereços abaixo vêm depois de
`https://crm.qarvon.com`.

**Três palavras que aparecem bastante**

- **Agente:** o "atendente virtual". Responde pelo WhatsApp seguindo as instruções que você escreve.
- **Chave de IA:** uma senha, comprada de um fornecedor de inteligência artificial, que paga as respostas.
- **Superadministrador:** você, dono da plataforma. **Administrador:** o responsável na empresa cliente.

## 1. Criar a empresa

1. Entre como superadministrador e abra `/admin/tenants`.
2. Clique em **Novo tenant** ("tenant" quer dizer empresa cliente).
3. Preencha **Nome de exibição**, razão social e **E-mail do responsável**.
4. Clique em **Criar organização**.

## 2. Criar o administrador da empresa

1. Ao criar a empresa, aparece o **Link do convite**. Clique em **Copiar convite** e envie ao responsável.
2. A pessoa abre o link, cria a própria senha e entra.
3. Se o convite vencer, abra **Equipe** na empresa e gere outro.

Os demais funcionários são incluídos em **Equipe** → **Convidar membros** (ou **Criar usuário com senha**).

## 3. Liberar os módulos contratados

1. Em `/admin/tenants`, abra a empresa e vá em **Módulos**.
2. Ligue só o que o cliente contratou. Para atendimento com IA, o módulo de IA precisa estar ligado.

Desligar um módulo esconde as telas e para as tarefas. Os dados ficam guardados.

**Departamentos (opcional):** em `/admin/sistema`, ligue **Setores de atendimento**. Depois a empresa
cadastra os setores em **Equipe** → **Setores**.

## 4. Definir quantos WhatsApps a empresa pode ter

1. Abra `/admin/whatsapp`.
2. Ache a empresa, escreva o número no campo de limite e salve.
3. Espere aparecer **Limite salvo**.

Se aparecer aviso em vermelho, o plano de cobrança permite menos que o limite. Vale o menor.

## 5. Conectar os números pelo QR Code

Faça como administrador da empresa, com o celular do número em mãos.

1. Abra **Conexões** (`/app/connections`).
2. Clique em **Conectar novo WhatsApp** e dê um nome claro ("Vendas", "Suporte").
3. No celular: WhatsApp → **Aparelhos conectados** → **Conectar um aparelho** → aponte para o QR.
4. Espere aparecer **WhatsApp conectado!**
5. Repita para cada número.

Depois, se quiser:

- **Configurar responsáveis por número:** quais vendedores atendem cada número e como distribuir.
- **Funil de entrada:** em qual funil entram os contatos novos daquele número.

> **Avise o cliente por escrito:** esta conexão por QR Code não é a oficial da Meta. O WhatsApp
> pode bloquear um número, principalmente com envio em massa para quem não conhece a empresa.

## 6. Cadastrar a chave de inteligência artificial

Cada empresa usa a própria chave. A recomendação é a **OpenRouter**, que dá acesso a vários modelos
com uma chave só.

1. Em [openrouter.ai](https://openrouter.ai), crie a conta, **coloque créditos** e gere uma chave
   (em "Keys"). Defina também ali um limite de gasto para a chave.
2. No CRM, abra `/app/ai/credentials` (**Agente de IA** → **Credenciais**).
3. **Adicionar credencial** → Provedor **OpenRouter** → dê um nome → cole a chave.
4. **Salvar e validar**. Precisa aparecer **Validada**.

Nunca envie a chave por WhatsApp ou e-mail. Se a lista de modelos estiver vazia logo depois da
instalação, ela se preenche na atualização diária (de madrugada).

## 7. Criar a base de conhecimento (o que o agente sabe)

1. Abra **Agente de IA** → **Conhecimento** (`/app/ai/knowledge/sources`).
2. **Adicionar material**: arquivo PDF, MD ou TXT, ou texto.
3. Espere terminar o preparo.

Bom material: preços, horários, endereço, formas de pagamento, prazos, perguntas frequentes.
Não coloque dados de clientes, senhas nem custos internos.

## 8. Criar e publicar o agente

1. Abra **Agente de IA** → **Agentes** → **Novo agente**.
2. **Nome**.
3. **Instruções do agente**. Modelo para adaptar:

   ```
   Você é o atendente virtual da [empresa]. Fale de forma curta e educada, em português.
   Ajude com: [assuntos].
   Use somente as informações do material. Se não souber, diga que vai chamar uma pessoa.
   Nunca invente preço, prazo ou desconto.
   Se o cliente reclamar, pedir reembolso ou quiser falar com alguém, chame uma pessoa.
   ```

4. **Empresa de inteligência artificial**: OpenRouter. Escolha a credencial e o modelo.
5. **Número conectado**: o número que este agente vai atender.
6. Em **De onde tira as respostas**, marque o material do passo 7. O mesmo material pode ser marcado
   em vários agentes: não precisa enviar de novo.
7. Deixe marcado **Permitir que o agente chame uma pessoa quando precisar**.
8. **Salvar rascunho** e depois **Publicar**.

Cada agente atende um número. Para dois números com IA, crie dois agentes.

**Operação do agente**

- **Automático:** responde sozinho.
- **Assistido:** só sugere; uma pessoa revisa e envia. Bom para os primeiros dias.

## 9. Testar antes de abrir ao público

**Este é o passo mais esquecido.** Número novo começa com a IA em modo de teste e **sem ninguém
autorizado**, então ela não responde a ninguém.

1. Em **Conexões**, no cartão do número, clique em **Configurar acesso da IA**.
2. Em **Números autorizados para teste**, escreva um telefone por linha, com 55 e DDD
   (exemplo: `+5581999999999`).
3. **Salvar lista de teste** (e **Ativar modo de teste**, se aparecer).
4. Desse telefone, mande mensagem para o número da empresa. Teste:
   - uma pergunta que está no material;
   - uma pergunta que **não** está (o agente não pode inventar);
   - um áudio e uma foto;
   - "quero falar com humano".
5. Quando estiver bom: faça o **passo 11** (limite de gasto) e só então **Liberar atendimento ao
   público**. Sem o limite de parada valendo, o sistema recusa a liberação.

Para desligar tudo de uma vez num número: **Pausar respostas da IA**.

Ao testar, varie as perguntas. O sistema segura respostas repetidas idênticas, para evitar bloqueio.

## 10. Quando uma pessoa assume

| Situação | O que acontece |
|---|---|
| Cliente escreve "falar com humano", "atendente" ou "pessoa real" | A IA avisa que vai chamar alguém, para e a equipe recebe o aviso |
| Atendente clica em **Assumir** na conversa | A IA para naquela conversa |
| Alguém responde pelo celular | A IA fica quieta por 1 hora naquela conversa |
| Atendente clica em **Devolver ao automático** | A IA volta a responder |

As conversas ficam em **Inbox**.

## 11. Limitar o gasto

**Obrigatório antes de liberar a IA ao público.** Sem este passo, o sistema **não para a IA por gasto**.

1. Abra **Agente de IA** → **Uso e orçamento** (`/app/ai/usage`).
2. **Editar limite** → escolha **Me avisar ao passar de**, informe o **Limite mensal (US$)** e salve.
3. Volte em **Editar limite** → **Parar a IA ao chegar em**.
4. Marque **Começar a valer agora, sem esperar as 72 horas**. Sem marcar, a parada só vale 3 dias
   depois, e até lá a IA não pode ser liberada ao público.

Quando a IA para por gasto, a conversa fica esperando uma pessoa. Acompanhe os avisos.

## 12. Acompanhar no dia a dia

- **Inbox:** conversas esperando pessoa.
- **Central de avisos:** falhas, falta de crédito, teto de gasto.
- **Uso e orçamento:** custo, quantidade de respostas, quantas passaram para pessoa.
- **Conexões:** se todos os números continuam conectados.
- Uma vez por semana, leia algumas conversas e melhore as instruções e o material.

## Se algo der errado

| Sintoma | O que verificar, nesta ordem |
|---|---|
| IA não responde ninguém | Lista de teste vazia ou modo de teste (passo 9); agente publicado; agente no número certo; agente não pausado |
| Não responde um cliente específico | Alguém assumiu ou pausou a conversa; cliente pediu uma pessoa |
| Parou de responder a todos | Créditos na OpenRouter; limite de gasto; número conectado; módulo de IA ligado; empresa não suspensa |
| Número desconectado | **Conexões** → **Reconectar** e ler o QR |
| Não consigo publicar o agente | Credencial **Validada**; modelo escolhido; número conectado |
| Não consigo conectar mais um número | Limite (passo 4) |

## O que dizer (e o que não prometer) na reunião

**Pode dizer:** vários números por empresa; vendedores por número; IA que responde com o material da
empresa e chama uma pessoa; pessoa assume quando quiser; limite de gasto; dados separados por empresa.

**Não prometa:** que o número nunca será bloqueado; que a IA nunca erra; envio em massa sem risco;
conexão oficial da Meta nesta modalidade.

**Roteiro de 10 minutos:** mostrar os números conectados → cliente manda uma pergunta → IA responde →
pergunta por áudio → "quero falar com humano" → atendente assume no Inbox → mostrar o custo.

**Antes de entrar na sala:** celular de teste autorizado, créditos na chave, números conectados e o
roteiro ensaiado uma vez do começo ao fim. Teste o áudio antes; se falhar, tire do roteiro.

## Seus dados e os do cliente

O cliente deve saber que as mensagens são enviadas ao fornecedor de IA para gerar as respostas.
Inclua isso no contrato e no aviso de privacidade.
