# OpenGLB - A Open Source GLB to Minecraft Converter

A simple tool to convert `.glb` 3D models into Minecraft JSON models (voxelized).

## Setup

1. Install Node.js.
2. Run `npm install` in this folder.

## Usage

```bash
node index.js <path-to-your-model.glb> [options]
```

### Options

*   `--output`, `-o`: Output file path (default: `model.json`).
*   `--scale`, `-s`: Target size of the model in Minecraft pixels (default: `16` = 1 block). Increase this for larger models.
*   `--resolution`, `-r`: Voxel sampling density (default: `32`). Higher values catch more details but might produce more cubes.

## Example

```bash
npm install @gltf-transform/core
node index.js "example model (f35 from sketch fab).glb"
```

