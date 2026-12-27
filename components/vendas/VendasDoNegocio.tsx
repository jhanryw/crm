"use client";

/**
 * O bloco "Vendas" de um negócio — o MESMO no negócio aberto pelo
 * funil e no painel do Inbox.
 *
 * Uma porta só para "quanto vendeu": em cima, o botão "Registrar venda", que
 * abre valor, data, tags e observação; embaixo, todas as vendas já registradas,
 * com a data ao lado e o cancelamento (a venda fica no histórico). O Valor do negócio, que o
 * card mostra, é a soma delas, gravada pelo gatilho do banco.
 *
 * Antes havia também o campo Valor com "Salvar": ele gravava o valor do negócio
 * e NÃO entrava em Vendas — quem digitava 180 via o número ficar parado na
 * caixa e a venda não aparecer em lugar nenhum. Esse caminho saiu.
 *
 * Cancelar fica para quem registrou ou para gestor — a rota confere; a tela só
 * oferece a lixeira e mostra o motivo se a rota recusar.
 */
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { useCancelarVenda, useConfirmarVenda, useVendasDoNegocio } from "@/hooks/vendas/useVendasRegistradas";
import { formatCents } from "@/lib/money";
import { Plus, Trash } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";
import type { VendaRegistrada } from "@/lib/vendas/registradas";

import { EditarVendaDialog } from "./EditarVendaDialog";

import { RegistrarVendaDialog } from "./RegistrarVendaDialog";

interface Props {
  leadId?: string;
  /** Sem negócio: as vendas do contato (registrar direto da conversa). */
  contactId?: string;
  titulo?: string | null;
  moeda?: string;
  /** Sem permissão de escrita (leitor, funil arquivado): só a lista, sem botão nem lixeira. */
  somenteLeitura?: boolean;
  /** Depois de registrar ou apagar — para quem mostra o negócio fora do TanStack Query (o Inbox). */
  aoMudar?: () => void;
  /** Coluna estreita do Inbox: textos e botão menores. */
  compacto?: boolean;
}

export function VendasDoNegocio({
  leadId,
  contactId,
  titulo,
  moeda = "BRL",
  somenteLeitura = false,
  aoMudar,
  compacto = false,
}: Props) {
  const t = useT();
  const tagDeIdioma = useTagDeIdioma();
  const { data: vendas, isLoading, isError } = useVendasDoNegocio(leadId ?? null, contactId);
  const cancelar = useCancelarVenda();
  const confirmar = useConfirmarVenda();
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<VendaRegistrada | null>(null);

  const lista = Array.isArray(vendas) ? vendas : [];
  const dia = new Intl.DateTimeFormat(tagDeIdioma, { dateStyle: "short", timeZone: "UTC" });
  const confirmadas = lista.filter((v) => !v.status || v.status === "confirmada");
  const total = confirmadas.reduce((soma, v) => soma + (v.currency === moeda ? v.valor_cents : 0), 0);
  const texto = compacto ? "text-xs" : "text-sm";

  return (
    <div className="flex flex-col gap-2" data-testid="vendas-do-negocio">
      {!somenteLeitura && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={cn("w-full", compacto && "h-8 text-xs")}
          onClick={() => setAberto(true)}
          data-testid="abrir-registrar-venda"
        >
          <Plus className="mr-1 size-4" />
          {t("Registrar venda")}
        </Button>
      )}

      {isLoading ? (
        <p className={cn(texto, "text-text-muted")}>{t("Carregando…")}</p>
      ) : isError ? (
        <p className={cn(texto, "text-destructive")}>{t("Não foi possível carregar as vendas.")}</p>
      ) : lista.length === 0 ? (
        <p className={cn(texto, "text-text-muted")}>{t("Nenhuma venda registrada neste negócio.")}</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {lista.map((v) => (
              <li key={v.id} className={cn("flex items-start justify-between gap-2 p-2", texto)} data-testid="venda-registrada">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className={cn("font-medium tabular-nums", v.status === "cancelada" && "line-through text-text-muted")}>
                      {formatCents(v.valor_cents, v.currency)}
                    </span>
                    {v.status === "pendente" && <span className="text-xs text-text-muted">{t("Pendente")}</span>}
                    {v.status === "cancelada" && <span className="text-xs text-destructive">{t("Cancelada")}</span>}
                    {v.produto && <span className="text-xs">{v.produto}</span>}
                    <span className="text-xs text-text-muted">{dia.format(new Date(`${v.data}T00:00:00Z`))}</span>
                  </div>
                  {v.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {v.tags.map((tag) => (
                        <span key={tag} className="rounded-full bg-surface-elevated px-2 py-0.5 text-xs">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {v.observacao && <p className="mt-1 text-xs text-text-muted">{v.observacao}</p>}
                </div>
                {!somenteLeitura && v.status !== "cancelada" && (
                  <div className="flex shrink-0 items-center gap-1">
                    {v.status === "pendente" && (
                      <button
                        type="button"
                        disabled={confirmar.isPending}
                        onClick={() => confirmar.mutate(v.id, { onSuccess: () => aoMudar?.() })}
                        className="rounded-md px-1 text-xs underline"
                      >
                        {t("Confirmar")}
                      </button>
                    )}
                    <button type="button" onClick={() => setEditando(v)} className="rounded-md px-1 text-xs underline">
                      {t("Editar")}
                    </button>
                    <button
                      type="button"
                      title={t("Cancelar venda")}
                      aria-label={t("Cancelar venda")}
                      disabled={cancelar.isPending}
                      onClick={() => {
                        const motivo = window.prompt(t("Cancelar esta venda? O histórico fica. Motivo (opcional):"), "");
                        if (motivo !== null) cancelar.mutate({ id: v.id, motivo }, { onSuccess: () => aoMudar?.() });
                      }}
                      className="rounded-md p-1 text-text-muted hover:bg-surface-elevated hover:text-destructive"
                    >
                      <Trash className="size-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-muted" data-testid="total-das-vendas">
            {confirmadas.length} {t("venda(s)")} · {t("total")} {formatCents(total, moeda)}
          </p>
        </>
      )}

      {editando && <EditarVendaDialog venda={editando} onClose={() => setEditando(null)} aoSalvar={aoMudar} />}

      {aberto && (
        <RegistrarVendaDialog
          open
          onOpenChange={setAberto}
          leadId={leadId}
          contactId={contactId}
          titulo={titulo}
          moeda={moeda}
          aoRegistrar={aoMudar}
        />
      )}
    </div>
  );
}
