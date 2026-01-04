/**
 * Script de teste de carga para o Media Server
 * Cenário: 2GB RAM máximo, 2 núcleos
 * Simula transmissão de áudio e vídeo via WebSocket/mediasoup
 *
 * Uso:
 *   npx ts-node src/load-test.ts [--url=http://localhost:4000] [--rooms=5] [--consumers=20]
 */

import WebSocket from "ws";

// Configurações do teste
interface TestConfig {
  serverUrl: string;
  wsUrl: string;
  maxRooms: number;
  consumersPerRoom: number;
  totalConsumers: number;
  rampUpDelayMs: number;
  testDurationMs: number;
  metricsIntervalMs: number;
  simulateMediaIntervalMs: number;
}

// Métricas coletadas
interface TestMetrics {
  startTime: number;
  endTime: number;
  roomsCreated: number;
  roomsFailed: number;
  producersConnected: number;
  producersFailed: number;
  consumersConnected: number;
  consumersFailed: number;
  transportsCreated: number;
  transportsFailed: number;
  messagesReceived: number;
  messagesSent: number;
  errors: string[];
  latencies: number[];
  serverMetrics: ServerMetrics[];
}

interface ServerMetrics {
  timestamp: number;
  workers: number;
  rooms: number;
  producers: number;
  consumers: number;
  uptime: number;
}

// Simulated RTP capabilities (simplified for testing)
const MOCK_RTP_CAPABILITIES = {
  codecs: [
    {
      kind: "audio" as const,
      mimeType: "audio/opus",
      clockRate: 48000,
      channels: 2,
      rtcpFeedback: [],
      parameters: {},
    },
    {
      kind: "video" as const,
      mimeType: "video/VP8",
      clockRate: 90000,
      rtcpFeedback: [
        { type: "nack" },
        { type: "nack", parameter: "pli" },
        { type: "ccm", parameter: "fir" },
        { type: "goog-remb" },
      ],
      parameters: {},
    },
  ],
  headerExtensions: [],
};

// Simulated RTP parameters for producing
const MOCK_AUDIO_RTP_PARAMETERS = {
  codecs: [
    {
      mimeType: "audio/opus",
      payloadType: 111,
      clockRate: 48000,
      channels: 2,
      parameters: {
        minptime: 10,
        useinbandfec: 1,
      },
      rtcpFeedback: [],
    },
  ],
  headerExtensions: [],
  encodings: [{ ssrc: Math.floor(Math.random() * 1000000000) }],
  rtcp: { cname: `test-audio-${Date.now()}`, reducedSize: true },
};

const MOCK_VIDEO_RTP_PARAMETERS = {
  codecs: [
    {
      mimeType: "video/VP8",
      payloadType: 96,
      clockRate: 90000,
      parameters: {},
      rtcpFeedback: [
        { type: "nack" },
        { type: "nack", parameter: "pli" },
        { type: "ccm", parameter: "fir" },
        { type: "goog-remb" },
      ],
    },
  ],
  headerExtensions: [],
  encodings: [{ ssrc: Math.floor(Math.random() * 1000000000) }],
  rtcp: { cname: `test-video-${Date.now()}`, reducedSize: true },
};

// Parse argumentos da linha de comando
function parseArgs(): Partial<TestConfig> {
  const args: Partial<TestConfig> = {};
  process.argv.slice(2).forEach((arg) => {
    const [key, value] = arg.replace("--", "").split("=");
    if (key === "url") args.serverUrl = value;
    if (key === "rooms") args.maxRooms = parseInt(value);
    if (key === "consumers") args.totalConsumers = parseInt(value);
    if (key === "duration") args.testDurationMs = parseInt(value) * 1000;
  });
  return args;
}

// Configuração padrão para ambiente com 2GB RAM e 2 núcleos
const defaultConfig: TestConfig = {
  serverUrl: "http://localhost:4000",
  wsUrl: "ws://localhost:4000",
  maxRooms: 5,
  consumersPerRoom: 4,
  totalConsumers: 20,
  rampUpDelayMs: 200,
  testDurationMs: 60000, // 1 minuto
  metricsIntervalMs: 2000,
  simulateMediaIntervalMs: 100, // Simular 10 "frames" por segundo
};

