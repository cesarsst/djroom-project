<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from "vue";
import { storeToRefs } from "pinia";
import { useStreamStore } from "../stores/streamStore";
import { useGameStore } from "../stores/gameStore";
import { useMediaStream } from "../composables/useMediaStream";
import { useAudioAnalyzer } from "../composables/useAudioAnalyzer";
import { setAudioDataCallback } from "../game/GameScene";
import DeviceSelector from "./DeviceSelector.vue";
import StreamPreview from "./StreamPreview.vue";
import StreamControls from "./StreamControls.vue";
import ViewerControls from "./ViewerControls.vue";

const streamStore = useStreamStore();
const gameStore = useGameStore();
const mediaStream = useMediaStream();
const audioAnalyzer = useAudioAnalyzer();

// Get reactive refs from stores
const {
  isProducing,
  isConnecting,
  isMuted,
  isVideoEnabled,
  canStartStream,
  connectionError,
  localStream,
  remoteStream,
  isConsuming,
  isStreamAvailable,
  volume,
  isScreenShare,
} = storeToRefs(streamStore);

const deviceSelectorRef = ref<InstanceType<typeof DeviceSelector> | null>(null);
const isExpanded = ref(true);

// Computed properties
const isHost = computed(() => gameStore.isHost);
const mediaServiceUrl = computed(() => {
  // Get from game state when available
  const room = gameStore.room;
  if (room?.state?.mediaServiceUrl) {
    return room.state.mediaServiceUrl;
  }
  return "ws://localhost:4000";
});

// Keep stream store role in sync with game store
watch(
  isHost,
  (value) => {
    streamStore.setIsHost(value);
  },
  { immediate: true }
);

const roomId = computed(() => gameStore.roomId);
const sessionId = computed(() => gameStore.room?.sessionId || "");
const isStreaming = computed(() => gameStore.isStreaming);

// Force canStartStream to be boolean (fix HMR issue)
const canStartStreamBoolean = computed(() => Boolean(canStartStream.value));

// Debug: Watch remoteStream changes and start audio analysis for viewers
watch(
  remoteStream,
  (newStream) => {
    console.log("[StreamPanel] remoteStream changed:", {
      hasStream: !!newStream,
      tracks: newStream?.getTracks().length || 0,
      trackKinds: newStream?.getTracks().map((t) => t.kind) || [],
      trackStates:
        newStream
          ?.getTracks()
          .map((t) => ({
            kind: t.kind,
            enabled: t.enabled,
            readyState: t.readyState,
          })) || [],
    });

    // Start/stop audio analysis for viewers based on stream availability
    if (!isHost.value && newStream) {
      const hasAudioTrack = newStream.getAudioTracks().length > 0;
      if (hasAudioTrack) {
        console.log("[StreamPanel] Starting audio analysis for viewer");
        audioAnalyzer.startAnalysis(newStream);
        // Connect audio analyzer to game scene
        setAudioDataCallback(() => audioAnalyzer.getAnalysisData());
      }
    } else if (!newStream) {
      console.log("[StreamPanel] Stopping audio analysis - no stream");
      audioAnalyzer.stopAnalysis();
      setAudioDataCallback(null);
    }
  },
  { immediate: true }
);

// Watch for stream availability changes (no auto-connect - user must click to watch)
watch(
  isStreaming,
  (newIsStreaming) => {
    console.log("[StreamPanel] Stream availability changed:", newIsStreaming);
    streamStore.setIsStreamAvailable(newIsStreaming);
  },
  { immediate: true }
);

// Host: Start streaming
async function startStreaming() {
  if (!isHost.value || !roomId.value || !sessionId.value) return;

  try {
    // Connect to media server
    await mediaStream.connectAsProducer(
      mediaServiceUrl.value,
      roomId.value,
      sessionId.value
    );

    // Start producing
    await mediaStream.startProducing();

    // Notify game server that streaming started
    gameStore.room?.send("start_streaming");
  } catch (error) {
    console.error("[StreamPanel] Error starting stream:", error);
  }
}

