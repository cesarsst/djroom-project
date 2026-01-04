import Redis from 'ioredis';

export interface RoomMediaInfo {
  roomId: string;
  mediaServerUrl: string;
  hostSessionId: string | null;
  isStreaming: boolean;
  createdAt: number;
}

export class RedisService {
  private client: Redis;
  private subscriber: Redis;
  private readonly KEY_PREFIX = 'media:';
  private readonly ROOM_TTL = 3600; // 1 hour

  constructor(redisUrl: string) {
    this.client = new Redis(redisUrl);
    this.subscriber = new Redis(redisUrl);

    this.client.on('error', (err) => {
      console.error('[RedisService] Client error:', err);
    });

    this.client.on('connect', () => {
      console.log('[RedisService] Connected to Redis');
    });
  }

  private roomKey(roomId: string): string {
    return `${this.KEY_PREFIX}room:${roomId}`;
  }

  private consumersKey(roomId: string): string {
    return `${this.KEY_PREFIX}room:${roomId}:consumers`;
  }

  async registerRoom(
    roomId: string,
    mediaServerUrl: string
  ): Promise<void> {
    const key = this.roomKey(roomId);
    const info: RoomMediaInfo = {
      roomId,
      mediaServerUrl,
      hostSessionId: null,
      isStreaming: false,
      createdAt: Date.now(),
    };

    await this.client.set(key, JSON.stringify(info), 'EX', this.ROOM_TTL);
    console.log(`[RedisService] Room ${roomId} registered with media server ${mediaServerUrl}`);
  }

  async getRoomInfo(roomId: string): Promise<RoomMediaInfo | null> {
    const key = this.roomKey(roomId);
    const data = await this.client.get(key);

    if (!data) return null;

    try {
      return JSON.parse(data) as RoomMediaInfo;
    } catch {
      return null;
    }
  }

  async setHostSession(roomId: string, sessionId: string): Promise<void> {
    const info = await this.getRoomInfo(roomId);
    if (!info) {
      throw new Error(`Room ${roomId} not found`);
    }

    info.hostSessionId = sessionId;
    info.isStreaming = true;

    const key = this.roomKey(roomId);
    await this.client.set(key, JSON.stringify(info), 'EX', this.ROOM_TTL);
    console.log(`[RedisService] Host session ${sessionId} set for room ${roomId}`);
  }

  async clearHostSession(roomId: string): Promise<void> {
    const info = await this.getRoomInfo(roomId);
    if (!info) return;

    info.hostSessionId = null;
    info.isStreaming = false;

    const key = this.roomKey(roomId);
    await this.client.set(key, JSON.stringify(info), 'EX', this.ROOM_TTL);
    console.log(`[RedisService] Host session cleared for room ${roomId}`);
  }

  async addConsumer(roomId: string, sessionId: string): Promise<void> {
    const key = this.consumersKey(roomId);
    await this.client.sadd(key, sessionId);
    await this.client.expire(key, this.ROOM_TTL);
    console.log(`[RedisService] Consumer ${sessionId} added to room ${roomId}`);
  }

  async removeConsumer(roomId: string, sessionId: string): Promise<void> {
    const key = this.consumersKey(roomId);
    await this.client.srem(key, sessionId);
    console.log(`[RedisService] Consumer ${sessionId} removed from room ${roomId}`);
  }

  async getConsumers(roomId: string): Promise<string[]> {
    const key = this.consumersKey(roomId);
    return await this.client.smembers(key);
  }

  async unregisterRoom(roomId: string): Promise<void> {
    const roomKey = this.roomKey(roomId);
    const consumersKey = this.consumersKey(roomId);

    await this.client.del(roomKey, consumersKey);
    console.log(`[RedisService] Room ${roomId} unregistered`);
  }

  async isRoomStreaming(roomId: string): Promise<boolean> {
    const info = await this.getRoomInfo(roomId);
    return info?.isStreaming ?? false;
  }

  async refreshRoomTTL(roomId: string): Promise<void> {
    const key = this.roomKey(roomId);
    await this.client.expire(key, this.ROOM_TTL);
  }

  async getAllRooms(): Promise<RoomMediaInfo[]> {
    const pattern = `${this.KEY_PREFIX}room:*`;
    const keys = await this.client.keys(pattern);

    // Filter out consumer keys
    const roomKeys = keys.filter((k) => !k.includes(':consumers'));

    const rooms: RoomMediaInfo[] = [];
    for (const key of roomKeys) {
      const data = await this.client.get(key);
      if (data) {
        try {
          rooms.push(JSON.parse(data));
        } catch {
          // Ignore invalid data
        }
      }
    }

    return rooms;
  }

  async close(): Promise<void> {
    await this.subscriber.quit();
    await this.client.quit();
    console.log('[RedisService] Connections closed');
  }
}

export default RedisService;
