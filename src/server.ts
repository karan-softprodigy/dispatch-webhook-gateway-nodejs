import { buildApp } from "./app.js";
import { config } from "./config/env.js";
import { db, runMigrations } from "./db/index.js";
import { seedDemoSubscription } from "./db/seed.js";
import { deliveryQueue } from "./delivery-engine/queue.js";

async function listenWithFallback(
  app: Awaited<ReturnType<typeof buildApp>>,
  requestedPort: number,
): Promise<number> {
  const candidatePorts =
    requestedPort > 0
      ? [requestedPort, requestedPort + 1, requestedPort + 2, requestedPort + 3]
      : [0];

  for (const port of candidatePorts) {
    try {
      await app.listen({ port, host: "0.0.0.0" });
      return port;
    } catch (error) {
      const isAddressInUse =
        error instanceof Error &&
        "code" in error &&
        (error as NodeJS.ErrnoException).code === "EADDRINUSE";
      if (
        !isAddressInUse ||
        port === candidatePorts[candidatePorts.length - 1]
      ) {
        throw error;
      }
    }
  }

  throw new Error("Unable to find a free port for the server.");
}

async function main() {
  runMigrations();
  seedDemoSubscription();

  const app = await buildApp();
  deliveryQueue.start();

  const actualPort = await listenWithFallback(app, config.port);
  if (actualPort !== config.port) {
    app.log.warn(
      `Port ${config.port} was busy, so the server started on ${actualPort}.`,
    );
  }
  app.log.info(`Dispatch is running: http://localhost:${actualPort}`);
  app.log.info(`Dashboard:            http://localhost:${actualPort}/`);

  async function shutdown(signal: string) {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    deliveryQueue.stop();
    await app.close();
    db.close();
    process.exit(0);
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("Failed to start Dispatch:", error);
  process.exit(1);
});
