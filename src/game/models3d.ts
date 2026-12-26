import * as THREE from 'three';
import { getSkinDef, POWER_UPS } from './catalog';
import { PowerUpType, SkinId } from './types';
import { ProceduralTextureSet } from './textures3d';

export interface MonkeyRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  tail: THREE.Mesh;
  scarf: THREE.Mesh | null;
  wingsGroup: THREE.Group;
  rocketGroup: THREE.Group;
  shieldMesh: THREE.Mesh;
  magnetRing: THREE.Mesh;
  applySkin: (skinId: SkinId, isGhost?: boolean) => void;
  updateCosmetics: (skinId: SkinId) => void;
}

export interface SharedGeoBank {
  bananaTube: THREE.TubeGeometry;
  branchLog: THREE.CylinderGeometry;
  branchEndCap: THREE.SphereGeometry;
  mossCap: THREE.CylinderGeometry;
  trunkCyl: THREE.CylinderGeometry;
  leafCluster: THREE.SphereGeometry;
  thornCone: THREE.ConeGeometry;
  mushroomStem: THREE.CylinderGeometry;
  mushroomCap: THREE.SphereGeometry;
  tokenDisc: THREE.CylinderGeometry;
  cloudPuff: THREE.SphereGeometry;
  particleBox: THREE.SphereGeometry;
  dispose: () => void;
}

export function createSharedGeometries(): SharedGeoBank {
  const bananaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, -0.05, 0),
    new THREE.Vector3(-0.14, 0.16, 0),
    new THREE.Vector3(0.14, 0.16, 0),
    new THREE.Vector3(0.34, -0.05, 0),
  ]);
  const bananaTube = new THREE.TubeGeometry(bananaCurve, 20, 0.09, 12, false);

  // Smooth rounded cylindrical branch log lying along X axis
  const branchLog = new THREE.CylinderGeometry(0.68, 0.72, 1, 16);
  branchLog.rotateZ(Math.PI / 2);

  // Rounded hemispherical end cap for branch ends
  const branchEndCap = new THREE.SphereGeometry(0.7, 16, 12);

  // Plush rounded moss cushion sitting atop the log
  const mossCap = new THREE.CylinderGeometry(0.62, 0.76, 1, 16);
  mossCap.rotateZ(Math.PI / 2);

  const trunkCyl = new THREE.CylinderGeometry(0.42, 0.76, 1, 14);
  const leafCluster = new THREE.SphereGeometry(1.0, 16, 12);
  const thornCone = new THREE.ConeGeometry(0.18, 0.74, 12);
  const mushroomStem = new THREE.CylinderGeometry(0.19, 0.28, 0.58, 14);
  const mushroomCap = new THREE.SphereGeometry(0.76, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const tokenDisc = new THREE.CylinderGeometry(0.48, 0.48, 0.16, 24);
  const cloudPuff = new THREE.SphereGeometry(1, 16, 12);
  const particleBox = new THREE.SphereGeometry(0.15, 10, 8);

  return {
    bananaTube,
    branchLog,
    branchEndCap,
    mossCap,
    trunkCyl,
    leafCluster,
    thornCone,
    mushroomStem,
    mushroomCap,
    tokenDisc,
    cloudPuff,
    particleBox,
    dispose: () => {
      bananaTube.dispose();
      branchLog.dispose();
      branchEndCap.dispose();
      mossCap.dispose();
      trunkCyl.dispose();
      leafCluster.dispose();
      thornCone.dispose();
      mushroomStem.dispose();
      mushroomCap.dispose();
      tokenDisc.dispose();
      cloudPuff.dispose();
      particleBox.dispose();
    },
  };
}

/**
 * Soft, rounded, smooth-shaded 3D Monkey character with plush organic silhouettes.
 * Pivot sits flush at bottom-center (feet at y = 0).
 */
