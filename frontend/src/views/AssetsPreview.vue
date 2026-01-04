<template>
  <div class="assets-preview-container">
    <!-- Header -->
    <header class="header">
      <h1>🎨 Phaser Assets Preview</h1>
      <p class="subtitle">
        Visualize e teste todos os sprites e efeitos disponíveis
      </p>
    </header>

    <!-- Assets Grid -->
    <section class="assets-section">
      <h2 class="section-title">📦 Sprites Disponíveis</h2>
      <div class="assets-grid">
        <div
          v-for="sprite in sprites"
          :key="sprite.id"
          class="asset-card"
          :class="{ active: selectedSprite?.id === sprite.id }"
          @click="selectSprite(sprite)"
        >
          <div class="sprite-preview" :id="`preview-${sprite.id}`"></div>
          <div class="asset-info">
            <h3>{{ sprite.name }}</h3>
            <p>{{ sprite.description }}</p>
            <div class="asset-tags">
              <span v-for="tag in sprite.tags" :key="tag" class="tag">
                {{ tag }}
              </span>
            </div>
            <div class="asset-dimensions">
              {{ sprite.dimensions.width }} × {{ sprite.dimensions.height }}
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Effects Panel -->
    <section v-if="selectedSprite" class="effects-section">
      <h2 class="section-title">✨ Efeitos Disponíveis</h2>

      <!-- Category Filter -->
      <div class="category-filter">
        <button
          v-for="category in categories"
          :key="category.id"
          class="category-btn"
          :class="{ active: selectedCategory === category.id }"
          @click="selectedCategory = category.id"
        >
          {{ category.icon }} {{ category.name }}
        </button>
        <button
          class="category-btn"
          :class="{ active: selectedCategory === null }"
          @click="selectedCategory = null"
        >
          Todos
        </button>
      </div>

      <!-- Effects Grid -->
      <div class="effects-grid">
        <div
          v-for="effect in filteredEffects"
          :key="effect.id"
          class="effect-card"
          :class="{ active: activeEffects.includes(effect.id) }"
        >
          <div class="effect-header">
            <div class="effect-title">
              <span class="effect-icon">{{ effect.icon }}</span>
              <h4>{{ effect.name }}</h4>
            </div>
            <button
              class="toggle-btn"
              :class="{ active: activeEffects.includes(effect.id) }"
              @click="toggleEffect(effect.id)"
            >
              {{ activeEffects.includes(effect.id) ? "Remover" : "Aplicar" }}
            </button>
          </div>
          <p class="effect-description">{{ effect.description }}</p>

          <!-- Effect Options (shown when active) -->
          <div v-if="activeEffects.includes(effect.id)" class="effect-options">
            <div
              v-for="(option, key) in effect.options"
              :key="key"
              class="option-control"
            >
              <label>{{ option.label }}</label>

              <!-- Number Input -->
              <input
                v-if="option.type === 'number'"
                type="range"
                :min="option.min"
                :max="option.max"
                :step="option.step || 1"
                v-model="effectOptions[effect.id][key]"
                @input="updateEffect(effect.id)"
              />
              <span v-if="option.type === 'number'" class="value">
                {{ effectOptions[effect.id][key] }}
              </span>

              <!-- Color Input -->
              <input
                v-if="option.type === 'color'"
                type="color"
                v-model="effectOptions[effect.id][key]"
                @input="updateEffect(effect.id)"
              />

              <!-- Boolean Input -->
              <input
                v-if="option.type === 'boolean'"
                type="checkbox"
                v-model="effectOptions[effect.id][key]"
                @change="updateEffect(effect.id)"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Live Preview -->
      <div class="live-preview">
        <h3>🎬 Preview ao Vivo</h3>
        <div class="preview-stage" id="live-preview-stage"></div>
        <div class="preview-controls">
          <button @click="removeAllEffects" class="btn-danger">
            Remover Todos os Efeitos
          </button>
          <button @click="applyDefaultEffects" class="btn-primary">
            Aplicar Efeitos Padrão
          </button>
        </div>
      </div>
    </section>

    <!-- Instructions -->
    <section class="instructions">
      <h3>📖 Como Usar</h3>
      <ol>
        <li>Clique em um sprite no grid acima para selecioná-lo</li>
        <li>
          Escolha os efeitos que deseja aplicar clicando no botão "Aplicar"
        </li>
        <li>Ajuste os parâmetros dos efeitos usando os controles</li>
        <li>Veja o resultado em tempo real no preview ao vivo</li>
        <li>Combine múltiplos efeitos para criar animações complexas</li>
      </ol>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from "vue";
