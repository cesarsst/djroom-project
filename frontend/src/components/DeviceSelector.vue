<script setup lang="ts">
import { ref, onMounted, watch, computed } from 'vue';
import { useStreamStore, type StreamSourceType } from '../stores/streamStore';

const streamStore = useStreamStore();
const previewStream = ref<MediaStream | null>(null);
const videoRef = ref<HTMLVideoElement | null>(null);
const isLoadingDevices = ref(false);
const error = ref<string | null>(null);

const videoDevices = computed(() => streamStore.videoDevices);
const audioDevices = computed(() => streamStore.audioDevices);
const selectedVideoDeviceId = computed({
  get: () => streamStore.selectedVideoDeviceId,
  set: (value) => { streamStore.selectedVideoDeviceId = value; }
});
const selectedAudioDeviceId = computed({
  get: () => streamStore.selectedAudioDeviceId,
  set: (value) => { streamStore.selectedAudioDeviceId = value; }
});
const streamSourceType = computed({
  get: () => streamStore.streamSourceType,
  set: (value: StreamSourceType) => { streamStore.setStreamSourceType(value); }
});
const isScreenShare = computed(() => streamStore.isScreenShare);

async function loadDevices() {
  isLoadingDevices.value = true;
  error.value = null;

  try {
    await streamStore.loadDevices();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    isLoadingDevices.value = false;
  }
}

async function updatePreview() {
  // Stop existing preview
  if (previewStream.value) {
    previewStream.value.getTracks().forEach(track => track.stop());
    previewStream.value = null;
  }

  // Don't show preview for screen share (it will be shown when streaming starts)
  if (isScreenShare.value) {
    return;
  }

  if (!selectedVideoDeviceId.value && !selectedAudioDeviceId.value) {
    return;
  }

  try {
    const constraints: MediaStreamConstraints = {};

    if (selectedVideoDeviceId.value) {
      constraints.video = { deviceId: { exact: selectedVideoDeviceId.value } };
    }

    if (selectedAudioDeviceId.value) {
      constraints.audio = { deviceId: { exact: selectedAudioDeviceId.value } };
    }

    previewStream.value = await navigator.mediaDevices.getUserMedia(constraints);

    if (videoRef.value && previewStream.value) {
      videoRef.value.srcObject = previewStream.value;
    }
  } catch (e) {
    console.error('Error updating preview:', e);
    error.value = 'Failed to access selected device';
  }
}

// Watch for device selection changes
watch([selectedVideoDeviceId, selectedAudioDeviceId, streamSourceType], () => {
  updatePreview();
}, { immediate: false });

onMounted(async () => {
  await loadDevices();
  if (selectedVideoDeviceId.value || selectedAudioDeviceId.value) {
    await updatePreview();
  }
});

// Cleanup on unmount
function cleanup() {
  if (previewStream.value) {
    previewStream.value.getTracks().forEach(track => track.stop());
    previewStream.value = null;
  }
}

defineExpose({ cleanup });
</script>

