# Qarvon CRM

🇧🇷 [Português](README.md) · 🇺🇸 [English](README.en.md) · 🇪🇸 [Español](README.es.md)

Plataforma de atendimento e gestão comercial: conversas de WhatsApp, contatos, oportunidades
e vendas no mesmo lugar, com automações e indicadores, em uma instalação própria.

## O que faz

| Área | Recursos |
|---|---|
| Atendimento WhatsApp | caixa de entrada compartilhada, distribuição e transferência entre atendentes, mídia e áudio, agentes de IA com passagem para humano |
| Contatos e oportunidades | cadastro unificado, histórico, etiquetas, importação, deduplicação |
| Pipeline e vendas | funis configuráveis em kanban, propostas, produtos, comandas e cobrança |
| Automações | regras por evento e por tempo, follow-ups em fluxo, campanhas e cadências |
| Indicadores | métricas de atendimento, funil, vendas e operação |
| Administração | usuários e papéis, auditoria, convites, ferramentas de LGPD |

## Arquitetura multiempresa

Várias empresas compartilham a mesma instalação. Cada linha de dado pertence a uma organização,
e o isolamento é aplicado no banco por Row Level Security, além das verificações nas rotas.
A administração da instalação (superadministrador) é separada da administração de cada empresa.

```
navegador ──► app (Next.js) ──► Supabase (Postgres, Auth, Storage, Realtime)
                 ▲    ▲                      ▲
   scheduler ────┘    └──── waha (WhatsApp)  │
                                             │
                      worker (filas, IA) ────┘
                      redis + srh (limites e cache)
```

## Integrações

- WhatsApp por WAHA; canal oficial da Meta e outros canais, quando configurados.
- Provedores de IA (Anthropic, OpenAI, Google, OpenRouter), com chave por empresa.
- Lojas (Nuvemshop, Loja Integrada, Yampi), agendas (Google, Outlook), anúncios (Meta, Google),
  cobrança, bancos de dados externos, webhooks, API e MCP.
- Módulos opcionais por segmento (hotelaria, clínicas e outros), instalados sob demanda.

Cada integração depende das próprias credenciais e fica inativa sem elas.

## Privacidade

Os dados ficam na sua instalação. O canal de avisos da base open-source vem desligado
(`RECADOS_GERAL=desligado`); se ligado, ele consulta um arquivo público.
O pedido não leva nome, conversa, cliente nem a versão do seu sistema.

## Stack

TypeScript (estrito) · Next.js 16 e React 19 · Tailwind CSS · Supabase self-hosted (PostgreSQL 15,
com pgvector) · Node.js 22 e pnpm 9 · Redis · WAHA · Docker Compose · EasyPanel.

## Desenvolvimento

```
app/         telas e rotas de API
components/  componentes de interface
lib/         domínio e integrações
workers/     processo de filas e IA
supabase/    baseline do schema e migrations
deploy/      instalação no EasyPanel
tests/       unidade, invariantes de banco e ponta a ponta
```

```bash
pnpm install
```

```bash
pnpm dev
```

```bash
pnpm typecheck
```

```bash
pnpm test:unit
```

## Implantação

Guia completo em [`deploy/easypanel/README.md`](deploy/easypanel/README.md): instalação do banco
com um comando, superadministrador, variáveis e as duas formas de deploy (build no EasyPanel ou
imagens do GitHub Container Registry). Variáveis em
[`deploy/easypanel/VARIAVEIS.md`](deploy/easypanel/VARIAVEIS.md) e proposta de modularização em
[`deploy/easypanel/MODULOS.md`](deploy/easypanel/MODULOS.md).

## Licença e origem

O Qarvon CRM é construído sobre uma base de código aberto, o projeto DeskcommCRM (versão 1.177.0),
distribuído sob a licença MIT, Copyright (c) 2026 Rafael Melgaço, e mantido com a contribuição de
seus autores. O aviso de copyright e a licença estão preservados em [`LICENSE`](LICENSE).
As dependências seguem as respectivas licenças.
