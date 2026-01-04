/**
 * Script de teste de carga para o backend
 * Cenário: 2GB RAM máximo, 2 núcleos
 *
 * Uso:
 *   npx ts-node src/load-test.ts [--url=http://localhost:3000] [--rooms=10] [--players=50]
 */

import { Client, Room } from "colyseus.js";

// Configurações do teste
interface TestConfig {
  serverUrl: string;
  wsUrl: string;
  maxRooms: number;
  maxPlayersPerRoom: number;
  totalPlayers: number;
  rampUpDelayMs: number;
  testDurationMs: number;
  movementIntervalMs: number;
  metricsIntervalMs: number;
}

// Métricas coletadas
interface TestMetrics {
  startTime: number;
  endTime: number;
  roomsCreated: number;
  roomsFailed: number;
  playersConnected: number;
  playersFailed: number;
  messagesReceived: number;
  messagesSent: number;
  errors: string[];
  latencies: number[];
  serverMetrics: ServerMetrics[];
}

interface ServerMetrics {
  timestamp: number;
  cpu: number;
  memory: number;
  activeRooms: number;
  totalPlayers: number;
}

// Parse argumentos da linha de comando
function parseArgs(): Partial<TestConfig> {
  const args: Partial<TestConfig> = {};
  process.argv.slice(2).forEach((arg) => {
    const [key, value] = arg.replace("--", "").split("=");
    if (key === "url") args.serverUrl = value;
    if (key === "rooms") args.maxRooms = parseInt(value);
    if (key === "players") args.totalPlayers = parseInt(value);
    if (key === "duration") args.testDurationMs = parseInt(value) * 1000;
  });
  return args;
}

// Configuração padrão para ambiente com 2GB RAM e 2 núcleos
const defaultConfig: TestConfig = {
  serverUrl: "http://localhost:3000",
  wsUrl: "ws://localhost:3000",
  maxRooms: 10,
  maxPlayersPerRoom: 10,
  totalPlayers: 50,
  rampUpDelayMs: 100,
  testDurationMs: 60000, // 1 minuto
  movementIntervalMs: 50, // 20 updates/segundo por player
  metricsIntervalMs: 2000,
};

class LoadTester {
  private config: TestConfig;
  private metrics: TestMetrics;
  private rooms: Map<string, Room> = new Map();
  private clients: Client[] = [];
  private running = false;
  private movementIntervals: NodeJS.Timeout[] = [];

  constructor(config: TestConfig) {
    this.config = config;
    this.metrics = {
      startTime: 0,
      endTime: 0,
      roomsCreated: 0,
      roomsFailed: 0,
      playersConnected: 0,
      playersFailed: 0,
      messagesReceived: 0,
      messagesSent: 0,
      errors: [],
      latencies: [],
      serverMetrics: [],
    };
  }

