import Phaser from "phaser";
import type { AudioAnalysisData } from "../stores/audioAnalysisStore";

/**
 * SpriteEffectsManager
 * Sistema modular de efeitos visuais para sprites
 * Cada efeito é independente e pode ser aplicado a qualquer sprite
 * Agora com suporte a reatividade baseada em análise de áudio
 */
export class SpriteEffectsManager {
  private scene: Phaser.Scene;
  private activeEffects: Map<string, Phaser.GameObjects.GameObject[]> =
    new Map();
  private activeTweens: Map<string, Phaser.Tweens.Tween[]> = new Map();
  private activeTimers: Map<string, Phaser.Time.TimerEvent[]> = new Map();
  private audioReactiveWaves: Map<string, any> = new Map();
  private spriteIdCounter: number = 0;

  // Smoothing state for audio-reactive effects (classic player style)
  private smoothedAudioValues = {
    intensity: 0,
    bassIntensity: 0,
    trebleIntensity: 0,
  };

  // Smoothing factor per second (frame-rate independent)
  // Higher = faster response, lower = smoother
  private readonly SMOOTHING_SPEED = 6; // Units per second
  // Decay rate per second (frame-rate independent)
  private readonly DECAY_RATE = 2; // How fast values decay when audio stops
  // Last update timestamp for delta time calculation
  private lastUpdateTime: number = 0;

  // Current audio multiplier for wave rendering (smoothed)
  private audioRadiusMultiplier: number = 0;
  private audioAlphaMultiplier: number = 0;
  // Track if audio is active (for hiding waves when no audio)
  private audioActive: boolean = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /**
   * Generate a unique ID for a sprite
   */
  private getUniqueId(
    sprite: Phaser.GameObjects.Sprite,
    suffix: string
  ): string {
    // Use sprite's internal ID if available, otherwise create one
    if (!sprite.name) {
      sprite.name = `sprite_${this.spriteIdCounter++}`;
    }
    return `${sprite.name}_${suffix}`;
  }

