import { ref, onUnmounted } from "vue";
import { useStreamStore } from "../stores/streamStore";
import { MediasoupClient } from "../services/mediasoupClient";

export function useMediaStream() {
  const streamStore = useStreamStore();
  const mediasoupClient = ref<MediasoupClient | null>(null);
  const unsubscribeMessage = ref<(() => void) | null>(null);

  // Initialize device loading
  async function loadDevices(): Promise<void> {
    await streamStore.loadDevices();
  }

  // Connect as producer (host)
  async function connectAsProducer(
    mediaServiceUrl: string,
    roomId: string,
    sessionId: string
  ): Promise<void> {
    if (mediasoupClient.value?.isConnected()) {
      console.log("[useMediaStream] Already connected");
      return;
    }

    try {
      streamStore.setConnectionState(false, true);
      streamStore.setError(null);

      mediasoupClient.value = new MediasoupClient();
      await mediasoupClient.value.connect(
        mediaServiceUrl,
        roomId,
        sessionId,
        true
      );

      // Subscribe to messages
      unsubscribeMessage.value = mediasoupClient.value.onMessage((message) => {
        handleServerMessage(message);
      });

      // Join as producer and get router capabilities
      const routerCapabilities = await mediasoupClient.value.joinAsProducer();

      // Load device with router capabilities
      await mediasoupClient.value.loadDevice(routerCapabilities);

      // Create send transport
      await mediasoupClient.value.createSendTransport();

      streamStore.setConnectionState(true, false);
      console.log("[useMediaStream] Connected as producer");
    } catch (error) {
      console.error("[useMediaStream] Error connecting as producer:", error);
      streamStore.setError((error as Error).message);
      streamStore.setConnectionState(false, false);
      throw error;
    }
  }

  // Connect as consumer (viewer)
  async function connectAsConsumer(
    mediaServiceUrl: string,
    roomId: string,
    sessionId: string
  ): Promise<void> {
    if (mediasoupClient.value?.isConnected()) {
      console.log("[useMediaStream] Already connected");
      return;
    }

    try {
      streamStore.setConnectionState(false, true);
      streamStore.setError(null);

      mediasoupClient.value = new MediasoupClient();
      await mediasoupClient.value.connect(
        mediaServiceUrl,
        roomId,
        sessionId,
        false
      );

      // Subscribe to messages BEFORE joining to catch any early events
      unsubscribeMessage.value = mediasoupClient.value.onMessage((message) => {
        handleServerMessage(message);
      });

      // Join as consumer - send empty capabilities initially
      // Server will send us router capabilities that we'll use to load device
      const routerCapabilities = await mediasoupClient.value.joinAsConsumer({
        codecs: [],
        headerExtensions: [],
      });

      // Load device with router capabilities
      await mediasoupClient.value.loadDevice(routerCapabilities);

      // Create receive transport
      await mediasoupClient.value.createRecvTransport();

      streamStore.setConnectionState(true, false);
      console.log("[useMediaStream] Connected as consumer");
    } catch (error) {
      console.error("[useMediaStream] Error connecting as consumer:", error);
      streamStore.setError((error as Error).message);
      streamStore.setConnectionState(false, false);
      throw error;
    }
  }

  // Start producing (host)
  async function startProducing(): Promise<void> {
    if (!mediasoupClient.value?.isConnected()) {
      throw new Error("Not connected to media server");
    }

    try {
      // Get local stream with selected devices
      const stream = await streamStore.getLocalStream();
      if (!stream) {
        throw new Error("Failed to get local stream");
      }

      // Produce video track
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        await mediasoupClient.value.produce(videoTrack);
      }

      // Produce audio track
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        await mediasoupClient.value.produce(audioTrack);
      }

      streamStore.setProducingState(true);
      console.log("[useMediaStream] Started producing");
    } catch (error) {
      console.error("[useMediaStream] Error starting production:", error);
      streamStore.setError((error as Error).message);
      throw error;
    }
  }

  // Stop producing (host) - closes all producers and notifies server
  async function stopProducing(): Promise<void> {
    if (mediasoupClient.value) {
      await mediasoupClient.value.stopAllProducing();
    }

    streamStore.stopLocalStream();
    streamStore.setProducingState(false);
    console.log("[useMediaStream] Stopped producing");
  }

  // Start consuming a producer (viewer)
  async function consumeProducer(
    producerId: string
  ): Promise<MediaStreamTrack | null> {
    if (!mediasoupClient.value?.isConnected()) {
      throw new Error("Not connected to media server");
    }

    try {
      const consumer = await mediasoupClient.value.consume(producerId);
      return consumer.track;
    } catch (error) {
      console.error("[useMediaStream] Error consuming producer:", error);
      throw error;
    }
  }

  // Start consuming all available producers (viewer)
  async function startConsuming(): Promise<void> {
    if (!mediasoupClient.value?.isConnected()) {
      throw new Error("Not connected to media server");
    }

    try {
      streamStore.setConsumingState(true);

      // Get list of available producers
      const producerIds = await mediasoupClient.value.getAvailableProducers();
      console.log(
        `[useMediaStream] Found ${producerIds.length} producers to consume:`,
        producerIds
      );

      if (producerIds.length === 0) {
        console.log(
          "[useMediaStream] No producers available yet - will wait for new-producer events"
        );
        return;
      }

      // Consume all producers and collect tracks BEFORE creating stream
      const tracks: MediaStreamTrack[] = [];

      for (const producerId of producerIds) {
        try {
          console.log(`[useMediaStream] Consuming producer: ${producerId}`);
          const track = await consumeProducer(producerId);
          if (track) {
            console.log(
              `[useMediaStream] Got track from producer ${producerId}: ${track.kind}`
            );
            tracks.push(track);
          }
        } catch (error) {
          console.error(
            `[useMediaStream] Error consuming producer ${producerId}:`,
            error
          );
        }
      }

      // Create stream with all tracks at once to avoid multiple updates
      if (tracks.length > 0) {
        const newStream = new MediaStream(tracks);
        streamStore.setRemoteStream(newStream);
        streamStore.setIsStreamAvailable(true);
        console.log(
          `[useMediaStream] Created remote stream with ${tracks.length} tracks:`,
          tracks.map((t) => t.kind).join(", ")
        );
      }

      console.log(
        `[useMediaStream] Started consuming - consumed ${tracks.length}/${producerIds.length} producers`
      );
    } catch (error) {
      console.error("[useMediaStream] Error starting consumption:", error);
      streamStore.setError((error as Error).message);
      streamStore.setConsumingState(false);
      throw error;
    }
  }

  // Handle server messages
  function handleServerMessage(message: {
    type: string;
    data?: Record<string, unknown>;
  }): void {
    console.log(
      "[useMediaStream] Server message received:",
      message.type,
      message.data
    );

    switch (message.type) {
      case "new-producer":
        // New producer available, consume it if we're a consumer
        if (message.data?.producerId && !streamStore.isHost) {
          const producerId = message.data.producerId as string;
          const kind = message.data.kind as string;
          console.log(
            `[useMediaStream] New producer notification: ${producerId} (${kind})`
          );

          // Only consume if we have a receive transport ready
          if (mediasoupClient.value?.isConnected()) {
            consumeProducer(producerId)
              .then((track) => {
                if (track) {
                  console.log(
                    `[useMediaStream] Successfully consumed ${kind} track`
                  );
                  addTrackToRemoteStream(track);
                }
              })
              .catch((error) => {
                console.error(
                  `[useMediaStream] Failed to consume producer ${producerId}:`,
                  error
                );
              });
          } else {
            console.warn(
              "[useMediaStream] Received new-producer but not connected yet"
            );
          }
        }
        break;

      case "producer-closed":
        const closedProducerId = message.data?.producerId;
        console.log("[useMediaStream] Producer closed:", closedProducerId);

        if (closedProducerId === "all") {
          // All producers closed, clear remote stream
          console.log(
            "[useMediaStream] All producers closed - clearing stream"
          );
          streamStore.setRemoteStream(null);
          streamStore.setIsStreamAvailable(false);
          streamStore.setConsumingState(false);
        } else if (closedProducerId && typeof closedProducerId === "string") {
          // Individual producer closed - remove from consumers
          // This happens when host stops individual tracks
          console.log(
            `[useMediaStream] Individual producer ${closedProducerId} closed`
          );

          // Check if we still have active tracks
          const currentStream = streamStore.remoteStream;
          if (currentStream) {
            const remainingTracks = currentStream.getTracks();
            console.log(
              `[useMediaStream] Remaining tracks after producer close: ${remainingTracks.length}`
            );

            if (remainingTracks.length === 0) {
              console.log("[useMediaStream] No more tracks - clearing stream");
              streamStore.setRemoteStream(null);
              streamStore.setIsStreamAvailable(false);
            }
          }
        }
        break;

      case "error":
        const errorMsg = (message.data?.message as string) || "Unknown error";
        console.error("[useMediaStream] Server error:", errorMsg);
        streamStore.setError(errorMsg);
        break;

      default:
        console.log("[useMediaStream] Unhandled message type:", message.type);
    }
  }

  // Add track to remote stream
  function addTrackToRemoteStream(track: MediaStreamTrack): void {
    // Always create a new MediaStream to ensure Vue reactivity
    const currentStream = streamStore.remoteStream;
    const newStream = new MediaStream();

    // Copy existing tracks of different kind
    if (currentStream) {
      currentStream.getTracks().forEach((t) => {
        if (t.kind !== track.kind) {
          newStream.addTrack(t);
        }
      });
    }

    // Add the new track
    newStream.addTrack(track);

    // Set the new stream - this triggers Vue reactivity
    streamStore.setRemoteStream(newStream);
    streamStore.setIsStreamAvailable(true);

    console.log(
      `[useMediaStream] Added ${
        track.kind
      } track to remote stream. Total tracks: ${newStream.getTracks().length}`
    );
  }

  // Stop consuming (viewer) - disconnects but preserves stream availability state
  function stopConsuming(): void {
    console.log("[useMediaStream] stopConsuming() called");

    if (unsubscribeMessage.value) {
      unsubscribeMessage.value();
      unsubscribeMessage.value = null;
    }

    if (mediasoupClient.value) {
      console.log("[useMediaStream] Closing mediasoup client connection");
      mediasoupClient.value.disconnect();
      mediasoupClient.value = null;
    }

    // Reset consumer state but keep isStreamAvailable intact
    // so the viewer can reconnect without waiting for host event
    streamStore.setRemoteStream(null);
    streamStore.setConsumingState(false);
    streamStore.setConnectionState(false, false);
    streamStore.setError(null);

    console.log("[useMediaStream] Stopped consuming (stream availability preserved)");
  }

  // Disconnect - full reset (used for cleanup on unmount)
  function disconnect(): void {
    console.log("[useMediaStream] disconnect() called");

    if (unsubscribeMessage.value) {
      unsubscribeMessage.value();
      unsubscribeMessage.value = null;
    }

    if (mediasoupClient.value) {
      console.log("[useMediaStream] Closing mediasoup client connection");
      mediasoupClient.value.disconnect();
      mediasoupClient.value = null;
    }

    streamStore.reset();
    console.log("[useMediaStream] Disconnected and reset");
  }

  // Get remote stream from consumers
  function getRemoteStream(): MediaStream | null {
    if (!mediasoupClient.value) return null;

    const consumers = mediasoupClient.value.getConsumers();
    if (consumers.length === 0) return null;

    const stream = new MediaStream();
    consumers.forEach((consumer) => {
      stream.addTrack(consumer.track);
    });

    return stream;
  }

  // Cleanup on unmount
  onUnmounted(() => {
    console.log(
      "[useMediaStream] Component unmounting - disconnecting from media server"
    );
    console.trace("[useMediaStream] Unmount stack trace:");
    disconnect();
  });

  return {
    // State from store
    isConnected: streamStore.isConnected,
    isConnecting: streamStore.isConnecting,
    connectionError: streamStore.connectionError,
    isProducing: streamStore.isProducing,
    isConsuming: streamStore.isConsuming,
    localStream: streamStore.localStream,
    remoteStream: streamStore.remoteStream,
    isStreamAvailable: streamStore.isStreamAvailable,
    availableDevices: streamStore.availableDevices,
    selectedVideoDeviceId: streamStore.selectedVideoDeviceId,
    selectedAudioDeviceId: streamStore.selectedAudioDeviceId,
    isMuted: streamStore.isMuted,
    isVideoEnabled: streamStore.isVideoEnabled,
    volume: streamStore.volume,
    canStartStream: streamStore.canStartStream,

    // Methods
    loadDevices,
    connectAsProducer,
    connectAsConsumer,
    startProducing,
    stopProducing,
    consumeProducer,
    startConsuming,
    stopConsuming,
    disconnect,
    getRemoteStream,

    // Store methods
    toggleMute: streamStore.toggleMute,
    toggleVideo: streamStore.toggleVideo,
    setVolume: streamStore.setVolume,
  };
}

export default useMediaStream;
