"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useT } from "@/hooks/i18n/useT";
import { MODELOS_COMERCIAIS } from "@/lib/ai/agents/modelos-comerciais";
import { apiClient } from "@/lib/api/client";

type Chave = "agente_comercial" | "transferir_intencao_alta";

/** Modelos de partida e as duas opções do agente comercial (QCRM-05). */
export function AgenteComercial({
  agentId,
  config,
  onUsarModelo,
  disabled,
}: {
  agentId?: string;
  config?: Record<string, unknown>;
  onUsarModelo: (prompt: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const [marcadas, setMarcadas] = useState<Record<Chave, boolean>>({
    agente_comercial: config?.agente_comercial === true,
    transferir_intencao_alta: config?.transferir_intencao_alta === true,
  });

  async function gravar(chave: Chave, ligado: boolean) {
    setMarcadas((m) => ({ ...m, [chave]: ligado }));
    try {
      await apiClient.patch(`/api/v1/ai/agents/${agentId}`, { config: { [chave]: ligado } });
      toast.success(t("Pronto."));
    } catch {
      setMarcadas((m) => ({ ...m, [chave]: !ligado }));
      toast.error(t("Não foi possível salvar. Tente de novo."));
    }
  }

  const opcoes: { chave: Chave; texto: string }[] = [
    { chave: "agente_comercial", texto: t("Agente comercial: só afirma valor e condição com fonte, e avalia a intenção de compra") },
    { chave: "transferir_intencao_alta", texto: t("Passar para uma pessoa quando a intenção de compra for alta") },
  ];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">{t("Começar de um modelo (substitui o texto):")}</span>
        {MODELOS_COMERCIAIS.map((m) => (
          <Button key={m.id} type="button" size="sm" variant="outline" disabled={disabled} onClick={() => onUsarModelo(m.prompt)}>
            {t(m.rotulo)}
          </Button>
        ))}
      </div>
      {agentId ? (
        opcoes.map((o) => (
          <div key={o.chave} className="flex items-center gap-2">
            <Checkbox
              id={o.chave}
              checked={marcadas[o.chave]}
              disabled={disabled}
              onChange={(e) => void gravar(o.chave, e.target.checked)}
            />
            <Label htmlFor={o.chave} className="text-sm font-normal">{o.texto}</Label>
          </div>
        ))
      ) : (
        <p className="text-xs text-muted-foreground">
          {t("Depois de salvar, volte aqui para ligar o modo de agente comercial.")}
        </p>
      )}
    </div>
  );
}
