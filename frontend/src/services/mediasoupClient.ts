import { Device, types } from "mediasoup-client";

type Transport = types.Transport;
type Producer = types.Producer;
type Consumer = types.Consumer;
type RtpCapabilities = types.RtpCapabilities;
type RtpParameters = types.RtpParameters;
type DtlsParameters = types.DtlsParameters;
type IceParameters = types.IceParameters;
type IceCandidate = types.IceCandidate;
type MediaKind = types.MediaKind;

type MessageHandler = (message: ServerMessage) => void;

interface ServerMessage {
  type: string;
  data?: Record<string, unknown>;
}

interface TransportOptions {
  id: string;
  iceParameters: IceParameters;
  iceCandidates: IceCandidate[];
  dtlsParameters: DtlsParameters;
}

export class MediasoupClient {
  private ws: WebSocket | null = null;
  private device: Device | null = null;
  private sendTransport: Transport | null = null;
  private recvTransport: Transport | null = null;
  private producers: Map<string, Producer> = new Map();
  private consumers: Map<string, Consumer> = new Map();
  private pendingRequests: Map<
    string,
    { resolve: (value: unknown) => void; reject: (reason: unknown) => void }
  > = new Map();
  private messageHandlers: MessageHandler[] = [];

  // Map request types to their expected response types
  private requestResponseMap: Record<string, string> = {
    "join-as-producer": "router-capabilities",
    "join-as-consumer": "router-capabilities",
    "create-producer-transport": "transport-created",
    "create-consumer-transport": "transport-created",
    "connect-transport": "transport-connected",
    produce: "producer-created",
    consume: "consumer-created",
    "resume-consumer": "consumer-resumed",
    "get-producers": "producers-list",
    "stop-all-producing": "all-producers-stopped",
  };

  private roomId: string = "";
  private sessionId: string = "";

  async connect(
    url: string,
    roomId: string,
    sessionId: string,
    _isHost: boolean
  ): Promise<void> {
    this.roomId = roomId;
    this.sessionId = sessionId;

    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log("[MediasoupClient] WebSocket connected");
        resolve();
      };

      this.ws.onerror = (error) => {
        console.error("[MediasoupClient] WebSocket error:", error);
        reject(new Error("WebSocket connection failed"));
      };

