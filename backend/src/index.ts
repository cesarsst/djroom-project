import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { GameRoom } from "./rooms/GameRoom";
import { RedisCoordinator } from "./services/RedisCoordinator";
import { MongoService } from "./services/MongoService";
import { AccountController } from "./controllers/AccountController";
import { createAccountRouter } from "./routes/AccountRouter";
import { createDiscoveryRouter } from "./middleware/RoomRoutingMiddleware";

const app = express();
const port = parseInt(process.env.PORT || "3000");
const instanceId = process.env.INSTANCE_ID || `instance-${port}`;
const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";
const publicUrl = process.env.PUBLIC_URL || `http://localhost:${port}`;
const mongodbUrl = process.env.MONGODB_URL || "mongodb://localhost:27017";

// Initialize services
const redisCoordinator = new RedisCoordinator(redisUrl);
const mongoService = new MongoService(mongodbUrl, "gamedb");

// Initialize controllers
const accountController = new AccountController(mongoService);

// Middleware
app.use(cors());
app.use(express.json());

// Create HTTP server
const httpServer = createServer(app);

// Initialize Colyseus
const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
  }),
  // Note: seatReservationTime is configured per-room in GameRoom.ts (60s)
  // Mediasoup removido
  presence: undefined,
  gracefullyShutdown: true,
});

// Register room handlers with Redis coordinator
gameServer
  .define("game_room", GameRoom, {
    // Pass dependencies directly to room constructor
    redisCoordinator: redisCoordinator,
    instanceId: instanceId,
  })
  .enableRealtimeListing()
  .filterBy(["roomId"]);

// Auth routes
app.use("/api/auth", createAccountRouter(accountController));

// Discovery routes for room management
app.use("/api", createDiscoveryRouter(redisCoordinator, instanceId));

// Basic route
app.get("/", (req, res) => {
  res.json({
    message: "Multiplayer Game Server Running",
    instanceId,
    port,
    publicUrl,
  });
});

// Health check with instance metrics
app.get("/health", async (req, res) => {
  const isRedisHealthy = await redisCoordinator.ping();
  const instanceInfo = await redisCoordinator.getInstanceInfo(instanceId);

  res.json({
    status: isRedisHealthy ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    instance: instanceInfo || {
      id: instanceId,
      port,
      publicUrl,
      rooms: 0,
      players: 0,
    },
    redis: {
      connected: isRedisHealthy,
    },
  });
});

