import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  MAP_SIZE,
  getWallList,
  getGoal,
  getZombie,
  getTimeOfDay,
  getSeconds,
  setOnMapChange,
  resetGame,
} from "./game.js";

const MAZE_CENTER = new THREE.Vector3(MAP_SIZE / 2, 1, MAP_SIZE / 2);

export function buildWorld(scene, textures) {
  const root = new THREE.Group();
  root.name = "worldRoot";
  scene.add(root);

  const wallGroup = new THREE.Group();
  wallGroup.name = "walls";
  root.add(wallGroup);

  const stoneMat = new THREE.MeshStandardMaterial({ map: textures.stone });
  const grassMat = new THREE.MeshStandardMaterial({ map: textures.grass });
  const diamondMat = new THREE.MeshStandardMaterial({
    map: textures.diamond,
    emissive: 0x224444,
    emissiveIntensity: 0.35,
  });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  // Ground (textured box)
  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(MAP_SIZE, 0.1, MAP_SIZE),
    grassMat
  );
  ground.position.set(MAP_SIZE / 2, -0.05, MAP_SIZE / 2);
  textures.grass.repeat.set(MAP_SIZE, MAP_SIZE);
  root.add(ground);

  function rebuildWalls() {
    while (wallGroup.children.length) {
      wallGroup.remove(wallGroup.children[0]);
    }
    const list = getWallList();
    if (!list) return;
    for (let i = 0; i < list.length; i += 3) {
      const x = list[i];
      const z = list[i + 1];
      const h = list[i + 2];
      for (let y = 0; y < h; y++) {
        const cube = new THREE.Mesh(boxGeo, stoneMat);
        cube.position.set(x + 0.5, y + 0.5, z + 0.5);
        wallGroup.add(cube);
      }
    }
  }

  setOnMapChange(rebuildWalls);
  resetGame();
  rebuildWalls();

  // Goal diamond (animated textured box)
  const goalMesh = new THREE.Mesh(boxGeo, diamondMat);
  goalMesh.name = "goal";
  root.add(goalMesh);

  const GOAL_LIGHT_BASE = 2;
  const goalLight = new THREE.PointLight(0xffd84a, GOAL_LIGHT_BASE, 12);
  goalLight.name = "goalLight";
  root.add(goalLight);


  // Sun and moon (spheres)
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.2, 16, 16),
    new THREE.MeshStandardMaterial({
      color: 0xfff08c,
      emissive: 0xffe080,
      emissiveIntensity: 0.8,
    })
  );
  sunMesh.name = "sun";
  root.add(sunMesh);

  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 16),
    new THREE.MeshStandardMaterial({
      color: 0xd8e8ff,
      emissive: 0xaabbff,
      emissiveIntensity: 0.4,
    })
  );
  moonMesh.name = "moon";
  root.add(moonMesh);

  // Zombie movement anchor (model attaches here).
  const zombieGroup = new THREE.Group();
  zombieGroup.name = "zombie";
  const fallbackZombie = new THREE.Group();
  const zMat = new THREE.MeshStandardMaterial({
    color: 0x5dbb63,
    roughness: 0.6,
    metalness: 0.05,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0x366f9b,
    roughness: 0.7,
    metalness: 0.05,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x2b334f,
    roughness: 0.75,
    metalness: 0.02,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x111111,
    emissive: 0x060606,
    roughness: 0.4,
    metalness: 0.0,
  });

  const zBody = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.36), shirtMat);
  zBody.position.y = 0.85;
  const zHead = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), zMat);
  zHead.position.y = 1.48;
  const zLegL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.2), pantsMat);
  const zLegR = zLegL.clone();
  zLegL.position.set(-0.13, 0.28, 0);
  zLegR.position.set(0.13, 0.28, 0);
  const zArmL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.16), zMat);
  const zArmR = zArmL.clone();
  zArmL.position.set(-0.37, 0.92, 0);
  zArmR.position.set(0.37, 0.92, 0);
  const zEyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), eyeMat);
  const zEyeR = zEyeL.clone();
  zEyeL.position.set(-0.1, 1.53, 0.24);
  zEyeR.position.set(0.1, 1.53, 0.24);
  fallbackZombie.add(zBody, zHead, zLegL, zLegR, zArmL, zArmR, zEyeL, zEyeR);
  zombieGroup.add(fallbackZombie);
  root.add(zombieGroup);

  let zombieModel = null;
  let zombieMixer = null;
  let zombieActionWalk = null;
  let zombieActionIdle = null;
  let zombieYawOffset = 0;
  let zombieBobPhase = 0;
  let zombieBounce = 0;
  let lastZombiePos = new THREE.Vector2(0, 0);
  const zombieReadableMats = [zMat, shirtMat, pantsMat, eyeMat];

  // Decorations: trees (cylinder + sphere), torches (cylinder + sphere), cones
  const decor = new THREE.Group();
  decor.name = "decor";
  const treeSpots = [
    [2, 2], [29, 2], [2, 29], [29, 29], [10, 1], [22, 1],
  ];
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d1e });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d8a2d });
  for (const [tx, tz] of treeSpots) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.2, 8), trunkMat);
    trunk.position.set(tx, 0.6, tz);
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 12), leafMat);
    leaves.position.set(tx, 1.5, tz);
    decor.add(trunk, leaves);
  }

  const torchMat = new THREE.MeshStandardMaterial({ color: 0x4a3020 });
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xffaa33,
    emissive: 0xff6600,
    emissiveIntensity: 1.2,
  });
  const torchSpots = [[6, 15], [26, 15], [16, 6], [16, 26]];
  const torchLights = [];
  const TORCH_BASE = 0.45;
  for (const [tx, tz] of torchSpots) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.8, 6), torchMat);
    stick.position.set(tx, 0.4, tz);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), flameMat);
    flame.position.set(tx, 0.85, tz);
    flame.userData.spin = true;
    const pl = new THREE.PointLight(0xff9933, TORCH_BASE, 6);
    pl.userData.baseIntensity = TORCH_BASE;
    pl.position.set(tx, 0.9, tz);
    torchLights.push(pl);
    decor.add(stick, flame, pl);
  }

  // Fence posts (cones)
  const coneMat = new THREE.MeshStandardMaterial({ color: 0x888888 });
  for (let i = 0; i < 6; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 6), coneMat);
    cone.position.set(1 + i * 5, 0.25, 0.5);
    decor.add(cone);
  }
  root.add(decor);

  // GLB prop near spawn
  const modelGroup = new THREE.Group();
  modelGroup.name = "gltfProp";
  modelGroup.position.set(4, 0, 4);
  root.add(modelGroup);

  const loader = new GLTFLoader();
  loader.load(
    "assets/models/duck.glb",
    (gltf) => {
      const model = gltf.scene;
      model.scale.set(0.35, 0.35, 0.35);
      model.position.set(0, 0, 0);
      model.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      modelGroup.add(model);
    },
    undefined,
    () => {
      // Fallback: textured teapot substitute (procedural duck-like stack)
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 16, 16),
        new THREE.MeshStandardMaterial({ color: 0xffcc00, map: textures.grass })
      );
      body.position.y = 0.5;
      const beak = new THREE.Mesh(
        new THREE.ConeGeometry(0.12, 0.2, 8),
        new THREE.MeshStandardMaterial({ color: 0xff8800 })
      );
      beak.position.set(0.35, 0.55, 0);
      beak.rotation.z = -Math.PI / 2;
      modelGroup.add(body, beak);
      console.warn("duck.glb not found; using fallback mesh");
    }
  );

  loader.load(
    "assets/models/robot_expressive.glb",
    (gltf) => {
      zombieModel = gltf.scene;
      zombieModel.scale.set(0.34, 0.34, 0.34);
      zombieModel.position.set(0, 0, 0);

      zombieModel.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
        const mat = child.material;
        if (mat && mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
        if (mat && mat.emissive) {
          mat.emissiveIntensity = Math.max(0.15, mat.emissiveIntensity || 0.0);
          zombieReadableMats.push(mat);
        } else if (mat) {
          mat.emissive = new THREE.Color(0x050505);
          mat.emissiveIntensity = 0.2;
          zombieReadableMats.push(mat);
        }
      });

      fallbackZombie.visible = false;
      zombieGroup.add(zombieModel);

      if (gltf.animations && gltf.animations.length > 0) {
        zombieMixer = new THREE.AnimationMixer(zombieModel);
        const clips = gltf.animations;
        const findClip = (rx) => clips.find((c) => rx.test(c.name));
        const walkClip = findClip(/walk|run|jog/i) || clips[0];
        const idleClip = findClip(/idle|breath|stand/i) || clips[0];
        zombieActionWalk = zombieMixer.clipAction(walkClip);
        zombieActionWalk.play();
        if (idleClip && idleClip !== walkClip) {
          zombieActionIdle = zombieMixer.clipAction(idleClip);
          zombieActionIdle.play();
          zombieActionIdle.enabled = true;
          zombieActionIdle.setEffectiveWeight(0.35);
        }
      }
    },
    undefined,
    () => {
      // Keep polished fallback zombie if GLB fails.
      fallbackZombie.visible = true;
    }
  );

  function updateSunMoon() {
    const t = getTimeOfDay();
    const centerX = MAP_SIZE / 2;
    const centerZ = MAP_SIZE / 2;
    const r = 22;
    const a = t * Math.PI * 2 - Math.PI / 2;
    if (Math.sin(a) >= -0.05) {
      sunMesh.visible = true;
      sunMesh.position.set(
        centerX + Math.cos(a) * r,
        10 + Math.sin(a) * r * 0.4,
        centerZ
      );
    } else {
      sunMesh.visible = false;
    }
    const aMoon = a + Math.PI;
    if (Math.sin(aMoon) >= -0.05) {
      moonMesh.visible = true;
      moonMesh.position.set(
        centerX + Math.cos(aMoon) * r,
        10 + Math.sin(aMoon) * r * 0.4,
        centerZ
      );
    } else {
      moonMesh.visible = false;
    }
  }

  function update(dt) {
    const goal = getGoal();
    const bob = 0.2 * Math.sin(getSeconds() * 2.0);
    goalMesh.position.set(goal.x + 0.5, 1.6 + bob, goal.z + 0.5);
    goalMesh.rotation.y += dt * 0.8;
    goalLight.position.copy(goalMesh.position);

    const z = getZombie();
    zombieGroup.position.set(z.pos.x, 0, z.pos.z);
    zombieGroup.rotation.y = z.yaw + zombieYawOffset;

    const zombiePos2 = new THREE.Vector2(z.pos.x, z.pos.z);
    const speed = dt > 1e-6 ? zombiePos2.distanceTo(lastZombiePos) / dt : 0;
    lastZombiePos.copy(zombiePos2);
    const moveAmount = Math.min(1.0, speed / 1.7);

    if (zombieMixer) {
      zombieMixer.update(dt * (0.7 + moveAmount * 0.9));
      if (zombieActionWalk) zombieActionWalk.setEffectiveWeight(0.55 + moveAmount * 0.45);
      if (zombieActionIdle) zombieActionIdle.setEffectiveWeight(1.0 - moveAmount * 0.6);
    } else {
      zombieBobPhase += dt * (4.2 + moveAmount * 3.8);
      zombieBounce = Math.sin(zombieBobPhase) * (0.03 + moveAmount * 0.06);
      fallbackZombie.position.y = zombieBounce;
      zArmL.rotation.x = -0.3 + Math.sin(zombieBobPhase) * (0.35 + moveAmount * 0.4);
      zArmR.rotation.x = -0.3 - Math.sin(zombieBobPhase) * (0.35 + moveAmount * 0.4);
      zLegL.rotation.x = Math.sin(zombieBobPhase + Math.PI) * (0.2 + moveAmount * 0.35);
      zLegR.rotation.x = Math.sin(zombieBobPhase) * (0.2 + moveAmount * 0.35);
    }

    updateSunMoon();

    decor.children.forEach((c) => {
      if (c.userData.spin) c.rotation.y += dt * 3;
    });
  }

  function setNightFactor(nf) {
    goalLight.intensity = GOAL_LIGHT_BASE + nf * 1.8;
    for (const pl of torchLights) {
      pl.intensity = pl.userData.baseIntensity + nf * 0.45;
    }
    // Keep zombie readable during darker phases.
    for (const mat of zombieReadableMats) {
      if (!mat || !mat.emissive) continue;
      mat.emissiveIntensity = 0.12 + nf * 0.35;
    }
  }

  return {
    root,
    mazeCenter: MAZE_CENTER,
    update,
    rebuildWalls,
    setNightFactor,
  };
}