export function createMonkeyRig(skinId: SkinId, isGhost = false): MonkeyRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.85;
  root.add(bodyPivot);

  const furMat = new THREE.MeshStandardMaterial({
    color: 0x8b5a3c,
    roughness: 0.86,
    metalness: 0.0,
    transparent: isGhost,
    opacity: isGhost ? 0.52 : 1,
  });
  const furDarkMat = new THREE.MeshStandardMaterial({
    color: 0x5c3621,
    roughness: 0.9,
    metalness: 0.0,
    transparent: isGhost,
    opacity: isGhost ? 0.52 : 1,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xf7dbb9,
    roughness: 0.9,
    metalness: 0.0,
    transparent: isGhost,
    opacity: isGhost ? 0.52 : 1,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x1c1917,
    roughness: 0.14,
    metalness: 0.08,
    transparent: isGhost,
    opacity: isGhost ? 0.72 : 1,
  });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.35,
    metalness: 0.45,
    transparent: isGhost,
    opacity: isGhost ? 0.52 : 1,
  });

  // Soft rounded Torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 16), furMat);
  torso.scale.set(0.96, 1.14, 0.88);
  torso.castShadow = !isGhost;
  bodyPivot.add(torso);

  // Plush belly patch
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 12), bellyMat);
  belly.scale.set(0.84, 0.96, 0.58);
  belly.position.set(0.26, -0.03, 0);
  bodyPivot.add(belly);

  // Smooth rounded Head Group
  const head = new THREE.Group();
  head.position.set(0.11, 0.68, 0);
  bodyPivot.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.43, 22, 18), furMat);
  cranium.scale.set(1.06, 0.96, 0.98);
  cranium.castShadow = !isGhost;
  head.add(cranium);

  // Soft rounded muzzle
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 14), bellyMat);
  muzzle.scale.set(0.92, 0.72, 0.94);
  muzzle.position.set(0.23, -0.07, 0);
  head.add(muzzle);

  // Cute rounded ears
  const earGeo = new THREE.SphereGeometry(0.15, 14, 12);
  const earInnerGeo = new THREE.SphereGeometry(0.09, 10, 8);
  const leftEar = new THREE.Mesh(earGeo, furMat);
  leftEar.scale.set(0.85, 1, 0.45);
  leftEar.position.set(-0.06, 0.08, -0.4);
  const leftEarIn = new THREE.Mesh(earInnerGeo, bellyMat);
  leftEarIn.scale.set(0.8, 0.95, 0.35);
  leftEarIn.position.set(0.02, 0, -0.04);
  leftEar.add(leftEarIn);
  head.add(leftEar);

  const rightEar = new THREE.Mesh(earGeo, furMat);
  rightEar.scale.set(0.85, 1, 0.45);
  rightEar.position.set(-0.06, 0.08, 0.4);
  const rightEarIn = new THREE.Mesh(earInnerGeo, bellyMat);
  rightEarIn.scale.set(0.8, 0.95, 0.35);
  rightEarIn.position.set(0.02, 0, 0.04);
  rightEar.add(rightEarIn);
  head.add(rightEar);

  // Glossy expressive eyes
  const eyeGeo = new THREE.SphereGeometry(0.07, 12, 10);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(0.35, 0.09, -0.14);
  head.add(leftEye);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.35, 0.09, 0.14);
  head.add(rightEye);

  const shineGeo = new THREE.SphereGeometry(0.024, 8, 8);
  const ls = new THREE.Mesh(shineGeo, shineMat);
  ls.position.set(0.4, 0.12, -0.12);
  head.add(ls);
  const rs = new THREE.Mesh(shineGeo, shineMat);
  rs.position.set(0.4, 0.12, 0.16);
  head.add(rs);

  // Soft button nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), furDarkMat);
  nose.scale.set(0.95, 0.72, 1.15);
  nose.position.set(0.46, -0.02, 0);
  head.add(nose);

  // Soft Skin Hats container
  const hatContainer = new THREE.Group();
  head.add(hatContainer);

  // Ninja headband & flowing soft scarf
  const headband = new THREE.Mesh(
    new THREE.TorusGeometry(0.37, 0.065, 12, 24),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.72 })
  );
  headband.rotation.x = Math.PI / 2;
  headband.position.y = 0.22;
  headband.visible = false;
  hatContainer.add(headband);

  const scarf = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.09, 0.72, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.72 })
  );
  scarf.rotation.z = Math.PI / 2;
  scarf.position.set(-0.55, 0.32, 0);
  scarf.visible = false;
  bodyPivot.add(scarf);

  // Explorer soft pith helmet
  const explorerHat = new THREE.Group();
  const brim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.6, 0.07, 24),
    new THREE.MeshStandardMaterial({ color: 0xdecbb0, roughness: 0.88 })
  );
  brim.position.y = 0.32;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.37, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xebdcca, roughness: 0.85 })
  );
  dome.position.y = 0.34;
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.375, 0.375, 0.08, 22),
    new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.62 })
  );
  band.position.y = 0.37;
  explorerHat.add(brim, dome, band);
  explorerHat.visible = false;
  hatContainer.add(explorerHat);

  // Sun King gilded smooth crown
  const crown = new THREE.Group();
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.24,
    metalness: 0.86,
  });
  const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.25, 0.16, 20), crownMat);
  crownBase.position.y = 0.42;
  crown.add(crownBase);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 12), crownMat);
    spike.position.set(Math.cos(a) * 0.24, 0.56, Math.sin(a) * 0.24);
    crown.add(spike);
  }
  crown.visible = false;
  hatContainer.add(crown);

  // Smooth rounded capsule limbs!
  const makeLimb = (radius: number, len: number, mat: THREE.Material) => {
    const pivot = new THREE.Group();
    const seg = new THREE.Mesh(new THREE.CapsuleGeometry(radius, len * 0.72, 6, 12), mat);
    seg.position.y = -len / 2;
    seg.castShadow = !isGhost;
    const paw = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.18, 12, 10), bellyMat);
    paw.position.y = -len;
    pivot.add(seg, paw);
    return pivot;
  };

  const leftArm = makeLimb(0.11, 0.6, furMat);
  leftArm.position.set(0.08, 0.25, -0.44);
  const rightArm = makeLimb(0.11, 0.6, furMat);
  rightArm.position.set(0.08, 0.25, 0.44);

  const leftLeg = makeLimb(0.125, 0.6, furDarkMat);
  leftLeg.position.set(-0.04, -0.28, -0.23);
  const rightLeg = makeLimb(0.125, 0.6, furDarkMat);
  rightLeg.position.set(-0.04, -0.28, 0.23);

  bodyPivot.add(leftArm, rightArm, leftLeg, rightLeg);

  // Smooth curling sculpted tail
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, -0.18, 0),
    new THREE.Vector3(-0.78, -0.05, 0),
    new THREE.Vector3(-1.05, 0.42, 0),
    new THREE.Vector3(-0.72, 0.78, 0),
  ]);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 24, 0.085, 12, false), furDarkMat);
  tail.castShadow = !isGhost;
  bodyPivot.add(tail);

  // Soft leaf Flight Boost Wings (organic curved ovals!)
  const wingsGroup = new THREE.Group();
  wingsGroup.position.set(-0.15, 0.22, 0);
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x059669,
    emissiveIntensity: 0.28,
    roughness: 0.52,
    side: THREE.DoubleSide,
  });
  const wingGeo = new THREE.SphereGeometry(0.75, 16, 10);
  const lWing = new THREE.Mesh(wingGeo, wingMat);
  lWing.scale.set(0.66, 0.09, 1.15);
  lWing.position.set(-0.1, 0.16, -0.95);
  lWing.rotation.set(-0.12, 0.22, -0.1);
  const rWing = new THREE.Mesh(wingGeo, wingMat);
  rWing.scale.set(0.66, 0.09, 1.15);
  rWing.position.set(-0.1, 0.16, 0.95);
  rWing.rotation.set(0.12, -0.22, -0.1);
  wingsGroup.add(lWing, rWing);
  wingsGroup.visible = false;
  bodyPivot.add(wingsGroup);

  // Rounded Rocket Coconut Boost Jetpack
  const rocketGroup = new THREE.Group();
  rocketGroup.position.set(-0.56, 0.06, 0);
  const pod = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.24, 0.45, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.78 })
  );
  pod.rotation.z = Math.PI / 2;
  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.24, 0.28, 14),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.32, metalness: 0.35 })
  );
  nozzle.rotation.z = Math.PI / 2;
  nozzle.position.x = -0.35;
  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  flame.scale.set(1.8, 0.8, 0.8);
  flame.position.x = -0.82;
  rocketGroup.add(pod, nozzle, flame);
  rocketGroup.visible = false;
  bodyPivot.add(rocketGroup);

  // Smooth translucent Bamboo Shield Aura Bubble
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 22, 18),
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.32,
      transparent: true,
      opacity: 0.26,
      roughness: 0.16,
      depthWrite: false,
    })
  );
  shieldMesh.visible = false;
  bodyPivot.add(shieldMesh);

  // Smooth glowing Banana Magnet Halo Ring
  const magnetRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.42, 0.065, 12, 32),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.72 })
  );
  magnetRing.rotation.x = Math.PI / 2;
  magnetRing.visible = false;
  bodyPivot.add(magnetRing);

  const updateCosmetics = (nextSkin: SkinId) => {
    const def = getSkinDef(nextSkin);
    furMat.color.set(def.fur);
    furDarkMat.color.set(def.furDark);
    bellyMat.color.set(def.belly);
    accentMat.color.set(def.accent);

    headband.visible = def.hat === 'ninja';
    scarf.visible = def.hat === 'ninja';
    explorerHat.visible = def.hat === 'explorer';
    crown.visible = def.hat === 'crown';
  };

  updateCosmetics(skinId);

  return {
    root,
    bodyPivot,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    tail,
    scarf,
    wingsGroup,
    rocketGroup,
    shieldMesh,
    magnetRing,
    applySkin: updateCosmetics,
    updateCosmetics,
  };
}

