import Phaser from "phaser";
import { SpriteEffectsManager } from "./SpriteEffectsManager";
import type { AudioAnalysisData } from "../stores/audioAnalysisStore";

let game: Phaser.Game | null = null;
let currentScene: GameScene | null = null;

// Callback type for getting audio analysis data
type AudioDataCallback = () => AudioAnalysisData | null;

export class GameScene extends Phaser.Scene {
  private player?: Phaser.GameObjects.Rectangle;
  private playerLabel?: Phaser.GameObjects.Text;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private gameStore: any;
  private otherPlayers: Map<string, Phaser.GameObjects.Rectangle> = new Map();
  private otherPlayerLabels: Map<string, Phaser.GameObjects.Text> = new Map();
  private scenerySprites: Map<string, Phaser.GameObjects.Sprite> = new Map();
  private speed = 200;
  private effectsManager!: SpriteEffectsManager;
  private getAudioData: AudioDataCallback | null = null;

  constructor() {
    super({ key: "GameScene" });
  }

  init(data: any) {
    this.gameStore = data.gameStore;
    console.log("[GameScene] Initialized with gameStore:", this.gameStore);
    // Initialize audio analysis store
  }

  preload() {
    // Load scenery sprites
    // SVG will be loaded as an image (Phaser can handle SVG files)
    // Files in /public folder are served at root path in production
    this.load.image("sound_box", "/sprites/sound_box.svg");
    this.load.image("dj_controller", "/sprites/dj_controller.svg");
  }

  create() {
    // Initialize effects manager
    this.effectsManager = new SpriteEffectsManager(this);

    // Set background
    this.cameras.main.setBackgroundColor("#2d4a3e");

    // Layer 1: Create grid (bottom layer)
    this.createGrid();

    // Layer 2: Create scenery items (middle layer)
    this.createScenery();

    // Layer 3: Create players (top layer)
    this.player = this.add.rectangle(400, 300, 32, 32, 0x3498db);
    this.physics.add.existing(this.player);
    this.player.setDepth(100); // Ensure player is above scenery

    // Create player label (will be updated in setupPlayerSync)
    this.playerLabel = this.add.text(400, 280, "Loading...", {
      fontSize: "12px",
      color: "#ffffff",
      backgroundColor: "#000000",
      padding: { x: 4, y: 2 },
    });
    this.playerLabel.setOrigin(0.5, 1);
    this.playerLabel.setDepth(101);

    // Setup input
    this.cursors = this.input.keyboard?.createCursorKeys();
    if (this.input.keyboard) {
      this.keys = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
    }

    // Listen to player updates from server
    this.setupPlayerSync();

    // Listen to scenery updates from server
    this.setupScenerySync();
  }

  update() {
    if (!this.player || !this.cursors || !this.keys) return;

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    let vx = 0;
    let vy = 0;

    // Handle input
    if (this.cursors.left.isDown || this.keys.A.isDown) {
      vx = -this.speed;
    } else if (this.cursors.right.isDown || this.keys.D.isDown) {
      vx = this.speed;
    }

    if (this.cursors.up.isDown || this.keys.W.isDown) {
      vy = -this.speed;
    } else if (this.cursors.down.isDown || this.keys.S.isDown) {
      vy = this.speed;
    }

    body.setVelocity(vx, vy);

    // Update player label position
    if (this.playerLabel) {
      this.playerLabel.setPosition(this.player.x, this.player.y - 20);
    }

    // Send position to server
    if (this.gameStore && (vx !== 0 || vy !== 0)) {
      this.gameStore.sendPlayerMove(this.player.x, this.player.y, vx, vy);
    }

    // Update audio-reactive effects if we have audio data
    if (this.getAudioData && this.effectsManager) {
      const audioData = this.getAudioData();
      this.effectsManager.updateAudioReactiveEffects(audioData);
    }
  }

  /**
   * Set the callback to get audio analysis data
   * This allows external code to provide audio data to the scene
   */
  setAudioDataCallback(callback: AudioDataCallback | null): void {
    this.getAudioData = callback;
    console.log(
      "[GameScene] Audio data callback",
      callback ? "set" : "cleared"
    );
  }

  private createGrid() {
    const graphics = this.add.graphics();
    graphics.lineStyle(1, 0x00ff00, 0.1);
    graphics.setDepth(0); // Grid on bottom

    // Vertical lines
    for (let x = 0; x < 800; x += 25) {
      graphics.lineBetween(x, 0, x, 600);
    }

    // Horizontal lines
    for (let y = 0; y < 600; y += 25) {
      graphics.lineBetween(0, y, 800, y);
    }
  }

  private createScenery() {
    if (!this.gameStore || !this.gameStore.sceneryItems) {
      console.log("[GameScene] No scenery items available yet");
      return;
    }

    console.log("[GameScene] Creating scenery items");
    this.gameStore.sceneryItems.forEach((item: any) => {
      this.createScenerySprite(item);
    });
  }

