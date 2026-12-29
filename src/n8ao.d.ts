declare module 'n8ao' {
  import type { Scene, Camera, Color } from 'three';
  import { Pass } from 'postprocessing';
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: { aoRadius: number; distanceFalloff: number; intensity: number; color: Color; halfRes: boolean; aoSamples: number; denoiseSamples: number; denoiseRadius: number; screenSpaceRadius: boolean; depthAwareUpsampling: boolean; gammaCorrection: boolean; colorMultiply: boolean; accumulate: boolean; transparencyAware: boolean };
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void;
    setSize(w: number, h: number): void;
  }
}