export function createBranchGroup(
  widthWorld: number,
  isCrumble: boolean,
  hasThorns: boolean,
  thornOffsetWorld: number,
  thornWidthWorld: number,
  isFinish: boolean,
  geo: SharedGeoBank,
  _tex: ProceduralTextureSet,
  mats: {
    bark: THREE.MeshStandardMaterial;
    crumbleBark: THREE.MeshStandardMaterial;
    moss: THREE.MeshStandardMaterial;
    crumbleMoss: THREE.MeshStandardMaterial;
    leaf: THREE.MeshStandardMaterial;
    thorn: THREE.MeshStandardMaterial;
    finishWhite: THREE.MeshStandardMaterial;
    finishBlack: THREE.MeshStandardMaterial;
  }
): THREE.Group {
  const g = new THREE.Group();
  const barkMat = isCrumble ? mats.crumbleBark : mats.bark;
  const mossMat = isCrumble ? mats.crumbleMoss : mats.moss;

  // Rounded cylindrical main tree bough (zero harsh rectangular box corners!)
  const log = new THREE.Mesh(geo.branchLog, barkMat);
  log.scale.set(widthWorld, 0.85, 2.05);
  log.position.set(widthWorld / 2, -0.62, 0);
  log.receiveShadow = true;
  log.castShadow = false;
  g.add(log);

  // Soft hemispherical end-caps closing the wooden bough organically
  const capL = new THREE.Mesh(geo.branchEndCap, barkMat);
  capL.scale.set(0.68, 0.85, 2.05);
  capL.position.set(0, -0.62, 0);
  const capR = new THREE.Mesh(geo.branchEndCap, barkMat);
  capR.scale.set(0.68, 0.85, 2.05);
  capR.position.set(widthWorld, -0.62, 0);
  g.add(capL, capR);

  // Plush rounded moss cushion sitting flush along top landing surface (y = 0!)
  const cap = new THREE.Mesh(geo.mossCap, mossMat);
  cap.scale.set(widthWorld + 0.15, 0.48, 2.15);
  cap.position.set(widthWorld / 2, -0.26, 0);
  cap.receiveShadow = true;
  g.add(cap);

  // Rounded pillowy moss tufts along the branch ends & side edges
  const endMossL = new THREE.Mesh(geo.leafCluster, mossMat);
  endMossL.scale.set(0.95, 0.44, 1.38);
  endMossL.position.set(0.28, -0.28, 0);
  const endMossR = new THREE.Mesh(geo.leafCluster, mossMat);
  endMossR.scale.set(0.95, 0.44, 1.38);
  endMossR.position.set(widthWorld - 0.28, -0.28, 0);
  g.add(endMossL, endMossR);

  // Supporting smooth tapered trunks flaring gently into the branch
  const trunkCount = widthWorld > 24 ? 3 : widthWorld > 11 ? 2 : 1;
  for (let t = 0; t < trunkCount; t++) {
    const tx = ((t + 0.5) / trunkCount) * widthWorld;
    const trunk = new THREE.Mesh(geo.trunkCyl, barkMat);
    const ts = trunkCount === 1 ? 1.18 : 1.38;
    trunk.scale.set(ts, 22, ts);
    trunk.position.set(tx, -11.6, -0.15);
    g.add(trunk);
  }

  // Lush soft cloud-like foliage puffs tucked organically beneath the bough
  const count = Math.max(2, Math.floor(widthWorld / 3.4));
  for (let i = 0; i < count; i++) {
    const puff = new THREE.Mesh(geo.leafCluster, i % 3 === 0 ? mossMat : mats.leaf);
    const s = 1.05 + (i % 3) * 0.28;
    puff.scale.set(s * 1.48, s * 0.68, s * 1.24);
    puff.position.set(
      (i + 0.5) * (widthWorld / count),
      -1.15 - (i % 2) * 0.14,
      (i % 2 === 0 ? 1 : -1) * 0.62
    );
    g.add(puff);
  }

  // Softly rounded crimson berry-thorn hazards
  if (hasThorns) {
    const spikeCount = Math.max(3, Math.floor(thornWidthWorld / 0.45));
    for (let i = 0; i < spikeCount; i++) {
      const spike = new THREE.Mesh(geo.thornCone, mats.thorn);
      spike.position.set(thornOffsetWorld + i * 0.42 + 0.2, 0.34, (i % 2 === 0 ? 0.32 : -0.32));
      spike.castShadow = true;
      g.add(spike);
    }
  }

  // Smooth Checkered 3D Finish Gate in Race modes
  if (isFinish) {
    const archX = Math.min(widthWorld * 0.4, 5.2);
    const postGeo = new THREE.CylinderGeometry(0.15, 0.18, 4.6, 14);
    const postL = new THREE.Mesh(postGeo, mats.bark);
    postL.position.set(archX, 2.3, -1.35);
    const postR = new THREE.Mesh(postGeo, mats.bark);
    postR.position.set(archX, 2.3, 1.35);
    g.add(postL, postR);

    for (let i = 0; i < 6; i++) {
      const sq = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.22, 0.32, 4, 8),
        i % 2 === 0 ? mats.finishWhite : mats.finishBlack
      );
      sq.position.set(archX, 4.3, -1.15 + i * 0.46);
      g.add(sq);
    }
  }

  return g;
}

