import { ref, watch, onUnmounted } from "vue";
import { useAudioAnalysisStore } from "../stores/audioAnalysisStore";
import type { AudioAnalysisData } from "../stores/audioAnalysisStore";

/**
 * Composable to manage audio analysis from a MediaStream
 * Automatically starts/stops analysis when stream changes
 */
export function useAudioAnalyzer() {
  const audioAnalysisStore = useAudioAnalysisStore();
  const currentStream = ref<MediaStream | null>(null);

  /**
   * Start analyzing audio from a stream
   */
  function startAnalysis(stream: MediaStream | null): boolean {
    if (!stream) {
      console.log("[useAudioAnalyzer] No stream provided");
      return false;
    }

    // Check if it's the same stream
    if (currentStream.value === stream && audioAnalysisStore.isAnalyzing) {
      console.log("[useAudioAnalyzer] Already analyzing this stream");
      return true;
    }

    // Stop any existing analysis
    stopAnalysis();

    // Start new analysis
    currentStream.value = stream;
    const success = audioAnalysisStore.startAnalyzing(stream);

    if (success) {
      console.log("[useAudioAnalyzer] Started audio analysis for stream");
    } else {
      console.warn("[useAudioAnalyzer] Failed to start audio analysis");
      currentStream.value = null;
    }

    return success;
  }

  /**
   * Stop analyzing audio
   */
  function stopAnalysis(): void {
    if (audioAnalysisStore.isAnalyzing) {
      audioAnalysisStore.stopAnalyzing();
    }
    currentStream.value = null;
  }

  /**
   * Get current analysis data
   */
  function getAnalysisData(): AudioAnalysisData | null {
    return audioAnalysisStore.getAnalysisData();
  }

  /**
   * Watch a stream ref and automatically start/stop analysis
   */
  function watchStream(streamRef: ReturnType<typeof ref<MediaStream | null>>) {
    return watch(
      streamRef,
      (newStream, oldStream) => {
        if (newStream !== oldStream) {
          if (newStream) {
            // Check if stream has audio tracks
            const audioTracks = newStream.getAudioTracks();
            if (audioTracks.length > 0) {
              startAnalysis(newStream);
            } else {
              console.log("[useAudioAnalyzer] Stream has no audio tracks, waiting...");
              // Listen for track additions
              newStream.onaddtrack = (event) => {
                if (event.track.kind === "audio") {
                  console.log("[useAudioAnalyzer] Audio track added to stream");
                  startAnalysis(newStream);
                }
              };
            }
          } else {
            stopAnalysis();
          }
        }
      },
      { immediate: true }
    );
  }

  // Cleanup on unmount
  onUnmounted(() => {
    stopAnalysis();
  });

  return {
    // State
    isAnalyzing: audioAnalysisStore.isAnalyzing,
    analysisData: audioAnalysisStore.analysisData,
    hasAudioData: audioAnalysisStore.hasAudioData,

    // Computed values
    currentIntensity: audioAnalysisStore.currentIntensity,
    currentBassIntensity: audioAnalysisStore.currentBassIntensity,
    currentMidIntensity: audioAnalysisStore.currentMidIntensity,
    currentTrebleIntensity: audioAnalysisStore.currentTrebleIntensity,

    // Methods
    startAnalysis,
    stopAnalysis,
    getAnalysisData,
    watchStream,
  };
}

export default useAudioAnalyzer;