interface RoomSession {
  roomId: string;
  producerWs: WebSocket | null;
  producerSessionId: string;
  transportId: string | null;
  audioProducerId: string | null;
  videoProducerId: string | null;
  consumers: ConsumerSession[];
}

interface ConsumerSession {
  ws: WebSocket;
  sessionId: string;
  transportId: string | null;
  audioConsumerId: string | null;
  videoConsumerId: string | null;
}

class MediaServerLoadTester {
  private config: TestConfig;
  private metrics: TestMetrics;
  private rooms: Map<string, RoomSession> = new Map();
  private running = false;
  private metricsInterval: NodeJS.Timeout | null = null;

  constructor(config: TestConfig) {
    this.config = config;
    this.metrics = {
      startTime: 0,
      endTime: 0,
      roomsCreated: 0,
      roomsFailed: 0,
      producersConnected: 0,
      producersFailed: 0,
      consumersConnected: 0,
      consumersFailed: 0,
      transportsCreated: 0,
      transportsFailed: 0,
      messagesReceived: 0,
      messagesSent: 0,
      errors: [],
      latencies: [],
      serverMetrics: [],
    };
  }

  async run(): Promise<TestMetrics> {
    console.log("\n" + "=".repeat(60));
    console.log("🎬 TESTE DE CARGA - Media Server (Streaming)");
    console.log("=".repeat(60));
    console.log(`📍 Servidor: ${this.config.serverUrl}`);
    console.log(`🎥 Salas com streaming: ${this.config.maxRooms}`);
    console.log(`👀 Consumidores alvo: ${this.config.totalConsumers}`);
    console.log(`⏱️  Duração: ${this.config.testDurationMs / 1000}s`);
    console.log(`💾 Limite: 2GB RAM, 2 núcleos`);
    console.log("=".repeat(60) + "\n");

    this.running = true;
    this.metrics.startTime = Date.now();

    try {
      // Verificar se o servidor está rodando
      await this.checkServerHealth();

      // Iniciar coleta de métricas do servidor
      this.startMetricsCollection();

      // Fase 1: Registrar salas e criar produtores
      console.log("📦 Fase 1: Criando salas com produtores (streaming)...");
      await this.createRoomsWithProducers();

      // Fase 2: Conectar consumidores
      console.log("\n👀 Fase 2: Conectando consumidores...");
      await this.connectConsumers();

      // Fase 3: Simular streaming
      console.log("\n🎬 Fase 3: Simulando streaming de mídia...");
      await this.simulateStreaming();

      // Limpar
      await this.cleanup();
    } catch (error) {
      this.metrics.errors.push(
        `Fatal: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    this.metrics.endTime = Date.now();
    this.running = false;

    if (this.metricsInterval) {
      clearInterval(this.metricsInterval);
    }

    this.printResults();
    return this.metrics;
  }

  private async checkServerHealth(): Promise<void> {
    try {
      const response = await fetch(`${this.config.serverUrl}/health`);
      if (!response.ok) {
        throw new Error(`Server unhealthy: ${response.status}`);
      }
      const data = (await response.json()) as {
        status: string;
        workers?: number;
        rooms?: number;
      };
      console.log(
        `✅ Media Server online: ${data.workers || "?"} workers, ${data.rooms || 0} rooms`
      );
    } catch (error) {
      throw new Error(
        `Media Server não disponível em ${this.config.serverUrl}: ${error}`
      );
    }
  }

  private startMetricsCollection(): void {
    this.metricsInterval = setInterval(async () => {
      try {
        const response = await fetch(`${this.config.serverUrl}/health`);
        if (response.ok) {
          const data = (await response.json()) as {
            uptime?: number;
            workers?: number;
            rooms?: number;
            producers?: number;
            consumers?: number;
          };
          this.metrics.serverMetrics.push({
            timestamp: Date.now(),
            workers: data.workers || 0,
            rooms: data.rooms || 0,
            producers: data.producers || 0,
            consumers: data.consumers || 0,
            uptime: data.uptime || 0,
          });
        }
      } catch {
        // Ignora erros de coleta de métricas
      }
    }, this.config.metricsIntervalMs);
  }

  private async createRoomsWithProducers(): Promise<void> {
    for (let i = 0; i < this.config.maxRooms; i++) {
      const roomId = `load-test-room-${i}-${Date.now()}`;
      const sessionId = `producer-${i}-${Date.now()}`;

      try {
        // Registrar sala via HTTP
        const registerResponse = await fetch(
          `${this.config.serverUrl}/rooms/${roomId}/register`,
          { method: "POST" }
        );

        if (!registerResponse.ok) {
          throw new Error(`Failed to register room: ${registerResponse.status}`);
        }

        // Conectar producer via WebSocket
        const ws = await this.connectWebSocket();
        const roomSession: RoomSession = {
          roomId,
          producerWs: ws,
          producerSessionId: sessionId,
          transportId: null,
          audioProducerId: null,
          videoProducerId: null,
          consumers: [],
        };

        // Setup message handler para producer
        const messageHandler = this.createProducerMessageHandler(roomSession);
        ws.on("message", messageHandler);

        ws.on("error", (error) => {
          this.metrics.errors.push(`Producer WS error: ${error.message}`);
        });

        // Join como producer
        const startTime = Date.now();
        this.sendMessage(ws, {
          type: "join-as-producer",
          data: { roomId, sessionId },
        });

        // Aguardar router-capabilities
        await this.waitForMessage(ws, "router-capabilities", 5000);
        this.metrics.latencies.push(Date.now() - startTime);

        // Criar producer transport
        this.sendMessage(ws, { type: "create-producer-transport" });
        const transportData = await this.waitForMessage(
          ws,
          "transport-created",
          5000
        );

        if (transportData?.id) {
          roomSession.transportId = transportData.id;
          this.metrics.transportsCreated++;

          // Conectar transport (simulando DTLS)
          this.sendMessage(ws, {
            type: "connect-transport",
            data: {
              transportId: transportData.id,
              dtlsParameters: {
                role: "client",
                fingerprints: [
                  {
                    algorithm: "sha-256",
                    value:
                      "00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00",
                  },
                ],
              },
            },
          });

          await this.waitForMessage(ws, "transport-connected", 5000);

          // Produzir áudio
          this.sendMessage(ws, {
            type: "produce",
            data: {
              transportId: transportData.id,
              kind: "audio",
              rtpParameters: {
                ...MOCK_AUDIO_RTP_PARAMETERS,
                encodings: [
                  { ssrc: Math.floor(Math.random() * 1000000000) },
                ],
              },
            },
          });

          const audioProducerData = await this.waitForMessage(
            ws,
            "producer-created",
            5000
          );
          if (audioProducerData?.producerId) {
            roomSession.audioProducerId = audioProducerData.producerId;
          }

          // Produzir vídeo
          this.sendMessage(ws, {
            type: "produce",
            data: {
              transportId: transportData.id,
              kind: "video",
              rtpParameters: {
                ...MOCK_VIDEO_RTP_PARAMETERS,
                encodings: [
                  { ssrc: Math.floor(Math.random() * 1000000000) },
                ],
              },
            },
          });

          const videoProducerData = await this.waitForMessage(
            ws,
            "producer-created",
            5000
          );
          if (videoProducerData?.producerId) {
            roomSession.videoProducerId = videoProducerData.producerId;
          }

          this.metrics.producersConnected++;
        }

        this.rooms.set(roomId, roomSession);
        this.metrics.roomsCreated++;

        process.stdout.write(
          `\r  Salas criadas: ${this.metrics.roomsCreated}/${this.config.maxRooms} (producers: ${this.metrics.producersConnected})`
        );

        await this.delay(this.config.rampUpDelayMs);
      } catch (error) {
        this.metrics.roomsFailed++;
        this.metrics.producersFailed++;
        const errorMsg = error instanceof Error ? error.message : String(error);
        if (!this.metrics.errors.some((e) => e.includes(errorMsg))) {
          this.metrics.errors.push(`Room/Producer creation failed: ${errorMsg}`);
        }
      }
    }
    console.log();
  }

  private async connectConsumers(): Promise<void> {
    const roomIds = Array.from(this.rooms.keys());
    if (roomIds.length === 0) {
      console.log("  ⚠️  Nenhuma sala disponível para conectar consumidores");
      return;
    }

    for (let i = 0; i < this.config.totalConsumers; i++) {
      const roomId = roomIds[i % roomIds.length];
      const roomSession = this.rooms.get(roomId);
      if (!roomSession) continue;

      const sessionId = `consumer-${i}-${Date.now()}`;

      try {
        const ws = await this.connectWebSocket();
        const consumerSession: ConsumerSession = {
          ws,
          sessionId,
          transportId: null,
          audioConsumerId: null,
          videoConsumerId: null,
        };

        ws.on("message", (data) => {
          this.metrics.messagesReceived++;
          try {
            const message = JSON.parse(data.toString());
            if (message.type === "error") {
              this.metrics.errors.push(
                `Consumer error: ${message.data?.message}`
              );
            }
          } catch {
            // ignore
          }
        });

        ws.on("error", (error) => {
          this.metrics.errors.push(`Consumer WS error: ${error.message}`);
        });

        // Join como consumer
        const startTime = Date.now();
        this.sendMessage(ws, {
          type: "join-as-consumer",
          data: {
            roomId,
            sessionId,
            rtpCapabilities: MOCK_RTP_CAPABILITIES,
          },
        });

        await this.waitForMessage(ws, "router-capabilities", 5000);
        this.metrics.latencies.push(Date.now() - startTime);

        // Criar consumer transport
        this.sendMessage(ws, { type: "create-consumer-transport" });
        const transportData = await this.waitForMessage(
          ws,
          "transport-created",
          5000
        );

        if (transportData?.id) {
          consumerSession.transportId = transportData.id;
          this.metrics.transportsCreated++;

          // Conectar transport
          this.sendMessage(ws, {
            type: "connect-transport",
            data: {
              transportId: transportData.id,
              dtlsParameters: {
                role: "client",
                fingerprints: [
                  {
                    algorithm: "sha-256",
                    value:
                      "00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00",
                  },
                ],
              },
            },
          });

          await this.waitForMessage(ws, "transport-connected", 5000);

          // Consumir áudio (se disponível)
          if (roomSession.audioProducerId) {
            this.sendMessage(ws, {
              type: "consume",
              data: {
                transportId: transportData.id,
                producerId: roomSession.audioProducerId,
                rtpCapabilities: MOCK_RTP_CAPABILITIES,
              },
            });

            const audioConsumerData = await this.waitForMessage(
              ws,
              "consumer-created",
              5000
            );
            if (audioConsumerData?.consumerId) {
              consumerSession.audioConsumerId = audioConsumerData.consumerId;

              // Resume consumer
              this.sendMessage(ws, {
                type: "resume-consumer",
                data: { consumerId: audioConsumerData.consumerId },
              });
            }
          }

          // Consumir vídeo (se disponível)
          if (roomSession.videoProducerId) {
            this.sendMessage(ws, {
              type: "consume",
              data: {
                transportId: transportData.id,
                producerId: roomSession.videoProducerId,
                rtpCapabilities: MOCK_RTP_CAPABILITIES,
              },
            });

            const videoConsumerData = await this.waitForMessage(
              ws,
              "consumer-created",
              5000
            );
            if (videoConsumerData?.consumerId) {
              consumerSession.videoConsumerId = videoConsumerData.consumerId;

              // Resume consumer
              this.sendMessage(ws, {
                type: "resume-consumer",
                data: { consumerId: videoConsumerData.consumerId },
              });
            }
          }

          this.metrics.consumersConnected++;
        }

        roomSession.consumers.push(consumerSession);

        process.stdout.write(
          `\r  Consumidores conectados: ${this.metrics.consumersConnected}/${this.config.totalConsumers}`
        );

        await this.delay(this.config.rampUpDelayMs / 2);
      } catch (error) {
        this.metrics.consumersFailed++;
        const errorMsg = error instanceof Error ? error.message : String(error);
        if (!this.metrics.errors.some((e) => e.includes(errorMsg))) {
          this.metrics.errors.push(`Consumer connection failed: ${errorMsg}`);
        }
      }
    }
    console.log();
  }

  private async simulateStreaming(): Promise<void> {
    console.log(
      `  Simulando streaming por ${this.config.testDurationMs / 1000}s...`
    );

    const startTime = Date.now();

    while (Date.now() - startTime < this.config.testDurationMs && this.running) {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const remaining = Math.floor(
        (this.config.testDurationMs - (Date.now() - startTime)) / 1000
      );

      // Mostrar progresso e métricas em tempo real
      const lastMetric =
        this.metrics.serverMetrics[this.metrics.serverMetrics.length - 1];
      const statsInfo = lastMetric
        ? `Workers: ${lastMetric.workers} | Rooms: ${lastMetric.rooms} | Producers: ${lastMetric.producers} | Consumers: ${lastMetric.consumers}`
        : "Coletando métricas...";

      process.stdout.write(
        `\r  ⏱️  ${elapsed}s | ${statsInfo} | Restante: ${remaining}s    `
      );

      // Simular atividade de mensagens (get-producers, etc)
      for (const [, roomSession] of this.rooms) {
        for (const consumer of roomSession.consumers) {
          if (consumer.ws.readyState === WebSocket.OPEN) {
            this.sendMessage(consumer.ws, { type: "get-producers" });
          }
        }
      }

      await this.delay(this.config.simulateMediaIntervalMs * 10); // Reduzir frequência para não sobrecarregar
    }
    console.log();
  }

  private async cleanup(): Promise<void> {
    console.log("\n🧹 Limpando conexões...");

    for (const [, roomSession] of this.rooms) {
      // Parar producers
      if (
        roomSession.producerWs &&
        roomSession.producerWs.readyState === WebSocket.OPEN
      ) {
        this.sendMessage(roomSession.producerWs, {
          type: "stop-all-producing",
        });
        await this.delay(100);
        roomSession.producerWs.close();
      }

      // Fechar consumers
      for (const consumer of roomSession.consumers) {
        if (consumer.ws.readyState === WebSocket.OPEN) {
          consumer.ws.close();
        }
      }
    }

    this.rooms.clear();
  }

  private connectWebSocket(): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.config.wsUrl);
      const timeout = setTimeout(() => {
        ws.close();
        reject(new Error("WebSocket connection timeout"));
      }, 10000);

      ws.on("open", () => {
        clearTimeout(timeout);
        resolve(ws);
      });

      ws.on("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
    });
  }

  private sendMessage(ws: WebSocket, message: Record<string, unknown>): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
      this.metrics.messagesSent++;
    }
  }

  private waitForMessage(
    ws: WebSocket,
    type: string,
    timeout: number
  ): Promise<{
    id?: string;
    producerId?: string;
    consumerId?: string;
    [key: string]: unknown;
  } | null> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.removeListener("message", handler);
        reject(new Error(`Timeout waiting for ${type}`));
      }, timeout);

      const handler = (data: WebSocket.Data) => {
        try {
          const message = JSON.parse(data.toString());
          this.metrics.messagesReceived++;

          if (message.type === type) {
            clearTimeout(timer);
            ws.removeListener("message", handler);
            resolve(message.data || null);
          } else if (message.type === "error") {
            clearTimeout(timer);
            ws.removeListener("message", handler);
            reject(new Error(message.data?.message || "Unknown error"));
          }
        } catch {
          // Continue waiting
        }
      };

      ws.on("message", handler);
    });
  }

  private createProducerMessageHandler(
    _roomSession: RoomSession
  ): (data: WebSocket.Data) => void {
    return (data: WebSocket.Data) => {
      this.metrics.messagesReceived++;
      try {
        const message = JSON.parse(data.toString());
        if (message.type === "error") {
          this.metrics.errors.push(`Producer msg error: ${message.data?.message}`);
        }
      } catch {
        // ignore
      }
    };
  }

  private printResults(): void {
    const duration = (this.metrics.endTime - this.metrics.startTime) / 1000;
    const avgLatency =
      this.metrics.latencies.length > 0
        ? this.metrics.latencies.reduce((a, b) => a + b, 0) /
          this.metrics.latencies.length
        : 0;
    const maxLatency =
      this.metrics.latencies.length > 0
        ? Math.max(...this.metrics.latencies)
        : 0;
    const minLatency =
      this.metrics.latencies.length > 0
        ? Math.min(...this.metrics.latencies)
        : 0;

    // Calcular métricas de servidor
    const lastMetric =
      this.metrics.serverMetrics[this.metrics.serverMetrics.length - 1];
    const avgProducers =
      this.metrics.serverMetrics.length > 0
        ? this.metrics.serverMetrics.reduce((a, b) => a + b.producers, 0) /
          this.metrics.serverMetrics.length
        : 0;
    const avgConsumers =
      this.metrics.serverMetrics.length > 0
        ? this.metrics.serverMetrics.reduce((a, b) => a + b.consumers, 0) /
          this.metrics.serverMetrics.length
        : 0;
    const maxRooms =
      this.metrics.serverMetrics.length > 0
        ? Math.max(...this.metrics.serverMetrics.map((m) => m.rooms))
        : 0;

    console.log("\n" + "=".repeat(60));
    console.log("📊 RESULTADOS DO TESTE - MEDIA SERVER");
    console.log("=".repeat(60));

    console.log("\n📦 Salas de Streaming:");
    console.log(`   Criadas: ${this.metrics.roomsCreated}`);
    console.log(`   Falhas: ${this.metrics.roomsFailed}`);
    console.log(
      `   Taxa de sucesso: ${((this.metrics.roomsCreated / this.config.maxRooms) * 100).toFixed(1)}%`
    );

    console.log("\n🎥 Produtores (Streamers):");
    console.log(`   Conectados: ${this.metrics.producersConnected}`);
    console.log(`   Falhas: ${this.metrics.producersFailed}`);

    console.log("\n👀 Consumidores (Viewers):");
    console.log(`   Conectados: ${this.metrics.consumersConnected}`);
    console.log(`   Falhas: ${this.metrics.consumersFailed}`);
    console.log(
      `   Taxa de sucesso: ${((this.metrics.consumersConnected / this.config.totalConsumers) * 100).toFixed(1)}%`
    );

    console.log("\n🔗 Transports WebRTC:");
    console.log(`   Criados: ${this.metrics.transportsCreated}`);
    console.log(`   Falhas: ${this.metrics.transportsFailed}`);

    console.log("\n📬 Mensagens WebSocket:");
    console.log(`   Enviadas: ${this.metrics.messagesSent}`);
    console.log(`   Recebidas: ${this.metrics.messagesReceived}`);
    console.log(
      `   Taxa: ${(this.metrics.messagesSent / duration).toFixed(1)} msg/s`
    );

    console.log("\n⏱️  Latência de conexão:");
    console.log(`   Média: ${avgLatency.toFixed(1)}ms`);
    console.log(`   Mínima: ${minLatency}ms`);
    console.log(`   Máxima: ${maxLatency}ms`);

    console.log("\n💻 Estado final do servidor:");
    if (lastMetric) {
      console.log(`   Workers: ${lastMetric.workers}`);
      console.log(`   Salas ativas: ${lastMetric.rooms}`);
      console.log(`   Producers ativos: ${lastMetric.producers}`);
      console.log(`   Consumers ativos: ${lastMetric.consumers}`);
    } else {
      console.log(`   (métricas não disponíveis)`);
    }

    console.log("\n📈 Médias durante o teste:");
    console.log(`   Producers médios: ${avgProducers.toFixed(1)}`);
    console.log(`   Consumers médios: ${avgConsumers.toFixed(1)}`);
    console.log(`   Salas máximas: ${maxRooms}`);

    // Análise para 2GB/2 núcleos
    console.log("\n🎯 Análise para ambiente 2GB/2 núcleos:");

    // Mediasoup é intensivo em CPU para encoding/decoding
    const totalStreams =
      this.metrics.producersConnected * 2 + this.metrics.consumersConnected * 2; // audio + video
    const estimatedMemoryPerStream = 5; // MB estimado por stream
    const estimatedMemory = totalStreams * estimatedMemoryPerStream;
    const memoryLimit = 2048;

    if (estimatedMemory > memoryLimit * 0.7) {
      console.log(
        `   ⚠️  ATENÇÃO: Uso estimado de RAM alto (~${estimatedMemory}MB / ${memoryLimit}MB)`
      );
    } else if (estimatedMemory > memoryLimit * 0.4) {
      console.log(
        `   ⚡ Uso estimado de RAM moderado (~${estimatedMemory}MB / ${memoryLimit}MB)`
      );
    } else {
      console.log(
        `   ✅ Uso estimado de RAM saudável (~${estimatedMemory}MB / ${memoryLimit}MB)`
      );
    }

    // Recomendações baseadas em mediasoup
    console.log("\n📝 Recomendações para Streaming:");
    const successRate =
      (this.metrics.producersConnected + this.metrics.consumersConnected) /
      (this.config.maxRooms + this.config.totalConsumers);

    if (successRate > 0.9) {
      console.log(`   ✅ Sistema suporta a carga testada`);
      console.log(
        `   • Pode escalar para ~${Math.floor(this.config.maxRooms * 1.3)} salas de streaming`
      );
      console.log(
        `   • Pode escalar para ~${Math.floor(this.config.totalConsumers * 1.3)} consumidores`
      );
    } else if (successRate > 0.7) {
      console.log(`   ⚡ Sistema próximo do limite`);
      console.log(
        `   • Recomendado: ${Math.floor(this.config.maxRooms * 0.8)} salas`
      );
      console.log(
        `   • Recomendado: ${Math.floor(this.config.totalConsumers * 0.8)} consumidores`
      );
    } else {
      console.log(`   ⚠️  Sistema sobrecarregado`);
      console.log(
        `   • Reduza para: ${Math.floor(this.config.maxRooms * 0.5)} salas`
      );
      console.log(
        `   • Reduza para: ${Math.floor(this.config.totalConsumers * 0.5)} consumidores`
      );
    }

    console.log("\n   💡 Dicas para otimização:");
    console.log("   • Use codec VP8/Opus para menor uso de CPU");
    console.log("   • Limite bitrate de vídeo (720p max para 2 núcleos)");
    console.log("   • Configure simulcast para escalar viewers");
    console.log("   • Considere separar media-server em instância dedicada");

    if (this.metrics.errors.length > 0) {
      console.log("\n❌ Erros encontrados:");
      const uniqueErrors = [...new Set(this.metrics.errors)].slice(0, 10);
      uniqueErrors.forEach((err) => console.log(`   • ${err}`));
      if (this.metrics.errors.length > 10) {
        console.log(`   ... e mais ${this.metrics.errors.length - 10} erros`);
      }
    }

    console.log("\n⏱️  Duração total: " + duration.toFixed(1) + "s");
    console.log("=".repeat(60) + "\n");
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// Função principal
async function main() {
  const args = parseArgs();
  const config: TestConfig = { ...defaultConfig, ...args };

  // Ajustar wsUrl baseado no serverUrl
  if (args.serverUrl) {
    config.wsUrl = args.serverUrl
      .replace("http://", "ws://")
      .replace("https://", "wss://");
  }

  const tester = new MediaServerLoadTester(config);

  // Capturar Ctrl+C para limpeza graciosa
  process.on("SIGINT", async () => {
    console.log("\n\n⚠️  Teste interrompido pelo usuário");
    process.exit(0);
  });

  try {
    await tester.run();
  } catch (error) {
    console.error("Erro fatal:", error);
    process.exit(1);
  }
}

main();
