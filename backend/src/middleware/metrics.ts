import { NextFunction, Request, Response } from 'express';
import client from 'prom-client';

/**
 * Prometheus metrics for the backend API.
 *
 * Exposed on GET /metrics (internal only — not routed by Nginx/Ingress).
 * Scraped inside Kubernetes by the ServiceMonitor in infrastructure/monitoring/.
 */
export const register = new client.Registry();

// Node.js process metrics: CPU, memory, heap, event loop lag, GC, ...
client.collectDefaultMetrics({ register });

export const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests handled by the backend',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [register],
});

export const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
  registers: [register],
});

// Endpoints that would only add noise to the request metrics
const IGNORED_PATHS = new Set(['/metrics', '/health', '/api/health']);

/**
 * Uses the matched Express route pattern (e.g. /api/products/:id) instead of the
 * raw URL, so product IDs etc. don't explode the number of time series.
 */
function routeLabel(req: Request): string {
  if (req.route?.path) {
    return `${req.baseUrl}${req.route.path}`;
  }
  return 'unmatched';
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (IGNORED_PATHS.has(req.path)) {
    return next();
  }

  const endTimer = httpRequestDuration.startTimer();

  res.on('finish', () => {
    const labels = {
      method: req.method,
      route: routeLabel(req),
      status_code: String(res.statusCode),
    };
    httpRequestsTotal.inc(labels);
    endTimer(labels);
  });

  next();
}

export async function metricsHandler(_req: Request, res: Response): Promise<void> {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
}
