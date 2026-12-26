import * as THREE from 'three';

export interface ProceduralTextureSet {
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  mossMap: THREE.CanvasTexture;
  shadowDisc: THREE.CanvasTexture;
  sunGlow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Stylized Bark grain albedo (warm soft cedar)
  const barkCanvas = document.createElement('canvas');
  barkCanvas.width = 128;
  barkCanvas.height = 128;
  const bCtx = barkCanvas.getContext('2d')!;
  bCtx.fillStyle = '#7c5335';
  bCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 42; i++) {
    const x = (i * 19) % 128;
    const w = 4 + (i % 6);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(90, 56, 34, 0.45)' : 'rgba(148, 102, 66, 0.4)';
    bCtx.fillRect(x, 0, w, 128);
  }
  const barkMap = new THREE.CanvasTexture(barkCanvas);
  barkMap.colorSpace = THREE.SRGBColorSpace;
  barkMap.wrapS = THREE.RepeatWrapping;
  barkMap.wrapT = THREE.RepeatWrapping;
  barkMap.repeat.set(1, 2);
  barkMap.anisotropy = Math.min(4, maxAnisotropy);

  // 2. Bark bump map (linear)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 128;
  bumpCanvas.height = 128;
  const bmCtx = bumpCanvas.getContext('2d')!;
  bmCtx.fillStyle = '#808080';
  bmCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 42; i++) {
    bmCtx.fillStyle = i % 2 === 0 ? '#606060' : '#a0a0a0';
    bmCtx.fillRect((i * 19) % 128, 0, 3 + (i % 5), 128);
  }
  const barkBump = new THREE.CanvasTexture(bumpCanvas);
  barkBump.wrapS = THREE.RepeatWrapping;
  barkBump.wrapT = THREE.RepeatWrapping;
  barkBump.repeat.set(1, 2);

  // 3. Soft Moss / Canopy pad texture
  const mossCanvas = document.createElement('canvas');
  mossCanvas.width = 128;
  mossCanvas.height = 128;
  const mCtx = mossCanvas.getContext('2d')!;
  mCtx.fillStyle = '#52c478';
  mCtx.fillRect(0, 0, 128, 128);
  const shades = ['#45b86c', '#63cf86', '#7ad899', '#3ea963'];
  for (let i = 0; i < 36; i++) {
    mCtx.fillStyle = shades[i % shades.length];
    const x = (i * 37) % 128;
    const y = (i * 23) % 128;
    mCtx.beginPath();
    mCtx.arc(x, y, 12 + (i % 10), 0, Math.PI * 2);
    mCtx.fill();
  }
  const mossMap = new THREE.CanvasTexture(mossCanvas);
  mossMap.colorSpace = THREE.SRGBColorSpace;
  mossMap.wrapS = THREE.RepeatWrapping;
  mossMap.wrapT = THREE.RepeatWrapping;
  mossMap.repeat.set(2, 1);
  mossMap.anisotropy = Math.min(4, maxAnisotropy);

  // 4. Soft radial contact shadow disc
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 64;
  shCanvas.height = 64;
  const sCtx = shCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(10, 38, 24, 0.42)');
  grad.addColorStop(0.55, 'rgba(10, 38, 24, 0.16)');
  grad.addColorStop(1, 'rgba(10, 38, 24, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 64, 64);
  const shadowDisc = new THREE.CanvasTexture(shCanvas);
  shadowDisc.colorSpace = THREE.SRGBColorSpace;

  // 5. Dreamy soft radial Sun Glow halo
  const sunCanvas = document.createElement('canvas');
  sunCanvas.width = 256;
  sunCanvas.height = 256;
  const gCtx = sunCanvas.getContext('2d')!;
  const sGrad = gCtx.createRadialGradient(128, 128, 10, 128, 128, 126);
  sGrad.addColorStop(0, 'rgba(255, 253, 232, 1.0)');
  sGrad.addColorStop(0.24, 'rgba(255, 247, 198, 0.88)');
  sGrad.addColorStop(0.5, 'rgba(255, 238, 175, 0.36)');
  sGrad.addColorStop(0.8, 'rgba(255, 232, 165, 0.08)');
  sGrad.addColorStop(1, 'rgba(255, 232, 165, 0)');
  gCtx.fillStyle = sGrad;
  gCtx.fillRect(0, 0, 256, 256);
  const sunGlow = new THREE.CanvasTexture(sunCanvas);
  sunGlow.colorSpace = THREE.SRGBColorSpace;

  return {
    barkMap,
    barkBump,
    mossMap,
    shadowDisc,
    sunGlow,
    dispose: () => {
      barkMap.dispose();
      barkBump.dispose();
      mossMap.dispose();
      shadowDisc.dispose();
      sunGlow.dispose();
    },
  };
}
