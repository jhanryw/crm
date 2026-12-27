"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { apiClient } from "@/lib/api/client";
import { randomId } from "@/lib/random-id";
import type { VendaRegistrada } from "@/lib/vendas/registradas";

/** As vendas registradas de um negócio, da mais recente para a mais antiga. */
export function useVendasDoNegocio(leadId: string | null, contactId?: string) {
  const filtro = leadId ? `lead_id=${leadId}` : contactId ? `contact_id=${contactId}` : null;
  return useQuery({
    queryKey: leadId ? ["vendas", "negocio", leadId] : ["vendas", "contato", contactId],
    enabled: Boolean(filtro),
    staleTime: 15_000,
    queryFn: async () => {
      const resposta = await apiClient.get<{ data: VendaRegistrada[] }>(`/api/v1/vendas?${filtro}`);
      // Resposta fora do contrato vira lista vazia, nunca um throw no meio do
      // dossiê ou do painel do Inbox.
      return Array.isArray(resposta?.data) ? resposta.data : [];
    },
  });
}

export interface NovaVenda {
  lead_id?: string;
  contact_id?: string;
  valor_cents: number;
  data: string;
  tags: string[];
  observacao?: string;
  status?: "pendente" | "confirmada";
  produto?: string;
  recorrencia?: "mensal" | "trimestral" | "semestral" | "anual";
}

/**
 * Registrar ou apagar uma venda mexe em vários lugares da tela: a lista do
 * negócio, o painel de vendas (cartões, gráfico, lista), o relatório de
 * negócios ganhos e o VALOR do negócio — que o banco recalcula pela soma das
 * vendas (migration 9450) e o quadro e a página do negócio mostram.
 */
function invalidarVendas(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ["vendas"] });
  void qc.invalidateQueries({ queryKey: ["reports", "painel-de-vendas"] });
  void qc.invalidateQueries({ queryKey: ["reports", "comercial"] });
  void qc.invalidateQueries({ queryKey: ["board"] });
  void qc.invalidateQueries({ queryKey: ["lead"] });
}

/** Por quanto tempo uma tentativa sem resposta guarda a chave dela. */
const REAPROVEITA_CHAVE_MS = 10 * 60 * 1000;

/**
 * As vendas enviadas que ainda não confirmaram. Fica no MÓDULO, e não num ref:
 * quem fecha a janela depois do erro e a reabre com os mesmos dados tem de
 * reenviar a mesma chave — é o servidor que então devolve a venda já gravada.
 * Confirmou, a entrada sai: a mesma compra feita de novo é uma venda nova.
 */
const semConfirmacao = new Map<string, { chave: string; em: number }>();

export function useRegistrarVenda() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (venda: NovaVenda) => {
      const identidade = JSON.stringify(venda);
      const anterior = semConfirmacao.get(identidade);
      const chave =
        anterior && Date.now() - anterior.em < REAPROVEITA_CHAVE_MS ? anterior.chave : randomId();
      semConfirmacao.set(identidade, { chave, em: Date.now() });
      const resposta = await apiClient.post<{ data: VendaRegistrada }>("/api/v1/vendas", venda, {
        idempotencyKey: chave,
      });
      semConfirmacao.delete(identidade);
      return resposta.data;
    },
    onSuccess: () => invalidarVendas(qc),
    onError: (erro) => {
      showApiError(erro);
      // O erro não garante que nada foi gravado: a tela relê para a pessoa ver.
      invalidarVendas(qc);
    },
  });
}

export function useCancelarVenda() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo?: string }) =>
      apiClient.delete(`/api/v1/vendas/${id}${motivo?.trim() ? `?motivo=${encodeURIComponent(motivo.trim())}` : ""}`),
    onSuccess: () => invalidarVendas(qc),
    onError: showApiError,
  });
}

export function useConfirmarVenda() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiClient.patch(`/api/v1/vendas/${id}`, { status: "confirmada" }),
    onSuccess: () => invalidarVendas(qc),
    onError: showApiError,
  });
}

export function useEditarVenda() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, campos }: { id: string; campos: Partial<Omit<NovaVenda, "recorrencia">> & { recorrencia?: VendaRegistrada["recorrencia"]; origem?: string } }) =>
      apiClient.patch(`/api/v1/vendas/${id}`, campos),
    onSuccess: () => invalidarVendas(qc),
    onError: showApiError,
  });
}
