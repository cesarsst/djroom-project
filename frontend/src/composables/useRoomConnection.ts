import { ref, computed } from "vue";
import { useGameStore } from "../stores/gameStore";
import { useAuthStore } from "../stores/authStore";

/**
 * Composable to manage room connection state and operations
 * Handles connection, disconnection, and basic room state
 * Isolates Colyseus room logic from components
 */
export function useRoomConnection() {
  const gameStore = useGameStore();
  const authStore = useAuthStore();

  // Connection state
  const isConnecting = ref(false);
  const connectionError = ref<string | null>(null);

  // Computed properties from store
  const roomId = computed(() => gameStore.roomId);
  const isHost = computed(() => gameStore.isHost);
  const players = computed(() => gameStore.players);
  const playerCount = computed(() => players.value.length);
  const room = computed(() => gameStore.room);

  // Computed nickname - will be reactive to auth changes
  const currentNickname = computed(() =>
    authStore.isAuthenticated ? authStore.username : undefined
  );

  /**
   * Connect to a room (join existing or create new)
   * @param existingRoomId Optional room ID to join
   * @returns Promise that resolves when connected
   */
  const connect = async (existingRoomId?: string): Promise<void> => {
    isConnecting.value = true;
    connectionError.value = null;

    try {
      console.log(
        "[RoomConnection] Connecting to room:",
        existingRoomId || "new room"
      );

      // Get nickname from computed (reactive to auth changes)
      const nickname = currentNickname.value;
      console.log("[RoomConnection] Auth state:", {
        isAuthenticated: authStore.isAuthenticated,
        username: authStore.username,
        nickname: nickname,
      });
      console.log(
        "[RoomConnection] Using nickname:",
        nickname || "(none - will use session ID)"
      );

      const connectionTimeout = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("Connection timeout")), 50000);
      });

      const connection = gameStore.connectToRoom(existingRoomId, nickname);

      // Race between connection and timeout
      await Promise.race([connection, connectionTimeout]);

      console.log("[RoomConnection] Connected successfully");
      console.log("[RoomConnection] Room ID:", roomId.value);
      console.log("[RoomConnection] Is host:", isHost.value);
    } catch (error) {
      const errorMessage = (error as Error).message || String(error);
      console.error("[RoomConnection] Connection failed:", errorMessage);

      connectionError.value = errorMessage;
      throw error;
    } finally {
      isConnecting.value = false;
    }
  };

  /**
   * Disconnect from the current room
   */
  const disconnect = (): void => {
    console.log("[RoomConnection] Disconnecting from room");
    gameStore.disconnect();
    connectionError.value = null;
  };

  /**
   * Setup room message listeners
   * @param handlers Object containing message handlers
   */
  const setupMessageListeners = (handlers: {
    onPlayerJoined?: (message: any) => void;
    onNewHost?: (message: any) => void;
  }): void => {
    if (!room.value) {
      console.warn(
        "[RoomConnection] Cannot setup listeners - room not connected"
      );
      return;
    }

    console.log("[RoomConnection] Setting up message listeners");

    if (handlers.onPlayerJoined) {
      room.value.onMessage("player_joined", handlers.onPlayerJoined);
    }

    if (handlers.onNewHost) {
      room.value.onMessage("new_host", handlers.onNewHost);
    }
  };

  return {
    // State
    isConnecting,
    connectionError,
    roomId,
    isHost,
    players,
    playerCount,
    room,

    // Methods
    connect,
    disconnect,
    setupMessageListeners,
  };
}
