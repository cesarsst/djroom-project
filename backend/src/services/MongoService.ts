import { MongoClient, Db, Collection, Document } from "mongodb";

/**
 * MongoService - Serviço de persistência de dados
 *
 * Responsabilidades:
 * - Conexão e gerenciamento do cliente MongoDB
 * - Acesso às collections do banco de dados
 * - Health check e reconexão automática
 */
export class MongoService {
  private client: MongoClient;
  private db: Db | null = null;
  private isConnected = false;
  private readonly dbName: string;

  constructor(mongoUrl: string, dbName: string = "gamedb") {
    this.client = new MongoClient(mongoUrl, {
      maxPoolSize: 10,
      minPoolSize: 2,
      maxIdleTimeMS: 30000,
      connectTimeoutMS: 10000,
      serverSelectionTimeoutMS: 10000,
    });
    this.dbName = dbName;

    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    this.client.on("connectionPoolCreated", () => {
      console.log("[MongoDB] Connection pool created");
    });

    this.client.on("connectionPoolClosed", () => {
      console.log("[MongoDB] Connection pool closed");
      this.isConnected = false;
    });

    this.client.on("error", (err) => {
      console.error("[MongoDB] Client error:", err);
      this.isConnected = false;
    });
  }

  /**
   * Conecta ao MongoDB
   */
  async connect(): Promise<void> {
    try {
      await this.client.connect();
      this.db = this.client.db(this.dbName);
      this.isConnected = true;
      console.log(`[MongoDB] Connected to database: ${this.dbName}`);
    } catch (error) {
      console.error("[MongoDB] Connection failed:", error);
      throw error;
    }
  }

  /**
   * Fecha a conexão com o MongoDB
   */
  async close(): Promise<void> {
    try {
      await this.client.close();
      this.isConnected = false;
      this.db = null;
      console.log("[MongoDB] Connection closed");
    } catch (error) {
      console.error("[MongoDB] Error closing connection:", error);
    }
  }

  /**
   * Retorna a instância do banco de dados
   */
  getDb(): Db {
    if (!this.db) {
      throw new Error(
        "[MongoDB] Database not connected. Call connect() first."
      );
    }
    return this.db;
  }

  /**
   * Retorna uma collection específica
   */
  getCollection<T extends Document = Document>(name: string): Collection<T> {
    return this.getDb().collection<T>(name);
  }

  /**
   * Verifica se está conectado
   */
  isReady(): boolean {
    return this.isConnected && this.db !== null;
  }

  /**
   * Health check - tenta executar um ping no banco
   */
  async ping(): Promise<boolean> {
    try {
      if (!this.db) {
        return false;
      }
      await this.db.command({ ping: 1 });
      return true;
    } catch (error) {
      console.error("[MongoDB] Ping failed:", error);
      return false;
    }
  }

  /**
   * Retorna o cliente MongoDB para operações avançadas
   */
  getClient(): MongoClient {
    return this.client;
  }
}
