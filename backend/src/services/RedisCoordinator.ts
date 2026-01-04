import Redis from "ioredis";
import { customAlphabet } from "nanoid";

const nanoid = customAlphabet("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", 10);

export interface RoomMetadata {
  roomId: string;
  instanceId: string;
  hostSessionId: string;
  playerCount: number;
  maxPlayers: number;
  isStreaming: boolean;
  createdAt: number;
  lastUpdate: number;
}

export interface InstanceInfo {
  instanceId: string;
  host: string;
  port: number;
  publicUrl: string;
  startedAt: number;
  activeRooms: number;
  totalPlayers: number;
  cpu?: number;
  memory?: number;
  status: "healthy" | "degraded" | "unhealthy";
}

/**
 * RedisCoordinator - Serviço de coordenação distribuída
 *
 * Responsabilidades:
 * - Geração de IDs únicos de sala sem colisão
 * - Registro de mapeamento sala → instância
 * - Service discovery (resolver qual instância gerencia qual sala)
 * - Pub/Sub para eventos distribuídos
 */
export class RedisCoordinator {
  private redis: Redis;
  private pubClient: Redis;
  private subClient: Redis;
  private readonly ROOM_TTL = 3600; // 1 hora
  private readonly HEARTBEAT_TTL = 30; // 30 segundos
  private readonly HEARTBEAT_INTERVAL = 10000; // 10 segundos
  private readonly METRICS_INTERVAL = 30000; // 30 segundos

