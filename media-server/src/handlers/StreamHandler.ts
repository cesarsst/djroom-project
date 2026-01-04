import WebSocket from "ws";
import type { MediasoupService } from "../services/MediasoupService";
import type { RedisService } from "../services/RedisService";
import type {
  ClientConnection,
  WebSocketMessage,
  JoinAsProducerMessage,
  JoinAsConsumerMessage,
  ConnectTransportMessage,
  ProduceMessage,
  ConsumeMessage,
  ResumeConsumerMessage,
  StopProducingMessage,
  StopAllProducingMessage,
} from "../types";

export class StreamHandler {
  private clients: Map<WebSocket, ClientConnection> = new Map();
  private sessionToWs: Map<string, WebSocket> = new Map();

  constructor(
    private mediasoupService: MediasoupService,
    private redisService: RedisService
  ) {}

  handleConnection(ws: WebSocket): void {
    const connection: ClientConnection = {
      sessionId: "",
      roomId: null,
      isHost: false,
      rtpCapabilities: null,
    };

    this.clients.set(ws, connection);

    ws.on("message", async (data) => {
      try {
        const message = JSON.parse(data.toString()) as WebSocketMessage;
        await this.handleMessage(ws, message);
      } catch (error) {
        console.error("[StreamHandler] Error handling message:", error);
        this.sendError(ws, "Invalid message format");
      }
    });

    ws.on("close", () => {
      this.handleDisconnect(ws);
    });

    ws.on("error", (error) => {
      console.error("[StreamHandler] WebSocket error:", error);
    });
  }

  private async handleMessage(
    ws: WebSocket,
    message: WebSocketMessage
  ): Promise<void> {
    const connection = this.clients.get(ws);
    if (!connection) return;

    switch (message.type) {
      case "join-as-producer":
        await this.handleJoinAsProducer(
          ws,
          connection,
          message as JoinAsProducerMessage
        );
        break;

      case "join-as-consumer":
        await this.handleJoinAsConsumer(
          ws,
          connection,
          message as JoinAsConsumerMessage
        );
        break;

      case "get-router-capabilities":
        await this.handleGetRouterCapabilities(ws, connection);
        break;

      case "create-producer-transport":
        await this.handleCreateProducerTransport(ws, connection);
        break;

      case "create-consumer-transport":
        await this.handleCreateConsumerTransport(ws, connection);
        break;

      case "connect-transport":
        await this.handleConnectTransport(
          ws,
          connection,
          message as ConnectTransportMessage
        );
        break;

      case "produce":
        await this.handleProduce(ws, connection, message as ProduceMessage);
        break;

      case "stop-producing":
        await this.handleStopProducing(
          ws,
          connection,
          message as StopProducingMessage
        );
        break;

      case "stop-all-producing":
        await this.handleStopAllProducing(
          ws,
          connection,
          message as StopAllProducingMessage
        );
        break;

      case "consume":
        await this.handleConsume(ws, connection, message as ConsumeMessage);
        break;

      case "resume-consumer":
        await this.handleResumeConsumer(
          ws,
          connection,
          message as ResumeConsumerMessage
        );
        break;

      case "get-producers":
        await this.handleGetProducers(ws, connection);
        break;

      default:
        this.sendError(ws, `Unknown message type: ${message.type}`);
    }
  }

  private async handleJoinAsProducer(
    ws: WebSocket,
    connection: ClientConnection,
    message: JoinAsProducerMessage
  ): Promise<void> {
    const { roomId, sessionId } = message.data;

    // Verify room exists in Redis
    const roomInfo = await this.redisService.getRoomInfo(roomId);
    if (!roomInfo) {
      // Room doesn't exist yet, it will be created when transport is requested
      console.log(
        `[StreamHandler] Room ${roomId} not found in Redis, will create on transport request`
      );
    }

    // Check if room already has a host
    if (roomInfo?.hostSessionId && roomInfo.hostSessionId !== sessionId) {
      this.sendError(ws, "Room already has a producer");
      return;
    }

    connection.sessionId = sessionId;
    connection.roomId = roomId;
    connection.isHost = true;

    this.sessionToWs.set(sessionId, ws);

    // Create/get room in mediasoup
    await this.mediasoupService.getOrCreateRoom(roomId);

    this.send(ws, {
      type: "router-capabilities",
      data: {
        rtpCapabilities: this.mediasoupService.getRouterCapabilities(roomId)!,
      },
    });

    console.log(`[StreamHandler] Producer ${sessionId} joined room ${roomId}`);
  }