  /**
   * Add pulsing sound wave effect to any sprite with audio reactivity
   * Creates concentric waves emanating from the sprite (when audioReactive = true)
   * Or applies a standard Phaser pulse animation (when audioReactive = false)
   *
   * @param sprite - The sprite to add the effect to
   * @param options - Customization options
   */
  addSoundWaveEffect(
    sprite: Phaser.GameObjects.Sprite,
    options: {
      waveCount?: number;
      maxRadius?: number;
      duration?: number;
      color?: number;
      alpha?: number;
      audioReactive?: boolean;
    } = {}
  ): void {
    // Merge with default options
    const finalOptions = {
      waveCount: 6,
      maxRadius: 100,
      duration: 2000,
      color: 0x00d4d4,
      alpha: 0.6,
      audioReactive: false,
      ...options,
    };
    // Audio reactive mode: create custom wave effects
    const waves: Phaser.GameObjects.Graphics[] = [];
    const waveKey = this.getUniqueId(sprite, "waves");

    // Reference to this for closure
    const effectsManager = this;

    // Create sound wave graphics
    const createSoundWave = (delay: number) => {
      const wave = this.scene.add.graphics();
      wave.setDepth(45); // Below sprite (50) but above grid (0)

      // Position wave at sprite center
      const updateWavePosition = () => {
        wave.setPosition(sprite.x, sprite.y);
      };
      updateWavePosition();

      // Create an object to store animation values
      const waveData = {
        radius: 0,
        alpha: 1,
        baseMaxRadius: finalOptions.maxRadius,
        baseDuration: finalOptions.duration,
      };

      // Animation timeline for the wave - fixed duration, smooth expansion
      const tween = this.scene.tweens.add({
        targets: waveData,
        radius: finalOptions.maxRadius,
        alpha: 0,
        duration: finalOptions.duration,
        delay: delay,
        ease: "Sine.easeOut", // Smoother easing for classic player feel
        repeat: -1,
        onUpdate: () => {
          // Update position in case sprite moved
          updateWavePosition();

          // Clear previous frame
          wave.clear();

          // For audio reactive mode: only draw when there's audio
          if (finalOptions.audioReactive) {
            // Skip drawing if no audio active
            if (!effectsManager.audioActive) {
              return;
            }

            // Base radius from tween animation (0 to maxRadius)
            const baseRadius = waveData.radius;
            const baseAlpha = waveData.alpha;

            // Apply audio multiplier - bass controls size
            const finalRadius = baseRadius * effectsManager.audioRadiusMultiplier;
            const finalAlpha = baseAlpha * effectsManager.audioAlphaMultiplier;

            // Only draw if radius and alpha are meaningful
            if (finalRadius > 1 && finalAlpha > 0.01) {
              // Line width varies with audio intensity
              const lineWidth = 1.5 + effectsManager.audioRadiusMultiplier * 0.8;

              wave.lineStyle(
                lineWidth,
                finalOptions.color,
                finalAlpha * finalOptions.alpha
              );
              wave.strokeCircle(0, 0, finalRadius);

              // Inner ring for depth effect
              if (finalRadius > 8) {
                wave.lineStyle(
                  lineWidth * 0.6,
                  finalOptions.color,
                  finalAlpha * finalOptions.alpha * 0.4
                );
                wave.strokeCircle(0, 0, finalRadius * 0.8);
              }
            }
          } else {
            // Non-audio reactive: always draw normally
            const baseRadius = waveData.radius;
            const baseAlpha = waveData.alpha;

            if (baseRadius > 1) {
              wave.lineStyle(2, finalOptions.color, baseAlpha * finalOptions.alpha);
              wave.strokeCircle(0, 0, baseRadius);

              if (baseRadius > 8) {
                wave.lineStyle(1.5, finalOptions.color, baseAlpha * finalOptions.alpha * 0.5);
                wave.strokeCircle(0, 0, baseRadius * 0.85);
              }
            }
          }
        },
      });

      waves.push(wave);
      return { wave, waveData, tween };
    };

    // Create multiple waves with different delays for continuous effect
    const delayStep = finalOptions.duration / finalOptions.waveCount;
    const waveDataArray = [];

    for (let i = 0; i < finalOptions.waveCount; i++) {
      const waveInfo = createSoundWave(i * delayStep);
      waveDataArray.push(waveInfo);
    }

    // Store waves for cleanup
    this.activeEffects.set(waveKey, waves);

    // Store audio reactive data for updates (only if audio reactive)
    if (finalOptions.audioReactive) {
      this.audioReactiveWaves.set(waveKey, {
        waveDataArray,
        baseMaxRadius: finalOptions.maxRadius,
        baseDuration: finalOptions.duration,
        baseWaveCount: finalOptions.waveCount,
        baseAlpha: finalOptions.alpha,
        color: finalOptions.color,
        sprite,
        delayStep,
      });
    }
  }

  /**
   * Frame-rate independent smooth interpolation (lerp with delta time)
   * Classic technique used in Winamp, Windows Media Player visualizers
   * @param current - Current value
   * @param target - Target value to interpolate towards
   * @param speed - Interpolation speed (units per second)
   * @param deltaTime - Time since last frame in seconds
   */
  private smoothValue(
    current: number,
    target: number,
    speed: number,
    deltaTime: number
  ): number {
    // Exponential decay formula: lerp factor = 1 - e^(-speed * dt)
    // This ensures consistent smoothing regardless of frame rate
    const factor = 1 - Math.exp(-speed * deltaTime);
    return current + (target - current) * factor;
  }

  /**
   * Frame-rate independent decay
   * @param current - Current value
   * @param rate - Decay rate per second
   * @param deltaTime - Time since last frame in seconds
   */
  private decayValue(current: number, rate: number, deltaTime: number): number {
    // Exponential decay: value * e^(-rate * dt)
    return current * Math.exp(-rate * deltaTime);
  }

