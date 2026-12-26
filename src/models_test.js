import { THREE, psxMaterial } from './psx.js';
import { geo } from './geo.js';
import { PAL } from './palette.js';
export const MODEL_IDS = ['a', 'b'];
export function buildModel(id) {
  const g = new THREE.Group();
  const mat = psxMaterial();
  const b = geo();
  b.box(0.6, 0.2, 0.6, { by: 0, color: PAL.bois, color2: PAL.boisSombre });
  b.cyl(0.12, 0.16, 0.5, 6, { by: 0.2, color: PAL.laiton });
  if (id === 'b') b.sphere(0.2, 6, 4, { y: 0.9, color: PAL.oeil, glow: 1 });
  g.add(new THREE.Mesh(b.build(), mat));
  g.userData.mats = [mat];
  return g;
}