  private async handleJoinAsConsumer(
    ws: WebSocket,
    connection: ClientConnection,
    message: JoinAsConsumerMessage
  ): Promise<void> {
    const { roomId, sessionId, rtpCapabilities } = message.data;

    // Check if room exists and is streaming
    const roomInfo = await this.redisService.getRoomInfo(roomId);
    if (!roomInfo) {
      this.sendError(ws, "Room not found");
      return;
    }

    const room = this.mediasoupService.getRoom(roomId);
    if (!room) {
      this.sendError(ws, "Media room not initialized");
      return;
    }

    connection.sessionId = sessionId;
    connection.roomId = roomId;
    connection.isHost = false;
    connection.rtpCapabilities = rtpCapabilities;

    this.sessionToWs.set(sessionId, ws);
    await this.redisService.addConsumer(roomId, sessionId);

    this.send(ws, {
      type: "router-capabilities",
      data: {
        rtpCapabilities: room.router.rtpCapabilities,
      },
    });

    console.log(`[StreamHandler] Consumer ${sessionId} joined room ${roomId}`);
  }

  private async handleGetRouterCapabilities(
    ws: WebSocket,
    connection: ClientConnection
  ): Promise<void> {
    if (!connection.roomId) {
      this.sendError(ws, "Not joined to a room");
      return;
    }

    const capabilities = this.mediasoupService.getRouterCapabilities(
      connection.roomId
    );
    if (!capabilities) {
      this.sendError(ws, "Room not found");
      return;
    }

    this.send(ws, {
      type: "router-capabilities",
      data: { rtpCapabilities: capabilities },
    });
  }

  private async handleCreateProducerTransport(
    ws: WebSocket,
    connection: ClientConnection
  ): Promise<void> {
    if (!connection.roomId || !connection.isHost) {
      this.sendError(ws, "Not authorized to create producer transport");
      return;
    }

    try {
      const transport = await this.mediasoupService.createProducerTransport(
        connection.roomId,
        connection.sessionId
      );

      // Update Redis with host session
      await this.redisService.setHostSession(
        connection.roomId,
        connection.sessionId
      );

      this.send(ws, {
        type: "transport-created",
        data: {
          id: transport.id,
          iceParameters: transport.iceParameters,
          iceCandidates: transport.iceCandidates,
          dtlsParameters: transport.dtlsParameters,
        },
      });
    } catch (error) {
      this.sendError(ws, (error as Error).message);
    }
  }

  private async handleCreateConsumerTransport(
    ws: WebSocket,
    connection: ClientConnection
  ): Promise<void> {
    if (!connection.roomId) {
      this.sendError(ws, "Not joined to a room");
      return;
    }

    try {
      const transport = await this.mediasoupService.createConsumerTransport(
        connection.roomId,
        connection.sessionId
      );

      this.send(ws, {
        type: "transport-created",
        data: {
          id: transport.id,
          iceParameters: transport.iceParameters,
          iceCandidates: transport.iceCandidates,
          dtlsParameters: transport.dtlsParameters,
        },
      });
    } catch (error) {
      this.sendError(ws, (error as Error).message);
    }
  }

  private async handleConnectTransport(
    ws: WebSocket,
    connection: ClientConnection,
    message: ConnectTransportMessage
  ): Promise<void> {
    if (!connection.roomId) {
      this.sendError(ws, "Not joined to a room");
      return;
    }

    try {
      await this.mediasoupService.connectTransport(
        connection.roomId,
        message.data.transportId,
        message.data.dtlsParameters
      );

      this.send(ws, { type: "transport-connected" });
    } catch (error) {
      this.sendError(ws, (error as Error).message);
    }
  }

  private async handleProduce(
    ws: WebSocket,
    connection: ClientConnection,
    message: ProduceMessage
  ): Promise<void> {
    if (!connection.roomId || !connection.isHost) {
      this.sendError(ws, "Not authorized to produce");
      return;
    }

    try {
      const producer = await this.mediasoupService.produce(
        connection.roomId,
        message.data.transportId,
        message.data.kind,
        message.data.rtpParameters
      );

      this.send(ws, {
        type: "producer-created",
        data: {
          producerId: producer.id,
          kind: message.data.kind,
        },
      });

      // Notify all consumers about new producer
      this.notifyConsumers(connection.roomId, {
        type: "new-producer",
        data: {
          producerId: producer.id,
          kind: message.data.kind,
        },
      });
    } catch (error) {
      this.sendError(ws, (error as Error).message);
    }
  }

  private async handleStopProducing(
    ws: WebSocket,
    connection: ClientConnection,
    message: StopProducingMessage
  ): Promise<void> {
    console.log(`[StreamHandler] stop-producing received for producer ${message.data.producerId} from session ${connection.sessionId}`);

    if (!connection.roomId || !connection.isHost) {
      this.sendError(ws, "Not authorized");
      return;
    }

    this.mediasoupService.closeProducer(
      connection.roomId,
      message.data.producerId
    );

    // Notify consumers
    console.log(`[StreamHandler] Notifying consumers about producer-closed: ${message.data.producerId}`);
    this.notifyConsumers(connection.roomId, {
      type: "producer-closed",
      data: { producerId: message.data.producerId },
    });
  }

