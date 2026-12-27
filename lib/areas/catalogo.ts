/**
 * ÁREAS DO PRODUTO que o superadministrador liga e desliga por empresa (Qarvon).
 *
 * Irmã de `lib/instalacao/modulos.ts`, que governa só os módulos OPCIONAIS.
 * Aqui estão as áreas do núcleo. Guardadas em `organization_modules` como
 * `area_<id>` / `desligado`; linha ausente = ligada. Desligar nunca apaga dado.
 *
 * Puro: sem I/O, importável no navegador, no servidor e no worker.
 */
export interface Area {
  readonly id: string;
  readonly nome: string;
  /** Prefixos de tela. */
  readonly paginas: readonly string[];
  /** Prefixos de API. */
  readonly apis: readonly string[];
  /** A API só recusa ESCRITA: outras áreas leem estes dados. */
  readonly soEscrita?: true;
  /** Ferramentas MCP (IA e integrações) que somem com a área. */
  readonly ferramentas?: RegExp;
  /** Consumidores do event_log que param com a área. */
  readonly consumidores?: RegExp;
  /** Jobs da fila do agente que param com a área. */
  readonly jobs?: readonly string[];
}

export const AREAS = [
  {
    id: "atendimento",
    nome: "Atendimento",
    paginas: ["/app/inbox", "/app/radar", "/app/operacao", "/app/templates", "/app/painel"],
    apis: [
      "/api/v1/conversations",
      "/api/v1/messages",
      "/api/v1/message-templates",
      "/api/v1/message-template-groups",
      "/api/v1/mensagens-agendadas",
      "/api/v1/operacao",
      "/api/v1/attendants",
    ],
    ferramentas: /conversation|send_whatsapp|send_material|human_handoff|message_template|queue_status/,
  },
  {
    id: "whatsapp",
    nome: "WhatsApp",
    paginas: ["/app/connections"],
    apis: ["/api/v1/channel-sessions", "/api/v1/channels", "/api/v1/phone-numbers"],
    ferramentas: /whatsapp|channel_status|ignored_device/,
  },
  {
    id: "contatos",
    nome: "Contatos",
    paginas: ["/app/contacts", "/app/companies", "/app/people", "/app/imports"],
    apis: ["/api/v1/contacts", "/api/v1/companies", "/api/v1/company-people", "/api/v1/imports"],
    soEscrita: true,
    ferramentas: /create_contact|update_contact|propose_contact/,
  },
  {
    id: "pipeline",
    nome: "Pipeline",
    paginas: ["/app/kanban", "/app/pipelines", "/app/leads", "/app/crm", "/app/settings/tenant/pipelines"],
    apis: ["/api/v1/pipelines", "/api/v1/leads", "/api/v1/demandas"],
    ferramentas: /_lead|pipeline|_stage|demand|funnel/,
    consumidores: /^leads\./,
  },
  {
    id: "vendas",
    nome: "Vendas",
    paginas: ["/app/vendas", "/app/products", "/app/servicos"],
    apis: ["/api/v1/vendas", "/api/v1/products", "/api/v1/servicos"],
    ferramentas: /search_products|contact_orders/,
  },
  {
    id: "financeiro",
    nome: "Financeiro",
    paginas: ["/app/faturamento", "/app/comandas", "/app/honorarios", "/app/settings/tenant/financeiro"],
    apis: ["/api/v1/financeiro", "/api/v1/honorarios"],
    ferramentas: /honorarios|receita/,
    consumidores: /^financeiro\./,
  },
  {
    id: "automacoes",
    nome: "Automações",
    paginas: ["/app/settings/automacoes", "/app/webhooks"],
    apis: ["/api/v1/automation-rules", "/api/v1/webhook-sources"],
    ferramentas: /automation|webhook_source/,
    consumidores: /^automation/,
  },
  {
    id: "followups",
    nome: "Follow-ups",
    paginas: ["/app/ai/followups", "/app/cadencias", "/app/settings/cadencias", "/app/settings/followup-por-etapa"],
    apis: ["/api/v1/ai/followups", "/api/v1/cadencias"],
    ferramentas: /followup|reactivation/,
    consumidores: /^followup/,
    jobs: ["followup_turn"],
  },
  {
    id: "ia",
    nome: "Inteligência artificial",
    paginas: ["/app/ai"],
    apis: ["/api/v1/ai", "/api/v1/assistente-gerencial"],
    ferramentas: /ai_agent|knowledge|org_memory|improvement|pause_ai|resume_ai/,
    consumidores: /^(ai|rag)[-.]/,
    jobs: ["inbound_turn", "case_reply_turn", "operator_turn", "history_analysis", "followup_turn"],
  },
  {
    id: "agenda",
    nome: "Agenda",
    paginas: ["/app/agenda", "/app/settings/tenant/agenda"],
    apis: ["/api/v1/agenda"],
    ferramentas: /appointment|free_slots|event_types|feegow/,
    consumidores: /^agenda/,
  },
  {
    id: "propostas",
    nome: "Propostas",
    paginas: ["/app/proposals", "/app/settings/tenant/proposals"],
    apis: ["/api/v1/proposals", "/api/v1/settings/proposals"],
    ferramentas: /proposta|proposal/,
    consumidores: /^propostas/,
  },
  {
    id: "meta_ads",
    nome: "Meta Ads",
    paginas: ["/app/ads/meta", "/app/settings/meta-ads", "/app/settings/conversoes"],
    apis: ["/api/v1/ads/meta", "/api/v1/conversions", "/api/v1/plataformas-de-anuncio"],
    consumidores: /^conversoes\./,
  },
  { id: "google_ads", nome: "Google Ads", paginas: ["/app/ads/google"], apis: ["/api/v1/ads/google"] },
  {
    id: "campanhas",
    nome: "Campanhas e prospecção",
    paginas: ["/app/campaigns", "/app/prospecting", "/app/cold-call"],
    apis: [
      "/api/v1/campaigns",
      "/api/v1/campaign-templates",
      "/api/v1/campaign-suppressions",
      "/api/v1/prospecting",
      "/api/v1/cold-call",
    ],
    ferramentas: /prospecting/,
    consumidores: /^campanha/,
  },
  { id: "ligacoes", nome: "Ligações", paginas: ["/app/calls"], apis: ["/api/v1/calls", "/api/v1/voice", "/api/v1/voip"] },
  {
    id: "nuvemshop",
    nome: "Nuvemshop",
    paginas: ["/app/integrations/nuvemshop"],
    apis: ["/api/v1/integrations/nuvemshop"],
    consumidores: /nuvemshop/,
  },
  {
    id: "integracoes",
    nome: "Integrações especializadas",
    paginas: ["/app/integrations", "/app/integracao-dados", "/app/extensions", "/app/settings/servidor-mcp-externo"],
    apis: ["/api/v1/integrations", "/api/v1/external-db", "/api/v1/extensions"],
    ferramentas: /external_data|amigo/,
    consumidores: /nuvemshop|yampi|loja-integrada/,
  },
  { id: "tarefas", nome: "Tarefas", paginas: ["/app/tasks"], apis: ["/api/v1/tasks"], ferramentas: /_task/ },
  {
    id: "relatorios",
    nome: "Relatórios e métricas",
    paginas: ["/app/metrics", "/app/analise", "/app/activities"],
    apis: ["/api/v1/metrics", "/api/v1/reports"],
  },
] as const satisfies readonly Area[];