import Phaser from "phaser";
import assetsConfig from "../assets/assets-config.json";
import { SpriteEffectsManager } from "../game/SpriteEffectsManager";

// Types
interface Sprite {
  id: string;
  name: string;
  description: string;
  path: string;
  type: string;
  dimensions: { width: number; height: number; aspectRatio: string };
  colors: any;
  defaultEffects: string[];
  availableEffects: string[];
  tags: string[];
}

interface Effect {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  options: Record<string, any>;
}

// Data
const sprites = ref<Sprite[]>(assetsConfig.sprites);
const effects = ref<Effect[]>(assetsConfig.effects);
const categories = ref(assetsConfig.categories);
const selectedSprite = ref<Sprite | null>(null);
const selectedCategory = ref<string | null>(null);
const activeEffects = ref<string[]>([]);
const effectOptions = ref<Record<string, any>>({});

// Phaser instances
const previewGames = ref<Map<string, Phaser.Game>>(new Map());
const livePreviewGame = ref<Phaser.Game | null>(null);
let livePreviewSprite: Phaser.GameObjects.Sprite | null = null;
let effectsManager: SpriteEffectsManager | null = null;

// Computed
const filteredEffects = computed(() => {
  if (!selectedCategory.value) return effects.value;
  return effects.value.filter((e) => e.category === selectedCategory.value);
});

// Functions
function selectSprite(sprite: Sprite) {
  selectedSprite.value = sprite;
  activeEffects.value = [];
  initializeLivePreview();
}

function toggleEffect(effectId: string) {
  const index = activeEffects.value.indexOf(effectId);
  if (index > -1) {
    // Remove effect
    activeEffects.value.splice(index, 1);
    removeEffect(effectId);
  } else {
    // Add effect
    activeEffects.value.push(effectId);
    // Initialize options if not exists
    if (!effectOptions.value[effectId]) {
      const effect = effects.value.find((e) => e.id === effectId);
      if (effect) {
        effectOptions.value[effectId] = {};
        Object.keys(effect.options).forEach((key) => {
          effectOptions.value[effectId][key] = effect.options[key].default;
        });
      }
    }
    applyEffect(effectId);
  }
}

function applyEffect(effectId: string) {
  if (!livePreviewSprite || !effectsManager) return;

  const options = effectOptions.value[effectId] || {};

  // Convert hex color to number if present
  const processedOptions = { ...options };
  if (processedOptions.color && typeof processedOptions.color === "string") {
    processedOptions.color = parseInt(
      processedOptions.color.replace("#", "0x")
    );
  }

  switch (effectId) {
    case "soundWave":
      effectsManager.addSoundWaveEffect(livePreviewSprite, processedOptions);
      break;
    case "glow":
      effectsManager.addLightGlowEffect(livePreviewSprite, processedOptions);
      break;
    case "rotation":
      effectsManager.addRotationEffect(livePreviewSprite, processedOptions);
      break;
    case "hover":
      effectsManager.addHoverEffect(livePreviewSprite, processedOptions);
      break;
    case "blink":
      effectsManager.addBlinkEffect(livePreviewSprite, processedOptions);
      break;
    case "shake":
      effectsManager.addShakeEffect(livePreviewSprite, processedOptions);
      break;
    case "particles":
      effectsManager.addParticleEffect(
        livePreviewSprite,
        selectedSprite.value?.id || "",
        processedOptions
      );
      break;
  }
}

