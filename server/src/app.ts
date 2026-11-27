import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UPLOADS_DIR } from './middleware/uploads.js';
import authRoutes from './routes/auth.js';
import platformRoutes from './routes/platform.js';
import settingsRoutes from './routes/settings.js';
import dashboardRoutes from './routes/dashboard.js';
import plansRoutes from './routes/plans.js';
import membersRoutes from './routes/members.js';
import checkinRoutes from './routes/checkin.js';
import posRoutes from './routes/pos.js';
import cashRoutes from './routes/cash.js';
import trainingRoutes from './routes/training.js';
import classesRoutes from './routes/classes.js';
import assessmentsRoutes from './routes/assessments.js';
import marketingRoutes from './routes/marketing.js';
import staffRoutes from './routes/staff.js';
import reportsRoutes from './routes/reports.js';
import portalRoutes from './routes/portal.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '8mb' }));
  app.use(express.urlencoded({ extended: true, limit: '8mb' }));

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'IronCore GymOS API', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/platform', platformRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/plans', plansRoutes);
  app.use('/api/members', membersRoutes);
  app.use('/api/checkin', checkinRoutes);
  app.use('/api/pos', posRoutes);
  app.use('/api/cash', cashRoutes);
  app.use('/api/training', trainingRoutes);
  app.use('/api/classes', classesRoutes);
  app.use('/api/assessments', assessmentsRoutes);
  app.use('/api/marketing', marketingRoutes);
  app.use('/api/staff', staffRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/public', portalRoutes);

  // Serve built React frontend in production mode
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[API ERROR]', err);
    res.status(500).json({ error: err.message || 'Error interno del servidor.' });
  });

  return app;
}