  private createScenerySprite(item: any) {
    if (this.scenerySprites.has(item.id)) {
      return; // Already created
    }

    const sprite = this.add.sprite(item.x, item.y, item.spriteKey);

    // Use width and height from server if available
    const targetWidth = item.width || 40;
    const targetHeight = item.height || 60;

    // Set the exact display size from server
    sprite.setDisplaySize(targetWidth, targetHeight);
    sprite.setRotation(item.rotation);
    sprite.setDepth(50); // Scenery above grid (0) but below players (100)

    // Parse effects from server (stored as JSON string)
    let effects = item.effects || null;

    // Apply effects from server configuration
    if (effects && effects.length > 0) {
      console.log(
        `[GameScene] Applying ${effects.length} effects to ${item.id}`
      );

      // Parse options from JSON string to object for each effect
      const parsedEffects = effects.map((effect: any) => ({
        type: effect.type,
        options:
          typeof effect.options === "string"
            ? JSON.parse(effect.options)
            : effect.options,
      }));

      this.effectsManager.combineEffects(sprite, parsedEffects);
    }

    this.scenerySprites.set(item.id, sprite);
  }

  private setupScenerySync() {
    if (!this.gameStore || !this.gameStore.sceneryItems) {
      console.log("[GameScene] Scenery items not available for sync");
      return;
    }

    const updateScenery = () => {
      this.gameStore.sceneryItems.forEach((item: any) => {
        let sprite = this.scenerySprites.get(item.id);

        if (!sprite) {
          // Create new scenery sprite
          this.createScenerySprite(item);
        } else {
          // Update existing sprite (position and rotation)
          sprite.setPosition(item.x, item.y);
          sprite.setRotation(item.rotation);
        }
      });

      // Remove deleted scenery items
      this.scenerySprites.forEach((sprite, itemId) => {
        const exists = this.gameStore.sceneryItems.find(
          (item: any) => item.id === itemId
        );
        if (!exists) {
          sprite.destroy();
          this.scenerySprites.delete(itemId);
        }
      });
    };

    // Initial update
    updateScenery();

    // Update periodically (scenery is static, so less frequent updates needed)
    this.time.addEvent({
      delay: 1000,
      callback: updateScenery,
      loop: true,
    });
  }

  private setupPlayerSync() {
    // Watch for player changes
    if (this.gameStore && this.gameStore.players) {
      const updateOtherPlayers = () => {
        const mySessionId = this.gameStore.room?.sessionId;

        // Update own player label with nickname
        if (this.playerLabel && mySessionId) {
          const myPlayer = this.gameStore.players.find(
            (p: any) => p.id === mySessionId
          );
          if (myPlayer && myPlayer.nickname) {
            this.playerLabel.setText(myPlayer.nickname);
          }
        }

        this.gameStore.players.forEach((player: any) => {
          if (player.id === mySessionId) return; // Skip own player

          let playerSprite = this.otherPlayers.get(player.id);
          let playerLabel = this.otherPlayerLabels.get(player.id);

          if (!playerSprite) {
            // Create new player sprite
            playerSprite = this.add.rectangle(
              player.x,
              player.y,
              32,
              32,
              0xe74c3c
            );
            playerSprite.setDepth(100); // Same depth as main player
            this.otherPlayers.set(player.id, playerSprite);

            // Create player label
            playerLabel = this.add.text(
              player.x,
              player.y - 20,
              player.nickname || player.id.slice(0, 6),
              {
                fontSize: "12px",
                color: "#ffffff",
                backgroundColor: "#000000",
                padding: { x: 4, y: 2 },
              }
            );
            playerLabel.setOrigin(0.5, 1);
            playerLabel.setDepth(101);
            this.otherPlayerLabels.set(player.id, playerLabel);
          } else {
            // Update existing player position
            playerSprite.setPosition(player.x, player.y);
            if (playerLabel) {
              playerLabel.setPosition(player.x, player.y - 20);
              // Update label text if nickname changed
              const currentText = playerLabel.text;
              const newText = player.nickname || player.id.slice(0, 6);
              if (currentText !== newText) {
                playerLabel.setText(newText);
              }
            }
          }
        });

        // Remove disconnected players
        this.otherPlayers.forEach((sprite, playerId) => {
          const exists = this.gameStore.players.find(
            (p: any) => p.id === playerId
          );
          if (!exists) {
            sprite.destroy();
            this.otherPlayers.delete(playerId);

            const label = this.otherPlayerLabels.get(playerId);
            if (label) {
              label.destroy();
              this.otherPlayerLabels.delete(playerId);
            }
          }
        });
      };

      // Update every frame
      this.time.addEvent({
        delay: 100,
        callback: updateOtherPlayers,
        loop: true,
      });
    }
  }
}

export const initGame = (container: HTMLElement, gameStore: any) => {
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    width: 800,
    height: 600,
    parent: container,
    physics: {
      default: "arcade",
      arcade: {
        gravity: { y: 0, x: 0 },
        debug: true,
      },
    },
    scene: GameScene,
  };

  game = new Phaser.Game(config);

  // Get the scene and pass gameStore
  game.events.once("ready", () => {
    currentScene = game!.scene.getScene("GameScene") as GameScene;
    if (currentScene) {
      currentScene.scene.restart({ gameStore });
    }
  });
};

export const destroyGame = () => {
  if (game) {
    game.destroy(true);
    game = null;
    currentScene = null;
  }
};

/**
 * Get the current game scene instance
 * Used to set audio data callback from external code
 */
export const getGameScene = (): GameScene | null => {
  return currentScene;
};

/**
 * Set audio data callback on the current scene
 * This connects the audio analyzer to the game's audio-reactive effects
 */
export const setAudioDataCallback = (
  callback: (() => AudioAnalysisData | null) | null
): void => {
  if (currentScene) {
    currentScene.setAudioDataCallback(callback);
  } else {
    console.warn(
      "[GameScene] Cannot set audio callback - scene not initialized"
    );
  }
};

// Re-export type for external use
export type { AudioAnalysisData };
