import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config/index.js';
import routes from './routes/index.js';
import { errorHandler } from './middleware/errorHandler.js';
import { prisma } from './config/prisma.js';
import { metricsHandler, metricsMiddleware } from './middleware/metrics.js';

const app: Application = express();

// Security and utility middleware
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, docker healthcheck)
      if (!origin) return callback(null, true);
      return callback(null, true);
    },
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined'));
}

// Prometheus request metrics (count + latency per route)
app.use(metricsMiddleware);

// Prometheus scrape endpoint (internal only: not routed by Nginx or the Ingress)
app.get('/metrics', metricsHandler);

// Health check endpoints for Docker & Kubernetes Probes
app.get('/health', async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({
      status: 'UP',
      timestamp: new Date().toISOString(),
      service: 'automated-ecommerce-backend',
      database: 'CONNECTED',
    });
  } catch (error: any) {
    return res.status(503).json({
      status: 'DOWN',
      timestamp: new Date().toISOString(),
      service: 'automated-ecommerce-backend',
      database: 'DISCONNECTED',
      error: error.message,
    });
  }
});

app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({
      status: 'UP',
      timestamp: new Date().toISOString(),
      service: 'automated-ecommerce-backend',
      database: 'CONNECTED',
    });
  } catch (error: any) {
    return res.status(503).json({
      status: 'DOWN',
      timestamp: new Date().toISOString(),
      service: 'automated-ecommerce-backend',
      database: 'DISCONNECTED',
      error: error.message,
    });
  }
});

// API Routes
app.use('/api', routes);

// 404 handler for unknown routes
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl}`,
  });
});

// Centralized Error Handling Middleware
app.use(errorHandler);

export default app;
