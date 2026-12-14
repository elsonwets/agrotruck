import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    // Environnement proche du runtime Convex (convex-test) ; suffisant aussi pour les règles partagées.
    environment: "edge-runtime",
    server: { deps: { inline: ["convex-test"] } },
    include: ["src/**/*.test.ts", "convex/**/*.test.ts"],
    // Hachage des PIN volontairement coûteux (310 000 itérations) : les tests de connexion répétée prennent du temps.
    testTimeout: 30_000,
  },
});