export function createPowerUpGroup(type: PowerUpType, geo: SharedGeoBank): THREE.Group {
  const meta = POWER_UPS[type];
  const g = new THREE.Group();
  const disc = new THREE.Mesh(
    geo.tokenDisc,
    new THREE.MeshStandardMaterial({
      color: meta.color,
      emissive: meta.color,
      emissiveIntensity: 0.3,
      roughness: 0.28,
      metalness: 0.45,
    })
  );
  disc.rotation.x = Math.PI / 2;
  g.add(disc);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.065, 12, 28),
    new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.22, metalness: 0.6 })
  );
  g.add(ring);

  // Soft rounded silhouette accent
  if (type === 'glider') {
    const wings = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
    );
    wings.scale.set(1.2, 0.22, 0.42);
    g.add(wings);
  } else if (type === 'rocket') {
    const pod = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.14, 0.34, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.25 })
    );
    pod.rotation.z = -Math.PI / 2;
    g.add(pod);
  } else if (type === 'magnet') {
    const u = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.08, 10, 18, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.3 })
    );
    g.add(u);
  }
  return g;
}

export function createToucanGroup(): { root: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh } {
  const root = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.62 })
  );
  body.scale.set(1.28, 0.86, 0.86);
  root.add(body);

  const chest = new THREE.Mesh(
    new THREE.SphereGeometry(0.29, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.68 })
  );
  chest.position.set(-0.28, -0.05, 0);
  root.add(chest);

  const beak = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.13, 0.68, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.38 })
  );
  beak.rotation.z = Math.PI / 2;
  beak.position.set(-0.76, 0.04, 0);
  root.add(beak);

  const wingGeo = new THREE.SphereGeometry(0.5, 12, 8);
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.68 });
  const wingL = new THREE.Mesh(wingGeo, wingMat);
  wingL.scale.set(0.68, 0.14, 1.15);
  wingL.position.set(0.08, 0.2, -0.58);
  const wingR = new THREE.Mesh(wingGeo, wingMat);
  wingR.scale.set(0.68, 0.14, 1.15);
  wingR.position.set(0.08, 0.2, 0.58);
  root.add(wingL, wingR);

  return { root, wingL, wingR };
}

