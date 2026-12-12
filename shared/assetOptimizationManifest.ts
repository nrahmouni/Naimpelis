/**
 * Multi-Device 3D Asset & Runtime Optimization Manifest
 *
 * Enforces deterministic geometry, texture, particle, and VRAM budgets
 * across Samsung Tizen, LG webOS, Google TV, Android, Mobile, and Desktop
 * for all Blender-exported glTF/GLB assets and procedural Three.js worlds.
 */

export type RiffanDeviceTarget =
  | 'tizen'
  | 'webos'
  | 'google_tv'
  | 'android'
  | 'mobile_web'
  | 'desktop';

export interface DeviceAssetBudget {
  target: RiffanDeviceTarget;
  lodLevel: 'lod2_ultra_lite' | 'lod1_balanced' | 'lod0_high';
  maxSceneTriangles: number;
  maxAssetTriangles: number;
  maxTextureDimensionPx: number;
  maxGlbFileKb: number;
  maxVfxParticles: number;
  maxPixelRatio: number;
  allowPostProcessing: boolean;
  allowDracoDecode: boolean;
}

export interface AssetBudgetAuditInput {
  assetName: string;
  triangles: number;
  maxTexturePx: number;
  fileSizeKb: number;
}

export interface AssetBudgetAuditReport {
  assetName: string;
  target: RiffanDeviceTarget;
  pass: boolean;
  violations: string[];
}

export const RIFFAN_DEVICE_ASSET_BUDGETS: Record<RiffanDeviceTarget, DeviceAssetBudget> = {
  tizen: {
    target: 'tizen',
    lodLevel: 'lod2_ultra_lite',
    maxSceneTriangles: 15_000,
    maxAssetTriangles: 3_500,
    maxTextureDimensionPx: 512,
    maxGlbFileKb: 450,
    maxVfxParticles: 48,
    maxPixelRatio: 1,
    allowPostProcessing: false,
    allowDracoDecode: false,
  },
  webos: {
    target: 'webos',
    lodLevel: 'lod2_ultra_lite',
    maxSceneTriangles: 15_000,
    maxAssetTriangles: 3_500,
    maxTextureDimensionPx: 512,
    maxGlbFileKb: 450,
    maxVfxParticles: 48,
    maxPixelRatio: 1,
    allowPostProcessing: false,
    allowDracoDecode: false,
  },
  google_tv: {
    target: 'google_tv',
    lodLevel: 'lod1_balanced',
    maxSceneTriangles: 38_000,
    maxAssetTriangles: 8_500,
    maxTextureDimensionPx: 1024,
    maxGlbFileKb: 1_200,
    maxVfxParticles: 96,
    maxPixelRatio: 1.5,
    allowPostProcessing: false,
    allowDracoDecode: true,
  },
  android: {
    target: 'android',
    lodLevel: 'lod1_balanced',
    maxSceneTriangles: 45_000,
    maxAssetTriangles: 10_000,
    maxTextureDimensionPx: 1024,
    maxGlbFileKb: 1_500,
    maxVfxParticles: 96,
    maxPixelRatio: 1.75,
    allowPostProcessing: false,
    allowDracoDecode: true,
  },
  mobile_web: {
    target: 'mobile_web',
    lodLevel: 'lod1_balanced',
    maxSceneTriangles: 45_000,
    maxAssetTriangles: 10_000,
    maxTextureDimensionPx: 1024,
    maxGlbFileKb: 1_500,
    maxVfxParticles: 96,
    maxPixelRatio: 2,
    allowPostProcessing: false,
    allowDracoDecode: true,
  },
  desktop: {
    target: 'desktop',
    lodLevel: 'lod0_high',
    maxSceneTriangles: 120_000,
    maxAssetTriangles: 28_000,
    maxTextureDimensionPx: 2048,
    maxGlbFileKb: 4_000,
    maxVfxParticles: 160,
    maxPixelRatio: 2,
    allowPostProcessing: true,
    allowDracoDecode: true,
  },
};

export function auditAssetAgainstDeviceBudget(
  asset: AssetBudgetAuditInput,
  target: RiffanDeviceTarget
): AssetBudgetAuditReport {
  const budget = RIFFAN_DEVICE_ASSET_BUDGETS[target];
  const violations: string[] = [];

  if (asset.triangles > budget.maxAssetTriangles) {
    violations.push(
      `triangles ${asset.triangles} exceeds ${target} limit (${budget.maxAssetTriangles})`
    );
  }
  if (asset.maxTexturePx > budget.maxTextureDimensionPx) {
    violations.push(
      `texture ${asset.maxTexturePx}px exceeds ${target} limit (${budget.maxTextureDimensionPx}px)`
    );
  }
  if (asset.fileSizeKb > budget.maxGlbFileKb) {
    violations.push(
      `size ${asset.fileSizeKb}KB exceeds ${target} limit (${budget.maxGlbFileKb}KB)`
    );
  }

  return {
    assetName: asset.assetName,
    target,
    pass: violations.length === 0,
    violations,
  };
}
