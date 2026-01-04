<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, computed, nextTick } from 'vue';

interface Props {
  stream: MediaStream | null;
  isHost?: boolean;
  muted?: boolean;
  volume?: number;
  mirrored?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  isHost: false,
  muted: false,
  volume: 1,
  mirrored: true,
});

const videoRef = ref<HTMLVideoElement | null>(null);
const isPlaying = ref(false);
const hasVideo = ref(false);
const hasAudio = ref(false);

const videoStyle = computed(() => ({
  transform: props.mirrored ? 'scaleX(-1)' : 'none',
}));

function updateMediaState() {
  if (props.stream) {
    hasVideo.value = props.stream.getVideoTracks().length > 0;
    hasAudio.value = props.stream.getAudioTracks().length > 0;
  } else {
    hasVideo.value = false;
    hasAudio.value = false;
  }
}

function handlePlay() {
  isPlaying.value = true;
}

function handlePause() {
  isPlaying.value = false;
}

// Debounce play attempts to avoid AbortError from rapid stream updates
let playTimeoutId: ReturnType<typeof setTimeout> | null = null;
let userClickHandlerAdded = false;

// Apply stream to video element
async function applyStreamToVideo(stream: MediaStream | null) {
  // Wait for next tick to ensure videoRef is available
  await nextTick();

  if (!videoRef.value) {
    console.warn("[StreamPreview] videoRef not available yet");
    return;
  }

  console.log("[StreamPreview] Applying stream to video element:", {
    hasStream: !!stream,
    tracks: stream?.getTracks().length || 0,
  });

  // Set srcObject
  videoRef.value.srcObject = stream;
  updateMediaState();

  // Clear any pending play attempt
  if (playTimeoutId) {
    clearTimeout(playTimeoutId);
    playTimeoutId = null;
  }

  if (stream && stream.getTracks().length > 0) {
    // Debounce play to wait for all tracks to be added
    playTimeoutId = setTimeout(async () => {
      playTimeoutId = null;

      if (!videoRef.value || !props.stream) return;

      try {
        console.log("[StreamPreview] Attempting to play video...", {
          readyState: videoRef.value.readyState,
          networkState: videoRef.value.networkState,
          paused: videoRef.value.paused,
          currentTime: videoRef.value.currentTime,
          srcObject: !!videoRef.value.srcObject,
        });
        await videoRef.value.play();
        console.log("[StreamPreview] Video playing successfully", {
          videoWidth: videoRef.value.videoWidth,
          videoHeight: videoRef.value.videoHeight,
        });
      } catch (error: unknown) {
        const errorName = error instanceof Error ? error.name : 'Unknown';

        // Ignore AbortError - it means a new load interrupted us, which is fine
        if (errorName === 'AbortError') {
          console.log("[StreamPreview] Play aborted (new load), will retry");
          return;
        }

        console.warn("[StreamPreview] Autoplay blocked:", errorName);

        // For NotAllowedError (autoplay policy), add click handler
        if (!userClickHandlerAdded) {
          userClickHandlerAdded = true;
          const handleClick = async () => {
            userClickHandlerAdded = false;
            try {
              if (videoRef.value && props.stream) {
                await videoRef.value.play();
                console.log("[StreamPreview] Video playing after user interaction");
              }
            } catch (e) {
              console.error("[StreamPreview] Failed to play even after click:", e);
            }
          };
          document.addEventListener("click", handleClick, { once: true });
        }
      }
    }, 150); // Wait 150ms for additional tracks to be added
  }
}

// Watch for stream changes
watch(
  () => props.stream,
  (newStream, oldStream) => {
    console.log("[StreamPreview] Stream prop changed:", {
      hasNew: !!newStream,
      hasOld: !!oldStream,
      newTracks: newStream?.getTracks().length || 0,
      oldTracks: oldStream?.getTracks().length || 0,
      isHost: props.isHost,
    });

    // Log track details
    if (newStream) {
      newStream.getTracks().forEach((track) => {
        console.log(`[StreamPreview] Track: ${track.kind}, enabled: ${track.enabled}, readyState: ${track.readyState}, muted: ${track.muted}`);
      });
    }

    applyStreamToVideo(newStream);
  },
  { immediate: true }
);

// Watch for volume changes
watch(() => props.volume, (newVolume) => {
  if (videoRef.value) {
    videoRef.value.volume = newVolume;
  }
});

// Watch for muted changes
watch(() => props.muted, (newMuted) => {
  if (videoRef.value) {
    videoRef.value.muted = newMuted;
  }
});

