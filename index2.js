const fs = require('fs');
const { NodeIO } = require('@gltf-transform/core');
const { KHRMeshQuantization } = require('@gltf-transform/extensions');
const commandLineArgs = require('command-line-args');

const optionDefinitions = [
  { name: 'input', alias: 'i', type: String, defaultOption: true },
  { name: 'output', alias: 'o', type: String },
  { name: 'resolution', alias: 'r', type: Number, defaultValue: 32 }
];

const options = commandLineArgs(optionDefinitions);
const io = new NodeIO().registerExtensions([KHRMeshQuantization]);

async function main() {
  console.log(`Processing ${options.input}...`);
  const document = await io.read(options.input);
  const root = document.getRoot();
  
  // Just collect raw vertex positions
  const allVertices = [];
  
  root.listMeshes().forEach(mesh => {
    mesh.listPrimitives().forEach(prim => {
      const pos = prim.getAttribute('POSITION');
      if (!pos) return;
      
      for (let i = 0; i < pos.getCount(); i++) {
        const p = [0, 0, 0];
        pos.getElement(i, p);
        allVertices.push([...p]);
      }
    });
  });
  
  console.log(`Total vertices sampled: ${allVertices.length}`);
  
  if (allVertices.length === 0) {
    console.error('No vertices found!');
    return;
  }
  
  // Find bounds
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  
  allVertices.forEach(v => {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], v[i]);
      max[i] = Math.max(max[i], v[i]);
    }
  });
  
  console.log(`Model bounds: [${min.map(v => v.toFixed(1))}] to [${max.map(v => v.toFixed(1))}]`);
  
  const size = max.map((v, i) => v - min[i]);
  const maxDim = Math.max(...size);
  
  if (maxDim === 0) {
    console.error('Model has zero size!');
    return;
  }
  
  // Create voxel grid from vertices
  const res = options.resolution;
  const voxelSize = maxDim / res;
  
  console.log(`Resolution: ${res}x${res}x${res} (voxel size: ${voxelSize.toFixed(3)})`);
  console.log(`Voxelizing ${allVertices.length} vertices...`);
  
  const voxels = new Set();
  
  // Map each vertex to a voxel
  allVertices.forEach(v => {
    const xi = Math.floor((v[0] - min[0]) / voxelSize);
    const yi = Math.floor((v[1] - min[1]) / voxelSize);
    const zi = Math.floor((v[2] - min[2]) / voxelSize);
    
    // Clamp to grid bounds
    const cx = Math.max(0, Math.min(res - 1, xi));
    const cy = Math.max(0, Math.min(res - 1, yi));
    const cz = Math.max(0, Math.min(res - 1, zi));
    
    voxels.add(`${cx},${cy},${cz}`);
  });
  
  console.log(`Total unique voxels: ${voxels.size}`);
  
  // Convert to elements
  const voxelArray = Array.from(voxels).map(s => s.split(',').map(Number));
  
  const maxElements = 1000;
  let elements = [];
  
  if (voxelArray.length <= maxElements) {
    console.log(`Using all ${voxelArray.length} voxels`);
    elements = voxelArray.map(v => createVoxelElement(v, min, voxelSize));
  } else {
    console.log(`Downsampling from ${voxelArray.length} to ${maxElements} voxels...`);
    // Keep only the voxels that contain the most vertices
    const voxelCounts = new Map();
    
    allVertices.forEach(v => {
      const xi = Math.max(0, Math.min(res - 1, Math.floor((v[0] - min[0]) / voxelSize)));
      const yi = Math.max(0, Math.min(res - 1, Math.floor((v[1] - min[1]) / voxelSize)));
      const zi = Math.max(0, Math.min(res - 1, Math.floor((v[2] - min[2]) / voxelSize)));
      const key = `${xi},${yi},${zi}`;
      voxelCounts.set(key, (voxelCounts.get(key) || 0) + 1);
    });
    
    // Sort by count and take top
    const sorted = Array.from(voxelCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, maxElements)
      .map(e => e[0].split(',').map(Number));
    
    elements = sorted.map(v => createVoxelElement(v, min, voxelSize));
  }
  
  // Normalize to Minecraft scale
  const scale = 15.9 / maxDim;
  elements = elements.map(el => ({
    from: el.from.map(v => v * scale),
    to: el.to.map(v => v * scale),
    faces: el.faces
  }));
  
  const output = {
    textures: {
      "0": "minecraft:block/white_concrete",
      "particle": "minecraft:block/white_concrete"
    },
    display: {
      "ground": { "rotation": [0, 0, 0], "translation": [0, 3, 0], "scale": [0.25, 0.25, 0.25] },
      "gui": { "rotation": [30, 225, 0], "translation": [0, 0, 0], "scale": [0.625, 0.625, 0.625] },
      "fixed": { "rotation": [0, 0, 0], "translation": [0, 0, 0], "scale": [0.5, 0.5, 0.5] },
      "thirdperson_righthand": { "rotation": [75, 45, 0], "translation": [0, 2.5, 0], "scale": [0.375, 0.375, 0.375] },
      "firstperson_righthand": { "rotation": [0, 45, 0], "translation": [0, 0, 0], "scale": [0.4, 0.4, 0.4] }
    },
    elements: elements
  };
  
  fs.writeFileSync(options.output || 'f35.json', JSON.stringify(output, null, 2));
  console.log(`✓ Generated model with ${elements.length} elements\n`);
}

function createVoxelElement(voxel, worldMin, voxelSize) {
  const from = [
    worldMin[0] + voxel[0] * voxelSize,
    worldMin[1] + voxel[1] * voxelSize,
    worldMin[2] + voxel[2] * voxelSize
  ];
  
  const to = [
    from[0] + voxelSize,
    from[1] + voxelSize,
    from[2] + voxelSize
  ];
  
  return {
    from: from.map(v => parseFloat(v.toFixed(3))),
    to: to.map(v => parseFloat(v.toFixed(3))),
    faces: {
      north: { uv: [0, 0, 16, 16], texture: "#0" },
      south: { uv: [0, 0, 16, 16], texture: "#0" },
      west: { uv: [0, 0, 16, 16], texture: "#0" },
      east: { uv: [0, 0, 16, 16], texture: "#0" },
      up: { uv: [0, 0, 16, 16], texture: "#0" },
      down: { uv: [0, 0, 16, 16], texture: "#0" }
    }
  };
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});