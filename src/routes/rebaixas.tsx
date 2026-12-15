import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getClientSession } from "@/lib/auth-constants";
import { RebaixasHistoryWorkspace } from "@/components/painel-validade/RebaixasHistoryWorkspace";

export const Route = createFileRoute("/rebaixas")({
  head: () => ({
    meta: [
      { title: "Histórico de Rebaixas (Comercial) - Cescom" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: RebaixasRoutePage,
});

function RebaixasRoutePage() {
  const navigate = useNavigate();
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    if (!getClientSession()) {
      navigate({
        to: "/acesso",
        search: { redirect: "/rebaixas" } as never,
      });
      return;
    }
    setAuthed(true);
  }, [navigate]);

  if (!authed) return null;

  return (
    <RebaixasHistoryWorkspace
      onNavigate={(to) => navigate({ to: to as never })}
    />
  );
}