  async run(): Promise<TestMetrics> {
    console.log("\n" + "=".repeat(60));
    console.log("🔥 TESTE DE CARGA - Backend Multiplayer");
    console.log("=".repeat(60));
    console.log(`📍 Servidor: ${this.config.serverUrl}`);
    console.log(`🎮 Salas alvo: ${this.config.maxRooms}`);
    console.log(`👥 Jogadores alvo: ${this.config.totalPlayers}`);
    console.log(`⏱️  Duração: ${this.config.testDurationMs / 1000}s`);
    console.log(`💾 Limite: 2GB RAM, 2 núcleos`);
    console.log("=".repeat(60) + "\n");

    this.running = true;
    this.metrics.startTime = Date.now();

    try {
      // Verificar se o servidor está rodando
      await this.checkServerHealth();

      // Iniciar coleta de métricas do servidor
      const metricsInterval = this.startMetricsCollection();

      // Fase 1: Criar salas
      console.log("📦 Fase 1: Criando salas...");
      await this.createRooms();

      // Fase 2: Conectar jogadores
      console.log("\n👥 Fase 2: Conectando jogadores...");
      await this.connectPlayers();

      // Fase 3: Simular gameplay
      console.log("\n🎮 Fase 3: Simulando gameplay...");
      await this.simulateGameplay();

      // Limpar
      clearInterval(metricsInterval);
      await this.cleanup();
    } catch (error) {
      this.metrics.errors.push(
        `Fatal: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    this.metrics.endTime = Date.now();
    this.running = false;

    this.printResults();
    return this.metrics;
  }

  private async checkServerHealth(): Promise<void> {
    try {
      const response = await fetch(`${this.config.serverUrl}/health`);
      if (!response.ok) {
        throw new Error(`Server unhealthy: ${response.status}`);
      }
      const data = (await response.json()) as { instance?: { id?: string } };
      console.log(`✅ Servidor online: ${data.instance?.id || "unknown"}`);
    } catch (error) {
      throw new Error(
        `Servidor não disponível em ${this.config.serverUrl}: ${error}`
      );
    }
  }

  private startMetricsCollection(): NodeJS.Timeout {
    return setInterval(async () => {
      try {
        const response = await fetch(`${this.config.serverUrl}/metrics`);
        if (response.ok) {
          const data = (await response.json()) as {
            instance?: {
              cpu?: number;
              memory?: string;
              activeRooms?: number;
              totalPlayers?: number;
            };
          };
          this.metrics.serverMetrics.push({
            timestamp: Date.now(),
            cpu: data.instance?.cpu || 0,
            memory: parseFloat(data.instance?.memory || "0") || 0,
            activeRooms: data.instance?.activeRooms || 0,
            totalPlayers: data.instance?.totalPlayers || 0,
          });
        }
      } catch {
        // Ignora erros de coleta de métricas
      }
    }, this.config.metricsIntervalMs);
  }

  private async createRooms(): Promise<void> {
    const roomIds: string[] = [];

    for (let i = 0; i < this.config.maxRooms; i++) {
      try {
        const client = new Client(this.config.wsUrl);
        const room = await client.create("game_room");

        this.rooms.set(room.id, room);
        this.clients.push(client);
        roomIds.push(room.id);
        this.metrics.roomsCreated++;

        // Setup message handlers
        room.onMessage("*", () => {
          this.metrics.messagesReceived++;
        });

        room.onError((code, message) => {
          this.metrics.errors.push(`Room ${room.id} error: ${code} - ${message}`);
        });

        process.stdout.write(`\r  Salas criadas: ${this.metrics.roomsCreated}/${this.config.maxRooms}`);

        await this.delay(this.config.rampUpDelayMs);
      } catch (error) {
        this.metrics.roomsFailed++;
        this.metrics.errors.push(
          `Room creation failed: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
    console.log();
  }

  private async connectPlayers(): Promise<void> {
    const roomIds = Array.from(this.rooms.keys());
    if (roomIds.length === 0) {
      console.log("  ⚠️  Nenhuma sala disponível para conectar jogadores");
      return;
    }

    // Calcular quantos jogadores adicionais conectar (excluindo os hosts já conectados)
    const additionalPlayers = this.config.totalPlayers - this.metrics.roomsCreated;

    for (let i = 0; i < additionalPlayers; i++) {
      try {
        // Distribuir jogadores entre as salas
        const roomId = roomIds[i % roomIds.length];

        const client = new Client(this.config.wsUrl);
        const startTime = Date.now();
        const room = await client.joinById(roomId);
        const latency = Date.now() - startTime;

        this.metrics.latencies.push(latency);
        this.metrics.playersConnected++;
        this.clients.push(client);

        room.onMessage("*", () => {
          this.metrics.messagesReceived++;
        });

        room.onError((code, message) => {
          this.metrics.errors.push(`Player error: ${code} - ${message}`);
        });

        process.stdout.write(
          `\r  Jogadores conectados: ${this.metrics.playersConnected + this.metrics.roomsCreated}/${this.config.totalPlayers}`
        );

        await this.delay(this.config.rampUpDelayMs);
      } catch (error) {
        this.metrics.playersFailed++;
        const errorMsg = error instanceof Error ? error.message : String(error);
        if (!this.metrics.errors.includes(errorMsg)) {
          this.metrics.errors.push(`Player join failed: ${errorMsg}`);
        }
      }
    }
    console.log();
  }

  private async simulateGameplay(): Promise<void> {
    console.log(`  Simulando movimento por ${this.config.testDurationMs / 1000}s...`);

    // Iniciar movimento para cada sala
    for (const [roomId, room] of this.rooms) {
      const interval = setInterval(() => {
        if (!this.running) return;

        try {
          // Simular movimento aleatório
          room.send("player_move", {
            x: Math.random() * 800,
            y: Math.random() * 600,
            vx: (Math.random() - 0.5) * 10,
            vy: (Math.random() - 0.5) * 10,
          });
          this.metrics.messagesSent++;
        } catch {
          // Ignora erros de envio
        }
      }, this.config.movementIntervalMs);

      this.movementIntervals.push(interval);
    }

    // Aguardar duração do teste
    const startTime = Date.now();
    while (Date.now() - startTime < this.config.testDurationMs && this.running) {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const remaining = Math.floor((this.config.testDurationMs - (Date.now() - startTime)) / 1000);

      // Mostrar progresso e métricas em tempo real
      const lastMetric = this.metrics.serverMetrics[this.metrics.serverMetrics.length - 1];
      const cpuInfo = lastMetric ? `CPU: ${lastMetric.cpu.toFixed(1)}%` : "CPU: --";
      const memInfo = lastMetric ? `RAM: ${lastMetric.memory}MB` : "RAM: --";

      process.stdout.write(
        `\r  ⏱️  ${elapsed}s | ${cpuInfo} | ${memInfo} | Msgs: ${this.metrics.messagesSent} enviadas, ${this.metrics.messagesReceived} recebidas | Restante: ${remaining}s    `
      );

      await this.delay(1000);
    }
    console.log();
  }

  private async cleanup(): Promise<void> {
    console.log("\n🧹 Limpando conexões...");

    // Parar intervalos de movimento
    for (const interval of this.movementIntervals) {
      clearInterval(interval);
    }

    // Deixar salas
    for (const [, room] of this.rooms) {
      try {
        await room.leave();
      } catch {
        // Ignora erros ao sair
      }
    }

    this.rooms.clear();
    this.clients = [];
  }

  private printResults(): void {
    const duration = (this.metrics.endTime - this.metrics.startTime) / 1000;
    const avgLatency =
      this.metrics.latencies.length > 0
        ? this.metrics.latencies.reduce((a, b) => a + b, 0) / this.metrics.latencies.length
        : 0;
    const maxLatency =
      this.metrics.latencies.length > 0 ? Math.max(...this.metrics.latencies) : 0;
    const minLatency =
      this.metrics.latencies.length > 0 ? Math.min(...this.metrics.latencies) : 0;

    // Calcular métricas de servidor
    const avgCpu =
      this.metrics.serverMetrics.length > 0
        ? this.metrics.serverMetrics.reduce((a, b) => a + b.cpu, 0) /
          this.metrics.serverMetrics.length
        : 0;
    const maxCpu =
      this.metrics.serverMetrics.length > 0
        ? Math.max(...this.metrics.serverMetrics.map((m) => m.cpu))
        : 0;
    const avgMemory =
      this.metrics.serverMetrics.length > 0
        ? this.metrics.serverMetrics.reduce((a, b) => a + b.memory, 0) /
          this.metrics.serverMetrics.length
        : 0;
    const maxMemory =
      this.metrics.serverMetrics.length > 0
        ? Math.max(...this.metrics.serverMetrics.map((m) => m.memory))
        : 0;

    console.log("\n" + "=".repeat(60));
    console.log("📊 RESULTADOS DO TESTE");
    console.log("=".repeat(60));

    console.log("\n📦 Salas:");
    console.log(`   Criadas: ${this.metrics.roomsCreated}`);
    console.log(`   Falhas: ${this.metrics.roomsFailed}`);
    console.log(
      `   Taxa de sucesso: ${((this.metrics.roomsCreated / this.config.maxRooms) * 100).toFixed(1)}%`
    );

    console.log("\n👥 Jogadores:");
    const totalConnected = this.metrics.playersConnected + this.metrics.roomsCreated;
    console.log(`   Conectados: ${totalConnected}`);
    console.log(`   Falhas: ${this.metrics.playersFailed}`);
    console.log(
      `   Taxa de sucesso: ${((totalConnected / this.config.totalPlayers) * 100).toFixed(1)}%`
    );

    console.log("\n📬 Mensagens:");
    console.log(`   Enviadas: ${this.metrics.messagesSent}`);
    console.log(`   Recebidas: ${this.metrics.messagesReceived}`);
    console.log(`   Taxa: ${(this.metrics.messagesSent / duration).toFixed(1)} msg/s enviadas`);

    console.log("\n⏱️  Latência de conexão:");
    console.log(`   Média: ${avgLatency.toFixed(1)}ms`);
    console.log(`   Mínima: ${minLatency}ms`);
    console.log(`   Máxima: ${maxLatency}ms`);

    console.log("\n💻 Uso de recursos do servidor:");
    console.log(`   CPU média: ${avgCpu.toFixed(1)}%`);
    console.log(`   CPU máxima: ${maxCpu.toFixed(1)}%`);
    console.log(`   RAM média: ${avgMemory.toFixed(0)}MB`);
    console.log(`   RAM máxima: ${maxMemory.toFixed(0)}MB`);

    // Verificar limites para 2GB/2 núcleos
    console.log("\n🎯 Análise para ambiente 2GB/2 núcleos:");
    const memoryLimit = 2048; // 2GB em MB
    const cpuLimit = 100; // 100% de 2 núcleos = 200% total

    if (maxMemory > memoryLimit * 0.8) {
      console.log(`   ⚠️  ATENÇÃO: Uso de RAM próximo do limite (${maxMemory}MB / ${memoryLimit}MB)`);
    } else if (maxMemory > memoryLimit * 0.6) {
      console.log(`   ⚡ Uso de RAM moderado (${maxMemory}MB / ${memoryLimit}MB)`);
    } else {
      console.log(`   ✅ Uso de RAM saudável (${maxMemory}MB / ${memoryLimit}MB)`);
    }

    if (maxCpu > cpuLimit * 0.8) {
      console.log(`   ⚠️  ATENÇÃO: Uso de CPU elevado (${maxCpu.toFixed(1)}%)`);
    } else if (maxCpu > cpuLimit * 0.5) {
      console.log(`   ⚡ Uso de CPU moderado (${maxCpu.toFixed(1)}%)`);
    } else {
      console.log(`   ✅ Uso de CPU saudável (${maxCpu.toFixed(1)}%)`);
    }

    // Recomendações
    console.log("\n📝 Recomendações:");
    if (maxMemory > memoryLimit * 0.7 || maxCpu > cpuLimit * 0.7) {
      const recommendedRooms = Math.floor(
        this.metrics.roomsCreated * 0.7 * (memoryLimit / maxMemory)
      );
      const recommendedPlayers = Math.floor(
        totalConnected * 0.7 * (memoryLimit / maxMemory)
      );
      console.log(`   • Limite seguro: ~${recommendedRooms} salas`);
      console.log(`   • Limite seguro: ~${recommendedPlayers} jogadores`);
    } else {
      console.log(`   • Sistema suporta a carga testada com folga`);
      console.log(`   • Pode aumentar para ~${Math.floor(this.metrics.roomsCreated * 1.5)} salas`);
      console.log(`   • Pode aumentar para ~${Math.floor(totalConnected * 1.5)} jogadores`);
    }

    if (this.metrics.errors.length > 0) {
      console.log("\n❌ Erros encontrados:");
      // Mostrar apenas erros únicos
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
    config.wsUrl = args.serverUrl.replace("http://", "ws://").replace("https://", "wss://");
  }

  const tester = new LoadTester(config);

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
