import { Room, Client } from "colyseus";
import { GameState, Player } from "./schema/GameState";
import { SceneryItem } from "./schema/SceneryItem";
import { RedisCoordinator } from "../services/RedisCoordinator";
import * as fs from "fs";
import * as path from "path";

export class GameRoom extends Room<GameState> {
  maxClients = 10;
  seatReservationTime = 60;
  private hostId: string | null = null;

  public redisCoordinator!: RedisCoordinator;
  public instanceId!: string;

  // Media service URL for internal communication (backend to media server)
  private mediaServiceUrl: string =
    process.env.MEDIA_SERVICE_URL || "ws://localhost:4000";

  // Public media service URL for clients (frontend to media server)
  private publicMediaServiceUrl: string =
    process.env.PUBLIC_MEDIA_SERVICE_URL || "ws://localhost:4000";

  async onCreate(options: any) {
    this.instanceId = options.instanceId;
    this.redisCoordinator = options.redisCoordinator;
    this.setState(new GameState());

    // Set the PUBLIC media service URL in the state so clients can connect
    this.state.mediaServiceUrl = this.publicMediaServiceUrl;

    this.initializeScenery();

    try {
      await this.redisCoordinator.registerRoom(this.roomId, this.instanceId, {
        isStreaming: false,
        playerCount: 0,
        maxPlayers: this.maxClients,
        hostSessionId: this.hostId || "",
      });

      await this.redisCoordinator.updateRoomMetadata(this.roomId, {
        isStreaming: false,
      });
      console.log(
        `[${this.roomId}] Registered in Redis on instance ${this.instanceId}`
      );

      // Register room with media server
      await this.registerWithMediaServer();

      await this.redisCoordinator.forceUpdateMetrics();
    } catch (error) {
      console.error(error);
    }

    // Game message handlers
    this.onMessage("player_move", (client, message) => {
      this.handlePlayerMove(client, message);
    });

    // Streaming message handlers
    this.onMessage("start_streaming", (client) => {
      this.handleStartStreaming(client);
    });

    this.onMessage("stop_streaming", (client) => {
      this.handleStopStreaming(client);
    });

    // Game loop
    this.setSimulationInterval((deltaTime) => this.update(deltaTime));
  }

  async onJoin(client: Client, options: any) {
    console.log(
      `[${this.roomId}] Client ${client.sessionId} joined on ${this.instanceId}`
    );
    console.log(`[${this.roomId}] Join options:`, JSON.stringify(options));

    // First player is the host
    if (!this.hostId) {
      this.hostId = client.sessionId;
      console.log(`[${this.roomId}] ${client.sessionId} is the host`);

      if (this.redisCoordinator) {
        await this.redisCoordinator
          .updateRoomMetadata(this.roomId, {
            hostSessionId: client.sessionId,
          })
          .catch((err) =>
            console.error(`[${this.roomId}] Error updating host in Redis:`, err)
          );
      }
    }

    // Create player
    const player = new Player();
    player.id = client.sessionId;
    // Use nickname from options if provided, otherwise use session ID prefix
    player.nickname = options.nickname || client.sessionId.slice(0, 6);
    console.log(
      `[${this.roomId}] Created player with nickname: "${player.nickname}"`
    );
    player.x = Math.random() * 800;
    player.y = Math.random() * 600;
    player.isHost = client.sessionId === this.hostId;

    this.state.players.set(client.sessionId, player);

    // Update Redis
    if (this.redisCoordinator) {
      await this.redisCoordinator
        .addPlayerToRoom(this.roomId, client.sessionId)
        .catch((err) =>
          console.error(`[${this.roomId}] Error adding player to Redis:`, err)
        );

      await this.redisCoordinator.forceUpdateMetrics();
    }

    // Notify all clients about the new player
    this.broadcast("player_joined", {
      playerId: client.sessionId,
      isHost: player.isHost,
    });
  }

  async onLeave(client: Client, consented: boolean) {
    console.log(`[${this.roomId}] ${client.sessionId} left room`);

    this.state.players.delete(client.sessionId);

    // Update Redis
    if (this.redisCoordinator) {
      await this.redisCoordinator
        .removePlayerFromRoom(this.roomId, client.sessionId)
        .catch((err) =>
          console.error(
            `[${this.roomId}] Error removing player from Redis:`,
            err
          )
        );

      await this.redisCoordinator.forceUpdateMetrics();
    }

    // Handle host change
    if (client.sessionId === this.hostId) {
      const players = Array.from(this.state.players.keys());
      if (players.length > 0) {
        this.hostId = players[0];
        const newHost = this.state.players.get(this.hostId);
        if (newHost) {
          newHost.isHost = true;
        }

        if (this.redisCoordinator) {
          await this.redisCoordinator
            .updateRoomMetadata(this.roomId, {
              hostSessionId: this.hostId,
            })
            .catch((err) =>
              console.error(
                `[${this.roomId}] Error updating host in Redis:`,
                err
              )
            );
        }

        this.broadcast("new_host", { hostId: this.hostId });
      } else {
        this.hostId = null;
      }
    }
  }