<template>
  <div class="device-selector">
    <h3>Device Selection</h3>

    <div v-if="error" class="error-message">
      {{ error }}
    </div>

    <div v-if="isLoadingDevices" class="loading">
      Loading devices...
    </div>

    <div v-else class="device-controls">
      <!-- Source Type Selection -->
      <div class="source-type-selector">
        <label>Source</label>
        <div class="source-buttons">
          <button
            class="source-btn"
            :class="{ active: streamSourceType === 'camera' }"
            @click="streamSourceType = 'camera'"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
              <circle cx="12" cy="13" r="4"/>
            </svg>
            Camera
          </button>
          <button
            class="source-btn"
            :class="{ active: streamSourceType === 'screen' }"
            @click="streamSourceType = 'screen'"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
              <line x1="8" y1="21" x2="16" y2="21"/>
              <line x1="12" y1="17" x2="12" y2="21"/>
            </svg>
            Screen
          </button>
        </div>
      </div>

      <!-- Camera Device Selection (only shown when camera source is selected) -->
      <div v-if="!isScreenShare" class="device-group">
        <label for="video-device">Camera</label>
        <select
          id="video-device"
          v-model="selectedVideoDeviceId"
          :disabled="videoDevices.length === 0"
        >
          <option value="">No camera</option>
          <option
            v-for="device in videoDevices"
            :key="device.deviceId"
            :value="device.deviceId"
          >
            {{ device.label }}
          </option>
        </select>
      </div>

      <!-- Audio Device Selection -->
      <div class="device-group">
        <label for="audio-device">Microphone{{ isScreenShare ? ' (optional)' : '' }}</label>
        <select
          id="audio-device"
          v-model="selectedAudioDeviceId"
          :disabled="audioDevices.length === 0"
        >
          <option value="">No microphone</option>
          <option
            v-for="device in audioDevices"
            :key="device.deviceId"
            :value="device.deviceId"
          >
            {{ device.label }}
          </option>
        </select>
      </div>

      <!-- Screen Share Info -->
      <div v-if="isScreenShare" class="screen-share-info">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="16" x2="12" y2="12"/>
          <line x1="12" y1="8" x2="12.01" y2="8"/>
        </svg>
        <span>You'll choose which screen or window to share when you start streaming</span>
      </div>

      <!-- Preview (only for camera) -->
      <div v-if="!isScreenShare" class="preview-container">
        <label>Preview</label>
        <div class="video-wrapper">
          <video
            ref="videoRef"
            autoplay
            muted
            playsinline
            class="preview-video"
          />
          <div v-if="!previewStream" class="no-preview">
            No preview available
          </div>
        </div>
      </div>

      <!-- Refresh Button -->
      <button class="refresh-btn" @click="loadDevices" :disabled="isLoadingDevices">
        Refresh Devices
      </button>
    </div>
  </div>
</template>

<style scoped>
.device-selector {
  padding: 16px;
  background: #1a1a2e;
  border-radius: 8px;
  color: #fff;
}

.device-selector h3 {
  margin: 0 0 16px 0;
  font-size: 16px;
  color: #8be9fd;
}

.error-message {
  background: #ff5555;
  color: #fff;
  padding: 8px 12px;
  border-radius: 4px;
  margin-bottom: 12px;
  font-size: 14px;
}

.loading {
  text-align: center;
  padding: 20px;
  color: #888;
}

.device-controls {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.device-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.device-group label {
  font-size: 13px;
  color: #aaa;
}

.device-group select {
  padding: 10px 12px;
  border: 1px solid #333;
  border-radius: 6px;
  background: #16213e;
  color: #fff;
  font-size: 14px;
  cursor: pointer;
  transition: border-color 0.2s;
}

.device-group select:hover:not(:disabled) {
  border-color: #8be9fd;
}

.device-group select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.preview-container {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.preview-container label {
  font-size: 13px;
  color: #aaa;
}

.video-wrapper {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  background: #0f0f23;
  border-radius: 6px;
  overflow: hidden;
}

.preview-video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scaleX(-1);
}

.no-preview {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  color: #666;
  font-size: 14px;
}

.refresh-btn {
  padding: 10px 16px;
  background: #333;
  border: none;
  border-radius: 6px;
  color: #fff;
  font-size: 14px;
  cursor: pointer;
  transition: background 0.2s;
}

.refresh-btn:hover:not(:disabled) {
  background: #444;
}

.refresh-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.source-type-selector {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.source-type-selector label {
  font-size: 13px;
  color: #aaa;
}

.source-buttons {
  display: flex;
  gap: 8px;
}

.source-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px 16px;
  background: #16213e;
  border: 2px solid #333;
  border-radius: 8px;
  color: #aaa;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.source-btn:hover {
  border-color: #555;
  color: #fff;
}

.source-btn.active {
  border-color: #8be9fd;
  color: #8be9fd;
  background: rgba(139, 233, 253, 0.1);
}

.source-btn svg {
  flex-shrink: 0;
}

.screen-share-info {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  background: rgba(139, 233, 253, 0.1);
  border: 1px solid rgba(139, 233, 253, 0.3);
  border-radius: 6px;
  color: #8be9fd;
  font-size: 13px;
  line-height: 1.4;
}

.screen-share-info svg {
  flex-shrink: 0;
  margin-top: 2px;
}
</style>
