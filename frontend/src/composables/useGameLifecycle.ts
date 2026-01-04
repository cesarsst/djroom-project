import { ref, onUnmounted } from "vue";
import { useGameStore } from "../stores/gameStore";
import { initGame, destroyGame } from "../game/GameScene";

/**
 * Composable to manage Phaser game lifecycle
 * Handles initialization, destruction, and container management
 * Isolated game engine logic
 */
export function useGameLifecycle() {
  const gameStore = useGameStore();
  const gameContainer = ref<HTMLElement | null>(null);
  const isGameInitialized = ref(false);

  /**
   * Initialize Phaser game
   */
  const initialize = (): void => {
    if (!gameContainer.value) {
      console.error("[GameLifecycle] Game container not available");
      return;
    }

    if (isGameInitialized.value) {
      console.warn("[GameLifecycle] Game already initialized");
      return;
    }

    try {
      console.log("[GameLifecycle] Initializing Phaser game");
      initGame(gameContainer.value, gameStore);
      isGameInitialized.value = true;
      console.log("[GameLifecycle] Phaser game initialized successfully");
    } catch (error) {
      console.error("[GameLifecycle] Failed to initialize game:", error);
      throw error;
    }
  };

  /**
   * Destroy Phaser game and cleanup
   */
  const destroy = (): void => {
    if (!isGameInitialized.value) {
      console.log("[GameLifecycle] Game not initialized, skipping destroy");
      return;
    }

    try {
      console.log("[GameLifecycle] Destroying Phaser game");
      destroyGame();
      isGameInitialized.value = false;
      console.log("[GameLifecycle] Phaser game destroyed successfully");
    } catch (error) {
      console.error("[GameLifecycle] Error destroying game:", error);
    }
  };

  /**
   * Set game container reference
   */
  const setContainer = (element: HTMLElement | null): void => {
    gameContainer.value = element;
  };

  // Auto-cleanup on unmount
  onUnmounted(() => {
    destroy();
  });

  return {
    // State
    gameContainer,
    isGameInitialized,

    // Methods
    initialize,
    destroy,
    setContainer,
  };
}
