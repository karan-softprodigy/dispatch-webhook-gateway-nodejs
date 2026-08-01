import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import staticPlugin from "@fastify/static";
import { ZodError } from "zod";
import { config } from "./config/env.js";
import { AppError } from "./utils/errors.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { eventsRoutes } from "./modules/events/events.routes.js";
import { subscriptionsRoutes } from "./modules/subscriptions/subscriptions.routes.js";
import { deliveriesRoutes } from "./modules/deliveries/deliveries.routes.js";
import { mockReceiverRoutes } from "./modules/mock-receiver/mock-receiver.routes.js";
import { streamRoutes } from "./realtime/stream.routes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.logLevel,
      transport: config.isProduction
        ? undefined
        : { target: "pino-pretty", options: { colorize: true } },
    },
  });

  await app.register(helmet, {
    // The dashboard is a same-origin, inline-script-free static page served
    // by this same server — CSP stays on rather than being disabled
    // wholesale. It just needs to allow the EventSource connection back to
    // itself and the Google Fonts stylesheet the dashboard's CSS imports.
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        connectSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
      },
    },
  });
  await app.register(cors, { origin: config.corsOrigins });
  await app.register(rateLimit, { max: 300, timeWindow: "1 minute" });

  await app.register(staticPlugin, {
    root: path.join(__dirname, "../public"),
    prefix: "/",
  });

  await app.register(healthRoutes);
  await app.register(streamRoutes);
  await app.register(eventsRoutes, { prefix: "/api/events" });
  await app.register(subscriptionsRoutes, { prefix: "/api/subscriptions" });
  await app.register(deliveriesRoutes, { prefix: "/api/deliveries" });
  await app.register(mockReceiverRoutes);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      reply
        .code(422)
        .send({
          error: { message: "Validation failed.", details: error.flatten() },
        });
      return;
    }

    if (error instanceof AppError) {
      reply
        .code(error.statusCode)
        .send({ error: { message: error.message, details: error.details } });
      return;
    }

    request.log.error(error);
    const message =
      error instanceof Error ? error.message : "Something went wrong.";
    reply.code(500).send({
      error: {
        message: config.isProduction ? "Something went wrong." : message,
      },
    });
  });

  return app;
}