function updateEffect(effectId: string) {
  // Remove and reapply effect with new options
  removeEffect(effectId);
  setTimeout(() => applyEffect(effectId), 50);
}

function removeEffect(effectId: string) {
  if (!livePreviewSprite || !effectsManager) return;

  // Remove effect by sprite name
  if (livePreviewSprite.name) {
    effectsManager.removeEffects(livePreviewSprite.name);
  }

  // Reset sprite properties that might be affected by effects
  livePreviewSprite.setAlpha(1);
  livePreviewSprite.setRotation(0);

  // Get original position from camera center
  if (livePreviewGame.value && livePreviewGame.value.scene.scenes[0]) {
    const scene = livePreviewGame.value.scene.scenes[0];
    livePreviewSprite.setPosition(
      scene.cameras.main.centerX,
      scene.cameras.main.centerY
    );
  }

  // Reapply all other active effects
  setTimeout(() => {
    activeEffects.value.forEach((id) => {
      if (id !== effectId) {
        applyEffect(id);
      }
    });
  }, 100);
}

function removeAllEffects() {
  if (!effectsManager || !livePreviewSprite) return;
  if (livePreviewSprite.name) {
    effectsManager.removeEffects(livePreviewSprite.name);
  }
  activeEffects.value = [];

  // Reset sprite properties
  livePreviewSprite.setAlpha(1);
  livePreviewSprite.setRotation(0);

  // Reset position to center
  if (livePreviewGame.value && livePreviewGame.value.scene.scenes[0]) {
    const scene = livePreviewGame.value.scene.scenes[0];
    livePreviewSprite.setPosition(
      scene.cameras.main.centerX,
      scene.cameras.main.centerY
    );
  }
}

function applyDefaultEffects() {
  if (!selectedSprite.value) return;
  removeAllEffects();
  activeEffects.value = [...selectedSprite.value.defaultEffects];

  // Initialize options and apply
  activeEffects.value.forEach((effectId) => {
    const effect = effects.value.find((e) => e.id === effectId);
    if (effect) {
      effectOptions.value[effectId] = {};
      Object.keys(effect.options).forEach((key) => {
        effectOptions.value[effectId][key] = effect.options[key].default;
      });
      applyEffect(effectId);
    }
  });
}

function initializeLivePreview() {
  // Destroy existing game
  if (livePreviewGame.value) {
    livePreviewGame.value.destroy(true);
    livePreviewGame.value = null;
  }

  // Clean up effects manager
  if (effectsManager) {
    effectsManager.destroy();
    effectsManager = null;
  }

  // Reset sprite reference
  livePreviewSprite = null;

  if (!selectedSprite.value) return;

  // Clear the container to remove any leftover canvas elements
  const container = document.getElementById("live-preview-stage");
  if (container) {
    container.innerHTML = "";
  }

  const sprite = selectedSprite.value;

  // Small delay to ensure cleanup is complete
  setTimeout(() => {
    // Get container dimensions
    const container = document.getElementById("live-preview-stage");
    if (!container) return;

    const containerWidth = container.clientWidth || 800;
    const containerHeight = container.clientHeight || 500;

    // Create Phaser game for live preview with container dimensions
    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      parent: "live-preview-stage",
      width: containerWidth,
      height: containerHeight,
      backgroundColor: "#1a2d24",
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: {
        preload: function (this: Phaser.Scene) {
          this.load.image(sprite.id, sprite.path);
        },
        create: function (this: Phaser.Scene) {
          // Create sprite at center using camera center
          const centerX = this.cameras.main.centerX;
          const centerY = this.cameras.main.centerY;

          livePreviewSprite = this.add.sprite(centerX, centerY, sprite.id);
          livePreviewSprite.name = `preview_${sprite.id}`;
          livePreviewSprite.setDisplaySize(
            sprite.dimensions.width * 2,
            sprite.dimensions.height * 2
          );

          // Initialize effects manager
          effectsManager = new SpriteEffectsManager(this);
        },
      },
    };

    livePreviewGame.value = new Phaser.Game(config);
  }, 50);
}

