"use client";

/** Editar uma venda registrada (`PATCH /api/v1/vendas/[id]`). Cancelada não abre aqui. */
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/hooks/i18n/useT";
import { useEditarVenda } from "@/hooks/vendas/useVendasRegistradas";
import { parseReaisToCents } from "@/lib/money";
import type { VendaRegistrada } from "@/lib/vendas/registradas";

export function EditarVendaDialog({
  venda,
  onClose,
  aoSalvar,
}: {
  venda: VendaRegistrada;
  onClose: () => void;
  aoSalvar?: () => void;
}) {
  const t = useT();
  const editar = useEditarVenda();
  const inicial = (venda.valor_cents / 100).toFixed(2).replace(".", ",");
  const [valor, setValor] = useState(inicial);
  const [data, setData] = useState(venda.data);
  const [produto, setProduto] = useState(venda.produto ?? "");
  const [origem, setOrigem] = useState(venda.origem ?? "");
  const [observacao, setObservacao] = useState(venda.observacao ?? "");
  const [recorrencia, setRecorrencia] = useState<string>(venda.recorrencia ?? "");
  const [status, setStatus] = useState<string>(venda.status ?? "confirmada");

  const cents = valor === inicial ? venda.valor_cents : parseReaisToCents(valor, venda.currency);
  const valido = cents !== null && cents > 0 && data !== "";

  async function salvar() {
    if (!valido || editar.isPending) return;
    try {
      await editar.mutateAsync({
        id: venda.id,
        campos: {
          valor_cents: cents,
          data,
          status: status as "pendente" | "confirmada",
          recorrencia: (recorrencia || null) as VendaRegistrada["recorrencia"],
          // Texto vazio não vai: a API não apaga o campo, só troca.
          ...(produto.trim() ? { produto: produto.trim() } : {}),
          ...(origem.trim() ? { origem: origem.trim() } : {}),
          ...(observacao.trim() ? { observacao: observacao.trim() } : {}),
        },
      });
      toast.success(t("Venda atualizada."));
      aoSalvar?.();
      onClose();
    } catch {
      // o hook já mostrou o erro
    }
  }

  const campo = (id: string, rotulo: string, value: string, onChange: (v: string) => void, type = "text") => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
  const seletor = "h-9 rounded-md border border-border bg-transparent px-2 text-sm";

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent data-testid="editar-venda">
        <DialogHeader>
          <DialogTitle>{t("Editar venda")}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {campo("editar-valor", t("Valor"), valor, setValor)}
          {campo("editar-data", t("Data da venda"), data, setData, "date")}
          {campo("editar-produto", t("Produto ou serviço (opcional)"), produto, setProduto)}
          {campo("editar-origem", t("Origem"), origem, setOrigem)}
          {campo("editar-observacao", t("Observação (opcional)"), observacao, setObservacao)}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="editar-status">{t("Situação")}</Label>
            <select id="editar-status" className={seletor} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="confirmada">{t("Confirmada")}</option>
              <option value="pendente">{t("Pendente")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="editar-recorrencia">{t("Recorrência")}</Label>
            <select id="editar-recorrencia" className={seletor} value={recorrencia} onChange={(e) => setRecorrencia(e.target.value)}>
              <option value="">{t("Venda única")}</option>
              <option value="mensal">{t("Mensal")}</option>
              <option value="trimestral">{t("Trimestral")}</option>
              <option value="semestral">{t("Semestral")}</option>
              <option value="anual">{t("Anual")}</option>
            </select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("Cancelar")}
          </Button>
          <Button onClick={salvar} disabled={!valido || editar.isPending} data-testid="salvar-edicao">
            {t("Salvar")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
