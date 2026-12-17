import { CONTACT, LANDING } from './FireTiming.js';
import * as THREE from '../vendor.js';
import { createVolumetricSparkMaterial } from '../shaders/sparkShader.js';
import { createEmberParticleMaterial } from '../shaders/emberParticleShader.js';
import { createCollisionStreakMaterial, createCollisionFlashMaterial, createBokehDustMaterial, createFallingTrailMaterial, } from '../shaders/collisionSparkShader.js';
function createSoftGlowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
    grad.addColorStop(0.0, 'rgba(255, 244, 196, 1.0)');
    grad.addColorStop(0.20, 'rgba(255, 181, 46, 0.92)');
    grad.addColorStop(0.50, 'rgba(255, 106, 0, 0.38)');
    grad.addColorStop(1.0, 'rgba(255, 69, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
}
function createSmokeTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(182, 118, 84, 0.24)');
    grad.addColorStop(0.45, 'rgba(104, 62, 42, 0.12)');
    grad.addColorStop(1.0, 'rgba(18, 9, 7, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
}
function buildEmberGroupPoints(count, depthGroup, pixelRatio) {
    const positions = new Float32Array(count * 3);
    const origins = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    const stretches = new Float32Array(count);
    const groups = new Float32Array(count);
    const rand = (n) => ((Math.sin(n * 127.1 + depthGroup * 31.7) * 43758.5453) % 1 + 1) % 1;
    for (let i = 0; i < count; i++) {
        const r1 = rand(i * 3.1 + 1);
        const r2 = rand(i * 5.7 + 2);
        const r3 = rand(i * 7.3 + 3);
        const r4 = rand(i * 11.9 + 4);
        const r5 = rand(i * 13.3 + 5);
        const fromFire = r4 < (depthGroup === 1 ? 0.72 : 0.45);
        const ox = fromFire ? (r1 - 0.5) * 1.65 : (r1 - 0.5) * 12.5;
        const oy = fromFire ? -1.72 + r2 * 0.45 : -2.1 + r2 * 2.8;
        const oz = depthGroup === 0
            ? -2.8 + r3 * 1.4
            : depthGroup === 1
                ? -0.25 + r3 * 1.1
                : 1.4 + r3 * 1.8;
        origins[i * 3] = ox;
        origins[i * 3 + 1] = oy;
        origins[i * 3 + 2] = oz;
        velocities[i * 3] = (r3 - 0.5) * (fromFire ? 1.45 : 2.1);
        velocities[i * 3 + 1] = 0.14 + r5 * (depthGroup === 2 ? 0.22 : 0.18);
        velocities[i * 3 + 2] = (r2 - 0.5) * 0.4;
        seeds[i] = rand(i * 17.1 + 9);
        sizes[i] =
            depthGroup === 0
                ? 0.055 + r5 * 0.05
                : depthGroup === 1
                    ? 0.085 + r5 * 0.085
                    : 0.14 + r5 * 0.13;
        stretches[i] = 1.65 + r4 * 1.85;
        groups[i] = depthGroup;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3));
    geo.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aStretch', new THREE.BufferAttribute(stretches, 1));
    geo.setAttribute('aDepthGroup', new THREE.BufferAttribute(groups, 1));
    const mat = createEmberParticleMaterial(pixelRatio);
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = depthGroup === 0 ? 5.8 : depthGroup === 1 ? 8.6 : 16.0;
    return { points, geo, mat };
}
function buildCollisionSparkInstancedGeo(isMobile) {
    // 10-segment ribbon along Y so vertex shader bends every spark along its true curved ballistic arc
    const baseQuad = new THREE.PlaneGeometry(1, 1, 1, 10);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseQuad.index;
    geo.attributes.position = baseQuad.attributes.position;
    geo.attributes.uv = baseQuad.attributes.uv;
    const primaryCount = isMobile ? 135 : 260;
    const liveCount = isMobile ? 48 : 96;
    const totalCount = primaryCount + liveCount;
    geo.instanceCount = totalCount;
    const aVel = new Float32Array(totalCount * 3);
    const aParams = new Float32Array(totalCount * 4); // delay, life, drag, widthScale
    const aMisc = new Float32Array(totalCount * 4); // lengthScale, seed, isFragment, burstMode
    const hash = (n) => {
        const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
        return s - Math.floor(s);
    };
    for (let i = 0; i < totalCount; i++) {
        const isLive = i >= primaryCount;
        const r1 = hash(i * 1.7 + 0.13);
        const r2 = hash(i * 3.3 + 2.41);
        const r3 = hash(i * 5.9 + 7.17);
        const r4 = hash(i * 8.1 + 13.7);
        const r5 = hash(i * 11.3 + 19.3);
        const r6 = hash(i * 14.9 + 29.1);
        const r7 = hash(i * 19.7 + 41.9);
        // Authentic grazing flint-strike ejection cones:
        // Varied wide shear arcs + curling drifting embers + delicate diagonal cascades (zero uniform rain-curtain!)
        let theta;
        if (r1 < 0.34) {
            // Sweeping curved cascade arching outward & down between the hands
            theta = -Math.PI * 0.5 + (r2 - 0.5) * 2.15 + (r3 - 0.5) * 0.42;
        }
        else if (r1 < 0.76) {
            // Glancing left/right shear jets angled organically out from the stone contact seam
            const side = r2 < 0.50 ? 0.0 : Math.PI;
            theta = side + (r3 - 0.52) * 1.18;
        }
        else {
            // High-energy upward/diagonal stray arcs that curl gracefully under gravity
            theta = Math.PI * 0.5 + (r2 - 0.5) * 2.35;
        }
        // Rich photographic mix: ~40% fluttering glowing ember flecks, ~36% delicate curved arcs, ~24% crisp glancing filaments
        const isFragment = r4 > 0.60;
        const isFastArc = !isFragment && r4 < 0.26;
        let speed;
        if (isLive) {
            speed = isFragment ? 0.9 + r5 * 2.2 : 1.6 + Math.pow(r5, 1.15) * 3.4;
        }
        else if (isFragment) {
            speed = 0.85 + Math.pow(r5, 0.95) * 3.1;
        }
        else if (isFastArc) {
            speed = 3.4 + Math.pow(r5, 0.9) * 3.9;
        }
        else {
            speed = 1.65 + Math.pow(r5, 1.1) * 3.0;
        }
        // 3D depth spray (toward camera & deeper into dark cave)
        const zAngle = (r6 - 0.46) * 1.25;
        const cosZ = Math.cos(zAngle);
        const vx = Math.cos(theta) * cosZ * speed;
        const vy = Math.sin(theta) * cosZ * speed + (isFastArc ? 1.15 : 0.62);
        const vz = Math.sin(zAngle) * speed * 0.68;
        aVel[i * 3] = vx;
        aVel[i * 3 + 1] = vy;
        aVel[i * 3 + 2] = vz;
        const delay = isLive
            ? r7 * 0.14
            : isFastArc
                ? r7 * 0.036
                : 0.008 + r7 * 0.105;
        const life = isLive
            ? 0.24 + r3 * 0.40
            : isFragment
                ? 0.44 + r3 * 0.62
                : isFastArc
                    ? 0.24 + r3 * 0.30
                    : 0.34 + r3 * 0.46;
        // Stronger aerodynamic drag on lighter sparks makes them decelerate & swirl naturally like real flint iron-oxide sparks
        const drag = isFragment
            ? 1.15 + r6 * 1.15
            : isFastArc
                ? 1.65 + r6 * 1.30
                : 1.35 + r6 * 1.15;
        const widthScale = isFragment
            ? 0.65 + r6 * 0.80
            : isFastArc
                ? 0.36 + r6 * 0.38
                : 0.46 + r6 * 0.54;
        aParams[i * 4] = delay;
        aParams[i * 4 + 1] = life;
        aParams[i * 4 + 2] = drag;
        aParams[i * 4 + 3] = widthScale;
        // Crisp, natural high-speed cinema exposure streaks instead of thick uniform rain needles
        const lengthScale = isFragment
            ? 0.34
            : isFastArc
                ? 0.62 + r2 * 0.56
                : 0.40 + r2 * 0.48;
        aMisc[i * 4] = lengthScale;
        aMisc[i * 4 + 1] = r1 * 0.63 + r7 * 0.37;
        aMisc[i * 4 + 2] = isFragment ? 1.0 : 0.0;
        aMisc[i * 4 + 3] = isLive ? 1.0 : 0.0;
    }
    geo.setAttribute('aVel', new THREE.InstancedBufferAttribute(aVel, 3));
    geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(aParams, 4));
    geo.setAttribute('aMisc', new THREE.InstancedBufferAttribute(aMisc, 4));
    return geo;
}
function buildFallingTrailInstancedGeo(isMobile) {
    // 6-segment curved ribbon per ember so every trailing spark filament bends organically on cave air currents
    const baseQuad = new THREE.PlaneGeometry(1, 1, 1, 6);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseQuad.index;
    geo.attributes.position = baseQuad.attributes.position;
    geo.attributes.uv = baseQuad.attributes.uv;
    const count = isMobile ? 64 : 118;
    geo.instanceCount = count;
    const aTrailData = new Float32Array(count * 4);
    const aTrailSeed = new Float32Array(count * 3);
    const hash = (n) => {
        const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
        return s - Math.floor(s);
    };
    for (let i = 0; i < count; i++) {
        const r1 = hash(i * 2.3 + 0.7);
        const r2 = hash(i * 4.7 + 3.1);
        const r3 = hash(i * 7.9 + 8.3);
        const r4 = hash(i * 11.1 + 14.9);
        const r5 = hash(i * 15.7 + 23.1);
        const isCinder = r3 > 0.54 ? 1.0 : 0.0;
        aTrailData[i * 4] = i / count + (r1 - 0.5) * 0.06; // phase01
        aTrailData[i * 4 + 1] = (r2 - 0.5) * (isCinder > 0.5 ? 0.65 : 0.24); // lateral wind spread
        aTrailData[i * 4 + 2] = isCinder > 0.5 ? (0.48 + r4 * 0.68) : (0.42 + r4 * 0.62); // widthScale
        aTrailData[i * 4 + 3] = isCinder; // kind
        aTrailSeed[i * 3] = r1;
        aTrailSeed[i * 3 + 1] = r4;
        aTrailSeed[i * 3 + 2] = (r5 - 0.5) * 0.28; // depth spread
    }
    geo.setAttribute('aTrailData', new THREE.InstancedBufferAttribute(aTrailData, 4));
    geo.setAttribute('aTrailSeed', new THREE.InstancedBufferAttribute(aTrailSeed, 3));
    return geo;
}
export class ParticleSystem {
    group = new THREE.Group();
    glowTex;
    smokeTex;
    // Volumetric GLSL Hero Falling Spark (continuous from P=0.14 through P=0.67)
    heroSparkMesh;
    heroSparkMat;
    heroHaloSprite;
    // GPU-animated curved incandescent falling ember stream (replaces uniform round polka-dots)
    trailGeo;
    trailMat;
    trailPoints;
    // GPU-accelerated Photorealistic Stone Collision Spark Streaks + Central Ignition Core (Scene 01)
    collisionStreaksGeo;
    collisionStreaksMat;
    collisionStreaksMesh;
    collisionFlashGeo;
    collisionFlashMat;
    collisionFlashMesh;
    // Depth-Aware Optical Bokeh Cave Dust Motes (Scenes 01 & 02)
    dustCount;
    dustGeo;
    dustPos;
    dustBase;
    dustMat;
    dustPoints;
    // Campfire smoke wisps (Scene 03)
    smokeCount;
    smokeGeo;
    smokePos;
    smokeSeed;
    smokeMat;
    smokePoints;
    // Three distinct GPU-animated elongated ember depth layers (Scene 03)
    bgEmbers;
    midEmbers;
    fgEmbers;
    constructor(isMobile) {
        this.glowTex = createSoftGlowTexture();
        this.smokeTex = createSmokeTexture();
        this.dustCount = isMobile ? 54 : 115;
        this.smokeCount = isMobile ? 10 : 20;
        const pr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
        // 1. Volumetric GLSL Hero Falling Spark + soft bloom (preserved for Scene 01 -> 02 -> 03 transition)
        const sparkGeo = new THREE.PlaneGeometry(1, 1);
        this.heroSparkMat = createVolumetricSparkMaterial();
        this.heroSparkMesh = new THREE.Mesh(sparkGeo, this.heroSparkMat);
        this.heroSparkMesh.renderOrder = 20;
        const haloMat = new THREE.SpriteMaterial({
            map: this.glowTex,
            color: 0xff9a2e,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
            opacity: 0,
        });
        this.heroHaloSprite = new THREE.Sprite(haloMat);
        this.heroHaloSprite.renderOrder = 19;
        this.group.add(this.heroHaloSprite, this.heroSparkMesh);
        // 2. GPU-accelerated fine velocity-stretched falling spark filaments & swirling micro-embers
        this.trailGeo = buildFallingTrailInstancedGeo(isMobile);
        this.trailMat = createFallingTrailMaterial();
        this.trailPoints = new THREE.Mesh(this.trailGeo, this.trailMat);
        this.trailPoints.frustumCulled = false;
        this.trailPoints.renderOrder = 18;
        this.group.add(this.trailPoints);
        // 3a. GPU-Accelerated Stone Collision Velocity-Aligned Spark Streaks & Glowing Fragments
        this.collisionStreaksGeo = buildCollisionSparkInstancedGeo(isMobile);
        this.collisionStreaksMat = createCollisionStreakMaterial();
        this.collisionStreaksMesh = new THREE.Mesh(this.collisionStreaksGeo, this.collisionStreaksMat);
        this.collisionStreaksMesh.frustumCulled = false;
        this.collisionStreaksMesh.renderOrder = 22;
        this.group.add(this.collisionStreaksMesh);
        // 3b. Compact White-Hot Central Flint Ignition Core
        this.collisionFlashGeo = new THREE.PlaneGeometry(1, 1);
        this.collisionFlashMat = createCollisionFlashMaterial();
        this.collisionFlashMesh = new THREE.Mesh(this.collisionFlashGeo, this.collisionFlashMat);
        this.collisionFlashMesh.frustumCulled = false;
        this.collisionFlashMesh.renderOrder = 23;
        this.group.add(this.collisionFlashMesh);
        // 4. Depth-Aware Optical Bokeh Atmospheric Cave Dust Motes (Scenes 01 & 02)
        this.dustPos = new Float32Array(this.dustCount * 3);
        this.dustBase = new Float32Array(this.dustCount * 3);
        const dustSizes = new Float32Array(this.dustCount);
        const dustSeeds = new Float32Array(this.dustCount);
        for (let i = 0; i < this.dustCount; i++) {
            const bx = ((Math.sin(i * 12.9898 + 1.3) * 43758.5453) % 1 + 1) % 1;
            const by = ((Math.sin(i * 78.233 + 4.7) * 19341.123) % 1 + 1) % 1;
            const bz = ((Math.sin(i * 39.425 + 9.1) * 28471.713) % 1 + 1) % 1;
            const bs = ((Math.sin(i * 63.17 + 2.9) * 15731.41) % 1 + 1) % 1;
            // Distribute across 3 optical depth zones:
            // 40% foreground bokeh (closer than hands: z 4.8..7.0),
            // 35% focal-plane crisp specks (z 2.4..4.6),
            // 25% deeper cave ambient dust (z -2.2..1.8)
            let zPos;
            if (i % 5 < 2) {
                zPos = 4.9 + bz * 2.15;
            }
            else if (i % 5 < 4) {
                zPos = 2.4 + bz * 2.2;
            }
            else {
                zPos = -2.0 + bz * 3.8;
            }
            // Concentrate ~65% inside Scene 01 cave volume (Y: 16..27) and ~35% along cliff descent (Y: 3..16)
            const inScene1 = i < this.dustCount * 0.68;
            const yPos = inScene1 ? 16.5 + by * 10.5 : 2.5 + by * 14.5;
            const xSpread = zPos > 4.8 ? 9.5 : 14.0;
            this.dustBase[i * 3] = (bx - 0.5) * xSpread;
            this.dustBase[i * 3 + 1] = yPos;
            this.dustBase[i * 3 + 2] = zPos;
            dustSizes[i] = 0.032 + bs * 0.048;
            dustSeeds[i] = bs;
        }
        this.dustGeo = new THREE.BufferGeometry();
        this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
        this.dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSizes, 1));
        this.dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeeds, 1));
        this.dustMat = createBokehDustMaterial(pr);
        this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
        this.dustPoints.frustumCulled = false;
        this.dustPoints.renderOrder = 24;
        this.group.add(this.dustPoints);
        // 5. Campfire rising starter/ambient smoke (Scene 03)
        this.smokePos = new Float32Array(this.smokeCount * 3);
        this.smokeSeed = new Float32Array(this.smokeCount * 2);
        for (let i = 0; i < this.smokeCount; i++) {
            this.smokeSeed[i * 2] = i / this.smokeCount;
            this.smokeSeed[i * 2 + 1] = (((i * 29) % 100) / 100 - 0.5) * 0.9;
        }
        this.smokeGeo = new THREE.BufferGeometry();
        this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3));
        this.smokeMat = new THREE.PointsMaterial({
            map: this.smokeTex,
            color: 0xa65a36,
            size: 1.45,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            opacity: 0,
        });
        this.smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
        this.smokePoints.frustumCulled = false;
        this.smokePoints.renderOrder = 8.2;
        this.group.add(this.smokePoints);
        // 6. Three-depth GPU elongated fire embers (Scene 03)
        this.bgEmbers = buildEmberGroupPoints(isMobile ? 22 : 46, 0, pr);
        this.midEmbers = buildEmberGroupPoints(isMobile ? 36 : 78, 1, pr);
        this.fgEmbers = buildEmberGroupPoints(isMobile ? 14 : 30, 2, pr);
        this.group.add(this.bgEmbers.points, this.midEmbers.points, this.fgEmbers.points);
    }
    setPixelRatio(pr) {
        this.bgEmbers.mat.uniforms.uPixelRatio.value = pr;
        this.midEmbers.mat.uniforms.uPixelRatio.value = pr;
        this.fgEmbers.mat.uniforms.uPixelRatio.value = pr;
        this.dustMat.uniforms.uPixelRatio.value = pr;
    }
    setAspect(aspect) {
        this.collisionStreaksMat.uniforms.uAspect.value = aspect;
        this.trailMat.uniforms.uAspect.value = aspect;
    }
    update(progress, time, camera, strikeOriginWorld, heroSparkWorld, heroSparkOpacity, heroSparkScale, heroSparkStreak, fireCenterWorld, fireIntensity, strikeFlashIntensity, dofStrength, portalSurge = 0, shadowsEmberYOffset = 0, shadowsEmberZOffset = 0, emberFade = 1, loop = null, fireProgress = progress) {
        // 1. Single Unified Living Molten Hero Spark (organic flame-ember, zero flat horizontal flare!)
        this.heroSparkMesh.visible = heroSparkOpacity > 0.008;
        this.heroHaloSprite.visible = heroSparkOpacity > 0.008;
        const heroScaleY = heroSparkScale * 1.38;
        const heroScaleX = heroScaleY * 0.78;
        // The sprite's hot core is at UV (0.5, 0.24), below its center.
        if (this.heroSparkMesh.visible) {
            this.heroSparkMesh.position.set(0, 0.26 * heroScaleY, 0)
                .applyQuaternion(camera.quaternion).add(heroSparkWorld);
            this.heroSparkMesh.quaternion.copy(camera.quaternion);
            this.heroSparkMesh.scale.set(heroScaleX, heroScaleY, 1);
            this.heroSparkMat.uniforms.uTime.value = time;
            this.heroSparkMat.uniforms.uOpacity.value = heroSparkOpacity;
            this.heroSparkMat.uniforms.uStreak.value = heroSparkStreak;
            this.heroSparkMat.uniforms.uIntensity.value =
                1.04 + 0.28 * THREE.MathUtils.smoothstep(progress, 0.18, 0.34);
            // Subtle warm ambient halo centered directly on the live ember nucleus
            this.heroHaloSprite.position.set(heroSparkWorld.x, heroSparkWorld.y, heroSparkWorld.z - 0.02);
            this.heroHaloSprite.scale.setScalar(heroSparkScale * 0.92);
            this.heroHaloSprite.material.opacity = heroSparkOpacity * 0.085;
        }
        // 2. GPU-Animated Incandescent Falling Ember Filaments & Swirling Micro-Sparks
        // Begins gently as the spark separates from the parting flint stones and blossoms fully during descent
        const trailUnfurl = THREE.MathUtils.smoothstep(progress, 0.22, 0.34);
        const trailVis = trailUnfurl * heroSparkOpacity * (1 - 0.55 * THREE.MathUtils.smoothstep(progress, 0.51, CONTACT));
        this.trailPoints.visible = trailVis > 0.01;
        if (this.trailPoints.visible) {
            const wakeLength = (0.35 + heroSparkStreak * 1.15) * (0.25 + trailUnfurl * 0.75);
            this.trailMat.uniforms.uSparkPos.value.copy(heroSparkWorld);
            this.trailMat.uniforms.uTime.value = time;
            this.trailMat.uniforms.uOpacity.value = trailVis * 0.95;
            this.trailMat.uniforms.uWakeLength.value = wakeLength;
        }
        const wideShot = progress >= 0.48;
        const elapsed = progress - (wideShot ? CONTACT : 0.16);
        const burstTime = loop ? loop.burstTime : elapsed * (wideShot ? 15 : 8);
        const burstOpacity = (loop?.strength ?? 1) * THREE.MathUtils.smoothstep(burstTime, 0, 0.035) *
            (1 - THREE.MathUtils.smoothstep(burstTime, 0.26, 0.84));
        const liveContact = 0.24 * (1 - THREE.MathUtils.smoothstep(burstTime, 0, 0.14));
        this.collisionStreaksMesh.visible = burstOpacity > 0.006;
        if (this.collisionStreaksMesh.visible) {
            this.collisionStreaksMat.uniforms.uOrigin.value.copy(strikeOriginWorld);
            this.collisionStreaksMat.uniforms.uBurstTime.value = burstTime;
            this.collisionStreaksMat.uniforms.uTime.value = time;
            this.collisionStreaksMat.uniforms.uLiveIntensity.value = liveContact * 1.15;
            this.collisionStreaksMat.uniforms.uOpacity.value = burstOpacity * 1.12;
        }
        // 3b. Dynamic Crackling Flint-Seam Kindling Shimmer (subtle & electric — NO static orb, NO flat flare!)
        const visualFlash = strikeFlashIntensity;
        this.collisionFlashMesh.visible = visualFlash > 0.006;
        if (this.collisionFlashMesh.visible) {
            const flashSize = 0.46 + visualFlash * 0.22;
            this.collisionFlashMesh.position.copy(strikeOriginWorld);
            this.collisionFlashMesh.quaternion.copy(camera.quaternion);
            this.collisionFlashMesh.scale.set(flashSize * 0.84, flashSize * 1.18, 1);
            this.collisionFlashMat.uniforms.uTime.value = time;
            this.collisionFlashMat.uniforms.uIntensity.value = visualFlash * 0.68;
        }
        // 4. Depth-Aware Optical Bokeh Atmospheric Dust Motes (Scenes 01 & 02)
        const dustVis = 1.0 - THREE.MathUtils.smoothstep(progress, 0.55, 0.72);
        this.dustPoints.visible = dustVis > 0.02;
        if (this.dustPoints.visible) {
            const camShiftX = camera.position.x * 0.65;
            for (let i = 0; i < this.dustCount; i++) {
                const idx = i * 3;
                const speed = 0.28 + (i % 5) * 0.06;
                this.dustPos[idx] = this.dustBase[idx] + Math.sin(time * speed + i * 1.13) * 0.28 - camShiftX;
                this.dustPos[idx + 1] =
                    this.dustBase[idx + 1] + Math.cos(time * speed * 0.85 + i * 0.71) * 0.22 + Math.sin(time * 0.18 + i) * 0.14;
                this.dustPos[idx + 2] = this.dustBase[idx + 2] + Math.sin(time * 0.25 + i * 2.1) * 0.12;
            }
            this.dustGeo.attributes.position.needsUpdate = true;
            this.dustMat.uniforms.uOpacity.value = 0.36 * dustVis;
            this.dustMat.uniforms.uTime.value = time;
            this.dustMat.uniforms.uDofStrength.value = dofStrength;
            this.dustMat.uniforms.uSparkIntensity.value = strikeFlashIntensity;
            this.dustMat.uniforms.uSparkWorldPos.value.copy(strikeOriginWorld);
        }
        // 5. Campfire starter & gentle upper smoke wisps (Scene 03 & Shadows)
        const kindlingSmoke = (THREE.MathUtils.smoothstep(fireProgress, LANDING, LANDING + 0.036) * 0.14 + fireIntensity * 0.16) * emberFade;
        this.smokeMat.opacity = kindlingSmoke * (1.0 - portalSurge * 0.6);
        this.smokePoints.visible = this.smokeMat.opacity > 0.02;
        if (this.smokePoints.visible) {
            for (let i = 0; i < this.smokeCount; i++) {
                const phase = this.smokeSeed[i * 2];
                const drift = this.smokeSeed[i * 2 + 1];
                const life = (phase + time * 0.13) % 1;
                this.smokePos[i * 3] =
                    fireCenterWorld.x + drift * (0.14 + life * 1.1) + Math.sin(time * 1.1 + i) * 0.16;
                this.smokePos[i * 3 + 1] = fireCenterWorld.y + 0.15 + life * 2.9;
                this.smokePos[i * 3 + 2] = fireCenterWorld.z - 0.05;
            }
            this.smokeGeo.attributes.position.needsUpdate = true;
        }
        // 6. Three-depth GPU elongated ember particle layers (Scene 03 -> Fire Zoom Surge -> Shadows bottom campfire)
        const emberVis = THREE.MathUtils.smoothstep(fireProgress, LANDING, 0.84) * emberFade;
        const boostedFire = Math.min(1.85, fireIntensity + portalSurge * 0.95);
        for (const grp of [this.bgEmbers, this.midEmbers, this.fgEmbers]) {
            grp.points.visible = emberVis > 0.01;
            if (grp.points.visible) {
                grp.points.position.set(0, shadowsEmberYOffset, shadowsEmberZOffset);
                grp.mat.uniforms.uTime.value = time * (1.0 + portalSurge * 0.35);
                grp.mat.uniforms.uFireIntensity.value = boostedFire;
                grp.mat.uniforms.uOpacity.value = Math.min(1.0, emberVis + portalSurge * 0.4);
            }
        }
    }
    dispose() {
        this.glowTex.dispose();
        this.smokeTex.dispose();
        this.heroSparkMesh.geometry.dispose();
        this.heroSparkMat.dispose();
        this.heroHaloSprite.material.dispose();
        this.trailGeo.dispose();
        this.trailMat.dispose();
        this.collisionStreaksGeo.dispose();
        this.collisionStreaksMat.dispose();
        this.collisionFlashGeo.dispose();
        this.collisionFlashMat.dispose();
        this.dustGeo.dispose();
        this.dustMat.dispose();
        this.smokeGeo.dispose();
        this.smokeMat.dispose();
        this.bgEmbers.geo.dispose();
        this.bgEmbers.mat.dispose();
        this.midEmbers.geo.dispose();
        this.midEmbers.mat.dispose();
        this.fgEmbers.geo.dispose();
        this.fgEmbers.mat.dispose();
    }
}
