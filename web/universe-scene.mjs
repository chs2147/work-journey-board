/* global window */
import {
  BufferGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from "three";

export function createUniverseScene(canvas, positions, edges, fail) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 0.1, 60);
  camera.position.z = 7;
  const group = new Group();
  scene.add(group);
  const geometry = new SphereGeometry(0.035, 10, 7);
  const points = positions.map(({ x, y, z, color }) => {
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  });
  const lines = new LineSegments(
    new BufferGeometry().setFromPoints(edges.flatMap(([a, b]) => [points[a].position, points[b].position])),
    new LineBasicMaterial({ color: 0x9cafda, transparent: true, opacity: 0.53 }),
  );
  group.add(lines);
  const lost = (event) => {
    event.preventDefault();
    fail();
  };
  canvas.addEventListener("webglcontextlost", lost);
  let width = 0;
  let height = 0;
  const projected = new Vector3();

  return {
    draw(nextWidth, nextHeight, { yaw, pitch, zoom }, selected) {
      if (nextWidth !== width || nextHeight !== height) {
        width = nextWidth;
        height = nextHeight;
        camera.aspect = width / height;
        renderer.setSize(width, height, false);
      }
      group.rotation.set(pitch, yaw, 0);
      camera.zoom = zoom * Math.min(1, camera.aspect / 1.25);
      camera.updateProjectionMatrix();
      points.forEach((point, index) => point.scale.setScalar(index === selected ? 1.65 : 1));
      renderer.render(scene, camera);
      return points.map((point) => {
        projected.copy(point.position).applyMatrix4(group.matrixWorld).project(camera);
        return [((projected.x + 1) * width) / 2, ((1 - projected.y) * height) / 2];
      });
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", lost);
      geometry.dispose();
      for (const point of points) point.material.dispose();
      lines.geometry.dispose();
      lines.material.dispose();
      renderer.dispose();
    },
  };
}
