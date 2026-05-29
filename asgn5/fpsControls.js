import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import * as game from "./game.js";

const EYE_HEIGHT = 1.2;

export function createFpsControls(camera, domElement) {
  const controls = new PointerLockControls(camera, domElement);
  let active = false;

  function onClick() {
    if (!active) return;
    if (document.pointerLockElement !== domElement) {
      controls.lock();
    }
  }

  domElement.addEventListener("click", onClick);
  domElement.addEventListener("contextmenu", (e) => e.preventDefault());

  domElement.addEventListener("mousedown", (e) => {
    if (!active || document.pointerLockElement !== domElement) return;
    if (e.button === 0) game.tryDeleteBlockInFront(camera);
    else if (e.button === 2) game.tryAddBlockInFront(camera);
  });

  document.addEventListener("pointerlockchange", () => {
    game.updateLockHud(controls.isLocked);
  });

  return {
    controls,
    enable() {
      active = true;
      game.updateLockHud(controls.isLocked);
    },
    disable() {
      active = false;
      if (document.pointerLockElement === domElement) {
        document.exitPointerLock();
      }
      game.updateLockHud(false);
    },
    isActive() {
      return active;
    },
    isLocked() {
      return controls.isLocked;
    },
    update(dt) {
      if (!active || !controls.isLocked) return;
      game.pollPlayerMovement(camera, dt);
      camera.position.y = EYE_HEIGHT;
    },
    placeAtSpawn() {
      const p = game.getPlayerPos();
      camera.position.set(p.x, EYE_HEIGHT, p.z);
      camera.rotation.set(0, 0, 0, "YXZ");
    },
    getObject() {
      return camera;
    },
  };
}

export { EYE_HEIGHT };