  /**
   * Update audio-reactive wave effects based on audio analysis data
   * This should be called every frame with current audio data
   *
   * Classic player approach: smooth the audio values and apply as simple multipliers
   * The wave animation itself stays constant, only the scale/alpha reacts to audio
   */
  updateAudioReactiveEffects(audioData: AudioAnalysisData | null): void {
    // Calculate delta time (frame-rate independent)
    const currentTime = this.scene.time.now;
    const deltaTime =
      this.lastUpdateTime > 0
        ? Math.min((currentTime - this.lastUpdateTime) / 1000, 0.1)
        : 1 / 60;
    this.lastUpdateTime = currentTime;

    // Extract raw audio values
    let rawIntensity = 0;
    let rawBass = 0;
    let rawTreble = 0;

    if (audioData && audioData.intensity) {
      rawIntensity = audioData.intensity;
      rawBass = audioData.bassIntensity ?? 0;
      rawTreble = audioData.trebleIntensity ?? 0;
    }

    // Check if there's meaningful audio (bass-driven)
    const hasAudio = rawBass > 0.02 || rawIntensity > 0.05;

    // Smooth audio values (classic player style - gradual interpolation)
    if (hasAudio) {
      this.smoothedAudioValues.intensity = this.smoothValue(
        this.smoothedAudioValues.intensity,
        rawIntensity,
        this.SMOOTHING_SPEED,
        deltaTime
      );
      this.smoothedAudioValues.bassIntensity = this.smoothValue(
        this.smoothedAudioValues.bassIntensity,
        rawBass,
        this.SMOOTHING_SPEED,
        deltaTime
      );
      this.smoothedAudioValues.trebleIntensity = this.smoothValue(
        this.smoothedAudioValues.trebleIntensity,
        rawTreble,
        this.SMOOTHING_SPEED,
        deltaTime
      );
    } else {
      // Decay to zero when no audio
      this.smoothedAudioValues.intensity = this.decayValue(
        this.smoothedAudioValues.intensity,
        this.DECAY_RATE,
        deltaTime
      );
      this.smoothedAudioValues.bassIntensity = this.decayValue(
        this.smoothedAudioValues.bassIntensity,
        this.DECAY_RATE,
        deltaTime
      );
      this.smoothedAudioValues.trebleIntensity = this.decayValue(
        this.smoothedAudioValues.trebleIntensity,
        this.DECAY_RATE,
        deltaTime
      );
    }

    // Update audioActive flag - waves only show when there's bass
    // Use smoothed values to prevent flickering
    this.audioActive = this.smoothedAudioValues.bassIntensity > 0.01 ||
                       this.smoothedAudioValues.intensity > 0.02;

    // Calculate multipliers based on bass intensity (primary driver)
    // When bass hits, waves get bigger and brighter
    // Range: 0.5 to 2.0 for radius (bass-reactive)
    const targetRadiusMultiplier = 0.5 + this.smoothedAudioValues.bassIntensity * 1.5;

    // Alpha based on overall intensity
    // Range: 0.5 to 1.2
    const targetAlphaMultiplier = 0.5 + this.smoothedAudioValues.intensity * 0.7;

    // Apply smoothing to multipliers for fluid response
    this.audioRadiusMultiplier = this.smoothValue(
      this.audioRadiusMultiplier,
      targetRadiusMultiplier,
      this.SMOOTHING_SPEED,
      deltaTime
    );

    this.audioAlphaMultiplier = this.smoothValue(
      this.audioAlphaMultiplier,
      targetAlphaMultiplier,
      this.SMOOTHING_SPEED,
      deltaTime
    );

    // Clamp to valid ranges
    this.audioRadiusMultiplier = Math.max(0, Math.min(2.5, this.audioRadiusMultiplier));
    this.audioAlphaMultiplier = Math.max(0, Math.min(1.5, this.audioAlphaMultiplier));
  }

