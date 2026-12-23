import { Router } from 'express';
import { optionalAuth } from '../middleware/auth.js';
import { addRealtimeClient, getRealtimeClientCount } from '../lib/realtime.js';

const router = Router();

router.get('/stream', optionalAuth, (req, res) => {
  addRealtimeClient(req, res);
});

router.get('/status', (_req, res) => {
  res.json({ clients: getRealtimeClientCount() });
});

export default router;