// Metrics endpoint for load balancer
app.get("/metrics", async (req, res) => {
  try {
    const instanceInfo = await redisCoordinator.getInstanceInfo(instanceId);
    const clusterMetrics = await redisCoordinator.getClusterMetrics();
    const allInstances = await redisCoordinator.getActiveInstances();

    if (!instanceInfo) {
      return res.status(503).json({
        error: "Instance info not available",
        message: "Instance may still be initializing",
        hint: "Try again in a few seconds",
      });
    }

    res.json({
      instance: {
        instanceId: instanceInfo.instanceId,
        host: instanceInfo.host,
        port: instanceInfo.port,
        publicUrl: instanceInfo.publicUrl,
        activeRooms: instanceInfo.activeRooms,
        totalPlayers: instanceInfo.totalPlayers,
        status: instanceInfo.status,
        cpu: instanceInfo.cpu,
        memory: instanceInfo.memory
          ? Math.round(instanceInfo.memory / 1024 / 1024) + " MB"
          : "N/A",
        uptime: Math.round((Date.now() - instanceInfo.startedAt) / 1000) + "s",
      },
      cluster: {
        ...clusterMetrics,
        instances: allInstances.map((i) => ({
          id: i.instanceId,
          rooms: i.activeRooms,
          players: i.totalPlayers,
          status: i.status,
        })),
      },
      timestamp: Date.now(),
    });
  } catch (error) {
    console.error("[Metrics] Error:", error);
    res.status(500).json({
      error: "Failed to get metrics",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Instance info endpoint
app.get("/instance", async (req, res) => {
  const instanceInfo = await redisCoordinator.getInstanceInfo(instanceId);
  res.json(instanceInfo);
});

// Debug endpoint - Redis state
app.get("/debug/redis", async (req, res) => {
  try {
    const allRoomKeys = await redisCoordinator["redis"].keys(
      "rooms:*:metadata"
    );
    const allInstanceKeys = await redisCoordinator["redis"].keys(
      "instances:*:info"
    );

    const rooms = [];
    for (const key of allRoomKeys) {
      const metadata = await redisCoordinator["redis"].hgetall(key);
      rooms.push({ key, metadata });
    }

    const instances = [];
    for (const key of allInstanceKeys) {
      const info = await redisCoordinator["redis"].hgetall(key);
      instances.push({ key, info });
    }

    res.json({
      rooms,
      instances,
      currentInstance: instanceId,
      note: "This shows raw Redis data for debugging",
    });
  } catch (error) {
    res.status(500).json({
      error: "Debug failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Graceful shutdown handler
async function gracefulShutdown(signal: string) {
  console.log(`\n${signal} received, starting graceful shutdown...`);

  try {
    // Stop accepting new connections
    console.log("[Shutdown] Stopping instance management...");
    await redisCoordinator.stopInstanceManagement();

    // Close HTTP server
    console.log("[Shutdown] Closing HTTP server...");
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    // Disconnect Colyseus
    console.log("[Shutdown] Disconnecting Colyseus...");
    await gameServer.gracefullyShutdown();

    // Close Redis connections
    console.log("[Shutdown] Closing Redis connections...");
    await redisCoordinator.close();

    // Close MongoDB connection
    console.log("[Shutdown] Closing MongoDB connection...");
    await mongoService.close();

    console.log("[Shutdown] Graceful shutdown completed");
    process.exit(0);
  } catch (error) {
    console.error("[Shutdown] Error during graceful shutdown:", error);
    process.exit(1);
  }
}

// Register shutdown handlers
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// Handle uncaught errors
process.on("uncaughtException", (error) => {
  console.error("[Process] Uncaught exception:", error);
  gracefulShutdown("UNCAUGHT_EXCEPTION");
});

process.on("unhandledRejection", (reason, promise) => {
  console.error(
    "[Process] Unhandled rejection at:",
    promise,
    "reason:",
    reason
  );
});

// Start server
async function startServer() {
  try {
    // Connect to MongoDB
    await mongoService.connect();
    console.log("✅ MongoDB connected successfully");

    // Test Redis connection
    const isRedisHealthy = await redisCoordinator.ping();
    if (!isRedisHealthy) {
      throw new Error("Redis connection failed");
    }
    console.log("✅ Redis connected successfully");

    // Flush only this instance's data on startup to ensure clean state
    await redisCoordinator.flushInstanceData(instanceId);
    console.log(`✅ Instance ${instanceId} data flushed`);

    // Start instance management (replaces PresenceService)
    await redisCoordinator.startInstanceManagement(instanceId, {
      host: "localhost",
      port: port,
      publicUrl: publicUrl,
    });
    console.log("✅ Instance management started");

    // Start HTTP server (listen on 0.0.0.0 for Docker compatibility)
    httpServer.listen(port, "0.0.0.0", () => {
      console.log("\n" + "=".repeat(60));
      console.log(`🚀 Game Server is running`);
      console.log(`   Instance ID: ${instanceId}`);
      console.log(`   Port: ${port}`);
      console.log(`   Public URL: ${publicUrl}`);
      console.log(`   Redis: ${redisUrl}`);
      console.log(`   MongoDB: ${mongodbUrl}`);
      console.log("=".repeat(60) + "\n");
      console.log(`🎮 Colyseus: http://0.0.0.0:${port}`);
      console.log(`💚 Health: http://0.0.0.0:${port}/health`);
      console.log(`📊 Metrics: http://0.0.0.0:${port}/metrics`);
      console.log(`🔐 Auth API: http://0.0.0.0:${port}/api/auth\n`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

// Start the server
startServer();