  /**
   * Add glowing light effect to any sprite
   * Creates a pulsing glow around the sprite
   */
  addLightGlowEffect(
    sprite: Phaser.GameObjects.Sprite,
    options: {
      minRadius?: number;
      maxRadius?: number;
      color?: number;
      duration?: number;
      layers?: number;
    } = {}
  ): void {
    const {
      minRadius = 20,
      maxRadius = 40,
      color = 0xffff00,
      duration = 1500,
      layers = 5,
    } = options;

    const glow = this.scene.add.graphics();
    glow.setDepth(45);

    const glowData = { radius: minRadius, alpha: 0.8 };

    this.scene.tweens.add({
      targets: glowData,
      radius: maxRadius,
      alpha: 0.3,
      duration: duration,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
      onUpdate: () => {
        glow.clear();
        glow.setPosition(sprite.x, sprite.y);

        // Gradiente radial simulado com múltiplos círculos
        for (let i = 0; i < layers; i++) {
          const r = glowData.radius * (1 - i * (1 / layers));
          const a = glowData.alpha * (1 - i * (1 / layers));
          glow.fillStyle(color, a);
          glow.fillCircle(0, 0, r);
        }
      },
    });

    this.activeEffects.set(this.getUniqueId(sprite, "glow"), [glow]);
  }

  /**
   * Add continuous rotation effect to any sprite
   */
  addRotationEffect(
    sprite: Phaser.GameObjects.Sprite,
    options: {
      speed?: number;
      clockwise?: boolean;
    } = {}
  ): void {
    const { speed = 3000, clockwise = true } = options;

    const tween = this.scene.tweens.add({
      targets: sprite,
      rotation: clockwise ? Math.PI * 2 : -Math.PI * 2,
      duration: speed,
      repeat: -1,
      ease: "Linear",
    });

    // Store tween for cleanup
    const tweenKey = this.getUniqueId(sprite, "rotation_tween");
    this.activeTweens.set(tweenKey, [tween]);
  }

