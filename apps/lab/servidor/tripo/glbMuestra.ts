/**
 * GLB binario mínimo con una caja de 0,8 m (24 vértices con normales por cara), armado por código.
 * Lo entrega el modo simulado en lugar del modelo de Tripo, sin binarios en el repo.
 */
const MITAD = 0.4;
const MAGIA_GLTF = 0x46546c67;
const TROZO_JSON = 0x4e4f534a;
const TROZO_BIN = 0x004e4942;

/** Cada cara: normal y los dos ejes que recorren sus cuatro esquinas. */
const CARAS: [number[], number[], number[]][] = [
  [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [-1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 0],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [0, 1, 0],
    [1, 0, 0],
  ],
];

const alinear4 = (n: number) => Math.ceil(n / 4) * 4;

export function glbMuestra(): Uint8Array {
  const posiciones: number[] = [];
  const normales: number[] = [];
  const indices: number[] = [];
  CARAS.forEach(([n, u, v], cara) => {
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      for (let k = 0; k < 3; k++) posiciones.push(MITAD * (n[k]! + a * u[k]! + b * v[k]!));
      normales.push(...n);
    }
    const base = cara * 4;
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });

  const bytesPos = posiciones.length * 4;
  const bytesNor = normales.length * 4;
  const bytesIdx = indices.length * 2;
  const largoBin = alinear4(bytesPos + bytesNor + bytesIdx);
  const bin = new Uint8Array(largoBin);
  new Float32Array(bin.buffer, 0, posiciones.length).set(posiciones);
  new Float32Array(bin.buffer, bytesPos, normales.length).set(normales);
  new Uint16Array(bin.buffer, bytesPos + bytesNor, indices.length).set(indices);

  const gltf = {
    asset: { version: '2.0', generator: 'jules-room-muestra' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'caja-muestra' }],
    materials: [
      { pbrMetallicRoughness: { baseColorFactor: [0.85, 0.55, 0.3, 1], roughnessFactor: 0.9 } },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    buffers: [{ byteLength: largoBin }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: bytesPos, target: 34962 },
      { buffer: 0, byteOffset: bytesPos, byteLength: bytesNor, target: 34962 },
      { buffer: 0, byteOffset: bytesPos + bytesNor, byteLength: bytesIdx, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 24,
        type: 'VEC3',
        min: [-MITAD, -MITAD, -MITAD],
        max: [MITAD, MITAD, MITAD],
      },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
  };
  const textoJson = new TextEncoder().encode(JSON.stringify(gltf));
  const largoJson = alinear4(textoJson.length);
  const total = 12 + 8 + largoJson + 8 + largoBin;

  const salida = new Uint8Array(total);
  const vista = new DataView(salida.buffer);
  vista.setUint32(0, MAGIA_GLTF, true);
  vista.setUint32(4, 2, true);
  vista.setUint32(8, total, true);
  vista.setUint32(12, largoJson, true);
  vista.setUint32(16, TROZO_JSON, true);
  salida.fill(0x20, 20, 20 + largoJson);
  salida.set(textoJson, 20);
  const inicioBin = 20 + largoJson;
  vista.setUint32(inicioBin, largoBin, true);
  vista.setUint32(inicioBin + 4, TROZO_BIN, true);
  salida.set(bin, inicioBin + 8);
  return salida;
}
