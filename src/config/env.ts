// Node 20.12+/22+ can load a .env file natively — no `dotenv` package needed.
// This is wrapped in a try/catch because production deployments typically
// inject environment variables directly and won't have a .env file on disk.
try {
  process.loadEnvFile();
} catch {
  // No .env file present — fall through to process.env / defaults below.
}

function numberFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const config = {
  port: numberFromEnv('PORT', 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction: process.env.NODE_ENV === 'production',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  dbPath: process.env.DB_PATH ?? './data/dispatch.sqlite',
  corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:4000').split(',').map((o) => o.trim()),

  delivery: {
    concurrency: numberFromEnv('DELIVERY_CONCURRENCY', 5),
    retryBaseDelayMs: numberFromEnv('RETRY_BASE_DELAY_MS', 1000),
    retryMaxDelayMs: numberFromEnv('RETRY_MAX_DELAY_MS', 60_000),
    retryMaxAttempts: numberFromEnv('RETRY_MAX_ATTEMPTS', 6),
    circuitBreakerThreshold: numberFromEnv('CIRCUIT_BREAKER_THRESHOLD', 5),
    circuitBreakerCooldownMs: numberFromEnv('CIRCUIT_BREAKER_COOLDOWN_MS', 30_000)
  }
};
