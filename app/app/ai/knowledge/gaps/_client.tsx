"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";

export interface Lacuna {
  id: string;
  question: string;
  occurrences: number;
}

export function LacunasClient({ iniciais }: { iniciais: Lacuna[] }) {
  const t = useT();
  const [lacunas, setLacunas] = useState(iniciais);
  const [respostas, setRespostas] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function resolver(id: string, acao: "responder" | "ignorar") {
    setOcupado(id);
    try {
      await apiClient.patch("/api/v1/ai/knowledge/gaps", { acao, id, resposta: respostas[id] });
      setLacunas((atuais) => atuais.filter((l) => l.id !== id));
      toast.success(t("Pronto."));
    } catch {
      toast.error(t("Não foi possível salvar. Tente de novo."));
    } finally {
      setOcupado(null);
    }
  }

  if (lacunas.length === 0) {
    return <p className="text-sm text-text-muted">{t("Nenhuma pergunta pendente.")}</p>;
  }
  return (
    <ul className="space-y-3">
      {lacunas.map((l) => (
        <li key={l.id}>
          <Card className="space-y-3 p-4">
            <p className="text-sm font-medium">{l.question}</p>
            <p className="text-xs text-text-muted">
              {t("Vezes perguntada")}: {l.occurrences}
            </p>
            <Textarea
              aria-label={t("Resposta aprovada")}
              placeholder={t("Resposta aprovada")}
              maxLength={4000}
              value={respostas[l.id] ?? ""}
              onChange={(e) => setRespostas((r) => ({ ...r, [l.id]: e.target.value }))}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={ocupado === l.id || (respostas[l.id] ?? "").trim().length < 2}
                onClick={() => void resolver(l.id, "responder")}
              >
                {t("Salvar na base")}
              </Button>
              <Button size="sm" variant="ghost" disabled={ocupado === l.id} onClick={() => void resolver(l.id, "ignorar")}>
                {t("Ignorar")}
              </Button>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}
