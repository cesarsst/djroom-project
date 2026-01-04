import * as mediasoup from 'mediasoup';
import type {
  Worker,
  Router,
  WebRtcTransport,
  Producer,
  Consumer,
  RtpCapabilities,
  RtpParameters,
  DtlsParameters,
  MediaKind,
} from 'mediasoup/node/lib/types';
import { config } from '../config/mediasoup.config';
import type { RoomState } from '../types';

export class MediasoupService {
  private workers: Worker[] = [];
  private nextWorkerIndex = 0;
  private rooms: Map<string, RoomState> = new Map();

  async initialize(): Promise<void> {
    console.log(`[MediasoupService] Creating ${config.numWorkers} workers...`);

    for (let i = 0; i < config.numWorkers; i++) {
      const worker = await this.createWorker();
      this.workers.push(worker);
      console.log(`[MediasoupService] Worker ${i + 1}/${config.numWorkers} created (pid: ${worker.pid})`);
    }

    console.log(`[MediasoupService] All ${this.workers.length} workers created successfully`);
  }

  private async createWorker(): Promise<Worker> {
    const worker = await mediasoup.createWorker(config.worker);

    worker.on('died', (error) => {
      console.error(`[MediasoupService] Worker died (pid: ${worker.pid})`, error);
      // Remove dead worker and create a new one
      const index = this.workers.indexOf(worker);
      if (index !== -1) {
        this.workers.splice(index, 1);
      }
      // Create replacement worker
      this.createWorker().then((newWorker) => {
        this.workers.push(newWorker);
        console.log(`[MediasoupService] Replacement worker created (pid: ${newWorker.pid})`);
      });
    });

    return worker;
  }

  private getNextWorker(): Worker {
    const worker = this.workers[this.nextWorkerIndex];
    this.nextWorkerIndex = (this.nextWorkerIndex + 1) % this.workers.length;
    return worker;
  }

  async getOrCreateRoom(roomId: string): Promise<RoomState> {
    let room = this.rooms.get(roomId);

    if (!room) {
      const worker = this.getNextWorker();
      const router = await worker.createRouter(config.router);

      room = {
        roomId,
        router,
        producerTransport: null,
        consumerTransports: new Map(),
        producers: new Map(),
        consumers: new Map(),
        hostSessionId: null,
      };

      this.rooms.set(roomId, room);
      console.log(`[MediasoupService] Room ${roomId} created with router ${router.id}`);
    }

    return room;
  }

  getRoom(roomId: string): RoomState | undefined {
    return this.rooms.get(roomId);
  }

  getRouterCapabilities(roomId: string): RtpCapabilities | null {
    const room = this.rooms.get(roomId);
    return room ? room.router.rtpCapabilities : null;
  }

  async createWebRtcTransport(roomId: string): Promise<WebRtcTransport> {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new Error(`Room ${roomId} not found`);
    }

    const transport = await room.router.createWebRtcTransport(config.webRtcTransport);

    // Log transport ICE candidates for debugging
    console.log(`[MediasoupService] Transport ${transport.id} created with ICE candidates:`,
      transport.iceCandidates.map(c => `${c.protocol}://${c.ip}:${c.port}`));

    transport.on('dtlsstatechange', (dtlsState) => {
      console.log(`[MediasoupService] Transport ${transport.id} DTLS state: ${dtlsState}`);
      if (dtlsState === 'closed') {
        transport.close();
      }
    });

    transport.on('icestatechange', (iceState) => {
      console.log(`[MediasoupService] Transport ${transport.id} ICE state: ${iceState}`);
    });

    transport.on('@close', () => {
      console.log(`[MediasoupService] Transport ${transport.id} closed`);
    });