  /**
   * Add floating/hovering effect to any sprite
   */
  addHoverEffect(
    sprite: Phaser.GameObjects.Sprite,
    options: {
      distance?: number;
      duration?: number;
      withShadow?: boolean;
    } = {}
  ): void {
    const { distance = 10, duration = 2000, withShadow = true } = options;

    const originalY = sprite.y;

    // Movimento vertical suave
    const hoverTween = this.scene.tweens.add({
      targets: sprite,
      y: originalY - distance,
      duration: duration,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

    // Store tween
    const tweenKey = this.getUniqueId(sprite, "hover_tween");
    this.activeTweens.set(tweenKey, [hoverTween]);

    // Sombra que acompanha (opcional)
    if (withShadow) {
      const shadow = this.scene.add.ellipse(
        sprite.x,
        originalY + 20,
        30,
        10,
        0x000000,
        0.3
      );
      shadow.setDepth(44);

      const shadowTween = this.scene.tweens.add({
        targets: shadow,
        alpha: 0.1,
        scaleX: 0.8,
        duration: duration,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });

      this.activeEffects.set(this.getUniqueId(sprite, "shadow"), [shadow]);

      // Store shadow tween
      const shadowTweenKey = this.getUniqueId(sprite, "shadow_tween");
      this.activeTweens.set(shadowTweenKey, [shadowTween]);
    }
  }

  /**
   * Add blinking/flashing effect to any sprite
   */
  addBlinkEffect(
    sprite: Phaser.GameObjects.Sprite,
    options: {
      minAlpha?: number;
      duration?: number;
    } = {}
  ): void {
    const { minAlpha = 0.3, duration = 500 } = options;

    const tween = this.scene.tweens.add({
      targets: sprite,
      alpha: minAlpha,
      duration: duration,
      yoyo: true,
      repeat: -1,
      ease: "Cubic.easeInOut",
    });

    // Store tween
    const tweenKey = this.getUniqueId(sprite, "blink_tween");
    this.activeTweens.set(tweenKey, [tween]);
  }

  /**
   * Add shake/vibration effect to any sprite
   */
  addShakeEffect(
    sprite: Phaser.GameObjects.Sprite,
    options: {
      intensity?: number;
      speed?: number;
    } = {}
  ): void {
    const { intensity = 2, speed = 50 } = options;

    const originalX = sprite.x;
    const originalY = sprite.y;

    const tween = this.scene.tweens.add({
      targets: sprite,
      x: originalX + Phaser.Math.Between(-intensity, intensity),
      y: originalY + Phaser.Math.Between(-intensity, intensity),
      duration: speed,
      repeat: -1,
      onRepeat: () => {
        sprite.x = originalX + Phaser.Math.Between(-intensity, intensity);
        sprite.y = originalY + Phaser.Math.Between(-intensity, intensity);
      },
    });

    // Store tween
    const tweenKey = this.getUniqueId(sprite, "shake_tween");
    this.activeTweens.set(tweenKey, [tween]);
  }

  /**
   * Add particle emission effect (requires particle sprite)
   * Note: Simplified version - for full particle systems,
   * consider using Phaser particle emitters directly in your scene
   */
  addParticleEffect(
    sprite: Phaser.GameObjects.Sprite,
    _particleKey: string, // Prefix with _ to indicate intentionally unused
    options: {
      speed?: { min: number; max: number };
      lifespan?: number;
      frequency?: number;
      scale?: { start: number; end: number };
    } = {}
  ): void {
    const {
      speed = { min: 20, max: 50 },
      lifespan = 1000,
      frequency = 100,
      scale = { start: 1, end: 0 },
    } = options;

    try {
      // Array to store active particle objects
      const particles: Phaser.GameObjects.Arc[] = [];

      // Create a simple particle effect using graphics
      // For more complex particles, create them in your scene
      const particleTimer = this.scene.time.addEvent({
        delay: frequency,
        callback: () => {
          const particle = this.scene.add.circle(
            sprite.x,
            sprite.y,
            5,
            0xffffff,
            0.8
          );
          particle.setDepth(55);

          // Store particle reference
          particles.push(particle);

          const angle = Phaser.Math.Between(0, 360);
          const speedValue = Phaser.Math.Between(speed.min, speed.max);
          const vx = Math.cos((angle * Math.PI) / 180) * speedValue;
          const vy = Math.sin((angle * Math.PI) / 180) * speedValue;

          const particleTween = this.scene.tweens.add({
            targets: particle,
            x: particle.x + vx,
            y: particle.y + vy,
            scaleX: scale.end,
            scaleY: scale.end,
            alpha: 0,
            duration: lifespan,
            onComplete: () => {
              // Remove from particles array
              const index = particles.indexOf(particle);
              if (index > -1) {
                particles.splice(index, 1);
              }
              particle.destroy();
            },
          });

          // Store particle tween
          const particleTweenKey = this.getUniqueId(
            sprite,
            `particle_tween_${Date.now()}`
          );
          if (!this.activeTweens.has(particleTweenKey)) {
            this.activeTweens.set(particleTweenKey, []);
          }
          this.activeTweens.get(particleTweenKey)!.push(particleTween);
        },
        loop: true,
      });

      // Store timer for cleanup
      const timerKey = this.getUniqueId(sprite, "particle_timer");
      this.activeTimers.set(timerKey, [particleTimer]);

      // Store particles array for cleanup
      const particlesKey = this.getUniqueId(sprite, "particles");
      this.activeEffects.set(particlesKey, particles as any);
    } catch (error) {
      console.warn(
        `[SpriteEffectsManager] Failed to create particle effect:`,
        error
      );
    }
  }

  /**
   * Combine multiple effects on a single sprite
   */
  combineEffects(
    sprite: Phaser.GameObjects.Sprite,
    effects: Array<{
      type:
        | "soundWave"
        | "glow"
        | "rotation"
        | "hover"
        | "blink"
        | "shake"
        | "particles";
      options?: any;
    }>
  ): void {
    this.applyEffectsFromConfig(sprite, effects);
  }

  /**
   * Remove all effects from a sprite
   */
  removeEffects(spriteName: string): void {
    // Remove graphics objects
    const effectKeys = Array.from(this.activeEffects.keys()).filter((key) =>
      key.startsWith(spriteName)
    );

    effectKeys.forEach((key) => {
      const effects = this.activeEffects.get(key);
      if (effects) {
        effects.forEach((effect) => {
          if (effect && effect.destroy) {
            effect.destroy();
          }
        });
        this.activeEffects.delete(key);
      }
    });

    // Stop and remove tweens
    const tweenKeys = Array.from(this.activeTweens.keys()).filter((key) =>
      key.startsWith(spriteName)
    );

    tweenKeys.forEach((key) => {
      const tweens = this.activeTweens.get(key);
      if (tweens) {
        tweens.forEach((tween) => {
          if (tween && tween.isPlaying()) {
            tween.stop();
            tween.remove();
          }
        });
        this.activeTweens.delete(key);
      }
    });

    // Stop and remove timers (for particles)
    const timerKeys = Array.from(this.activeTimers.keys()).filter((key) =>
      key.startsWith(spriteName)
    );

    timerKeys.forEach((key) => {
      const timers = this.activeTimers.get(key);
      if (timers) {
        timers.forEach((timer) => {
          if (timer) {
            timer.remove(); // Remove timer from clock
            timer.destroy(); // Destroy timer event
          }
        });
        this.activeTimers.delete(key);
      }
    });

    // Remove audio reactive waves
    const waveKeys = Array.from(this.audioReactiveWaves.keys()).filter((key) =>
      key.startsWith(spriteName)
    );

    waveKeys.forEach((key) => {
      this.audioReactiveWaves.delete(key);
    });
  }

  /**
   * Clean up all effects
   */
  destroy(): void {
    // Destroy graphics objects
    this.activeEffects.forEach((effects) => {
      effects.forEach((effect) => {
        if (effect && effect.destroy) {
          effect.destroy();
        }
      });
    });
    this.activeEffects.clear();

    // Stop and remove all tweens
    this.activeTweens.forEach((tweens) => {
      tweens.forEach((tween) => {
        if (tween && tween.isPlaying()) {
          tween.stop();
          tween.remove();
        }
      });
    });
    this.activeTweens.clear();

    // Stop and remove all timers
    this.activeTimers.forEach((timers) => {
      timers.forEach((timer) => {
        if (timer) {
          timer.remove();
          timer.destroy();
        }
      });
    });
    this.activeTimers.clear();

    // Clear audio reactive waves
    this.audioReactiveWaves.clear();
  }

  /**
   * Apply effects to a sprite based on configuration from server
   */
  applyEffectsFromConfig(sprite: Phaser.GameObjects.Sprite, effects: any[]) {
    effects.forEach((effect) => {
      const effectType = effect.type;
      const options = effect.options || {};

      console.log(
        `[GameScene] Applying effect ${effectType} with options:`,
        options
      );

      switch (effectType) {
        case "soundWave":
          this.addSoundWaveEffect(sprite, options);
          break;
        case "glow":
          this.addLightGlowEffect(sprite, options);
          break;
        case "rotation":
          this.addRotationEffect(sprite, options);
          break;
        case "hover":
          this.addHoverEffect(sprite, options);
          break;
        case "blink":
          this.addBlinkEffect(sprite, options);
          break;
        case "shake":
          this.addShakeEffect(sprite, options);
          break;
        case "particles":
          this.addParticleEffect(sprite, sprite.texture.key, options);
          break;
        default:
          console.warn(`[GameScene] Unknown effect type: ${effectType}`);
      }
    });
  }
}
