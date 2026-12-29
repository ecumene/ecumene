declare module "three/addons/libs/meshopt_simplifier.module.js" {
  type Flag = "LockBorder" | "Sparse" | "ErrorAbsolute" | "Prune" | "Regularize" | "Permissive";
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    simplifyWithAttributes(
      index: Uint32Array,
      position: Float32Array,
      stride: number,
      about: Float32Array,
      aboutStride: number,
      weights: number[],
      lock: Uint8Array | null,
      want: number,
      error: number,
      flags?: Flag[],
    ): [Uint32Array, number];
    simplifySloppy(
      index: Uint32Array,
      position: Float32Array,
      stride: number,
      lock: Uint8Array | null,
      want: number,
      error: number,
    ): [Uint32Array, number];
  };
}