    return transport;
  }

  async createProducerTransport(roomId: string, sessionId: string): Promise<WebRtcTransport> {
    const room = await this.getOrCreateRoom(roomId);

    // Only one producer transport per room (host only)
    if (room.producerTransport) {
      throw new Error('Producer transport already exists for this room');
    }

    const transport = await this.createWebRtcTransport(roomId);
    room.producerTransport = transport;
    room.hostSessionId = sessionId;

    console.log(`[MediasoupService] Producer transport created for room ${roomId}, session ${sessionId}`);
    return transport;
  }

  async createConsumerTransport(roomId: string, sessionId: string): Promise<WebRtcTransport> {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new Error(`Room ${roomId} not found`);
    }

    const transport = await this.createWebRtcTransport(roomId);
    room.consumerTransports.set(sessionId, transport);

    console.log(`[MediasoupService] Consumer transport created for room ${roomId}, session ${sessionId}`);
    return transport;
  }

  async connectTransport(
    roomId: string,
    transportId: string,
    dtlsParameters: DtlsParameters
  ): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new Error(`Room ${roomId} not found`);
    }

    // Check producer transport
    if (room.producerTransport?.id === transportId) {
      await room.producerTransport.connect({ dtlsParameters });
      console.log(`[MediasoupService] Producer transport connected for room ${roomId}`);
      return;
    }

    // Check consumer transports
    for (const [, transport] of room.consumerTransports) {
      if (transport.id === transportId) {
        await transport.connect({ dtlsParameters });
        console.log(`[MediasoupService] Consumer transport ${transportId} connected for room ${roomId}`);
        return;
      }
    }

    throw new Error(`Transport ${transportId} not found in room ${roomId}`);
  }

  async produce(
    roomId: string,
    transportId: string,
    kind: MediaKind,
    rtpParameters: RtpParameters
  ): Promise<Producer> {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new Error(`Room ${roomId} not found`);
    }

    if (!room.producerTransport || room.producerTransport.id !== transportId) {
      throw new Error('Invalid producer transport');
    }

    const producer = await room.producerTransport.produce({ kind, rtpParameters });
    room.producers.set(producer.id, producer);

    producer.on('transportclose', () => {
      console.log(`[MediasoupService] Producer ${producer.id} transport closed`);
      room.producers.delete(producer.id);
    });

    // Monitor producer score (indicates RTP data quality)
    producer.on('score', (score) => {
      console.log(`[MediasoupService] Producer ${producer.id} (${kind}) score:`, score);
    });

    // Log when producer is paused/resumed
    producer.observer.on('pause', () => {
      console.log(`[MediasoupService] Producer ${producer.id} (${kind}) paused`);
    });

    producer.observer.on('resume', () => {
      console.log(`[MediasoupService] Producer ${producer.id} (${kind}) resumed`);
    });

    // Get initial stats after a delay to check if data is flowing
    setTimeout(async () => {
      try {
        const stats = await producer.getStats();
        console.log(`[MediasoupService] Producer ${producer.id} (${kind}) stats:`, {
          paused: producer.paused,
          closed: producer.closed,
          statsCount: stats.length,
        });
        // Log RTP stats from the array
        for (const stat of stats) {
          console.log(`[MediasoupService] Producer ${producer.id} RTP stats:`, {
            ssrc: stat.ssrc,
            packetCount: stat.packetCount,
            byteCount: stat.byteCount,
            bitrate: stat.bitrate,
            jitter: stat.jitter,
          });
        }
      } catch (e) {
        console.log(`[MediasoupService] Could not get producer stats: ${e}`);
      }
    }, 3000);

    console.log(`[MediasoupService] Producer created: ${producer.id} (${kind}) for room ${roomId}`);
    return producer;
  }

  async consume(
    roomId: string,
    transportId: string,
    producerId: string,
    rtpCapabilities: RtpCapabilities
  ): Promise<Consumer> {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new Error(`Room ${roomId} not found`);
    }

    const producer = room.producers.get(producerId);
    if (!producer) {
      throw new Error(`Producer ${producerId} not found`);
    }

    // Find the consumer transport
    let consumerTransport: WebRtcTransport | undefined;
    for (const [, transport] of room.consumerTransports) {
      if (transport.id === transportId) {
        consumerTransport = transport;
        break;
      }
    }

    if (!consumerTransport) {
      throw new Error(`Consumer transport ${transportId} not found`);
    }

    // Check if router can consume
    if (!room.router.canConsume({ producerId, rtpCapabilities })) {
      throw new Error('Cannot consume: incompatible RTP capabilities');
    }

    const consumer = await consumerTransport.consume({
      producerId,
      rtpCapabilities,
      paused: true, // Start paused, client will resume
    });

    room.consumers.set(consumer.id, consumer);

    consumer.on('transportclose', () => {
      console.log(`[MediasoupService] Consumer ${consumer.id} transport closed`);
      room.consumers.delete(consumer.id);
    });

    consumer.on('producerclose', () => {
      console.log(`[MediasoupService] Consumer ${consumer.id} producer closed`);
      room.consumers.delete(consumer.id);
    });

    // Monitor consumer score
    consumer.on('score', (score) => {
      console.log(`[MediasoupService] Consumer ${consumer.id} (${consumer.kind}) score:`, score);
    });

    // Monitor layers changes (for simulcast)
    consumer.on('layerschange', (layers) => {
      console.log(`[MediasoupService] Consumer ${consumer.id} layers changed:`, layers);
    });

    console.log(`[MediasoupService] Consumer created: ${consumer.id} for producer ${producerId} (paused: ${consumer.paused})`);
    return consumer;
  }

  async resumeConsumer(roomId: string, consumerId: string): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) {
      throw new Error(`Room ${roomId} not found`);
    }

    const consumer = room.consumers.get(consumerId);
    if (!consumer) {
      throw new Error(`Consumer ${consumerId} not found`);
    }

    await consumer.resume();
    console.log(`[MediasoupService] Consumer ${consumerId} resumed`);
  }

  closeProducer(roomId: string, producerId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;

    const producer = room.producers.get(producerId);
    if (producer) {
      producer.close();
      room.producers.delete(producerId);
      console.log(`[MediasoupService] Producer ${producerId} closed`);
    }
  }

  closeAllProducers(roomId: string): string[] {
    const room = this.rooms.get(roomId);
    if (!room) return [];

    const closedProducerIds: string[] = [];

    for (const [producerId, producer] of room.producers) {
      producer.close();
      closedProducerIds.push(producerId);
      console.log(`[MediasoupService] Producer ${producerId} closed (stop-all)`);
    }

    room.producers.clear();

    // Close producer transport to allow re-creation
    if (room.producerTransport) {
      room.producerTransport.close();
      room.producerTransport = null;
      console.log(`[MediasoupService] Producer transport closed for room ${roomId}`);
    }

    // Clear host session
    room.hostSessionId = null;

    console.log(`[MediasoupService] All ${closedProducerIds.length} producers closed for room ${roomId}`);
    return closedProducerIds;
  }

  getProducers(roomId: string): Producer[] {
    const room = this.rooms.get(roomId);
    return room ? Array.from(room.producers.values()) : [];
  }

  closeRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;

    // Close all consumers
    for (const consumer of room.consumers.values()) {
      consumer.close();
    }

    // Close all producers
    for (const producer of room.producers.values()) {
      producer.close();
    }

    // Close all consumer transports
    for (const transport of room.consumerTransports.values()) {
      transport.close();
    }

    // Close producer transport
    if (room.producerTransport) {
      room.producerTransport.close();
    }

    // Close router
    room.router.close();

    this.rooms.delete(roomId);
    console.log(`[MediasoupService] Room ${roomId} closed and cleaned up`);
  }

  removeConsumer(roomId: string, sessionId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;

    // Close consumer transport for this session
    const transport = room.consumerTransports.get(sessionId);
    if (transport) {
      transport.close();
      room.consumerTransports.delete(sessionId);
      console.log(`[MediasoupService] Consumer transport closed for session ${sessionId}`);
    }
  }

  async close(): Promise<void> {
    // Close all rooms
    for (const roomId of this.rooms.keys()) {
      this.closeRoom(roomId);
    }

    // Close all workers
    for (const worker of this.workers) {
      worker.close();
    }

    this.workers = [];
    console.log('[MediasoupService] All workers closed');
  }

  getStats(): {
    workers: number;
    rooms: number;
    producers: number;
    consumers: number;
  } {
    let producers = 0;
    let consumers = 0;

    for (const room of this.rooms.values()) {
      producers += room.producers.size;
      consumers += room.consumers.size;
    }

    return {
      workers: this.workers.length,
      rooms: this.rooms.size,
      producers,
      consumers,
    };
  }
}

export default MediasoupService;