  async onDispose() {
    console.log(`[${this.roomId}] Room disposed on ${this.instanceId}`);

    // Unregister from media server
    await this.unregisterFromMediaServer();

    // Unregister from Redis
    if (this.redisCoordinator) {
      await this.redisCoordinator
        .unregisterRoom(this.roomId, this.instanceId)
        .catch((err) =>
          console.error("Error unregistering room from Redis:", err)
        );

      await this.redisCoordinator.forceUpdateMetrics();
    }
  }

  private handlePlayerMove(
    client: Client,
    message: { x: number; y: number; vx: number; vy: number }
  ) {
    const player = this.state.players.get(client.sessionId);
    if (player) {
      player.x = message.x;
      player.y = message.y;
      player.vx = message.vx;
      player.vy = message.vy;
    }
  }

  private initializeScenery(sceneName: string = "scene_1") {
    console.log(`[${this.roomId}] Initializing scenery from ${sceneName}.json`);

    try {
      const scenePath = path.join(__dirname, "scenes", sceneName + ".json");
      const sceneData = JSON.parse(fs.readFileSync(scenePath, "utf-8"));

      if (sceneData.sceneryItems && Array.isArray(sceneData.sceneryItems)) {
        sceneData.sceneryItems.forEach((item: any) => {
          const sceneryItem = new SceneryItem(
            item.id,
            item.type,
            item.x,
            item.y,
            item.rotation || 0,
            item.width,
            item.height,
            item.effects || []
          );
          this.state.sceneryItems.set(item.id, sceneryItem);
        });
      }

      console.log(
        `[${this.roomId}] Created ${this.state.sceneryItems.size} scenery items`
      );
    } catch (error) {
      console.error(`[${this.roomId}] Error loading scenery:`, error);
      console.log(`[${this.roomId}] Using default scenery`);
      this.state.sceneryItems.set(
        "sound_box_1",
        new SceneryItem("sound_box_1", "sound_box", 150, 150, 0, 60, 80, [])
      );
    }
  }

  private update(deltaTime: number) {
    // Game logic updates
  }

  private async handleStartStreaming(client: Client) {
    // Only host can start streaming
    if (client.sessionId !== this.hostId) {
      console.log(
        `[${this.roomId}] Non-host ${client.sessionId} tried to start streaming`
      );
      return;
    }

    this.state.isStreaming = true;

    if (this.redisCoordinator) {
      await this.redisCoordinator
        .updateRoomMetadata(this.roomId, { isStreaming: true })
        .catch((err) =>
          console.error(
            `[${this.roomId}] Error updating streaming status:`,
            err
          )
        );
    }
    console.log(
      `[${this.roomId}] Streaming started by host ${client.sessionId}`
    );
  }

  private async handleStopStreaming(client: Client) {
    // Only host can stop streaming
    if (client.sessionId !== this.hostId) {
      console.log(
        `[${this.roomId}] Non-host ${client.sessionId} tried to stop streaming`
      );
      return;
    }

    this.state.isStreaming = false;

    if (this.redisCoordinator) {
      await this.redisCoordinator
        .updateRoomMetadata(this.roomId, { isStreaming: false })
        .catch((err) =>
          console.error(
            `[${this.roomId}] Error updating streaming status:`,
            err
          )
        );
    }

    console.log(
      `[${this.roomId}] Streaming stopped by host ${client.sessionId}`
    );
  }

  /**
   * Register this room with the media server
   */
  private async registerWithMediaServer(): Promise<void> {
    try {
      // Extract hostname and port from media service URL
      const mediaUrl = this.mediaServiceUrl
        .replace("ws://", "")
        .replace("wss://", "");
      const [hostname, port] = mediaUrl.split(":");

      // Call media server registration endpoint
      const registrationUrl = `http://${hostname}:${port}/rooms/${this.roomId}/register`;

      console.log(
        `[${this.roomId}] Registering with media server at ${registrationUrl}`
      );

      const response = await fetch(registrationUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        throw new Error(`Registration failed: ${response.statusText}`);
      }

      const data = await response.json();
      console.log(
        `[${this.roomId}] Successfully registered with media server:`,
        data
      );
    } catch (error) {
      console.error(
        `[${this.roomId}] Error registering with media server:`,
        error
      );
      // Don't throw - room can still function without media streaming
    }
  }

  /**
   * Unregister this room from the media server
   */
  private async unregisterFromMediaServer(): Promise<void> {
    try {
      if (this.redisCoordinator) {
        await this.redisCoordinator.unregisterRoomMedia(this.roomId);
        console.log(`[${this.roomId}] Unregistered from media server`);
      }
    } catch (error) {
      console.error(
        `[${this.roomId}] Error unregistering from media server:`,
        error
      );
    }
  }
}
