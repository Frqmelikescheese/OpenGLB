const fs = require('fs');
const { NodeIO } = require('@gltf-transform/core');
const { KHRMeshQuantization } = require('@gltf-transform/extensions');
const commandLineArgs = require('command-line-args');

const optionDefinitions = [
  { name: 'input', alias: 'i', type: String, defaultOption: true }
];

const options = commandLineArgs(optionDefinitions);
const io = new NodeIO().registerExtensions([KHRMeshQuantization]);

async function main() {
  console.log(`\nInspecting ${options.input}...\n`);
  const document = await io.read(options.input);
  const root = document.getRoot();
  
  console.log('=== SCENE STRUCTURE ===\n');
  
  function printNode(node, depth = 0) {
    const indent = '  '.repeat(depth);
    const translation = node.getTranslation();
    const rotation = node.getRotation();
    const scale = node.getScale();
    
    console.log(`${indent}Node: ${node.getName() || 'unnamed'}`);
    if (translation[0] !== 0 || translation[1] !== 0 || translation[2] !== 0) {
      console.log(`${indent}  Translation: [${translation.map(v => v.toFixed(2)).join(', ')}]`);
    }
    if (rotation[0] !== 0 || rotation[1] !== 0 || rotation[2] !== 0 || rotation[3] !== 1) {
      console.log(`${indent}  Rotation: [${rotation.map(v => v.toFixed(2)).join(', ')}]`);
    }
    if (scale[0] !== 1 || scale[1] !== 1 || scale[2] !== 1) {
      console.log(`${indent}  Scale: [${scale.map(v => v.toFixed(2)).join(', ')}]`);
    }
    
    const mesh = node.getMesh();
    if (mesh) {
      console.log(`${indent}  Mesh: ${mesh.getName() || 'unnamed'}`);
      let vertexCount = 0;
      mesh.listPrimitives().forEach(prim => {
        const pos = prim.getAttribute('POSITION');
        if (pos) vertexCount += pos.getCount();
      });
      console.log(`${indent}    Vertices: ${vertexCount}`);
    }
    
    node.listChildren().forEach(child => {
      printNode(child, depth + 1);
    });
  }
  
  // Print root nodes
  const scenes = root.listScenes();
  console.log(`Scenes: ${scenes.length}\n`);
  
  scenes.forEach((scene, idx) => {
    console.log(`Scene ${idx}: ${scene.getName() || 'unnamed'}`);
    scene.listChildren().forEach(node => {
      printNode(node, 1);
    });
    console.log();
  });
  
  // Also print any orphan nodes
  const allNodes = root.listNodes();
  const sceneNodes = new Set();
  scenes.forEach(scene => {
    function addNodeAndChildren(node) {
      sceneNodes.add(node);
      node.listChildren().forEach(child => addNodeAndChildren(child));
    }
    scene.listChildren().forEach(node => addNodeAndChildren(node));
  });
  
  const orphans = allNodes.filter(n => !sceneNodes.has(n));
  if (orphans.length > 0) {
    console.log(`\nOrphan nodes: ${orphans.length}`);
    orphans.forEach(node => {
      printNode(node, 1);
    });
  }
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});