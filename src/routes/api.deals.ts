import { createFileRoute } from "@tanstack/react-router";
import { relay } from "~/server/gateway";

// Relais serveur (limites par adresse IP, anti-robot) : voir src/server/gateway.ts et convex/gateway.ts.
export const Route = createFileRoute("/api/deals")({
  server: { handlers: { POST: ({ request }) => relay(request, "createDeal") } },
});
