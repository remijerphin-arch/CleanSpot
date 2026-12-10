// CleanSpot AI Camera Architecture — Coming Soon
// Explicitly non-operational until on-device or edge vision model weights are integrated and tested.

export interface AiCameraFramePrediction {
  status: 'COMING_SOON';
  operational: false;
  message: string;
}

export const AI_CAMERA_CAPABILITY = {
  feature: 'real_time_ai_waste_camera',
  status: 'COMING_SOON' as const,
  operational: false,
  plannedCapabilities: [
    'On-device waste bounding box overlay',
    'Instant hazardous material safety alert before approach',
    'Auto-suggested waste category pre-fill',
  ],
};

export function inspectLiveCameraFrame(): AiCameraFramePrediction {
  return {
    status: 'COMING_SOON',
    operational: false,
    message: 'Real-time AI Camera detection is coming soon. Please capture or upload a photograph to run server-side verification.',
  };
}
