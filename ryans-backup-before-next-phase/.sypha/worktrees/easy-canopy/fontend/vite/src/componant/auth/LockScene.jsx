import { useEffect, useRef } from "react";
import * as THREE from "three";

const createLock = () => {
  const lock = new THREE.Group();

  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.62, -0.52);
  bodyShape.lineTo(0.62, -0.52);
  bodyShape.quadraticCurveTo(0.76, -0.52, 0.76, -0.38);
  bodyShape.lineTo(0.76, 0.38);
  bodyShape.quadraticCurveTo(0.76, 0.52, 0.62, 0.52);
  bodyShape.lineTo(-0.62, 0.52);
  bodyShape.quadraticCurveTo(-0.76, 0.52, -0.76, 0.38);
  bodyShape.lineTo(-0.76, -0.38);
  bodyShape.quadraticCurveTo(-0.76, -0.52, -0.62, -0.52);

  const bodyGeometry = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.32,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 0.055,
    bevelThickness: 0.055,
  });
  bodyGeometry.translate(0, -0.24, -0.16);
  const body = new THREE.Mesh(
    bodyGeometry,
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      metalness: 0.48,
      roughness: 0.28,
    }),
  );
  lock.add(body);

  const shackleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.43, 0.15, 0),
    new THREE.Vector3(-0.43, 0.72, 0),
    new THREE.Vector3(-0.3, 1.02, 0),
    new THREE.Vector3(0, 1.12, 0),
    new THREE.Vector3(0.3, 1.02, 0),
    new THREE.Vector3(0.43, 0.72, 0),
    new THREE.Vector3(0.43, 0.15, 0),
  ]);
  const shackle = new THREE.Mesh(
    new THREE.TubeGeometry(shackleCurve, 64, 0.085, 16, false),
    new THREE.MeshStandardMaterial({
      color: 0xd8e7f2,
      metalness: 0.9,
      roughness: 0.2,
    }),
  );
  lock.add(shackle);

  const keyholeMaterial = new THREE.MeshStandardMaterial({
    color: 0x0b132b,
    metalness: 0.25,
    roughness: 0.35,
  });
  const keyholeZ = 0.235;
  const keyholeTop = new THREE.Mesh(new THREE.CircleGeometry(0.13, 32), keyholeMaterial);
  keyholeTop.position.set(0, -0.13, keyholeZ);
  lock.add(keyholeTop);

  const keyholeStem = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.035), keyholeMaterial);
  keyholeStem.position.set(0, -0.32, keyholeZ);
  lock.add(keyholeStem);

  return lock;
};

const LockScene = ({ targetRef }) => {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    const target = targetRef.current;
    if (!mount || !target) return undefined;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0.12, 5.2);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 1.8));

    const keyLight = new THREE.DirectionalLight(0xffffff, 3.2);
    keyLight.position.set(-3, 4, 5);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const fillLight = new THREE.PointLight(0x10b981, 10, 8);
    fillLight.position.set(2, -1, 3);
    scene.add(fillLight);

    const lock = createLock();
    scene.add(lock);

    const pointer = { x: 0, y: 0 };
    const onPointerMove = (event) => {
      const bounds = target.getBoundingClientRect();
      pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      pointer.y = ((event.clientY - bounds.top) / bounds.height) * 2 - 1;
    };
    const onPointerLeave = () => {
      pointer.x = 0;
      pointer.y = 0;
    };
    target.addEventListener("pointermove", onPointerMove);
    target.addEventListener("pointerleave", onPointerLeave);

    const resizeObserver = new ResizeObserver(() => {
      const { width, height } = mount.getBoundingClientRect();
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      lock.scale.setScalar(Math.min(0.8, height / 520));
      renderer.setSize(width, height);
    });
    resizeObserver.observe(mount);

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clock = new THREE.Clock();
    let frameId;
    const render = () => {
      const elapsed = clock.getElapsedTime();
      const autoRotation = prefersReducedMotion ? 0 : elapsed * 0.38;
      lock.rotation.x += (pointer.y * 0.32 - lock.rotation.x) * 0.06;
      lock.rotation.y += (autoRotation + pointer.x * 0.55 - lock.rotation.y) * 0.045;
      renderer.render(scene, camera);
      frameId = window.requestAnimationFrame(render);
    };
    render();

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      target.removeEventListener("pointermove", onPointerMove);
      target.removeEventListener("pointerleave", onPointerLeave);
      scene.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [targetRef]);

  return <div ref={mountRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-0" />;
};

export default LockScene;
