// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const patch = vi.fn().mockResolvedValue({ data: {} });
vi.mock("@/lib/api/client", () => ({ apiClient: { patch: (...a: unknown[]) => patch(...a) } }));

import type { VendaRegistrada } from "@/lib/vendas/registradas";
import { EditarVendaDialog } from "./EditarVendaDialog";

afterEach(cleanup);

const venda = {
  id: "v1", valor_cents: 10000, currency: "BRL", data: "2026-03-01", status: "pendente",
  produto: null, origem: null, observacao: null, recorrencia: null,
} as unknown as VendaRegistrada;

describe("editar venda", () => {
  it("salva pela rota existente só o que a tela tem", async () => {
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <EditarVendaDialog venda={venda} onClose={onClose} />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "150,00" } });
    fireEvent.change(screen.getByLabelText("Situação"), { target: { value: "confirmada" } });
    fireEvent.click(screen.getByTestId("salvar-edicao"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(patch).toHaveBeenCalledWith("/api/v1/vendas/v1", {
      valor_cents: 15000, data: "2026-03-01", status: "confirmada", recorrencia: null,
    });
  });
});