function createPreviewGame(sprite: Sprite, containerId: string) {
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: containerId,
    width: 200,
    height: 200,
    backgroundColor: "#000000",
    transparent: true,
    scene: {
      preload: function (this: Phaser.Scene) {
        this.load.image(sprite.id, sprite.path);
      },
      create: function (this: Phaser.Scene) {
        const spriteObj = this.add.sprite(100, 100, sprite.id);
        spriteObj.setDisplaySize(
          sprite.dimensions.width * 1.5,
          sprite.dimensions.height * 1.5
        );
      },
    },
  };

  const game = new Phaser.Game(config);
  previewGames.value.set(sprite.id, game);
}

// Lifecycle
onMounted(() => {
  // Create preview games for each sprite
  setTimeout(() => {
    sprites.value.forEach((sprite) => {
      createPreviewGame(sprite, `preview-${sprite.id}`);
    });
  }, 100);
});

onUnmounted(() => {
  // Cleanup all Phaser games
  previewGames.value.forEach((game) => {
    game.destroy(true);
  });
  if (livePreviewGame.value) {
    livePreviewGame.value.destroy(true);
  }
  if (effectsManager) {
    effectsManager.destroy();
  }
});
</script>

<style scoped>
.assets-preview-container {
  font-family: Arial, sans-serif;
  background: linear-gradient(135deg, #2d4a3e 0%, #1a2d24 100%);
  color: #ffffff;
  padding: 20px;
  height: 100%;
  overflow-y: auto;
}

.header {
  text-align: center;
  margin-bottom: 40px;
}

.header h1 {
  color: #00d4d4;
  text-shadow: 0 0 10px rgba(0, 212, 212, 0.5);
  font-size: 2.5em;
  margin-bottom: 10px;
}

.subtitle {
  color: #aaaaaa;
  font-size: 1.1em;
}

.section-title {
  color: #00d4d4;
  border-bottom: 2px solid rgba(0, 212, 212, 0.3);
  padding-bottom: 10px;
  margin: 40px 0 20px;
  font-size: 1.8em;
}

/* Assets Grid */
.assets-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 20px;
  margin-bottom: 40px;
}

.asset-card {
  background: rgba(0, 0, 0, 0.3);
  border: 2px solid rgba(0, 212, 212, 0.3);
  border-radius: 10px;
  padding: 20px;
  cursor: pointer;
  transition: all 0.3s ease;
}

.asset-card:hover,
.asset-card.active {
  border-color: #00d4d4;
  box-shadow: 0 0 20px rgba(0, 212, 212, 0.3);
  transform: translateY(-5px);
}

.asset-card.active {
  background: rgba(0, 212, 212, 0.1);
}

