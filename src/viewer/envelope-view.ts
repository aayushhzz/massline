// Demo viewer: draws the assumed-rule envelope for the 40 m x 30 m test plot.
// THREE is loaded as a global from cdnjs (envelope.html). Not part of the app build.
import { envelope, type RoadEdge } from "../envelope/envelope";
import { ASSUMED_RULES } from "../rules/table";
import { type Pt } from "../geometry/areas";

declare const THREE: any;

const PLOT: Pt[] = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 30 },
  { x: 0, y: 30 },
];
const ROADS: RoadEdge[] = [{ edgeIndex: 0, widthM: 12 }];

const result = envelope(PLOT, ROADS, "condo", ASSUMED_RULES);
const host = document.getElementById("view")!;
const scene = new THREE.Scene();
scene.background = new THREE.Color(getComputedStyle(document.body).backgroundColor);

const camera = new THREE.PerspectiveCamera(45, host.clientWidth / host.clientHeight, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(host.clientWidth, host.clientHeight);
host.appendChild(renderer.domElement);

// Mesh coordinates are (x metres, y metres, z = height). Three.js is Y-up, so swap y and z.
const pos = result.mesh.positions;
const swapped = new Float32Array(pos.length);
for (let i = 0; i < pos.length; i += 3) {
  swapped[i] = pos[i];
  swapped[i + 1] = pos[i + 2];
  swapped[i + 2] = pos[i + 1];
}
const geom = new THREE.BufferGeometry();
geom.setAttribute("position", new THREE.BufferAttribute(swapped, 3));
geom.setIndex(result.mesh.indices);
geom.computeVertexNormals();
const body = new THREE.Mesh(
  geom,
  new THREE.MeshStandardMaterial({ color: 0x4f8fc0, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
);
scene.add(body);

// Plot outline on the ground.
const outline = new THREE.BufferGeometry().setFromPoints(
  [...PLOT, PLOT[0]].map((p) => new THREE.Vector3(p.x, 0.05, p.y)),
);
scene.add(new THREE.Line(outline, new THREE.LineBasicMaterial({ color: 0xc0392b })));

// Road edge (edge 0) marked in orange.
const roadLine = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(PLOT[0].x, 0.1, PLOT[0].y - 2),
  new THREE.Vector3(PLOT[1].x, 0.1, PLOT[1].y - 2),
]);
scene.add(new THREE.Line(roadLine, new THREE.LineBasicMaterial({ color: 0xe67e22 })));

const grid = new THREE.GridHelper(200, 40, 0x888888, 0xcccccc);
scene.add(grid);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 0.6);
sun.position.set(60, 120, 80);
scene.add(sun);

const target = new THREE.Vector3(20, result.heightM / 2, 15);
let theta = 0.8, phi = 1.0, radius = 160;
function place() {
  camera.position.set(
    target.x + radius * Math.sin(phi) * Math.cos(theta),
    target.y + radius * Math.cos(phi),
    target.z + radius * Math.sin(phi) * Math.sin(theta),
  );
  camera.lookAt(target);
}
place();

let dragging = false, lastX = 0, lastY = 0;
const el = renderer.domElement;
el.addEventListener("pointerdown", (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastY = e.clientY; });
window.addEventListener("pointerup", () => { dragging = false; });
window.addEventListener("pointermove", (e: PointerEvent) => {
  if (!dragging) return;
  theta -= (e.clientX - lastX) * 0.01;
  phi = Math.min(Math.PI - 0.1, Math.max(0.1, phi - (e.clientY - lastY) * 0.01));
  lastX = e.clientX; lastY = e.clientY;
  place();
});
el.addEventListener("wheel", (e: WheelEvent) => {
  radius = Math.min(600, Math.max(40, radius * (1 + e.deltaY * 0.001)));
  place();
  e.preventDefault();
}, { passive: false });

function loop() {
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();

// Summary to the console for quick checks.
console.log("envelope", { floors: result.floors.length, gfaM2: result.gfaM2, heightM: result.heightM });
