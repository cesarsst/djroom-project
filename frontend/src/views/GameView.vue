<template>
  <div class="game-view">
    <!-- Header -->
    <div class="game-header">
      <div class="room-info">
        <span v-if="room.isHost.value" class="badge host-badge">HOST</span>
        <span class="room-id">
          Room: {{ room.roomId.value || "Connecting..." }}
        </span>
      </div>

      <div class="controls">
        <button @click="leaveRoom" class="btn btn-secondary">Leave Room</button>
      </div>
    </div>

    <!-- Game Container -->
    <div class="game-container">
      <!-- Game canvas -->
      <div ref="gameContainerRef" class="phaser-container"></div>

      <!-- Streaming Panel -->
      <div class="stream-panel-wrapper">
        <StreamPanel />
      </div>
    </div>

    <!-- Footer -->
    <div class="game-footer">
      <div class="players-list">
        <h3>Players ({{ room.playerCount.value }})</h3>
        <div class="players">
          <span
            v-for="player in room.players.value"
            :key="player.id"
            class="player-tag"
          >
            {{ player.isHost ? "👑" : "👤" }} {{ player.nickname }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useRoomConnection } from "../composables/useRoomConnection";
import { useGameLifecycle } from "../composables/useGameLifecycle";
import StreamPanel from "../components/StreamPanel.vue";

const router = useRouter();
const route = useRoute();

// Composables - well-defined responsibilities
const room = useRoomConnection();
const game = useGameLifecycle();

// Template refs
const gameContainerRef = ref<HTMLElement | null>(null);

/**
 * Initialize the game view
 */
onMounted(async () => {
  const roomId = route.params.roomId as string | undefined;

  try {
    console.log("[GameView] Initializing game view");

    // 1. Connect to room
    await room.connect(roomId);
    console.log(
      "[GameView] Connected - Role:",
      room.isHost.value ? "HOST" : "GUEST"
    );

    // 2. Initialize Phaser game
    game.setContainer(gameContainerRef.value);
    game.initialize();

    console.log("[GameView] Initialization complete");
  } catch (error) {
    console.error("[GameView] Failed to initialize:", error);
    handleConnectionError(error);
  }
});

/**
 * Handle connection errors
 */
const handleConnectionError = (error: unknown): void => {
  const errorMessage = (error as Error).message || String(error);

  if (
    errorMessage.includes("seat reservation expired") ||
    errorMessage.includes("Connection timeout")
  ) {
    alert("Connection timeout. The room may be busy. Please try again.");
  } else {
    alert("Failed to connect to room: " + errorMessage);
  }

  router.push({ name: "home" });
};

// ============================================================================
// NAVIGATION
// ============================================================================

/**
 * Leave room and return to home
 */
const leaveRoom = (): void => {
  router.push({ name: "home" });
};

// ============================================================================
// CLEANUP
// ============================================================================

/**
 * Cleanup on component unmount
 */
onUnmounted(() => {
  console.log("[GameView] Component unmounting - cleaning up");
  // Disconnect from room
  room.disconnect();

  console.log("[GameView] Cleanup complete");
});
</script>

<style scoped>
.game-view {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #1a1a2e;
  color: white;
}

.game-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 2rem;
  background: #16213e;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
}

.room-info {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.badge {
  padding: 0.25rem 0.75rem;
  border-radius: 1rem;
  font-size: 0.75rem;
  font-weight: 600;
}

.host-badge {
  background: #ffd700;
  color: #333;
}

.room-id {
  font-family: monospace;
  font-size: 0.9rem;
}

.controls {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.btn {
  padding: 0.5rem 1rem;
  border: none;
  border-radius: 0.5rem;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
}

.btn-secondary {
  background: #6c757d;
  color: white;
}

.btn-secondary:hover {
  background: #5a6268;
}

.game-container {
  flex: 1;
  display: flex;
  position: relative;
  overflow: hidden;
}

.phaser-container {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: center;
}

.stream-panel-wrapper {
  position: absolute;
  top: 1rem;
  right: 1rem;
  width: 400px;
  max-height: calc(100% - 2rem);
  overflow-y: auto;
  z-index: 10;
}

/* Scrollbar styling for stream panel */
.stream-panel-wrapper::-webkit-scrollbar {
  width: 6px;
}

.stream-panel-wrapper::-webkit-scrollbar-track {
  background: transparent;
}

.stream-panel-wrapper::-webkit-scrollbar-thumb {
  background: #444;
  border-radius: 3px;
}

.stream-panel-wrapper::-webkit-scrollbar-thumb:hover {
  background: #555;
}

.game-footer {
  padding: 1rem 2rem;
  background: #16213e;
  box-shadow: 0 -2px 10px rgba(0, 0, 0, 0.3);
}

.players-list h3 {
  margin: 0 0 0.5rem 0;
  font-size: 1rem;
}

.players {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.player-tag {
  padding: 0.25rem 0.75rem;
  background: #0f3460;
  border-radius: 1rem;
  font-size: 0.85rem;
}
</style>