// Host: Stop streaming
async function stopStreaming() {
  console.log("[StreamPanel] stopStreaming called");

  await mediaStream.stopProducing();
  mediaStream.disconnect();

  // Notify game server that streaming stopped
  gameStore.room?.send("stop_streaming");
}

// Viewer: Start watching
async function startWatching() {
  if (isHost.value || !roomId.value || !sessionId.value) return;

  try {
    // Connect to media server
    await mediaStream.connectAsConsumer(
      mediaServiceUrl.value,
      roomId.value,
      sessionId.value
    );

    // Start consuming
    await mediaStream.startConsuming();
  } catch (error) {
    console.error("[StreamPanel] Error starting to watch:", error);
  }
}

// Viewer: Stop watching
function stopWatching() {
  // Stop audio analysis and disconnect callback
  audioAnalyzer.stopAnalysis();
  setAudioDataCallback(null);
  mediaStream.disconnect();
}

// Toggle panel expansion
function toggleExpanded() {
  isExpanded.value = !isExpanded.value;
}

// Handle volume change
function handleVolumeChange(newVolume: number) {
  streamStore.setVolume(newVolume);
}

// Handle mute change
function handleMuteChange(muted: boolean) {
  if (muted !== isMuted.value) {
    streamStore.toggleMute();
  }
}

// Cleanup on unmount
onUnmounted(() => {
  deviceSelectorRef.value?.cleanup();
  // Stop audio analysis and disconnect callback
  audioAnalyzer.stopAnalysis();
  setAudioDataCallback(null);
  mediaStream.disconnect();
});
</script>

<template>
  <div class="stream-panel" :class="{ collapsed: !isExpanded }">
    <!-- Header -->
    <div class="panel-header" @click="toggleExpanded">
      <h2>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polygon points="23 7 16 12 23 17 23 7" />
          <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
        </svg>
        Stream
        <span v-if="isStreaming" class="live-badge">LIVE</span>
      </h2>
      <button class="toggle-btn" :class="{ rotated: !isExpanded }">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
    </div>

    <!-- Content -->
    <div v-show="isExpanded" class="panel-content">
      <!-- Host View -->
      <template v-if="isHost">
        <DeviceSelector ref="deviceSelectorRef" />

        <StreamPreview
          :stream="localStream"
          :is-host="true"
          :muted="true"
          :mirrored="!isScreenShare"
        />

        <StreamControls
          :is-streaming="isProducing"
          :is-connecting="isConnecting"
          :is-muted="isMuted"
          :is-video-enabled="isVideoEnabled"
          :can-start="canStartStreamBoolean"
          :error="connectionError"
          @start="startStreaming"
          @stop="stopStreaming"
          @toggle-mute="mediaStream.toggleMute"
          @toggle-video="mediaStream.toggleVideo"
        />
      </template>

      <!-- Viewer View -->
      <template v-else>
        <StreamPreview
          :stream="remoteStream"
          :is-host="false"
          :muted="isMuted"
          :volume="volume"
          :mirrored="false"
        />

        <ViewerControls
          :is-watching="isConsuming"
          :is-connecting="isConnecting"
          :is-stream-available="isStreamAvailable"
          :is-muted="isMuted"
          :volume="volume"
          :error="connectionError"
          @start="startWatching"
          @stop="stopWatching"
          @update:muted="handleMuteChange"
          @update:volume="handleVolumeChange"
        />
      </template>
    </div>
  </div>
</template>

<style scoped>
.stream-panel {
  background: #16213e;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
  transition: all 0.3s ease;
}

.stream-panel.collapsed {
  max-height: 56px;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
  background: #1a1a2e;
  cursor: pointer;
  user-select: none;
  transition: background 0.2s;
}

.panel-header:hover {
  background: #1f1f38;
}

.panel-header h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: #fff;
}

.live-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  background: #ff0000;
  color: #fff;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.7;
  }
}

.toggle-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  background: transparent;
  border: none;
  color: #888;
  cursor: pointer;
  transition: all 0.2s;
}

.toggle-btn:hover {
  color: #fff;
}

.toggle-btn.rotated {
  transform: rotate(-90deg);
}

.panel-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
}
</style>
