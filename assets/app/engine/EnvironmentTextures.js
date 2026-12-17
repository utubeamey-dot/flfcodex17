import * as THREE from '../vendor.js';
import { synthesizeRockPbrMaps } from './PbrTextureSynth.js';
import { processChromaKeyTexture } from './ChromaKeyProcessor.js';

function rockTextures({normalData, ormData, w, h}, options) {
    const configureMap = (data) => {
        const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
        tex.colorSpace = THREE.NoColorSpace; // Linear PBR data
        tex.wrapS = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.wrapT = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = options.anisotropy;
        tex.needsUpdate = true;
        return tex;
    };
    const normalMap = configureMap(normalData);
    const ormMap = configureMap(ormData);
    return {
        normalMap,
        ormMap,
        dispose: () => {
            normalMap.dispose();
            ormMap.dispose();
        },
    };
}

function plateTexture({data, w, h}, options) {
    const tex = new THREE.DataTexture(new Uint8Array(data.buffer), w, h, THREE.RGBAFormat);
    tex.flipY = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = options.anisotropy ?? 4;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = options.mirrorY ? THREE.MirroredRepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
}

// Each worker holds one decoded image at a time. Transfer the finished buffers
// back to the renderer without cloning them or loading Three.js in the workers.
export async function prepareEnvironment(jobs) {
    const output = [];
    let next = 0;
    const canUseWorker = typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function';
    async function run() {
        let worker;
        if (canUseWorker) {
            try {
                worker = new Worker(new URL('../workers/texture.worker.js', import.meta.url), {type: 'module'});
            } catch { /* Process one plate per task on browsers that block workers. */ }
        }
        try {
            while (next < jobs.length) {
                const index = next++;
                const [kind, source, options] = jobs[index];
                let pixels;
                if (worker) {
                    try {
                        const image = await createImageBitmap(source.image);
                        pixels = await new Promise((resolve, reject) => {
                            worker.onmessage = event => resolve(event.data);
                            worker.onerror = reject;
                            worker.postMessage({kind, image, options}, [image]);
                        });
                    } catch {
                        worker.terminate();
                        worker = null;
                    }
                }
                if (!pixels) {
                    await new Promise(resolve => setTimeout(resolve, 0));
                    pixels = (kind === 'rock' ? synthesizeRockPbrMaps : processChromaKeyTexture)(source, options);
                }
                output[index] = kind === 'rock' ? rockTextures(pixels, options) : plateTexture(pixels, options);
            }
        } finally {
            worker?.terminate();
        }
    }
    const concurrency = canUseWorker && navigator.hardwareConcurrency >= 4 ? 2 : 1;
    await Promise.all(Array.from({length: concurrency}, run));
    return output;
}
