<script setup lang="ts">
import { computed, ref } from 'vue';

interface Props {
  isWatching: boolean;
  isConnecting?: boolean;
  isStreamAvailable: boolean;
  isMuted: boolean;
  volume: number;
  error?: string | null;
}

interface Emits {
  (e: 'start'): void;
  (e: 'stop'): void;
  (e: 'update:muted', value: boolean): void;
  (e: 'update:volume', value: number): void;
}

const props = withDefaults(defineProps<Props>(), {
  isConnecting: false,
  error: null,
});

const emit = defineEmits<Emits>();

const showVolumeSlider = ref(false);

const watchButtonText = computed(() => {
  if (props.isConnecting) return 'Connecting...';
  if (props.isWatching) return 'Stop Watching';
  if (!props.isStreamAvailable) return 'Waiting for Stream';
  return 'Watch Stream';
});

const watchButtonClass = computed(() => ({
  'btn-start': !props.isWatching && props.isStreamAvailable,
  'btn-stop': props.isWatching,
  'btn-loading': props.isConnecting,
  'btn-disabled': !props.isStreamAvailable && !props.isWatching,
}));

const volumePercentage = computed(() => Math.round(props.volume * 100));

function handleWatchToggle() {
  if (props.isWatching) {
    emit('stop');
  } else if (props.isStreamAvailable) {
    emit('start');
  }
}

function toggleMute() {
  emit('update:muted', !props.isMuted);
}

function handleVolumeChange(event: Event) {
  const target = event.target as HTMLInputElement;
  emit('update:volume', parseFloat(target.value));
}

function toggleVolumeSlider() {
  showVolumeSlider.value = !showVolumeSlider.value;
}
</script>

<template>
  <div class="viewer-controls">
    <!-- Error Display -->
    <div v-if="error" class="error-message">
      {{ error }}
    </div>

    <!-- Stream Not Available Message -->
    <div v-if="!isStreamAvailable && !isWatching" class="status-message">
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="8" x2="12" y2="12"/>
        <line x1="12" y1="16" x2="12.01" y2="16"/>
      </svg>
      <span>Host hasn't started streaming yet</span>
    </div>

    <!-- Main Controls -->
    <div class="controls-row">
      <!-- Watch/Stop Button -->
      <button
        class="control-btn main-btn"
        :class="watchButtonClass"
        :disabled="(!isStreamAvailable && !isWatching) || isConnecting"
        @click="handleWatchToggle"
      >
        <span v-if="isConnecting" class="spinner"></span>
        <svg v-else-if="isWatching" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <rect x="6" y="6" width="12" height="12" rx="2"/>
        </svg>
        <svg v-else xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="5 3 19 12 5 21 5 3"/>
        </svg>
        {{ watchButtonText }}
      </button>

      <!-- Audio Controls (only visible when watching) -->
      <div v-if="isWatching" class="audio-controls">
        <!-- Mute Button -->
        <button
          class="control-btn icon-btn"
          :class="{ 'active': isMuted }"
          @click="toggleMute"
          :title="isMuted ? 'Unmute' : 'Mute'"
        >
          <svg v-if="isMuted || volume === 0" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
            <line x1="23" y1="9" x2="17" y2="15"/>
            <line x1="17" y1="9" x2="23" y2="15"/>
          </svg>
          <svg v-else-if="volume < 0.5" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
          </svg>
          <svg v-else xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>
          </svg>
        </button>

        <!-- Volume Control -->
        <div class="volume-control" :class="{ 'expanded': showVolumeSlider }">
          <button
            class="control-btn icon-btn volume-btn"
            @click="toggleVolumeSlider"
            :title="`Volume: ${volumePercentage}%`"
          >
            <span class="volume-percentage">{{ volumePercentage }}%</span>
          </button>

          <div v-if="showVolumeSlider" class="volume-slider-container">
            <input
              type="range"
              class="volume-slider"
              min="0"
              max="1"
              step="0.05"
              :value="volume"
              @input="handleVolumeChange"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Connection Status -->
    <div v-if="isWatching" class="connection-status">
      <span class="status-dot connected"></span>
      Connected to stream
    </div>
  </div>
</template>

<style scoped>
.viewer-controls {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: #1a1a2e;
  border-radius: 8px;
}

.error-message {
  background: #ff5555;
  color: #fff;
  padding: 8px 12px;
  border-radius: 4px;
  font-size: 14px;
}

.status-message {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 6px;
  color: #888;
  font-size: 14px;
}

.controls-row {
  display: flex;
  gap: 12px;
  align-items: center;
}

.control-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px 20px;
  border: none;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.control-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.main-btn {
  flex: 1;
}

.btn-start {
  background: #8be9fd;
  color: #0f0f23;
}

.btn-start:hover:not(:disabled) {
  background: #7ad8ec;
}

.btn-stop {
  background: #ff5555;
  color: #fff;
}

.btn-stop:hover:not(:disabled) {
  background: #e64545;
}

.btn-loading {
  background: #666;
  cursor: wait;
}

.btn-disabled {
  background: #333;
  color: #666;
}

.icon-btn {
  width: 48px;
  height: 48px;
  padding: 0;
  background: #333;
  color: #fff;
}

.icon-btn:hover:not(:disabled) {
  background: #444;
}

.icon-btn.active {
  background: #ff5555;
}

.audio-controls {
  display: flex;
  gap: 8px;
  align-items: center;
}

.volume-control {
  position: relative;
  display: flex;
  align-items: center;
}

.volume-btn {
  width: auto;
  min-width: 48px;
  padding: 0 12px;
}

.volume-percentage {
  font-size: 12px;
  font-weight: 600;
}

.volume-slider-container {
  position: absolute;
  bottom: 100%;
  left: 50%;
  transform: translateX(-50%);
  padding: 12px;
  background: #252540;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  margin-bottom: 8px;
}

.volume-slider {
  width: 100px;
  height: 6px;
  -webkit-appearance: none;
  appearance: none;
  background: #333;
  border-radius: 3px;
  outline: none;
}

.volume-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 16px;
  background: #8be9fd;
  border-radius: 50%;
  cursor: pointer;
}

.volume-slider::-moz-range-thumb {
  width: 16px;
  height: 16px;
  background: #8be9fd;
  border-radius: 50%;
  cursor: pointer;
  border: none;
}

.spinner {
  width: 20px;
  height: 20px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.connection-status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #50c878;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #50c878;
}

.status-dot.connected {
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
</style>
