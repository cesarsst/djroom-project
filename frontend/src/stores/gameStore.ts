import { defineStore } from "pinia";
import { ref } from "vue";
import * as Colyseus from "colyseus.js";

interface Player {
  id: string;
  nickname: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  isHost: boolean;
}

interface SceneryItem {
  id: string;
  spriteKey: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  effects: Array<{
    type: string;
    options: string;
  }>;
}

export const useGameStore = defineStore("game", () => {
  let wsUrl = import.meta.env.VITE_WS_URL || "ws://localhost:3000";
  let client: Colyseus.Client | null = null;
  const room = ref<Colyseus.Room | null>(null);
  const roomId = ref<string>("");
  const isHost = ref(false);
  const isStreaming = ref(false);
  const players = ref<Player[]>([]);
  const sceneryItems = ref<SceneryItem[]>([]);
  const instanceUrl = ref<string>("");

  const apiBaseUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";

  /**
   * Connect to a Colyseus room
   * @param existingRoomId  Optional room ID to join, if not provided, a new room is created
   * @param nickname Optional nickname for the player
   * @returns Promise that resolves when connected
   */
  const connectToRoom = async (existingRoomId?: string, nickname?: string) => {
    console.log(
      `[GameStore] connectToRoom called with nickname: "${nickname}"`
    );

    // Force disconnect any existing connection
    if (room.value) {
      console.log(
        "[GameStore] Disconnecting existing room before reconnecting"
      );
      try {
        room.value.leave();
      } catch (e) {
        console.warn("[GameStore] Error leaving previous room:", e);
      }
      room.value = null;
    }

    // Clear previous state before connecting
    players.value = [];
    sceneryItems.value = [];
    isStreaming.value = false;
    roomId.value = "";
    isHost.value = false;
    client = null; // Force new client creation
    console.log("[GameStore] Cleared previous state before connecting");

    try {
      if (existingRoomId) {
        console.log(`[GameStore] Verifying room ${existingRoomId} exists`);

        try {
          const response = await fetch(
            `${apiBaseUrl}/api/discover/${existingRoomId}`
          );

          if (!response.ok) {
            if (response.status === 404) {
              throw new Error("Room not found. It may have been closed.");
            }
            throw new Error(`Failed to discover room: ${response.statusText}`);
          }

          const discoveryData = await response.json();
          console.log(`[GameStore] Room found on instance:`, discoveryData);

          const discoveredUrl =
            discoveryData.url || discoveryData.instance?.publicUrl;

          if (discoveredUrl) {
            console.log(
              `[GameStore] Connecting directly to instance at ${discoveredUrl}`
            );

            const wsInstanceUrl = discoveredUrl.replace(/^http/, "ws");
            instanceUrl.value = wsInstanceUrl;
            // Always create NEW client instance
            const instanceClient = new Colyseus.Client(wsInstanceUrl);

            console.log(`[GameStore] Joining room with options:`, { nickname });
            room.value = await instanceClient.joinById(existingRoomId, {
              nickname,
            });
          } else {
            console.warn(
              `[GameStore] No instance URL found, using nginx load balancer`
            );
            // Always create NEW client instance
            client = new Colyseus.Client(wsUrl);
            console.log(`[GameStore] Joining room with options:`, { nickname });
            room.value = await client.joinById(existingRoomId, { nickname });
          }
        } catch (error) {
          console.error(`[GameStore] Discovery failed:`, error);
          throw error;
        }
      } else {
        console.log("[GameStore] Creating new room via nginx load balancer");
        // Always create NEW client instance
        client = new Colyseus.Client(wsUrl);
        console.log(`[GameStore] Creating room with options:`, { nickname });
        room.value = await client.create("game_room", { nickname });
        isHost.value = true;

        // After creating room, discover which instance it was created on
        console.log(
          `[GameStore] Discovering instance for created room ${room.value.id}`
        );
        try {
          const response = await fetch(
            `${apiBaseUrl}/api/discover/${room.value.id}`
          );

          if (response.ok) {
            const discoveryData = await response.json();
            const discoveredUrl =
              discoveryData.url || discoveryData.instance?.publicUrl;

            if (discoveredUrl) {
              const wsInstanceUrl = discoveredUrl.replace(/^http/, "ws");
              instanceUrl.value = wsInstanceUrl;
              console.log(
                `[GameStore] HOST will use instance URL: ${wsInstanceUrl}`
              );
            } else {
              // Fallback to nginx URL
              instanceUrl.value = wsUrl;
              console.warn(
                `[GameStore] No instance URL discovered, using nginx: ${wsUrl}`
              );
            }
          } else {
            // Fallback to nginx URL
            instanceUrl.value = wsUrl;
            console.warn(`[GameStore] Discovery failed, using nginx: ${wsUrl}`);
          }
        } catch (error) {
          // Fallback to nginx URL
          instanceUrl.value = wsUrl;
          console.warn(`[GameStore] Discovery error, using nginx:`, error);
        }
      }

      roomId.value = room.value.id;

      // Setup message handlers BEFORE state listeners to catch early messages
      setupStateListeners();

      console.log("Connected to room:", roomId.value);
    } catch (error) {
      console.error("Error connecting to room:", error);
      throw error;
    }
  };

  /**
   * Setup state listeners for the room - Colyseus state changes
   * @returns
   */
  const setupStateListeners = () => {
    if (!room.value) return;

    // Register message handlers to catch messages sent immediately after join
    room.value.onMessage("player_joined", (message) => {
      console.log("Player joined:", message);
    });

    room.value.onMessage("new_host", (message) => {
      console.log("New host:", message);
      if (message.hostId === room.value?.sessionId) {
        isHost.value = true;
      }
    });

    // Listen for isStreaming changes
    room.value.state.listen("isStreaming", (value: boolean) => {
      console.log(`[GameStore] isStreaming changed to: ${value}`);
      isStreaming.value = value;
    });

    room.value.state.players.onAdd((player: any, _sessionId: string) => {
      updatePlayers();
      player.onChange(() => {
        updatePlayers();
      });
    });

    room.value.state.players.onRemove((_player: any, _sessionId: string) => {
      updatePlayers();
    });

    room.value.state.sceneryItems.onAdd((item: any, _key: string) => {
      updateSceneryItems();
      item.onChange(() => {
        updateSceneryItems();
      });
    });

    room.value.state.sceneryItems.onRemove((_item: any, _key: string) => {
      updateSceneryItems();
    });

    updateSceneryItems();
    updatePlayers();
  };

  /**
   * Update players array from room state
   */
  const updatePlayers = () => {
    if (!room.value) return;

    players.value = Array.from(room.value.state.players.entries()).map(
      (entry: any) => {
        const [id, player] = entry;
        console.log(
          `[GameStore] Player ${id} - nickname: "${player.nickname}"`
        );
        return {
          id,
          nickname: player.nickname,
          x: player.x,
          y: player.y,
          vx: player.vx,
          vy: player.vy,
          isHost: player.isHost,
        };
      }
    );
  };

  /**
   * Update scenery items array from room state
   */
  const updateSceneryItems = () => {
    if (!room.value) return;

    sceneryItems.value = Array.from(
      room.value.state.sceneryItems.entries()
    ).map((entry: any) => {
      const [id, item] = entry;
      return {
        id,
        spriteKey: item.spriteKey,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        rotation: item.rotation,
        effects: item.effects,
      };
    });
  };

  /**
   * Send player move message to the room
   */
  const sendPlayerMove = (x: number, y: number, vx: number, vy: number) => {
    if (room.value && room.value.connection && room.value.connection.isOpen) {
      room.value.send("player_move", { x, y, vx, vy });
    }
  };

  /**
   * Fetch available rooms from the API
   * @returns Promise resolving to an array of room info
   */
  const fetchAvailableRooms: () => Promise<any[]> = async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/api/rooms`);
      if (!response.ok) {
        throw new Error(`Failed to fetch rooms: ${response.statusText}`);
      }

      const data = await response.json();
      return data.rooms || [];
    } catch (error) {
      console.error("[GameStore] Error fetching available rooms:", error);
      return [];
    }
  };

  /**
   * Disconnect from the current room
   */
  const disconnect = () => {
    // Disconnect room
    if (room.value) {
      room.value.leave();
      room.value = null;
    }

    // Clear all state
    roomId.value = "";
    isHost.value = false;
    isStreaming.value = false;
    players.value = [];
    sceneryItems.value = [];
    instanceUrl.value = "";

    // Clear client reference
    client = null;

    console.log("[GameStore] Disconnected and cleared all state");
  };

  return {
    room,
    roomId,
    instanceUrl,
    isHost,
    isStreaming,
    players,
    sceneryItems,
    connectToRoom,
    sendPlayerMove,
    fetchAvailableRooms,
    disconnect,
  };
});
