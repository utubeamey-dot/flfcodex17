import { synthesizeRockPbrMaps } from '../engine/PbrTextureSynth.js';
import { processChromaKeyTexture } from '../engine/ChromaKeyProcessor.js';

self.onmessage = ({data: {image, kind, options}}) => {
    try {
        const compute = kind === 'rock' ? synthesizeRockPbrMaps : processChromaKeyTexture;
        const pixels = compute({image}, options);
        const transfers = pixels.data ? [pixels.data.buffer] : [pixels.normalData.buffer, pixels.ormData.buffer];
        self.postMessage(pixels, transfers);
    } finally {
        image.close();
    }
};
