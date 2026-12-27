"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/hooks/i18n/useT";

interface Dados {
  areas: Array<{ id: string; nome: string; ligada: boolean }>;
  limite_whatsapp: number;
  ativacao: {
    administrador_aceitou: boolean;
    configuracao_inicial: boolean;
    pessoas_na_equipe: number;
    whatsapp_conectado: boolean;
  };
}

export function ModulosDaEmpresa({ id }: { id: string }) {
  const t = useT();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const res = await fetch(`/api/v1/admin/tenants/${id}/areas`, { cache: "no-store" });
    const corpo = await res.json().catch(() => null);
    if (!res.ok) return setErro(corpo?.error?.message ?? "Erro");
    setDados(corpo.data as Dados);
  }, [id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(url: string, corpo: unknown) {
    setOcupado(true);
    setErro(null);
    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const resposta = await res.json().catch(() => null);
      if (!res.ok) setErro(resposta?.error?.message ?? "Erro");
      await carregar();
    } finally {
      setOcupado(false);
    }
  }

  if (!dados) return <p className="p-4 text-sm text-muted-foreground">{erro ?? t("Carregando…")}</p>;
  const passos = [
    [t("Administrador aceitou o convite"), dados.ativacao.administrador_aceitou],
    [t("Configuração inicial concluída"), dados.ativacao.configuracao_inicial],
    [t("WhatsApp conectado"), dados.ativacao.whatsapp_conectado],
  ] as const;

  return (
    <div className="space-y-8 py-4">
      {erro && <p className="text-sm text-destructive">{erro}</p>}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">{t("Ativação")}</h2>
        <ul className="text-sm">
          {passos.map(([rotulo, feito]) => (
            <li key={rotulo}>
              {feito ? "✓" : "○"} {rotulo}
            </li>
          ))}
          <li>
            {t("Pessoas na equipe")}: {dados.ativacao.pessoas_na_equipe}
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">{t("Limite de números de WhatsApp")}</h2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const limit = Number(new FormData(e.currentTarget).get("limite"));
            void salvar("/api/v1/admin/whatsapp", { action: "set_limit", organization_id: id, limit });
          }}
        >
          <Input name="limite" type="number" min={0} max={100} defaultValue={dados.limite_whatsapp} className="w-24" />
          <Button type="submit" disabled={ocupado}>
            {t("Salvar")}
          </Button>
        </form>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">{t("Módulos")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("Desativar esconde telas, bloqueia a API e para as tarefas automáticas. Os dados ficam guardados.")}
        </p>
        <ul className="divide-y rounded-md border">
          {dados.areas.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-4 px-3 py-2 text-sm">
              <label htmlFor={`area-${a.id}`}>{t(a.nome)}</label>
              <input
                id={`area-${a.id}`}
                type="checkbox"
                checked={a.ligada}
                disabled={ocupado}
                onChange={(e) =>
                  void salvar(`/api/v1/admin/tenants/${id}/areas`, { area: a.id, ligada: e.target.checked })
                }
              />
            </li>
          ))}
        </ul>
        <Link className="text-sm underline" href={`/admin/sistema?empresa=${id}#modulos-por-empresa`}>
          {t("Módulos opcionais desta empresa")}
        </Link>
      </section>
    </div>
  );
}