.sprite-preview {
  min-height: 200px;
  background: rgba(0, 0, 0, 0.5);
  border-radius: 8px;
  margin-bottom: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.asset-info h3 {
  color: #00d4d4;
  margin: 10px 0 5px;
  font-size: 1.3em;
}

.asset-info p {
  color: #aaaaaa;
  font-size: 0.9em;
  margin-bottom: 10px;
}

.asset-tags {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.tag {
  background: rgba(0, 212, 212, 0.2);
  color: #00d4d4;
  padding: 3px 8px;
  border-radius: 3px;
  font-size: 0.75em;
}

.asset-dimensions {
  color: #666;
  font-size: 0.85em;
  font-family: monospace;
}

/* Category Filter */
.category-filter {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}

.category-btn {
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(0, 212, 212, 0.3);
  color: #00d4d4;
  padding: 8px 16px;
  border-radius: 5px;
  cursor: pointer;
  transition: all 0.3s ease;
}

.category-btn:hover,
.category-btn.active {
  background: rgba(0, 212, 212, 0.2);
  border-color: #00d4d4;
}

/* Effects Grid */
.effects-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 20px;
  margin-bottom: 40px;
}

.effect-card {
  background: rgba(0, 0, 0, 0.3);
  border: 2px solid rgba(0, 212, 212, 0.2);
  border-radius: 8px;
  padding: 15px;
  transition: all 0.3s ease;
}

.effect-card.active {
  border-color: #00d4d4;
  background: rgba(0, 212, 212, 0.1);
}

.effect-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.effect-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.effect-icon {
  font-size: 1.5em;
}

.effect-title h4 {
  margin: 0;
  color: #00d4d4;
}

.effect-description {
  color: #aaaaaa;
  font-size: 0.9em;
  margin-bottom: 10px;
}

.toggle-btn {
  background: rgba(0, 212, 212, 0.2);
  border: 1px solid rgba(0, 212, 212, 0.5);
  color: #00d4d4;
  padding: 5px 12px;
  border-radius: 5px;
  cursor: pointer;
  transition: all 0.3s ease;
  font-size: 0.9em;
}

.toggle-btn:hover {
  background: rgba(0, 212, 212, 0.3);
}

.toggle-btn.active {
  background: #00d4d4;
  color: #1a2d24;
  border-color: #00d4d4;
}

/* Effect Options */
.effect-options {
  margin-top: 15px;
  padding-top: 15px;
  border-top: 1px solid rgba(0, 212, 212, 0.2);
}

.option-control {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.option-control label {
  color: #cccccc;
  font-size: 0.85em;
  min-width: 120px;
}

.option-control input[type="range"] {
  flex: 1;
  accent-color: #00d4d4;
}

.option-control input[type="color"] {
  width: 50px;
  height: 30px;
  border: none;
  border-radius: 5px;
  cursor: pointer;
}

.option-control input[type="checkbox"] {
  width: 20px;
  height: 20px;
  accent-color: #00d4d4;
  cursor: pointer;
}

.option-control .value {
  color: #00d4d4;
  font-family: monospace;
  font-size: 0.9em;
  min-width: 50px;
  text-align: right;
}

/* Live Preview */
.live-preview {
  background: rgba(0, 0, 0, 0.3);
  border: 2px solid rgba(0, 212, 212, 0.3);
  border-radius: 10px;
  padding: 20px;
  margin: 40px 0;
}

.live-preview h3 {
  color: #00d4d4;
  margin: 0 0 20px;
  font-size: 1.5em;
}

.preview-stage {
  background: #000000;
  border-radius: 8px;
  overflow: hidden;
  margin-bottom: 20px;
  min-height: 500px;
  height: 500px;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}

.preview-stage canvas {
  max-width: 100%;
  max-height: 100%;
  display: block;
  margin: 0 auto;
}

.preview-controls {
  display: flex;
  gap: 10px;
  justify-content: center;
}

.preview-controls button {
  padding: 10px 20px;
  border: none;
  border-radius: 5px;
  cursor: pointer;
  font-size: 1em;
  transition: all 0.3s ease;
}

.btn-danger {
  background: rgba(255, 0, 100, 0.3);
  color: #ff0099;
  border: 1px solid #ff0099;
}

.btn-danger:hover {
  background: rgba(255, 0, 100, 0.5);
}

.btn-primary {
  background: rgba(0, 212, 212, 0.3);
  color: #00d4d4;
  border: 1px solid #00d4d4;
}

.btn-primary:hover {
  background: rgba(0, 212, 212, 0.5);
}

/* Instructions */
.instructions {
  background: rgba(0, 212, 212, 0.1);
  border-left: 4px solid #00d4d4;
  padding: 20px;
  border-radius: 5px;
  margin: 40px 0;
}

.instructions h3 {
  color: #00d4d4;
  margin-top: 0;
}

.instructions ol {
  color: #cccccc;
  line-height: 1.8;
}

.instructions li {
  margin: 5px 0;
}
</style>