      this.ws.onclose = () => {
        console.log("[MediasoupClient] WebSocket closed");
        this.cleanup();
      };

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data) as ServerMessage;
          this.handleMessage(message);
        } catch (error) {
          console.error("[MediasoupClient] Error parsing message:", error);
        }
      };
    });
  }

  private handleMessage(message: ServerMessage): void {
    // Handle error messages
    if (message.type === "error") {
      console.error("[MediasoupClient] Server error:", message.data?.message);
      // Reject any pending requests
      for (const [, { reject }] of this.pendingRequests) {
        reject(new Error((message.data?.message as string) || "Unknown error"));
      }
      this.pendingRequests.clear();
      return;
    }

    // Check if this message is a response to a pending request
    let handled = false;
    for (const [requestType, pending] of this.pendingRequests) {
      const expectedResponseType = this.requestResponseMap[requestType];
      if (expectedResponseType === message.type) {
        pending.resolve(message.data);
        this.pendingRequests.delete(requestType);
        handled = true;
        break;
      }
    }

    // Notify handlers only for non-handled messages (custom events)
    if (!handled) {
      this.messageHandlers.forEach((handler) => handler(message));
    }
  }

  private send(type: string, data?: Record<string, unknown>): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, data }));
    }
  }

  private async request<T>(
    type: string,
    data?: Record<string, unknown>
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      this.pendingRequests.set(type, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });

      this.send(type, data);

      // Timeout after 10 seconds
      setTimeout(() => {
        if (this.pendingRequests.has(type)) {
          this.pendingRequests.delete(type);
          reject(new Error(`Request ${type} timed out`));
        }
      }, 10000);
    });
  }

  onMessage(handler: MessageHandler): () => void {
    this.messageHandlers.push(handler);
    return () => {
      const index = this.messageHandlers.indexOf(handler);
      if (index !== -1) {
        this.messageHandlers.splice(index, 1);
      }
    };
  }

  async joinAsProducer(): Promise<RtpCapabilities> {
    const response = await this.request<{ rtpCapabilities: RtpCapabilities }>(
      "join-as-producer",
      {
        roomId: this.roomId,
        sessionId: this.sessionId,
      }
    );
    return response.rtpCapabilities;
  }

  async joinAsConsumer(
    rtpCapabilities: RtpCapabilities
  ): Promise<RtpCapabilities> {
    const response = await this.request<{ rtpCapabilities: RtpCapabilities }>(
      "join-as-consumer",
      {
        roomId: this.roomId,
        sessionId: this.sessionId,
        rtpCapabilities,
      }
    );
    return response.rtpCapabilities;
  }

  async loadDevice(routerRtpCapabilities: RtpCapabilities): Promise<void> {
    this.device = new Device();
    await this.device.load({ routerRtpCapabilities });
    console.log("[MediasoupClient] Device loaded");
  }

  getDevice(): Device | null {
    return this.device;
  }

  async createSendTransport(): Promise<Transport> {
    if (!this.device) {
      throw new Error("Device not loaded");
    }

    const transportOptions = await this.request<TransportOptions>(
      "create-producer-transport",
      { roomId: this.roomId }
    );

    // Log ICE candidates for debugging
    console.log(
      "[MediasoupClient] Send transport ICE candidates:",
      transportOptions.iceCandidates.map(
        (c) => `${c.protocol}://${c.address}:${c.port}`
      )
    );

    this.sendTransport = this.device.createSendTransport({
      id: transportOptions.id,
      iceParameters: transportOptions.iceParameters,
      iceCandidates: transportOptions.iceCandidates,
      dtlsParameters: transportOptions.dtlsParameters,
    });

    this.sendTransport.on(
      "connect",
      async (
        { dtlsParameters }: { dtlsParameters: DtlsParameters },
        callback: () => void,
        errback: (error: Error) => void
      ) => {
        try {
          console.log("[MediasoupClient] Send transport connecting...");
          await this.request("connect-transport", {
            transportId: this.sendTransport!.id,
            dtlsParameters,
          });
          console.log(
            "[MediasoupClient] Send transport connected successfully"
          );
          callback();
        } catch (error) {
          console.error(
            "[MediasoupClient] Send transport connect error:",
            error
          );
          errback(error as Error);
        }
      }
    );

    this.sendTransport.on(
      "produce",
      async (
        { kind, rtpParameters }: { kind: MediaKind; rtpParameters: RtpParameters },
        callback: (params: { id: string }) => void,
        errback: (error: Error) => void
      ) => {
        try {
          const response = await this.request<{ producerId: string }>(
            "produce",
            {
              transportId: this.sendTransport!.id,
              kind,
              rtpParameters,
            }
          );
          callback({ id: response.producerId });
        } catch (error) {
          errback(error as Error);
        }
      }
    );

    // Monitor connection state
    this.sendTransport.on("connectionstatechange", (state: string) => {
      console.log(
        `[MediasoupClient] Send transport connection state: ${state}`
      );
    });

    console.log("[MediasoupClient] Send transport created");
    return this.sendTransport;
  }

  async createRecvTransport(): Promise<Transport> {
    if (!this.device) {
      throw new Error("Device not loaded");
    }

    const transportOptions = await this.request<TransportOptions>(
      "create-consumer-transport",
      { roomId: this.roomId }
    );

    // Log ICE candidates for debugging
    console.log(
      "[MediasoupClient] Receive transport ICE candidates:",
      transportOptions.iceCandidates.map(
        (c) => `${c.protocol}://${c.address}:${c.port}`
      )
    );

    this.recvTransport = this.device.createRecvTransport({
      id: transportOptions.id,
      iceParameters: transportOptions.iceParameters,
      iceCandidates: transportOptions.iceCandidates,
      dtlsParameters: transportOptions.dtlsParameters,
    });

    this.recvTransport.on(
      "connect",
      async (
        { dtlsParameters }: { dtlsParameters: DtlsParameters },
        callback: () => void,
        errback: (error: Error) => void
      ) => {
        try {
          console.log("[MediasoupClient] Receive transport connecting...");
          await this.request("connect-transport", {
            transportId: this.recvTransport!.id,
            dtlsParameters,
          });
          console.log(
            "[MediasoupClient] Receive transport connected successfully"
          );
          callback();
        } catch (error) {
          console.error(
            "[MediasoupClient] Receive transport connect error:",
            error
          );
          errback(error as Error);
        }
      }
    );

    // Monitor connection state
    this.recvTransport.on("connectionstatechange", (state: string) => {
      console.log(
        `[MediasoupClient] Receive transport connection state: ${state}`
      );
    });

    console.log("[MediasoupClient] Receive transport created");
    return this.recvTransport;
  }

  async produce(track: MediaStreamTrack): Promise<Producer> {
    if (!this.sendTransport) {
      throw new Error("Send transport not created");
    }

    const producer = await this.sendTransport.produce({ track });
    this.producers.set(producer.id, producer);

    producer.on("transportclose", () => {
      console.log("[MediasoupClient] Producer transport closed");
      this.producers.delete(producer.id);
    });

    console.log(
      `[MediasoupClient] Producer created: ${producer.id} (${producer.kind})`
    );
    return producer;
  }

  async consume(producerId: string): Promise<Consumer> {
    if (!this.recvTransport || !this.device) {
      throw new Error("Receive transport not created");
    }

    const response = await this.request<{
      consumerId: string;
      producerId: string;
      kind: MediaKind;
      rtpParameters: RtpParameters;
    }>("consume", {
      transportId: this.recvTransport.id,
      producerId,
      rtpCapabilities: this.device.rtpCapabilities,
    });

    const consumer = await this.recvTransport.consume({
      id: response.consumerId,
      producerId: response.producerId,
      kind: response.kind,
      rtpParameters: response.rtpParameters,
    });

    this.consumers.set(consumer.id, consumer);

    consumer.on("transportclose", () => {
      console.log("[MediasoupClient] Consumer transport closed");
      this.consumers.delete(consumer.id);
    });

    // Resume the consumer
    await this.request("resume-consumer", { consumerId: consumer.id });

    console.log(
      `[MediasoupClient] Consumer created and resumed: ${consumer.id} (${consumer.kind})`
    );
    return consumer;
  }

  closeProducer(producerId: string): void {
    const producer = this.producers.get(producerId);
    if (producer) {
      producer.close();
      this.producers.delete(producerId);
      this.send("stop-producing", { producerId });
    }
  }

  closeAllProducers(): void {
    for (const [producerId] of this.producers) {
      this.closeProducer(producerId);
    }
  }

  async stopAllProducing(): Promise<void> {
    console.log("[MediasoupClient] Stopping all producing...");

    // Close local producers first
    for (const producer of this.producers.values()) {
      producer.close();
    }
    this.producers.clear();

    // Close send transport
    if (this.sendTransport) {
      this.sendTransport.close();
      this.sendTransport = null;
    }

    // Request server to clean up
    try {
      await this.request<{ producerIds: string[] }>("stop-all-producing", {});
      console.log("[MediasoupClient] All producing stopped successfully");
    } catch (error) {
      console.error("[MediasoupClient] Error stopping all producing:", error);
    }
  }

  getConsumers(): Consumer[] {
    return Array.from(this.consumers.values());
  }

  async getAvailableProducers(): Promise<string[]> {
    const response = await this.request<{ producerIds: string[] }>(
      "get-producers",
      { roomId: this.roomId }
    );
    return response.producerIds || [];
  }

  private cleanup(): void {
    // Close all producers
    for (const producer of this.producers.values()) {
      producer.close();
    }
    this.producers.clear();

    // Close all consumers
    for (const consumer of this.consumers.values()) {
      consumer.close();
    }
    this.consumers.clear();

    // Close transports
    if (this.sendTransport) {
      this.sendTransport.close();
      this.sendTransport = null;
    }

    if (this.recvTransport) {
      this.recvTransport.close();
      this.recvTransport = null;
    }

    this.device = null;
    this.ws = null;
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
    }
    this.cleanup();
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}

export default MediasoupClient;
