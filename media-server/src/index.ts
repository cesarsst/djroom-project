import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { MediasoupService } from './services/MediasoupService';
import { RedisService } from './services/RedisService';
import { StreamHandler } from './handlers/StreamHandler';

const PORT = parseInt(process.env.PORT || '4000', 10);
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

// Services
let mediasoupService: MediasoupService;
let redisService: RedisService;
let streamHandler: StreamHandler;

async function main(): Promise<void> {
  console.log('[MediaServer] Starting...');

  // Initialize services
  redisService = new RedisService(REDIS_URL);
  mediasoupService = new MediasoupService();
  await mediasoupService.initialize();

  streamHandler = new StreamHandler(mediasoupService, redisService);

  // Create Express app
  const app = express();
  app.use(cors());
  app.use(express.json());

  // Health check endpoint
  app.get('/health', (_req, res) => {
    const stats = mediasoupService.getStats();
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      ...stats,
    });
  });

  // Room info endpoint
  app.get('/rooms', async (_req, res) => {
    try {
      const rooms = await redisService.getAllRooms();
      res.json({ rooms });
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch rooms' });
    }
  });

  // Room status endpoint
  app.get('/rooms/:roomId', async (req, res) => {
    try {
      const { roomId } = req.params;
      const info = await redisService.getRoomInfo(roomId);

      if (!info) {
        res.status(404).json({ error: 'Room not found' });
        return;
      }

      const producers = streamHandler.getActiveProducers(roomId);
      res.json({
        ...info,
        producers,
      });
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch room info' });
    }
  });

  // Register room for streaming (called by game server)
  app.post('/rooms/:roomId/register', async (req, res) => {
    try {
      const { roomId } = req.params;
      const mediaServerUrl = `ws://${req.hostname}:${PORT}`;

      await redisService.registerRoom(roomId, mediaServerUrl);

      res.json({
        success: true,
        roomId,
        mediaServerUrl,
      });
    } catch (error) {
      res.status(500).json({ error: 'Failed to register room' });
    }
  });

  // Create HTTP server
  const httpServer = createServer(app);

  // Create WebSocket server
  const wss = new WebSocketServer({ server: httpServer });

  wss.on('connection', (ws: WebSocket) => {
    console.log('[MediaServer] New WebSocket connection');
    streamHandler.handleConnection(ws);
  });

  // Start server
  httpServer.listen(PORT, () => {
    console.log(`[MediaServer] HTTP server listening on port ${PORT}`);
    console.log(`[MediaServer] WebSocket server ready`);
    console.log(`[MediaServer] Redis connected: ${REDIS_URL}`);
  });

  // Graceful shutdown
  const shutdown = async (signal: string): Promise<void> => {
    console.log(`\n[MediaServer] Received ${signal}, shutting down gracefully...`);

    // Close WebSocket server
    wss.close(() => {
      console.log('[MediaServer] WebSocket server closed');
    });

    // Close HTTP server
    httpServer.close(() => {
      console.log('[MediaServer] HTTP server closed');
    });

    // Close mediasoup
    await mediasoupService.close();
    console.log('[MediaServer] Mediasoup workers closed');

    // Close Redis
    await redisService.close();
    console.log('[MediaServer] Redis connections closed');

    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  console.error('[MediaServer] Fatal error:', error);
  process.exit(1);
});
