import * as THREE from 'three';

// Horizontal elliptical sections in the bind coordinates of the VLibras body.
// Each row is [height, distance from centre, depth, half width, half depth].
function shapedMesh(name, rows, side, material) {
  const segments = 24;
  const positions = [];
  const indices = [];
  for (const [y, x, z, width, depth] of rows) {
    for (let i = 0; i < segments; i++) {
      const angle = i * Math.PI * 2 / segments;
      positions.push(side * x + width * Math.cos(angle), y, z + depth * Math.sin(angle));
    }
  }
  for (let row = 1; row < rows.length; row++) {
    for (let i = 0; i < segments; i++) {
      const top = (row - 1) * segments + i;
      const next = (row - 1) * segments + (i + 1) % segments;
      indices.push(top, next, top + segments, next, next + segments, top + segments);
    }
  }
  const last = (rows.length - 1) * segments;
  for (let i = 1; i < segments - 1; i++) {
    indices.push(0, i + 1, i, last, last + i, last + i + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  return mesh;
}

export function addCuongLegs(model) {
  const fabric = new THREE.MeshStandardMaterial({ color: 0x202126, roughness: .94 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x30394b, roughness: .64 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0xb7b7b0, roughness: .85 });
  for (const side of [-1, 1]) {
    const suffix = side > 0 ? 'L' : 'R';
    model.add(shapedMesh('Trouser_' + suffix, [
      [-1.98, .72, -.07, .24, .19], [-2.20, .74, -.08, .28, .218],
      [-2.52, .76, -.06, .272, .22], [-2.85, .78, -.03, .243, .215],
      [-3.08, .79, -.04, .24, .225], [-3.48, .80, -.10, .246, .22],
      [-4.08, .81, -.11, .193, .176], [-4.54, .82, -.08, .172, .16],
      [-4.73, .82, -.07, .185, .175]
    ], side, fabric));
    model.add(shapedMesh('Sneaker_' + suffix, [
      [-4.62, .82, -.08, .163, .15], [-4.72, .82, -.06, .20, .22],
      [-4.82, .82, .02, .218, .32], [-4.91, .82, .12, .225, .424],
      [-5.00, .82, .135, .231, .434]
    ], side, leather));
    model.add(shapedMesh('Sole_' + suffix, [
      [-4.976, .82, .135, .231, .434], [-5.005, .82, .135, .238, .441],
      [-5.067, .82, .135, .235, .44], [-5.081, .82, .135, .218, .418]
    ], side, rubber));
  }
}
