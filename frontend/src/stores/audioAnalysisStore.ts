import { defineStore } from "pinia";
import { ref, computed } from "vue";

/**
 * Audio analysis data structure
 * Contains frequency analysis information for audio-reactive effects
 */
export interface AudioAnalysisData {
  /** Overall audio intensity (0-1) */
  intensity: number;
  /** Bass frequency intensity (0-1) - Low frequencies */
  bassIntensity: number;
  /** Mid frequency intensity (0-1) - Medium frequencies */
  midIntensity: number;
  /** Treble frequency intensity (0-1) - High frequencies */
  trebleIntensity: number;
  /** Raw frequency data from analyzer */
  frequencyData: Uint8Array;
  /** Timestamp of the analysis */
  timestamp: number;
}

export const useAudioAnalysisStore = defineStore("audioAnalysis", () => {
  // Current audio analysis data
  const analysisData = ref<AudioAnalysisData | null>(null);

  // Whether audio analysis is active
  const isAnalyzing = ref(false);

  // Audio context and analyzer nodes
  const audioContext = ref<AudioContext | null>(null);
  const analyzerNode = ref<AnalyserNode | null>(null);
  const sourceNode = ref<MediaStreamAudioSourceNode | null>(null);

  // Animation frame ID for cleanup
  const animationFrameId = ref<number | null>(null);

  // Frequency data buffer - using ArrayBuffer explicitly to avoid SharedArrayBuffer issues
  const frequencyBuffer = ref<Uint8Array<ArrayBuffer> | null>(null);

  // Computed
  const hasAudioData = computed(() => analysisData.value !== null);
  const currentIntensity = computed(() => analysisData.value?.intensity ?? 0);
  const currentBassIntensity = computed(() => analysisData.value?.bassIntensity ?? 0);
  const currentMidIntensity = computed(() => analysisData.value?.midIntensity ?? 0);
  const currentTrebleIntensity = computed(() => analysisData.value?.trebleIntensity ?? 0);

  /**
   * Start analyzing audio from a MediaStream
   */
  function startAnalyzing(stream: MediaStream): boolean {
    // Check if stream has audio tracks
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      console.warn("[AudioAnalysisStore] No audio tracks in stream");
      return false;
    }

    // Stop any existing analysis
    stopAnalyzing();

    try {
      // Create audio context
      audioContext.value = new AudioContext();

      // Create analyzer node
      analyzerNode.value = audioContext.value.createAnalyser();
      analyzerNode.value.fftSize = 256; // 128 frequency bins
      analyzerNode.value.smoothingTimeConstant = 0.8;

      // Create source from stream
      sourceNode.value = audioContext.value.createMediaStreamSource(stream);
      sourceNode.value.connect(analyzerNode.value);

      // Initialize frequency buffer
      frequencyBuffer.value = new Uint8Array(analyzerNode.value.frequencyBinCount);

      isAnalyzing.value = true;

      // Start analysis loop
      analyzeLoop();

      console.log("[AudioAnalysisStore] Started audio analysis");
      return true;
    } catch (error) {
      console.error("[AudioAnalysisStore] Error starting analysis:", error);
      stopAnalyzing();
      return false;
    }
  }

  /**
   * Main analysis loop - runs every animation frame
   */
  function analyzeLoop(): void {
    if (!isAnalyzing.value || !analyzerNode.value || !frequencyBuffer.value) {
      return;
    }

    // Get frequency data
    analyzerNode.value.getByteFrequencyData(frequencyBuffer.value);

    // Calculate intensities for different frequency bands
    const binCount = frequencyBuffer.value.length;

    // Bass: 0-10% of frequencies (sub-bass and bass)
    const bassEnd = Math.floor(binCount * 0.1);
    let bassSum = 0;
    for (let i = 0; i < bassEnd; i++) {
      bassSum += frequencyBuffer.value[i];
    }
    const bassIntensity = bassSum / (bassEnd * 255);

    // Mid: 10-50% of frequencies (low-mid to high-mid)
    const midStart = bassEnd;
    const midEnd = Math.floor(binCount * 0.5);
    let midSum = 0;
    for (let i = midStart; i < midEnd; i++) {
      midSum += frequencyBuffer.value[i];
    }
    const midIntensity = midSum / ((midEnd - midStart) * 255);

    // Treble: 50-100% of frequencies (presence and brilliance)
    const trebleStart = midEnd;
    let trebleSum = 0;
    for (let i = trebleStart; i < binCount; i++) {
      trebleSum += frequencyBuffer.value[i];
    }
    const trebleIntensity = trebleSum / ((binCount - trebleStart) * 255);

    // Overall intensity (weighted average favoring bass slightly)
    const intensity = (bassIntensity * 0.4 + midIntensity * 0.35 + trebleIntensity * 0.25);

    // Update analysis data - copy frequency data to avoid reference issues
    const frequencyCopy = new Uint8Array(frequencyBuffer.value.length);
    frequencyCopy.set(frequencyBuffer.value);

    analysisData.value = {
      intensity: Math.min(intensity, 1),
      bassIntensity: Math.min(bassIntensity, 1),
      midIntensity: Math.min(midIntensity, 1),
      trebleIntensity: Math.min(trebleIntensity, 1),
      frequencyData: frequencyCopy,
      timestamp: Date.now(),
    };

    // Continue loop
    animationFrameId.value = requestAnimationFrame(analyzeLoop);
  }

  /**
   * Stop analyzing audio
   */
  function stopAnalyzing(): void {
    isAnalyzing.value = false;

    // Cancel animation frame
    if (animationFrameId.value !== null) {
      cancelAnimationFrame(animationFrameId.value);
      animationFrameId.value = null;
    }

    // Disconnect and cleanup nodes
    if (sourceNode.value) {
      sourceNode.value.disconnect();
      sourceNode.value = null;
    }

    if (analyzerNode.value) {
      analyzerNode.value.disconnect();
      analyzerNode.value = null;
    }

    // Close audio context
    if (audioContext.value) {
      audioContext.value.close();
      audioContext.value = null;
    }

    // Clear data
    analysisData.value = null;
    frequencyBuffer.value = null;

    console.log("[AudioAnalysisStore] Stopped audio analysis");
  }

  /**
   * Get current analysis data (for use in game loop)
   */
  function getAnalysisData(): AudioAnalysisData | null {
    return analysisData.value;
  }

  /**
   * Reset store state
   */
  function reset(): void {
    stopAnalyzing();
  }

  return {
    // State
    analysisData,
    isAnalyzing,

    // Computed
    hasAudioData,
    currentIntensity,
    currentBassIntensity,
    currentMidIntensity,
    currentTrebleIntensity,

    // Actions
    startAnalyzing,
    stopAnalyzing,
    getAnalysisData,
    reset,
  };
});