  // Instance management
  private instanceId?: string;
  private instanceInfo?: InstanceInfo;
  private heartbeatInterval?: NodeJS.Timeout;
  private metricsInterval?: NodeJS.Timeout;
  private isRunning = false;

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl, {
      retryStrategy: (times) => {
        const delay = Math.min(times * 50, 2000);
        console.log(`[Redis] Reconnecting... attempt ${times}`);
        return delay;
      },
      maxRetriesPerRequest: 3,
    });

    this.pubClient = new Redis(redisUrl);
    this.subClient = new Redis(redisUrl);

    this.setupEventHandlers();
  }

  /**
   * Get Redis client for external use
   */
  getRedisClient(): Redis {
    return this.redis;
  }

  private setupEventHandlers(): void {
    this.redis.on("connect", () => {
      console.log("[Redis] Connected successfully");
    });

    this.redis.on("error", (err) => {
      console.error("[Redis] Connection error:", err);
    });

    this.redis.on("close", () => {
      console.warn("[Redis] Connection closed");
    });
  }

  /**
   * Gera um ID de sala único distribuído sem colisão
   *
   * Usa combinação de:
   * - Contador atômico Redis (garante ordem)
   * - NanoID (garante unicidade adicional)
   * - Distributed lock (garante atomicidade)
   *
   * Formato: ROOM_000001_ABC123XYZ
   */
  async generateRoomId(): Promise<string> {
    const maxRetries = 5;

    for (let i = 0; i < maxRetries; i++) {
      try {
        // Incrementa contador atômico global
        const counter = await this.redis.incr("room:id:counter");

        // Gera sufixo aleatório para garantir unicidade adicional
        const suffix = nanoid(6);

        // Formata ID: ROOM_000001_ABC123
        const roomId = `ROOM_${counter.toString().padStart(6, "0")}_${suffix}`;

        // Tenta adquirir lock distribuído
        const lockKey = `room:creation:lock:${roomId}`;
        const lockAcquired = await this.redis.set(lockKey, "1", "EX", 10, "NX");

        if (lockAcquired === "OK") {
          console.log(`[RedisCoordinator] Generated room ID: ${roomId}`);
          return roomId;
        }

        // Colisão extremamente improvável, mas retry por segurança
        console.warn(
          `[RedisCoordinator] Room ID collision detected: ${roomId}, retrying...`
        );
        await new Promise((resolve) => setTimeout(resolve, 100));
      } catch (error) {
        console.error(`[RedisCoordinator] Error generating room ID:`, error);
        if (i === maxRetries - 1) throw error;
      }
    }

    throw new Error("Failed to generate unique room ID after retries");
  }

  /**
   * Registra sala → instância no Redis
   *
   * Estrutura:
   * - rooms:{roomId}:instance → "instance-1"
   * - rooms:{roomId}:metadata → Hash com informações da sala
   * - instances:{instanceId}:rooms → Set com IDs das salas
   */
  async registerRoom(
    roomId: string,
    instanceId: string,
    metadata: Omit<
      RoomMetadata,
      "roomId" | "instanceId" | "createdAt" | "lastUpdate"
    >
  ): Promise<void> {
    try {
      const pipeline = this.redis.pipeline();

      const now = Date.now();

      // Mapeia sala para instância (TTL 1 hora)
      pipeline.set(`rooms:${roomId}:instance`, instanceId, "EX", this.ROOM_TTL);

      // Armazena metadata da sala com todos os campos explicitamente
      const fullMetadata: RoomMetadata = {
        roomId,
        instanceId,
        ...metadata,
        createdAt: now,
        lastUpdate: now,
      };

      // Convert metadata to flat key-value pairs for Redis hash
      const metadataHash: Record<string, string> = {
        roomId: fullMetadata.roomId,
        instanceId: fullMetadata.instanceId,
        hostSessionId: fullMetadata.hostSessionId,
        playerCount: fullMetadata.playerCount.toString(),
        maxPlayers: fullMetadata.maxPlayers.toString(),
        isStreaming: fullMetadata.isStreaming.toString(),
        createdAt: fullMetadata.createdAt.toString(),
        lastUpdate: fullMetadata.lastUpdate.toString(),
      };

      pipeline.hset(`rooms:${roomId}:metadata`, metadataHash);
      pipeline.expire(`rooms:${roomId}:metadata`, this.ROOM_TTL);

      // Adiciona à lista de salas da instância
      pipeline.sadd(`instances:${instanceId}:rooms`, roomId);

      // Inicializa set de players
      pipeline.del(`rooms:${roomId}:players`); // Limpa players antigos se existirem

      await pipeline.exec();

      // Publica evento de criação
      await this.pubClient.publish(
        "room:created",
        JSON.stringify({
          roomId,
          instanceId,
          timestamp: now,
        })
      );

      console.log(`[Redis] Room ${roomId} registered to ${instanceId}`);
      console.log(`[Redis] Initial metadata:`, metadataHash);
    } catch (error) {
      console.error(`[Redis] Error registering room ${roomId}:`, error);
      throw error;
    }
  }

  /**
   * Resolve qual instância gerencia uma sala
   *
   * @returns Instance ID ou null se sala não existe
   */
  async getRoomInstance(roomId: string): Promise<string | null> {
    try {
      const instanceId = await this.redis.get(`rooms:${roomId}:instance`);

      if (!instanceId) {
        console.warn(`[Redis] Room ${roomId} not found in registry`);
        return null;
      }

      // Verifica se instância ainda está ativa (heartbeat)
      const isAlive = await this.isInstanceAlive(instanceId);
      if (!isAlive) {
        console.warn(
          `[Redis] Room ${roomId} mapped to dead instance ${instanceId}`
        );
        return null;
      }

      return instanceId;
    } catch (error) {
      console.error(
        `[Redis] Error getting room instance for ${roomId}:`,
        error
      );
      return null;
    }
  }

  /**
   * Obtém metadata completo da sala
   */
  async getRoomMetadata(roomId: string): Promise<RoomMetadata | null> {
    try {
      const data = await this.redis.hgetall(`rooms:${roomId}:metadata`);

      if (!data || Object.keys(data).length === 0) {
        return null;
      }

      return {
        roomId: data.roomId,
        instanceId: data.instanceId,
        hostSessionId: data.hostSessionId,
        playerCount: parseInt(data.playerCount),
        maxPlayers: parseInt(data.maxPlayers),
        isStreaming: data.isStreaming === "true",
        createdAt: parseInt(data.createdAt),
        lastUpdate: parseInt(data.lastUpdate),
      };
    } catch (error) {
      console.error(
        `[Redis] Error getting room metadata for ${roomId}:`,
        error
      );
      return null;
    }
  }

  /**
   * Obtém informações da instância
   */
  async getInstanceInfo(instanceId: string): Promise<InstanceInfo | null> {
    try {
      const info = await this.redis.hgetall(`instances:${instanceId}:info`);

      if (!info || Object.keys(info).length === 0) {
        return null;
      }

      return {
        instanceId: info.instanceId,
        host: info.host,
        port: parseInt(info.port),
        publicUrl: info.publicUrl,
        startedAt: parseInt(info.startedAt),
        activeRooms: parseInt(info.activeRooms || "0"),
        totalPlayers: parseInt(info.totalPlayers || "0"),
        cpu: info.cpu ? parseFloat(info.cpu) : undefined,
        memory: info.memory ? parseInt(info.memory) : undefined,
        status: (info.status as any) || "healthy",
      };
    } catch (error) {
      console.error(
        `[Redis] Error getting instance info for ${instanceId}:`,
        error
      );
      return null;
    }
  }

  /**
   * Atualiza metadata da sala (chamado periodicamente)
   *
   * Usado para:
   * - Atualizar contagem de players
   * - Status de streaming
   * - Renovar TTL
   */
  async updateRoomMetadata(
    roomId: string,
    updates: Partial<Omit<RoomMetadata, "roomId" | "instanceId" | "createdAt">>
  ): Promise<void> {
    try {
      const key = `rooms:${roomId}:metadata`;

      // Adiciona timestamp de update
      const dataToUpdate = {
        ...updates,
        lastUpdate: Date.now(),
      };

      await this.redis.hset(key, dataToUpdate as any);
      await this.redis.expire(key, this.ROOM_TTL); // Renova TTL
      await this.redis.expire(`rooms:${roomId}:instance`, this.ROOM_TTL);
    } catch (error) {
      console.error(
        `[Redis] Error updating room metadata for ${roomId}:`,
        error
      );
    }
  }

  /**
   * Adiciona player à sala
   */
  async addPlayerToRoom(roomId: string, sessionId: string): Promise<void> {
    try {
      await this.redis.sadd(`rooms:${roomId}:players`, sessionId);
      const newCount = await this.redis.hincrby(
        `rooms:${roomId}:metadata`,
        "playerCount",
        1
      );
      console.log(
        `[Redis] Player ${sessionId} added to room ${roomId}, new count: ${newCount}`
      );
    } catch (error) {
      console.error(`[Redis] Error adding player to room ${roomId}:`, error);
    }
  }

  /**
   * Remove player da sala
   */
  async removePlayerFromRoom(roomId: string, sessionId: string): Promise<void> {
    try {
      const removed = await this.redis.srem(
        `rooms:${roomId}:players`,
        sessionId
      );
      if (removed > 0) {
        // Decrement player count but ensure it never goes below 0
        const newCount = await this.redis.hincrby(
          `rooms:${roomId}:metadata`,
          "playerCount",
          -1
        );
        if (newCount < 0) {
          console.warn(
            `[Redis] Player count went negative for room ${roomId}, resetting to 0`
          );
          await this.redis.hset(`rooms:${roomId}:metadata`, "playerCount", "0");
        }
        console.log(
          `[Redis] Player ${sessionId} removed from room ${roomId}, new count: ${Math.max(
            0,
            newCount
          )}`
        );
      } else {
        console.warn(
          `[Redis] Player ${sessionId} was not in room ${roomId} players set`
        );
      }
    } catch (error) {
      console.error(
        `[Redis] Error removing player from room ${roomId}:`,
        error
      );
    }
  }

  /**
   * Obtém lista de players na sala
   */
  async getRoomPlayers(roomId: string): Promise<string[]> {
    try {
      return await this.redis.smembers(`rooms:${roomId}:players`);
    } catch (error) {
      console.error(`[Redis] Error getting players for room ${roomId}:`, error);
      return [];
    }
  }

  /**
   * Remove registro de sala do Redis
   *
   * Chamado quando sala é fechada normalmente
   */
  async unregisterRoom(roomId: string, instanceId: string): Promise<void> {
    try {
      const pipeline = this.redis.pipeline();

      // Remove todos os registros da sala
      pipeline.del(`rooms:${roomId}:instance`);
      pipeline.del(`rooms:${roomId}:metadata`);
      pipeline.del(`rooms:${roomId}:players`);
      pipeline.srem(`instances:${instanceId}:rooms`, roomId);

      // Remove lock se ainda existir
      pipeline.del(`room:creation:lock:${roomId}`);

      await pipeline.exec();

      // Publica evento de fechamento
      await this.pubClient.publish(
        "room:closed",
        JSON.stringify({
          roomId,
          instanceId,
          timestamp: Date.now(),
        })
      );

      console.log(`[Redis] Room ${roomId} unregistered from ${instanceId}`);
    } catch (error) {
      console.error(`[Redis] Error unregistering room ${roomId}:`, error);
    }
  }

  /**
   * Verifica se instância está viva através do heartbeat
   *
   * Instância é considerada morta se não enviou heartbeat por 45+ segundos
   */
  async isInstanceAlive(instanceId: string): Promise<boolean> {
    try {
      const heartbeat = await this.redis.get(
        `instances:${instanceId}:heartbeat`
      );

      if (!heartbeat) {
        return false;
      }

      const lastHeartbeat = parseInt(heartbeat);
      const now = Date.now();
      const diff = now - lastHeartbeat;

      // Considera morta se não enviou heartbeat por mais de 45s
      // (heartbeat é enviado a cada 10s com TTL de 30s)
      return diff < 45000;
    } catch (error) {
      console.error(`[Redis] Error checking instance heartbeat:`, error);
      return false;
    }
  }

  /**
   * Registra informações da instância
   */
  async registerInstance(info: InstanceInfo): Promise<void> {
    try {
      const key = `instances:${info.instanceId}:info`;
      await this.redis.hset(key, info as any);
      console.log(`[Redis] Instance ${info.instanceId} registered`);
    } catch (error) {
      console.error(`[Redis] Error registering instance:`, error);
      throw error;
    }
  }

  /**
   * Atualiza heartbeat da instância
   */
  async updateHeartbeat(instanceId: string): Promise<void> {
    try {
      const timestamp = Date.now();
      await this.redis.set(
        `instances:${instanceId}:heartbeat`,
        timestamp.toString(),
        "EX",
        this.HEARTBEAT_TTL
      );
    } catch (error) {
      console.error(`[Redis] Error updating heartbeat:`, error);
    }
  }

  /**
   * Lista todas as salas de uma instância
   */
  async getInstanceRooms(instanceId: string): Promise<string[]> {
    try {
      return await this.redis.smembers(`instances:${instanceId}:rooms`);
    } catch (error) {
      console.error(`[Redis] Error getting instance rooms:`, error);
      return [];
    }
  }

  /**
   * Lista todas as instâncias registradas
   */
  async getAllInstances(): Promise<string[]> {
    try {
      const keys = await this.redis.keys("instances:*:info");
      return keys.map((key) => key.split(":")[1]);
    } catch (error) {
      console.error(`[Redis] Error getting all instances:`, error);
      return [];
    }
  }

  /**
   * Subscribe a canal Pub/Sub
   */
  async subscribe(
    channel: string,
    callback: (message: string) => void
  ): Promise<void> {
    await this.subClient.subscribe(channel);
    this.subClient.on("message", (ch, msg) => {
      if (ch === channel) {
        callback(msg);
      }
    });
    console.log(`[Redis] Subscribed to channel: ${channel}`);
  }

  /**
   * Publish em canal Pub/Sub
   */
  async publish(channel: string, message: any): Promise<void> {
    const msg = typeof message === "string" ? message : JSON.stringify(message);
    await this.pubClient.publish(channel, msg);
  }

  /**
   * Fecha todas as conexões Redis
   */
  async close(): Promise<void> {
    try {
      // Stop intervals if running
      await this.stopInstanceManagement();

      await this.redis.quit();
      await this.pubClient.quit();
      await this.subClient.quit();
      console.log("[Redis] All connections closed");
    } catch (error) {
      console.error("[Redis] Error closing connections:", error);
    }
  }

  /**
   * ============================================
   * INSTANCE MANAGEMENT - Centralized
   * ============================================
   */

  /**
   * Starts instance management (heartbeat, metrics, etc.)
   * This replaces PresenceService functionality
   */
  async startInstanceManagement(
    instanceId: string,
    instanceInfo: Omit<
      InstanceInfo,
      "instanceId" | "activeRooms" | "totalPlayers" | "startedAt" | "status"
    >
  ): Promise<void> {
    if (this.isRunning) {
      console.warn("[Redis] Instance management already running");
      return;
    }

    this.instanceId = instanceId;
    this.instanceInfo = {
      ...instanceInfo,
      instanceId,
      startedAt: Date.now(),
      activeRooms: 0,
      totalPlayers: 0,
      status: "healthy",
    };

    // Register instance
    await this.registerInstance(this.instanceInfo);

    // Send first heartbeat immediately
    await this.updateHeartbeat(instanceId);

    // Start heartbeat loop
    this.heartbeatInterval = setInterval(async () => {
      await this.updateHeartbeat(this.instanceId!);
    }, this.HEARTBEAT_INTERVAL);

    // Start metrics update loop
    this.metricsInterval = setInterval(async () => {
      await this.updateInstanceMetrics();
    }, this.METRICS_INTERVAL);

    this.isRunning = true;

    console.log(`[Redis] Instance management started for ${instanceId}`);
    console.log(`[Redis] Heartbeat interval: ${this.HEARTBEAT_INTERVAL}ms`);
    console.log(`[Redis] Metrics interval: ${this.METRICS_INTERVAL}ms`);
  }

  /**
   * Stops instance management and cleans up
   */
  async stopInstanceManagement(): Promise<void> {
    if (!this.isRunning || !this.instanceId) {
      return;
    }

    console.log(
      `[Redis] Stopping instance management for ${this.instanceId}...`
    );

    // Stop intervals
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = undefined;
    }

    if (this.metricsInterval) {
      clearInterval(this.metricsInterval);
      this.metricsInterval = undefined;
    }

    // Cleanup instance data
    try {
      await this.cleanupInstance(this.instanceId);
    } catch (error) {
      console.error("[Redis] Error during instance cleanup:", error);
    }

    this.isRunning = false;
    this.instanceId = undefined;
    this.instanceInfo = undefined;

    console.log("[Redis] Instance management stopped");
  }

  /**
   * Updates instance metrics in Redis
   */
  private async updateInstanceMetrics(): Promise<void> {
    if (!this.instanceId) return;

    try {
      // Count all rooms in Redis that belong to this instance
      const allRoomKeys = await this.redis.keys("rooms:*:metadata");

      console.log(`[Redis] Found ${allRoomKeys.length} room keys in Redis`);

      let instanceRooms = 0;
      let totalPlayers = 0;

      for (const key of allRoomKeys) {
        const metadata = await this.redis.hgetall(key);

        // console.log(
        //   `[Redis] Room key: ${key}, instanceId: ${metadata.instanceId}, my instance: ${this.instanceId}`
        // );

        // Only count rooms that belong to this instance
        if (metadata.instanceId === this.instanceId) {
          instanceRooms++;

          // Add player count from metadata
          const playerCount = parseInt(metadata.playerCount || "0");
          totalPlayers += Math.max(0, playerCount); // Ensure never negative

          console.log(
            `[Redis] ✓ Room belongs to this instance, players: ${playerCount}`
          );
        }
      }

      // Get CPU and memory usage
      const cpuUsage = process.cpuUsage();
      const memUsage = process.memoryUsage();

      // Calculate CPU % (approximate)
      const cpuPercent =
        Math.round(((cpuUsage.user + cpuUsage.system) / 1000000) * 100) / 100;

      // Determine health status
      const status = this.calculateHealthStatus(cpuPercent, memUsage.heapUsed);

      // Update in Redis
      await this.redis.hset(`instances:${this.instanceId}:info`, {
        activeRooms: instanceRooms.toString(),
        totalPlayers: totalPlayers.toString(),
        cpu: cpuPercent.toString(),
        memory: memUsage.heapUsed.toString(),
        lastUpdate: Date.now().toString(),
        status: status,
      } as any);

      console.log(
        `[Redis] Metrics updated - Instance: ${this.instanceId}, Rooms: ${instanceRooms}, Players: ${totalPlayers}, Status: ${status}`
      );
    } catch (error) {
      console.error(`[Redis] Metrics update failed:`, error);
    }
  }

  /**
   * Calculates health status based on metrics
   */
  private calculateHealthStatus(
    cpuPercent: number,
    memoryUsed: number
  ): "healthy" | "degraded" | "unhealthy" {
    const memoryLimitMB = 1024; // 1GB
    const memoryUsedMB = memoryUsed / 1024 / 1024;

    // Unhealthy: CPU > 90% or Memory > 90%
    if (cpuPercent > 90 || memoryUsedMB > memoryLimitMB * 0.9) {
      return "unhealthy";
    }

    // Degraded: CPU > 70% or Memory > 70%
    if (cpuPercent > 70 || memoryUsedMB > memoryLimitMB * 0.7) {
      return "degraded";
    }

    return "healthy";
  }

  /**
   * Forces immediate metrics update
   */
  async forceUpdateMetrics(): Promise<void> {
    await this.updateInstanceMetrics();
  }

  /**
   * Gets all active instances
   */
  async getActiveInstances(): Promise<InstanceInfo[]> {
    try {
      const instanceIds = await this.getAllInstances();
      const activeInstances: InstanceInfo[] = [];

      for (const instanceId of instanceIds) {
        const isAlive = await this.isInstanceAlive(instanceId);

        if (isAlive) {
          const info = await this.getInstanceInfo(instanceId);
          if (info) {
            activeInstances.push(info);
          }
        }
      }

      return activeInstances;
    } catch (error) {
      console.error("[Redis] Error getting active instances:", error);
      return [];
    }
  }

  /**
   * Gets cluster-wide metrics
   */
  async getClusterMetrics(): Promise<{
    totalInstances: number;
    healthyInstances: number;
    degradedInstances: number;
    unhealthyInstances: number;
    totalRooms: number;
    totalPlayers: number;
  }> {
    try {
      const instances = await this.getActiveInstances();

      const metrics = {
        totalInstances: instances.length,
        healthyInstances: instances.filter((i) => i.status === "healthy")
          .length,
        degradedInstances: instances.filter((i) => i.status === "degraded")
          .length,
        unhealthyInstances: instances.filter((i) => i.status === "unhealthy")
          .length,
        totalRooms: instances.reduce((sum, i) => sum + i.activeRooms, 0),
        totalPlayers: instances.reduce((sum, i) => sum + i.totalPlayers, 0),
      };

      return metrics;
    } catch (error) {
      console.error("[Redis] Error getting cluster metrics:", error);
      return {
        totalInstances: 0,
        healthyInstances: 0,
        degradedInstances: 0,
        unhealthyInstances: 0,
        totalRooms: 0,
        totalPlayers: 0,
      };
    }
  }

  /**
   * Gets all rooms across all instances
   */
  async getAllRooms(): Promise<RoomMetadata[]> {
    try {
      const roomKeys = await this.redis.keys("rooms:*:metadata");
      const rooms: RoomMetadata[] = [];

      for (const key of roomKeys) {
        const roomId = key.split(":")[1];
        const metadata = await this.getRoomMetadata(roomId);
        if (metadata) {
          rooms.push(metadata);
        }
      }

      return rooms;
    } catch (error) {
      console.error("[Redis] Error getting all rooms:", error);
      return [];
    }
  }

  /**
   * Gets comprehensive cluster state
   */
  async getClusterState(): Promise<{
    instances: InstanceInfo[];
    rooms: RoomMetadata[];
    metrics: {
      totalInstances: number;
      healthyInstances: number;
      degradedInstances: number;
      unhealthyInstances: number;
      totalRooms: number;
      totalPlayers: number;
    };
  }> {
    try {
      const [instances, rooms, metrics] = await Promise.all([
        this.getActiveInstances(),
        this.getAllRooms(),
        this.getClusterMetrics(),
      ]);

      return {
        instances,
        rooms,
        metrics,
      };
    } catch (error) {
      console.error("[Redis] Error getting cluster state:", error);
      return {
        instances: [],
        rooms: [],
        metrics: {
          totalInstances: 0,
          healthyInstances: 0,
          degradedInstances: 0,
          unhealthyInstances: 0,
          totalRooms: 0,
          totalPlayers: 0,
        },
      };
    }
  }

  /**
   * Limpa todos os registros de uma instância
   * Usado para cleanup em shutdown ou failover
   */
  async cleanupInstance(instanceId: string): Promise<void> {
    try {
      const pipeline = this.redis.pipeline();

      // Remove registros da instância
      pipeline.del(`instances:${instanceId}:heartbeat`);
      pipeline.del(`instances:${instanceId}:info`);

      // Obtém e remove todas as salas
      const rooms = await this.getInstanceRooms(instanceId);
      for (const roomId of rooms) {
        pipeline.del(`rooms:${roomId}:instance`);
        pipeline.del(`rooms:${roomId}:metadata`);
        pipeline.del(`rooms:${roomId}:players`);
      }

      pipeline.del(`instances:${instanceId}:rooms`);

      await pipeline.exec();

      console.log(`[Redis] Cleaned up instance ${instanceId}`);
    } catch (error) {
      console.error(`[Redis] Error cleaning up instance:`, error);
    }
  }

  /**
   * Health check
   */
  async ping(): Promise<boolean> {
    try {
      const result = await this.redis.ping();
      return result === "PONG";
    } catch (error) {
      console.error("[Redis] Ping failed:", error);
      return false;
    }
  }

  /**
   * Flush data for a specific instance from Redis
   * Used on server startup to clean stale data from previous runs
   * Only cleans data belonging to this instance, not other instances
   */
  async flushInstanceData(instanceId: string): Promise<void> {
    try {
      console.log(`[Redis] Flushing data for instance ${instanceId}...`);

      const pipeline = this.redis.pipeline();
      let deletedCount = 0;

      // Get all rooms that belong to this instance
      const roomKeys = await this.redis.keys("rooms:*:metadata");
      for (const key of roomKeys) {
        const metadata = await this.redis.hgetall(key);
        if (metadata.instanceId === instanceId) {
          const roomId = key.split(":")[1];
          pipeline.del(`rooms:${roomId}:instance`);
          pipeline.del(`rooms:${roomId}:metadata`);
          pipeline.del(`rooms:${roomId}:players`);
          pipeline.del(`room:creation:lock:${roomId}`);

          // Also clean media data for this room
          pipeline.del(`media:rooms:${roomId}`);

          deletedCount += 5;
          console.log(`[Redis] Queued cleanup for room ${roomId}`);
        }
      }

      // Clean instance-specific keys
      pipeline.del(`instances:${instanceId}:heartbeat`);
      pipeline.del(`instances:${instanceId}:info`);
      pipeline.del(`instances:${instanceId}:rooms`);
      deletedCount += 3;

      await pipeline.exec();

      console.log(`[Redis] Flushed ${deletedCount} keys for instance ${instanceId}`);
    } catch (error) {
      console.error(`[Redis] Error flushing instance data:`, error);
      throw error;
    }
  }

  /**
   * ============================================
   * MEDIA SERVER COORDINATION
   * ============================================
   */

  /**
   * Register room with media server
   */
  async registerRoomMedia(
    roomId: string,
    mediaInstanceId: string,
    wsUrl: string
  ): Promise<void> {
    try {
      const info = {
        roomId,
        mediaInstanceId,
        wsUrl,
        producerSessionId: null,
        consumerSessionIds: [],
        createdAt: Date.now(),
      };

      await this.redis.set(`media:rooms:${roomId}`, JSON.stringify(info));
      console.log(
        `[Redis] Room ${roomId} registered with media instance ${mediaInstanceId}`
      );
    } catch (error) {
      console.error(`[Redis] Error registering room media:`, error);
      throw error;
    }
  }

  /**
   * Get room media info
   */
  async getRoomMediaInfo(roomId: string): Promise<any | null> {
    try {
      const data = await this.redis.get(`media:rooms:${roomId}`);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error(`[Redis] Error getting room media info:`, error);
      return null;
    }
  }

  /**
   * Unregister room from media server
   */
  async unregisterRoomMedia(roomId: string): Promise<void> {
    try {
      await this.redis.del(`media:rooms:${roomId}`);
      console.log(`[Redis] Room ${roomId} unregistered from media server`);
    } catch (error) {
      console.error(`[Redis] Error unregistering room media:`, error);
    }
  }
}