  private async handleStopAllProducing(
    ws: WebSocket,
    connection: ClientConnection,
    _message: StopAllProducingMessage
  ): Promise<void> {
    console.log(`[StreamHandler] stop-all-producing received from session ${connection.sessionId}`);

    if (!connection.roomId || !connection.isHost) {
      this.sendError(ws, "Not authorized to stop producing");
      return;
    }

    // Close all producers and get their IDs
    const closedProducerIds = this.mediasoupService.closeAllProducers(connection.roomId);

    // Clear host session in Redis
    await this.redisService.clearHostSession(connection.roomId);

    // Notify all consumers that stream has stopped
    console.log(`[StreamHandler] Notifying consumers about all producers closed`);
    this.notifyConsumers(connection.roomId, {
      type: "producer-closed",
      data: { producerId: "all" },
    });

    // Confirm to host
    this.send(ws, {
      type: "all-producers-stopped",
      data: { producerIds: closedProducerIds },
    });

    console.log(`[StreamHandler] All ${closedProducerIds.length} producers stopped for room ${connection.roomId}`);
  }

  private async handleConsume(
    ws: WebSocket,
    connection: ClientConnection,
    message: ConsumeMessage
  ): Promise<void> {
    if (!connection.roomId || !connection.rtpCapabilities) {
      this.sendError(ws, "Not ready to consume");
      return;
    }

    try {
      const consumer = await this.mediasoupService.consume(
        connection.roomId,
        message.data.transportId,
        message.data.producerId,
        message.data.rtpCapabilities
      );

      this.send(ws, {
        type: "consumer-created",
        data: {
          consumerId: consumer.id,
          producerId: message.data.producerId,
          kind: consumer.kind,
          rtpParameters: consumer.rtpParameters,
        },
      });
    } catch (error) {
      this.sendError(ws, (error as Error).message);
    }
  }

  private async handleResumeConsumer(
    ws: WebSocket,
    connection: ClientConnection,
    message: ResumeConsumerMessage
  ): Promise<void> {
    if (!connection.roomId) {
      this.sendError(ws, "Not joined to a room");
      return;
    }

    try {
      await this.mediasoupService.resumeConsumer(
        connection.roomId,
        message.data.consumerId
      );

      this.send(ws, { type: "consumer-resumed" });
    } catch (error) {
      this.sendError(ws, (error as Error).message);
    }
  }

  private async handleDisconnect(ws: WebSocket): Promise<void> {
    const connection = this.clients.get(ws);
    if (!connection) return;

    console.log(`[StreamHandler] Client disconnecting: ${connection.sessionId}, isHost: ${connection.isHost}, roomId: ${connection.roomId}`);

    if (connection.roomId) {
      if (connection.isHost) {
        // Host disconnected - notify all consumers and close room
        console.log(`[StreamHandler] HOST DISCONNECTED from room ${connection.roomId} - notifying consumers`);
        await this.redisService.clearHostSession(connection.roomId);

        // Notify consumers that stream ended
        this.notifyConsumers(connection.roomId, {
          type: "producer-closed",
          data: { producerId: "all" },
        });

        // Close room after a delay (to allow for reconnection)
        setTimeout(() => {
          if (connection.roomId) {
            const room = this.mediasoupService.getRoom(connection.roomId);
            if (room && !room.hostSessionId) {
              console.log(`[StreamHandler] Closing room ${connection.roomId} after grace period`);
              this.mediasoupService.closeRoom(connection.roomId);
              this.redisService.unregisterRoom(connection.roomId);
            }
          }
        }, 30000); // 30 second grace period
      } else {
        // Consumer disconnected
        console.log(`[StreamHandler] Consumer ${connection.sessionId} disconnected from room ${connection.roomId}`);
        await this.redisService.removeConsumer(
          connection.roomId,
          connection.sessionId
        );
        this.mediasoupService.removeConsumer(
          connection.roomId,
          connection.sessionId
        );
      }
    }

    this.sessionToWs.delete(connection.sessionId);
    this.clients.delete(ws);

    console.log(`[StreamHandler] Client ${connection.sessionId} disconnected (cleanup complete)`);
  }

  private notifyConsumers(roomId: string, message: WebSocketMessage): void {
    for (const [ws, connection] of this.clients) {
      if (connection.roomId === roomId && !connection.isHost) {
        this.send(ws, message);
      }
    }
  }

  private send(
    ws: WebSocket,
    message: WebSocketMessage | { type: string; data?: unknown }
  ): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  private sendError(ws: WebSocket, errorMessage: string): void {
    this.send(ws, {
      type: "error",
      data: { message: errorMessage },
    });
  }

  private async handleGetProducers(
    ws: WebSocket,
    connection: ClientConnection
  ): Promise<void> {
    if (!connection.roomId) {
      this.sendError(ws, "Not joined to any room");
      return;
    }

    const producers = this.getActiveProducers(connection.roomId);
    const producerIds = producers.map((p) => p.id);

    this.send(ws, {
      type: "producers-list",
      data: { producerIds },
    });

    console.log(
      `[StreamHandler] Sent ${producerIds.length} producers to ${connection.sessionId}`
    );
  }

  getActiveProducers(roomId: string): Array<{ id: string; kind: string }> {
    const producers = this.mediasoupService.getProducers(roomId);
    return producers.map((p) => ({ id: p.id, kind: p.kind }));
  }
}

export default StreamHandler;