export type AreaId = (typeof AREAS)[number]["id"];
export const IDS_DE_AREA = AREAS.map((a) => a.id) as [AreaId, ...AreaId[]];
export const chaveDaArea = (id: AreaId) => `area_${id}`;

const sob = (caminho: string, prefixo: string) => caminho === prefixo || caminho.startsWith(`${prefixo}/`);
const todas: readonly (Area & { id: AreaId })[] = AREAS;

/** O caminho pertence a alguma área desligada? `metodo` importa só nas `soEscrita`. */
export function caminhoBloqueado(caminho: string, bloqueadas: ReadonlySet<AreaId>, metodo = "GET"): boolean {
  if (!bloqueadas.size) return false;
  const api = caminho.startsWith("/api/");
  const leitura = metodo === "GET" || metodo === "HEAD";
  return todas.some(
    (a) =>
      bloqueadas.has(a.id) &&
      (api ? a.apis : a.paginas).some((p) => sob(caminho, p)) &&
      !(api && a.soEscrita && leitura),
  );
}

export const ferramentaBloqueada = (nome: string, bloqueadas: ReadonlySet<AreaId>) =>
  todas.some((a) => bloqueadas.has(a.id) && !!a.ferramentas?.test(nome));

export const consumidorBloqueado = (chave: string, bloqueadas: ReadonlySet<AreaId>) =>
  todas.some((a) => bloqueadas.has(a.id) && !!a.consumidores?.test(chave));

export const jobBloqueado = (kind: string, bloqueadas: ReadonlySet<AreaId>) =>
  todas.some((a) => bloqueadas.has(a.id) && !!a.jobs?.includes(kind));

/** As áreas desligadas a partir das linhas de `organization_modules` de uma empresa. */
export function areasDasLinhas(linhas: unknown): AreaId[] {
  if (!Array.isArray(linhas)) return [];
  const desligadas = new Set(
    (linhas as Array<{ modulo?: string; estado?: string }>).filter((l) => l?.estado === "desligado").map((l) => l.modulo),
  );
  return IDS_DE_AREA.filter((id) => desligadas.has(chaveDaArea(id)));
}
