<script setup lang="ts">
import { computed } from 'vue';

interface Props {
  isStreaming: boolean;
  isConnecting?: boolean;
  isMuted: boolean;
  isVideoEnabled: boolean;
  canStart: boolean;
  error?: string | null;
}

interface Emits {
  (e: 'start'): void;
  (e: 'stop'): void;
  (e: 'toggle-mute'): void;
  (e: 'toggle-video'): void;
}

const props = withDefaults(defineProps<Props>(), {
  isConnecting: false,
  error: null,
});

const emit = defineEmits<Emits>();

const startButtonText = computed(() => {
  if (props.isConnecting) return 'Connecting...';
  if (props.isStreaming) return 'Stop Stream';
  return 'Start Stream';
});

const startButtonClass = computed(() => ({
  'btn-start': !props.isStreaming,
  'btn-stop': props.isStreaming,
  'btn-loading': props.isConnecting,
}));

function handleStartStop() {
  if (props.isStreaming) {
    emit('stop');
  } else {
    emit('start');
  }
}
</script>

<template>
  <div class="stream-controls">
    <!-- Error Display -->
    <div v-if="error" class="error-message">
      {{ error }}
    </div>

    <!-- Main Controls -->
    <div class="controls-row">
      <!-- Start/Stop Button -->
      <button
        class="control-btn main-btn"
        :class="startButtonClass"
        :disabled="(!canStart && !isStreaming) || isConnecting"
        @click="handleStartStop"
      >
        <span v-if="isConnecting" class="spinner"></span>
        <svg v-else-if="isStreaming" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <rect x="6" y="6" width="12" height="12" rx="2"/>
        </svg>
        <svg v-else xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="12" cy="12" r="10"/>
        </svg>
        {{ startButtonText }}
      </button>

      <!-- Media Controls (only visible when streaming) -->
      <div v-if="isStreaming" class="media-controls">
        <!-- Mute Button -->
        <button
          class="control-btn icon-btn"
          :class="{ 'active': isMuted }"
          @click="emit('toggle-mute')"
          :title="isMuted ? 'Unmute' : 'Mute'"
        >
          <svg v-if="isMuted" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="1" y1="1" x2="23" y2="23"/>
            <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/>
            <path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/>
            <line x1="12" y1="19" x2="12" y2="23"/>
            <line x1="8" y1="23" x2="16" y2="23"/>
          </svg>
          <svg v-else xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
            <line x1="12" y1="19" x2="12" y2="23"/>
            <line x1="8" y1="23" x2="16" y2="23"/>
          </svg>
        </button>

        <!-- Video Toggle Button -->
        <button
          class="control-btn icon-btn"
          :class="{ 'active': !isVideoEnabled }"
          @click="emit('toggle-video')"
          :title="isVideoEnabled ? 'Disable Video' : 'Enable Video'"
        >
          <svg v-if="!isVideoEnabled" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10"/>
            <line x1="1" y1="1" x2="23" y2="23"/>
          </svg>
          <svg v-else xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="23 7 16 12 23 17 23 7"/>
            <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- Status Info -->
    <div v-if="!canStart && !isStreaming" class="status-info">
      Select at least one device to start streaming
    </div>
  </div>
</template>

<style scoped>
.stream-controls {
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
  background: #50c878;
  color: #fff;
}

.btn-start:hover:not(:disabled) {
  background: #45b369;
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

.media-controls {
  display: flex;
  gap: 8px;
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

.status-info {
  font-size: 13px;
  color: #888;
  text-align: center;
}
</style>
