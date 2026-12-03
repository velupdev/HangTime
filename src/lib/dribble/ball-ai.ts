import { sportsBallFromDetections, type AiBall, type RawDetection } from "./hybrid.ts";

const WASM =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

type Detector = {
  detect: (image: HTMLCanvasElement) => { detections: RawDetection[] };
  close?: () => void;
};

export type BallAi = {
  detect: (image: HTMLCanvasElement) => AiBall | null;
  close: () => void;
};

/** Loads EfficientDet Lite on this device. Returns null if WASM, WebGL, or the network is unavailable. */
export async function createBallAi(): Promise<BallAi | null> {
  try {
    const vision = await import("@mediapipe/tasks-vision");
    const files = await vision.FilesetResolver.forVisionTasks(WASM);
    let detector: Detector;
    try {
      detector = (await vision.ObjectDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate: "GPU" },
        runningMode: "IMAGE",
        scoreThreshold: 0.35,
        categoryAllowlist: ["sports ball"],
      })) as Detector;
    } catch {
      detector = (await vision.ObjectDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate: "CPU" },
        runningMode: "IMAGE",
        scoreThreshold: 0.35,
        categoryAllowlist: ["sports ball"],
      })) as Detector;
    }
    return {
      detect(image) {
        const result = detector.detect(image);
        return sportsBallFromDetections(result.detections ?? []);
      },
      close() {
        detector.close?.();
      },
    };
  } catch {
    return null;
  }
}