onMounted(() => {
  console.log("[StreamPreview] Component mounted, stream:", !!props.stream);
  if (props.stream) {
    // Re-apply stream after mount to ensure video element is ready
    applyStreamToVideo(props.stream);
  }
  if (videoRef.value) {
    videoRef.value.muted = props.muted;
    videoRef.value.volume = props.volume;

    // Add debug event listeners
    videoRef.value.addEventListener('loadedmetadata', () => {
      console.log("[StreamPreview] loadedmetadata - video dimensions:", {
        videoWidth: videoRef.value?.videoWidth,
        videoHeight: videoRef.value?.videoHeight,
      });
    });
    videoRef.value.addEventListener('loadeddata', () => {
      console.log("[StreamPreview] loadeddata - first frame available");
    });
    videoRef.value.addEventListener('canplay', () => {
      console.log("[StreamPreview] canplay - ready to play");
    });
    videoRef.value.addEventListener('playing', () => {
      console.log("[StreamPreview] playing - playback started");
    });
    videoRef.value.addEventListener('waiting', () => {
      console.log("[StreamPreview] waiting - buffering");
    });
    videoRef.value.addEventListener('stalled', () => {
      console.log("[StreamPreview] stalled - no data available");
    });
    videoRef.value.addEventListener('error', () => {
      console.error("[StreamPreview] video error:", videoRef.value?.error);
    });
  }
});

onUnmounted(() => {
  if (videoRef.value) {
    videoRef.value.srcObject = null;
  }
});
</script>

<template>
  <div class="stream-preview" :class="{ 'is-host': isHost }">
    <div class="video-container">
      <video
        ref="videoRef"
        autoplay
        playsinline
        :muted="muted"
        :style="videoStyle"
        @play="handlePlay"
        @pause="handlePause"
      />

      <!-- No Stream Placeholder -->
      <div v-if="!stream" class="placeholder">
        <div class="placeholder-icon">
          <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/>
            <line x1="7" y1="2" x2="7" y2="22"/>
            <line x1="17" y1="2" x2="17" y2="22"/>
            <line x1="2" y1="12" x2="22" y2="12"/>
            <line x1="2" y1="7" x2="7" y2="7"/>
            <line x1="2" y1="17" x2="7" y2="17"/>
            <line x1="17" y1="17" x2="22" y2="17"/>
            <line x1="17" y1="7" x2="22" y2="7"/>
          </svg>
        </div>
        <span>{{ isHost ? 'Preview will appear here' : 'Waiting for stream...' }}</span>
      </div>

      <!-- Status Indicators -->
      <div class="status-bar" v-if="stream">
        <!-- Muted Indicator -->
        <div v-if="muted" class="status-indicator muted" title="Audio muted">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="1" y1="1" x2="23" y2="23"/>
            <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/>
            <path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/>
            <line x1="12" y1="19" x2="12" y2="23"/>
            <line x1="8" y1="23" x2="16" y2="23"/>
          </svg>
        </div>

        <!-- No Video Indicator -->
        <div v-if="!hasVideo && hasAudio" class="status-indicator audio-only" title="Audio only">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
            <line x1="12" y1="19" x2="12" y2="23"/>
            <line x1="8" y1="23" x2="16" y2="23"/>
          </svg>
        </div>

        <!-- Live Indicator -->
        <div v-if="isPlaying" class="status-indicator live">
          <span class="live-dot"></span>
          LIVE
        </div>

        <!-- Host Badge -->
        <div v-if="isHost" class="status-indicator host-badge">
          HOST
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.stream-preview {
  position: relative;
  width: 100%;
  background: #0f0f23;
  border-radius: 8px;
  overflow: hidden;
}

.video-container {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
}

video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  background: #000;
}

.placeholder {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: #666;
  background: #0f0f23;
}

.placeholder-icon {
  opacity: 0.5;
}

.placeholder span {
  font-size: 14px;
}

.status-bar {
  position: absolute;
  top: 8px;
  left: 8px;
  right: 8px;
  display: flex;
  gap: 8px;
  align-items: center;
}

.status-indicator {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
}

.status-indicator.muted {
  background: rgba(255, 85, 85, 0.9);
  color: #fff;
}

.status-indicator.audio-only {
  background: rgba(80, 200, 120, 0.9);
  color: #fff;
}

.status-indicator.live {
  background: rgba(255, 0, 0, 0.9);
  color: #fff;
  margin-left: auto;
}

.live-dot {
  width: 6px;
  height: 6px;
  background: #fff;
  border-radius: 50%;
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.status-indicator.host-badge {
  background: rgba(139, 233, 253, 0.9);
  color: #0f0f23;
}

.is-host .video-container {
  border: 2px solid #8be9fd;
}
</style>
