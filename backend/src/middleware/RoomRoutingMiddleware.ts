import { RedisCoordinator } from "../services/RedisCoordinator";

/**
 * Discovery Router - Unified API endpoint
 */
import { Router } from "express";

export function createDiscoveryRouter(
  redis: RedisCoordinator,
  instanceId: string
): Router {
  const router = Router();

  /**
   * GET /api
   * Unified API endpoint - Returns complete cluster state
   *
   * This single endpoint provides:
   * - All instances and their status
   * - All active rooms across the cluster
   * - Cluster-wide metrics
   * - Current instance information
   *
   * Query parameters:
   * - ?roomId=ROOM_XXX - Filter for specific room
   * - ?instanceId=instance-1 - Filter for specific instance
   */
  router.get("/", async (req, res) => {
    try {
      const { roomId, instanceId: queryInstanceId } = req.query;

      // If specific room requested
      if (roomId && typeof roomId === "string") {
        const targetInstanceId = await redis.getRoomInstance(roomId);

        if (!targetInstanceId) {
          return res.status(404).json({
            error: "Room not found",
            code: "ROOM_NOT_FOUND",
            roomId,
          });
        }

        const instance = await redis.getInstanceInfo(targetInstanceId);
        const metadata = await redis.getRoomMetadata(roomId);

        if (!instance) {
          return res.status(503).json({
            error: "Instance unavailable",
            code: "INSTANCE_UNAVAILABLE",
            roomId,
            instanceId: targetInstanceId,
          });
        }

        return res.json({
          room: metadata,
          instance,
          url: instance.publicUrl,
        });
      }

      // If specific instance requested
      if (queryInstanceId && typeof queryInstanceId === "string") {
        const instance = await redis.getInstanceInfo(queryInstanceId);

        if (!instance) {
          return res.status(404).json({
            error: "Instance not found",
            code: "INSTANCE_NOT_FOUND",
            instanceId: queryInstanceId,
          });
        }

        const instanceRooms = await redis.getInstanceRooms(queryInstanceId);
        const rooms: any[] = [];

        for (const roomId of instanceRooms) {
          const metadata = await redis.getRoomMetadata(roomId);
          if (metadata) {
            rooms.push(metadata);
          }
        }

        return res.json({
          instance,
          rooms,
          roomCount: rooms.length,
        });
      }

      // Default: Return complete cluster state
      const clusterState = await redis.getClusterState();

      res.json({
        timestamp: Date.now(),
        currentInstance: instanceId,
        cluster: {
          instances: clusterState.instances,
          rooms: clusterState.rooms,
          metrics: clusterState.metrics,
        },
        endpoints: {
          "GET /api": "Complete cluster state (this endpoint)",
          "GET /api?roomId=ROOM_XXX": "Discover specific room",
          "GET /api?instanceId=instance-1": "Get specific instance info",
        },
      });
    } catch (error) {
      console.error("[API] Error:", error);
      res.status(500).json({
        error: "Internal error",
        code: "API_ERROR",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  });

  /**
   * GET /api/discover/:roomId
   * Discover which instance hosts a specific room
   *
   * Returns:
   * - room: Room metadata (roomId, playerCount, etc.)
   * - instance: Instance information (instanceId, publicUrl, etc.)
   * - url: Direct URL to connect to the room
   *
   * Status codes:
   * - 200: Room found
   * - 404: Room not found or expired
   * - 503: Instance unavailable
   */
  router.get("/discover/:roomId", async (req, res) => {
    try {
      const { roomId } = req.params;

      console.log(`[API] Discovering room: ${roomId}`);

      // Find which instance hosts this room
      const targetInstanceId = await redis.getRoomInstance(roomId);

      if (!targetInstanceId) {
        console.warn(`[API] Room ${roomId} not found in registry`);
        return res.status(404).json({
          success: false,
          error: "Room not found",
          code: "ROOM_NOT_FOUND",
          roomId,
          message: "Room may have been closed or expired",
        });
      }

      // Get instance information
      const instance = await redis.getInstanceInfo(targetInstanceId);

      if (!instance) {
        console.error(
          `[API] Target instance ${targetInstanceId} not found or unavailable`
        );
        return res.status(503).json({
          success: false,
          error: "Instance unavailable",
          code: "INSTANCE_UNAVAILABLE",
          roomId,
          instanceId: targetInstanceId,
          message: "Instance may be restarting. Please try again.",
        });
      }

      // Get room metadata
      const metadata = await redis.getRoomMetadata(roomId);

      if (!metadata) {
        console.warn(`[API] Room ${roomId} metadata not found`);
        return res.status(404).json({
          success: false,
          error: "Room metadata not found",
          code: "ROOM_METADATA_MISSING",
          roomId,
        });
      }

      console.log(`[API] Room ${roomId} found on instance ${targetInstanceId}`);

      res.json({
        success: true,
        room: {
          roomId: metadata.roomId,
          instanceId: metadata.instanceId,
          hostSessionId: metadata.hostSessionId,
          playerCount: metadata.playerCount,
          maxPlayers: metadata.maxPlayers,
          isStreaming: metadata.isStreaming,
          createdAt: metadata.createdAt,
          lastUpdate: metadata.lastUpdate,
          hasSpace: metadata.playerCount < metadata.maxPlayers,
        },
        instance: {
          instanceId: instance.instanceId,
          host: instance.host,
          port: instance.port,
          publicUrl: instance.publicUrl,
          status: instance.status,
        },
        url: instance.publicUrl,
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error("[API] Error discovering room:", error);
      res.status(500).json({
        success: false,
        error: "Internal error",
        code: "DISCOVERY_ERROR",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  });

  /**
   * GET /api/rooms
   * List all available rooms across the cluster
   *
   * Returns an array of rooms with:
   * - roomId: The unique room identifier
   * - instanceId: Which instance hosts this room
   * - hostSessionId: The host's session ID
   * - playerCount: Current number of players
   * - maxPlayers: Maximum players allowed
   * - isStreaming: Whether the host is streaming
   * - createdAt: Timestamp when room was created
   * - lastUpdate: Last activity timestamp
   */
  router.get("/rooms", async (req, res) => {
    try {
      console.log("[API] Fetching all rooms");

      // Get all rooms from cluster
      const allRooms = await redis.getAllRooms();

      // Format rooms for frontend - FILTER OUT INVALID ROOMS
      const rooms = allRooms
        .filter((room) => {
          // Only include rooms with valid data
          return (
            room.roomId &&
            room.instanceId &&
            room.maxPlayers !== null &&
            room.createdAt !== null
          );
        })
        .map((room) => ({
          roomId: room.roomId,
          instanceId: room.instanceId,
          hostSessionId: room.hostSessionId,
          playerCount: room.playerCount,
          maxPlayers: room.maxPlayers,
          isStreaming: room.isStreaming,
          createdAt: room.createdAt,
          lastUpdate: room.lastUpdate,
          // Additional helpful info
          hasSpace: room.playerCount < room.maxPlayers,
          age: Date.now() - room.createdAt,
        }));

      console.log(
        `[API] Found ${rooms.length} valid rooms (${allRooms.length} total)`
      );

      res.json({
        success: true,
        count: rooms.length,
        rooms,
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error("[API] Error fetching rooms:", error);
      res.status(500).json({
        success: false,
        error: "Failed to fetch rooms",
        code: "ROOMS_FETCH_ERROR",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  });

  return router;
}
