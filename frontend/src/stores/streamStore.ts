import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

export interface MediaDevice {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'videoinput' | 'audiooutput';
}

export type StreamSourceType = 'camera' | 'screen';

export const useStreamStore = defineStore('stream', () => {
  // Connection state
  const mediaServiceUrl = ref<string>('');
  const isConnected = ref(false);
  const isConnecting = ref(false);
  const connectionError = ref<string | null>(null);

  // Host state
  const isHost = ref(false);
  const isProducing = ref(false);
  const localStream = ref<MediaStream | null>(null);

  // Device selection
  const availableDevices = ref<MediaDevice[]>([]);
  const selectedVideoDeviceId = ref<string>('');
  const selectedAudioDeviceId = ref<string>('');
  const streamSourceType = ref<StreamSourceType>('camera');

  // Viewer state
  const remoteStream = ref<MediaStream | null>(null);
  const isConsuming = ref(false);
  const isStreamAvailable = ref(false);

  // Controls
  const isMuted = ref(false);
  const isVideoEnabled = ref(true);
  const volume = ref(1);

  // Computed
  const hasVideoDevice = computed(() =>
    availableDevices.value.some(d => d.kind === 'videoinput')
  );

  const hasAudioDevice = computed(() =>
    availableDevices.value.some(d => d.kind === 'audioinput')
  );

  const videoDevices = computed(() =>
    availableDevices.value.filter(d => d.kind === 'videoinput')
  );

  const audioDevices = computed(() =>
    availableDevices.value.filter(d => d.kind === 'audioinput')
  );

  const canStartStream = computed(() =>
    isHost.value &&
    !isProducing.value &&
    (streamSourceType.value === 'screen' ||
      ((hasVideoDevice.value || hasAudioDevice.value) &&
      (selectedVideoDeviceId.value || selectedAudioDeviceId.value)))
  );

  const isScreenShare = computed(() => streamSourceType.value === 'screen');

  // Actions
  async function loadDevices(): Promise<void> {
    try {
      // Request permission first to get device labels
      const tempStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true
      });

      // Stop the temp stream immediately
      tempStream.getTracks().forEach(track => track.stop());

      const devices = await navigator.mediaDevices.enumerateDevices();

      availableDevices.value = devices
        .filter(d => d.kind === 'videoinput' || d.kind === 'audioinput')
        .map(d => ({
          deviceId: d.deviceId,
          label: d.label || `${d.kind} (${d.deviceId.slice(0, 8)})`,
          kind: d.kind as 'audioinput' | 'videoinput',
        }));

      // Set default devices
      if (!selectedVideoDeviceId.value && videoDevices.value.length > 0) {
        selectedVideoDeviceId.value = videoDevices.value[0].deviceId;
      }
      if (!selectedAudioDeviceId.value && audioDevices.value.length > 0) {
        selectedAudioDeviceId.value = audioDevices.value[0].deviceId;
      }
    } catch (error) {
      console.error('[StreamStore] Error loading devices:', error);
      connectionError.value = 'Failed to access media devices. Please check permissions.';
    }
  }

  async function getLocalStream(): Promise<MediaStream | null> {
    // If screen share is selected, use getDisplayMedia
    if (streamSourceType.value === 'screen') {
      return getScreenStream();
    }

    try {
      const constraints: MediaStreamConstraints = {};

      if (selectedVideoDeviceId.value) {
        constraints.video = { deviceId: { exact: selectedVideoDeviceId.value } };
      }

      if (selectedAudioDeviceId.value) {
        constraints.audio = { deviceId: { exact: selectedAudioDeviceId.value } };
      }

      if (!constraints.video && !constraints.audio) {
        connectionError.value = 'No media device selected';
        return null;
      }

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      localStream.value = stream;

      return stream;
    } catch (error) {
      console.error('[StreamStore] Error getting local stream:', error);
      connectionError.value = 'Failed to access camera/microphone';
      return null;
    }
  }

  async function getScreenStream(): Promise<MediaStream | null> {
    try {
      const displayMediaOptions: DisplayMediaStreamOptions = {
        video: {
          displaySurface: 'monitor',
        },
        audio: true, // Include system audio if available
      };

      const screenStream = await navigator.mediaDevices.getDisplayMedia(displayMediaOptions);

      // Optionally add microphone audio if selected
      if (selectedAudioDeviceId.value) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: { deviceId: { exact: selectedAudioDeviceId.value } }
          });

          // Add microphone track to screen stream
          const micTrack = micStream.getAudioTracks()[0];
          if (micTrack) {
            screenStream.addTrack(micTrack);
          }
        } catch (micError) {
          console.warn('[StreamStore] Could not add microphone to screen share:', micError);
        }
      }

      // Handle when user stops screen sharing via browser UI
      screenStream.getVideoTracks()[0].onended = () => {
        console.log('[StreamStore] Screen share ended by user');
        stopLocalStream();
      };

      localStream.value = screenStream;
      return screenStream;
    } catch (error) {
      console.error('[StreamStore] Error getting screen stream:', error);
      if ((error as Error).name === 'NotAllowedError') {
        connectionError.value = 'Screen sharing was cancelled or denied';
      } else {
        connectionError.value = 'Failed to start screen sharing';
      }
      return null;
    }
  }

  function setStreamSourceType(type: StreamSourceType): void {
    streamSourceType.value = type;
  }

  function stopLocalStream(): void {
    if (localStream.value) {
      localStream.value.getTracks().forEach(track => track.stop());
      localStream.value = null;
    }
  }

  function setRemoteStream(stream: MediaStream | null): void {
    remoteStream.value = stream;
  }

  function toggleMute(): void {
    isMuted.value = !isMuted.value;

    // Mute local audio track if producing
    if (localStream.value) {
      localStream.value.getAudioTracks().forEach(track => {
        track.enabled = !isMuted.value;
      });
    }
  }

  function toggleVideo(): void {
    isVideoEnabled.value = !isVideoEnabled.value;

    // Disable local video track if producing
    if (localStream.value) {
      localStream.value.getVideoTracks().forEach(track => {
        track.enabled = isVideoEnabled.value;
      });
    }
  }

  function setVolume(newVolume: number): void {
    volume.value = Math.max(0, Math.min(1, newVolume));
  }

  function setMediaServiceUrl(url: string): void {
    mediaServiceUrl.value = url;
  }

  function setIsHost(host: boolean): void {
    isHost.value = host;
  }

  function setIsStreamAvailable(available: boolean): void {
    isStreamAvailable.value = available;
  }

  function setConnectionState(connected: boolean, connecting: boolean = false): void {
    isConnected.value = connected;
    isConnecting.value = connecting;
    if (connected) {
      connectionError.value = null;
    }
  }

  function setProducingState(producing: boolean): void {
    isProducing.value = producing;
  }

  function setConsumingState(consuming: boolean): void {
    isConsuming.value = consuming;
  }

  function setError(error: string | null): void {
    connectionError.value = error;
  }

  function reset(): void {
    stopLocalStream();

    isConnected.value = false;
    isConnecting.value = false;
    connectionError.value = null;
    isProducing.value = false;
    isConsuming.value = false;
    remoteStream.value = null;
    isStreamAvailable.value = false;
    isMuted.value = false;
    isVideoEnabled.value = true;
    volume.value = 1;
  }

  return {
    // State
    mediaServiceUrl,
    isConnected,
    isConnecting,
    connectionError,
    isHost,
    isProducing,
    localStream,
    availableDevices,
    selectedVideoDeviceId,
    selectedAudioDeviceId,
    streamSourceType,
    remoteStream,
    isConsuming,
    isStreamAvailable,
    isMuted,
    isVideoEnabled,
    volume,

    // Computed
    hasVideoDevice,
    hasAudioDevice,
    videoDevices,
    audioDevices,
    canStartStream,
    isScreenShare,

    // Actions
    loadDevices,
    getLocalStream,
    getScreenStream,
    setStreamSourceType,
    stopLocalStream,
    setRemoteStream,
    toggleMute,
    toggleVideo,
    setVolume,
    setMediaServiceUrl,
    setIsHost,
    setIsStreamAvailable,
    setConnectionState,
    setProducingState,
    setConsumingState,
    setError,
    reset,
  };
});