export function createFlagMesh(labelColor: number): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.095, 4.2, 12),
    new THREE.MeshStandardMaterial({ color: 0x44352d, roughness: 0.72 })
  );
  pole.position.y = 2.1;
  const flag = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 0.9, 6, 12),
    new THREE.MeshStandardMaterial({
      color: labelColor,
      emissive: labelColor,
      emissiveIntensity: 0.22,
      roughness: 0.45,
    })
  );
  flag.rotation.z = Math.PI / 2;
  flag.scale.set(1.0, 1.0, 0.28);
  flag.position.set(0.7, 3.85, 0);
  g.add(pole, flag);
  return g;
}

/**
 * Enchanted golden blossom hoop placed gracefully over jump arcs.
 * Flying cleanly through triggers a Ring Burst, dash refill, and bonus bananas!
 */
export function createFloralRingGroup(): THREE.Group {
  const g = new THREE.Group();
  const hoop = new THREE.Mesh(
    new THREE.TorusGeometry(1.55, 0.14, 14, 34),
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.35,
    })
  );
  // Orient hoop so monkey flies straight through along +X axis
  hoop.rotation.y = Math.PI / 2;
  g.add(hoop);

  const petalMat = new THREE.MeshStandardMaterial({
    color: 0xfda4af,
    emissive: 0xf43f5e,
    emissiveIntensity: 0.28,
    roughness: 0.55,
  });
  const petalGeo = new THREE.SphereGeometry(0.24, 10, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const petal = new THREE.Mesh(petalGeo, petalMat);
    petal.position.set(0, Math.sin(a) * 1.62, Math.cos(a) * 1.62);
    petal.scale.set(0.65, 1.0, 1.0);
    g.add(petal);
  }
  return g;
}

/**
 * Soft translucent shockwave ring for Banana Call, Crown Hop, and Coconut Slam bursts.
 */
export function createShockwaveRing(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.TorusGeometry(1.0, 0.11, 10, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    })
  );
  mesh.rotation.x = Math.PI / 2;
  mesh.visible = false;
  return mesh;
}
