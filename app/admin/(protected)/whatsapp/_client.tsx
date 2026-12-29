"use client";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/hooks/i18n/useT";

interface Sessao {
  id: string;
  display_name: string | null;
  phone_number: string | null;
  status: string | null;
  status_reason: string | null;
  paused: boolean;
  blocked_at: string | null;
  last_status_change_at: string | null;
  last_health_check_at: string | null;
  last_activity_at: string | null;
  errors_24h: number | null;
}

interface Empresa {
  id: string;
  name: string;
  status: string;
  limit: number;
  plan_limit: number | null;
  sessions: Sessao[];
}

const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "—");

export function WhatsappAdminClient() {
  const t = useT();
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [soComConexao, setSoComConexao] = useState(false);
  const [salvo, setSalvo] = useState<{ id: string; ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const res = await fetch("/api/v1/admin/whatsapp", { cache: "no-store" });
    const corpo = await res.json().catch(() => null);
    if (!res.ok) return setErro(corpo?.error?.message ?? t("Erro"));
    setErro(null);
    setEmpresas(corpo.data as Empresa[]);
  }, [t]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function enviar(pedido: Record<string, unknown>) {
    setOcupado(true);
    try {
      const res = await fetch("/api/v1/admin/whatsapp", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pedido),
      });
      const corpo = await res.json().catch(() => null);
      await carregar();
      if (!res.ok) setErro(corpo?.error?.message ?? t("Erro"));
      // Resposta ao lado do botão: o aviso do topo fica fora da tela numa lista longa.
      if (pedido.action === "set_limit") {
        setSalvo({
          id: String(pedido.organization_id),
          ok: res.ok,
          texto: res.ok ? t("Limite salvo") : (corpo?.error?.message ?? t("Erro")),
        });
      }
    } finally {
      setOcupado(false);
    }
  }

  const estados: Record<string, string> = {
    WORKING: t("Conectado"),
    SCAN_QR_CODE: t("Aguardando QR Code"),
    STARTING: t("Iniciando"),
    STOPPED: t("Desconectado"),
    FAILED: t("Com falha"),
  };

  const visiveis = (empresas ?? []).filter((e) => !soComConexao || e.sessions.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("Conexões WhatsApp")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("Números conectados por QR Code em cada empresa. A integração não é oficial: o WhatsApp pode restringir ou banir um número.")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={soComConexao} onChange={(e) => setSoComConexao(e.target.checked)} />
            {t("Só empresas com conexão")}
          </label>
          <Button variant="outline" size="sm" onClick={() => void carregar()} disabled={ocupado}>
            {t("Atualizar")}
          </Button>
        </div>
      </div>

      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {!empresas && !erro && <p className="text-sm text-muted-foreground">{t("Carregando…")}</p>}
      {empresas && visiveis.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("Nenhuma empresa para mostrar.")}</p>
      )}

      {visiveis.map((empresa) => (
        <section key={empresa.id} className="rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">
              {empresa.name}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                {empresa.sessions.length}/{empresa.limit}
                {empresa.status !== "active" ? ` · ${t("Empresa suspensa")}` : ""}
              </span>
            </h2>
            <form
              key={empresa.limit}
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const limit = Number(new FormData(e.currentTarget).get("limite"));
                void enviar({ action: "set_limit", organization_id: empresa.id, limit });
              }}
            >
              <label className="text-sm" htmlFor={`limite-${empresa.id}`}>{t("Limite de números")}</label>
              <Input id={`limite-${empresa.id}`} name="limite" type="number" min={0} max={100} defaultValue={empresa.limit} className="w-20" />
              <Button type="submit" size="sm" variant="outline" disabled={ocupado}>{t("Salvar")}</Button>
            </form>
          </div>

          {salvo?.id === empresa.id && (
            <p role="status" className={`mt-2 text-sm ${salvo.ok ? "text-muted-foreground" : "text-destructive"}`}>
              {salvo.texto}
            </p>
          )}
          {empresa.plan_limit !== null && empresa.plan_limit < empresa.limit && (
            <p className="mt-2 text-sm text-destructive">
              {t("O plano de cobrança desta empresa permite menos números que este limite. Vale o menor: {n}.").replace(
                "{n}",
                String(empresa.plan_limit),
              )}
            </p>
          )}

          {empresa.sessions.map((s) => (
            <div key={s.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm">
              <div>
                <p className="font-medium">
                  {s.display_name || t("Sem nome")} {s.phone_number ? `· ${s.phone_number}` : ""}
                </p>
                <p className="text-muted-foreground">
                  {estados[s.status ?? ""] ?? t("Desconhecido")}
                  {s.blocked_at ? ` · ${t("Bloqueada pela plataforma")}` : s.paused ? ` · ${t("Pausada pela empresa")}` : ""}
                  {s.status_reason ? ` · ${s.status_reason}` : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("Última mensagem")}: {quando(s.last_activity_at)} · {t("Estado mudou em")}: {quando(s.last_status_change_at)} ·{" "}
                  {t("Verificado em")}: {quando(s.last_health_check_at)} · {t("Erros em 24 h")}: {s.errors_24h ?? "—"}
                </p>
              </div>
              <div className="flex gap-2">
                {s.blocked_at ? (
                  <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void enviar({ action: "release", channel_session_id: s.id })}>
                    {t("Liberar")}
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void enviar({ action: "pause", channel_session_id: s.id })}>
                    {t("Pausar envios")}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={ocupado}
                  onClick={() => {
                    if (window.confirm(t("Desconectar e bloquear esta conexão?"))) {
                      void enviar({ action: "deactivate", channel_session_id: s.id });
                    }
                  }}
                >
                  {t("Desativar")}
                </Button>
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
