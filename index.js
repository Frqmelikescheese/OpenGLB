const fs = require('fs');
const { NodeIO } = require('@gltf-transform/core');
const { KHRMeshQuantization } = require('@gltf-transform/extensions');
const commandLineArgs = require('command-line-args');

const optionDefinitions = [
  { name: 'input', alias: 'i', type: String, defaultOption: true },
  { name: 'output', alias: 'o', type: String },
  { name: 'resolution', alias: 'r', type: Number, defaultValue: 18 }
];

const options = commandLineArgs(optionDefinitions);
const io = new NodeIO().registerExtensions([KHRMeshQuantization]);

async function main() {
  console.log(`Processing ${options.input}...`);
  const document = await io.read(options.input);
  const root = document.getRoot();
  
  const allVertices = [];
  
  function traverseNode(node, parentTransform = identity()) {
    const translation = node.getTranslation();
    const rotation = node.getRotation();
    const scale = node.getScale();
    
    const localTransform = buildTransformMatrix(translation, rotation, scale);
    const worldTransform = matrixMultiply(parentTransform, localTransform);
    
    const mesh = node.getMesh();
    if (mesh) {
      mesh.listPrimitives().forEach(prim => {
        const pos = prim.getAttribute('POSITION');
        if (!pos) return;
        
        for (let i = 0; i < pos.getCount(); i++) {
          const p = [0, 0, 0];
          pos.getElement(i, p);
          const transformed = transformPoint(p, worldTransform);
          allVertices.push(transformed);
        }
      });
    }
    
    node.listChildren().forEach(child => {
      traverseNode(child, worldTransform);
    });
  }
  
  const scenes = root.listScenes();
  scenes.forEach(scene => {
    scene.listChildren().forEach(node => {
      traverseNode(node);
    });
  });
  
  console.log(`Total vertices: ${allVertices.length}`);
  
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  
  allVertices.forEach(v => {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], v[i]);
      max[i] = Math.max(max[i], v[i]);
    }
  });
  
  const size = max.map((v, i) => v - min[i]);
  const maxDim = Math.max(...size);
  
  const res = options.resolution;
  const voxelSize = maxDim / res;
  
  console.log(`Resolution: ${res}^3`);
  
  const voxels = new Set();
  
  allVertices.forEach(v => {
    const xi = Math.floor((v[0] - min[0]) / voxelSize);
    const yi = Math.floor((v[1] - min[1]) / voxelSize);
    const zi = Math.floor((v[2] - min[2]) / voxelSize);
    
    const cx = Math.max(0, Math.min(res - 1, xi));
    const cy = Math.max(0, Math.min(res - 1, yi));
    const cz = Math.max(0, Math.min(res - 1, zi));
    
    voxels.add(`${cx},${cy},${cz}`);
  });
  
  console.log(`Total voxels: ${voxels.size}`);
  
  if (voxels.size > 1000) {
    console.log(`WARNING: ${voxels.size} voxels exceeds limit. Try: -r ${res - 1}`);
  }
  
  const elements = Array.from(voxels).slice(0, 1000).map(key => {
    const [x, y, z] = key.split(',').map(Number);
    const from = [
      min[0] + x * voxelSize,
      min[1] + y * voxelSize,
      min[2] + z * voxelSize
    ];
    const to = [from[0] + voxelSize, from[1] + voxelSize, from[2] + voxelSize];
    
    return {
      from: from.map(v => parseFloat(v.toFixed(3))),
      to: to.map(v => parseFloat(v.toFixed(3))),
      faces: {
        north: {uv: [0,0,16,16], texture: "#0"},
        south: {uv: [0,0,16,16], texture: "#0"},
        west: {uv: [0,0,16,16], texture: "#0"},
        east: {uv: [0,0,16,16], texture: "#0"},
        up: {uv: [0,0,16,16], texture: "#0"},
        down: {uv: [0,0,16,16], texture: "#0"}
      }
    };
  });
  
  const scale = 15.9 / maxDim;
  const scaledElements = elements.map(el => ({
    from: el.from.map(v => v * scale),
    to: el.to.map(v => v * scale),
    faces: el.faces
  }));
  
  const output = {
    textures: {"0": "minecraft:block/white_concrete", "particle": "minecraft:block/white_concrete"},
    display: {
      "ground": {"rotation": [0,0,0], "translation": [0,3,0], "scale": [0.25,0.25,0.25]},
      "gui": {"rotation": [30,225,0], "translation": [0,0,0], "scale": [0.625,0.625,0.625]},
      "fixed": {"rotation": [0,0,0], "translation": [0,0,0], "scale": [0.5,0.5,0.5]},
      "thirdperson_righthand": {"rotation": [75,45,0], "translation": [0,2.5,0], "scale": [0.375,0.375,0.375]},
      "firstperson_righthand": {"rotation": [0,45,0], "translation": [0,0,0], "scale": [0.4,0.4,0.4]}
    },
    elements: scaledElements
  };
  
  fs.writeFileSync(options.output || 'model.json', JSON.stringify(output, null, 2));
  console.log(`✓ Saved ${scaledElements.length} elements\n`);
}

function identity() {
  return [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]];
}

function buildTransformMatrix(translation, rotation, scale) {
  const t = translation || [0, 0, 0];
  const r = rotation || [0, 0, 0, 1];
  const s = scale || [1, 1, 1];
  const [qx, qy, qz, qw] = r;
  const xx = qx*qx, yy = qy*qy, zz = qz*qz;
  const xy = qx*qy, xz = qx*qz, yz = qy*qz;
  const wx = qw*qx, wy = qw*qy, wz = qw*qz;
  const rotMatrix = [
    [1-2*(yy+zz), 2*(xy-wz), 2*(xz+wy), 0],
    [2*(xy+wz), 1-2*(xx+zz), 2*(yz-wx), 0],
    [2*(xz-wy), 2*(yz+wx), 1-2*(xx+yy), 0],
    [0, 0, 0, 1]
  ];
  for (let i = 0; i < 3; i++) {
    rotMatrix[i][0] *= s[0];
    rotMatrix[i][1] *= s[1];
    rotMatrix[i][2] *= s[2];
  }
  rotMatrix[0][3] = t[0];
  rotMatrix[1][3] = t[1];
  rotMatrix[2][3] = t[2];
  return rotMatrix;
}

function matrixMultiply(a, b) {
  const result = [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      for (let k = 0; k < 4; k++) {
        result[i][j] += a[i][k] * b[k][j];
      }
    }
  }
  return result;
}

function transformPoint(p, matrix) {
  const x = p[0], y = p[1], z = p[2];
  return [
    matrix[0][0]*x + matrix[0][1]*y + matrix[0][2]*z + matrix[0][3],
    matrix[1][0]*x + matrix[1][1]*y + matrix[1][2]*z + matrix[1][3],
    matrix[2][0]*x + matrix[2][1]*y + matrix[2][2]*z + matrix[2][3]
  ];
}

main().catch(err => console.error('Error:', err.message));