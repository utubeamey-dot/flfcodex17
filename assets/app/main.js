import { Lenis, gsap, TextureLoader } from './vendor.js';
import { CinematicStage } from './engine/CinematicStage.js';

export async function init(preloader, isMobile) {
    const canvas = document.getElementById('webgl-canvas');
    const poster = document.getElementById('cinematic-poster');
    preloader.upgrade(gsap.ticker);
    if (!window.WebGL2RenderingContext) { document.body.classList.add('static-film'); return; }
    // Each editorial overlay fades in and out on the same clock as the camera.
    const chapterCopy = [
        ['quote-opening', 0, 0, 0.063, 0.085],
        ['quote-finale', 0.236, 0.266, 0.315, 0.345],
        ['quote-shadows', 0.362, 0.388, 0.438, 0.459],
        ['zoetrope-editorial', 0.468, 0.506, 0.550, 0.580],
        ['quote-lantern', 0.602, 0.637, 0.680, 0.708],
        ['quote-cinema', 0.742, 0.778, 0.840, 0.870],
    ].map(([id, start, enter, leave, end]) => ({
        el: document.getElementById(id), start, enter, leave, end,
    }));
    const studioEditorial = document.getElementById('studio-editorial');
    const studioEyebrow = document.getElementById('studio-eyebrow');
    const studioTitleBlock = document.getElementById('studio-title-block');
    const studioTagline = document.getElementById('studio-tagline');
    const filmVignette = document.getElementById('film-vignette');
    const scrollPrompt = document.getElementById('scroll-prompt');
    const progressFill = document.getElementById('film-progress-fill');
    const timelineButtons = Array.from(document.querySelectorAll('.timeline-chapter'));
    const playFilmBtn = document.getElementById('play-film-btn');
    const playFilmLabel = document.getElementById('play-film-label');
    const playIcon = document.getElementById('play-icon');
    const pauseIcon = document.getElementById('pause-icon');
    const studioModal = document.getElementById('studio-modal');

    const stage = new CinematicStage(canvas, isMobile, false);
    let ready = false;
    let revealed = !document.documentElement.classList.contains('flf-wait');
    // This bundle exposes Three's default manager through TextureLoader.
    const LoadingManager = new TextureLoader().manager.constructor;
    const manager = new LoadingManager(undefined, preloader.report);
    const pendingGroups = new Map();
    const groups = new Set();
    const loadGroup = group => {
        if (pendingGroups.has(group)) return;
        pendingGroups.set(group, stage.loadChapter(group).then(() => {
            groups.add(group);
        }).catch(error => {
            // Keep the matching still usable if a chapter cannot decode.
            console.warn('Using a chapter still.', error);
        }));
    };
    const canRender = p => {
        if (p < 0.081) return true;
        const group = p < 0.352 ? 0 : p < 0.714 ? 1 : 2;
        loadGroup(group);
        if (p >= 0.714 && p < 0.727) loadGroup(1);
        return groups.has(group) && (p < 0.714 || p >= 0.727 || groups.has(1));
    };
    const watchChapters = () => {
        if (!('IntersectionObserver' in window)) return;
        const track = document.getElementById('top');
        const observer = new IntersectionObserver(entries => {
            for (const entry of entries) if (entry.isIntersecting) {
                loadGroup(Number(entry.target.dataset.group));
                observer.unobserve(entry.target);
                entry.target.remove();
            }
        }, {rootMargin: Math.round(innerHeight * 1.35) + 'px 0px'});
        [0.081, 0.352, 0.714].forEach((p, i) => {
            const marker = document.createElement('i');
            marker.dataset.group = i;
            marker.style.cssText = 'position:absolute;width:1px;height:1px;top:' + p*100 + '%';
            track.append(marker);
            observer.observe(marker);
        });
    };
    // One clock drives the film and its controls. Lenis retains fractional wheel positions.
    const lenis = new Lenis({
        lerp: 0.14,
        smoothWheel: true,
        syncTouch: false,
        wheelMultiplier: 1,
    });
    if (!revealed) lenis.stop();
    const readProgress = () => Math.max(0, Math.min(1, lenis.progress));
    let smoothProgress = readProgress();
    let prevSmoothProgress = smoothProgress;
    let scrollDirection = 1;
    let lastFrameTime = performance.now();
    let isPlayingFilm = false;
    let playbackProgress = 0;
    let isAtEnd = false;
    const syncPlayLabel = () => {
        if (!playFilmLabel)
            return;
        if (isPlayingFilm) {
            playFilmLabel.textContent = 'Pause';
        }
        else if (isAtEnd) {
            playFilmLabel.innerHTML = 'Replay<span class="play-film-extra"> Film</span>';
        }
        else {
            playFilmLabel.innerHTML = 'Play<span class="play-film-extra"> Film</span>';
        }
    };
    const setPlayFilmState = (playing) => {
        if (playing) playbackProgress = smoothProgress;
        isPlayingFilm = playing;
        if (playFilmBtn)
            playFilmBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
        syncPlayLabel();
        if (playIcon)
            playIcon.toggleAttribute('hidden', playing);
        if (pauseIcon)
            pauseIcon.toggleAttribute('hidden', !playing);
    };
    // Stop auto-play immediately on manual wheel or touch input
    const interrupt = () => { if (isPlayingFilm) setPlayFilmState(false); };
    window.addEventListener('wheel', interrupt, { passive: true });
    window.addEventListener('touchmove', interrupt, { passive: true });
    window.addEventListener('pointerdown', e => {
        if (!playFilmBtn.contains(e.target)) interrupt();
    }, { passive: true });
    window.addEventListener('keydown', e => {
        if (!e.target.closest('button, input, select, textarea') &&
            ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) interrupt();
    });
    playFilmBtn?.addEventListener('click', () => {
        if (isPlayingFilm) {
            setPlayFilmState(false);
            return;
        }
        if (smoothProgress >= 0.96) {
            lenis.scrollTo(0, { immediate: true });
            smoothProgress = 0;
            isAtEnd = false;
        }
        setPlayFilmState(true);
    });
    const openButton = document.getElementById('open-studio-modal');
    openButton.addEventListener('click', event => {
        if (document.body.classList.contains('static-film') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        interrupt();
        lenis.stop();
        studioModal.showModal();
    });
    studioModal.addEventListener('close', () => {
        lenis.start();
        openButton.focus({preventScroll: true});
    });
    studioModal.addEventListener('click', e => {
        if (e.target === studioModal || e.target.closest('#close-studio-modal, #cancel-studio-modal')) studioModal.close();
    });

    // One clock for wheel input, playback and chapter navigation. Only intentional jumps enter history.
    const chapterNames = ['spark', 'fire', 'shadows', 'zoetrope', 'lantern', 'cinema', 'studio'];
    const seek = (button, immediate) => {
        interrupt();
        const p = Number(button.dataset.progress);
        canRender(p);
        lenis.scrollTo(p * lenis.limit, {
            immediate,
            duration: (stage.isSoftwareGl ? 0.24 : 0.38) + 0.58 * Math.sqrt(Math.abs(p - smoothProgress)),
            easing: t => t * t * (3 - 2 * t),
        });
    };
    timelineButtons.forEach((btn, i) => {
        btn.addEventListener('click', () => {
            const hash = '#' + chapterNames[i];
            if (location.hash !== hash) history.pushState(null, '', hash);
            seek(btn, false);
        });
    });
    const seekHash = () => {
        if (document.body.classList.contains('static-film')) return;
        const index = chapterNames.indexOf(location.hash.slice(1));
        if (index >= 0) seek(timelineButtons[index], true);
    };
    window.addEventListener('hashchange', seekHash);

    // Optional VFX Chroma-Key Calibration Drawer ('K' key or ?chroma=1)
    const inspector = document.getElementById('chroma-inspector');
    const inspectorClose = document.getElementById('inspector-close');
    if (new URLSearchParams(window.location.search).get('chroma') === '1') {
        inspector.hidden = false;
    }
    window.addEventListener('keydown', (e) => {
        if (studioModal.open || e.target.closest('input,textarea,select')) return;
        if (e.metaKey || e.ctrlKey || e.altKey)
            return;
        const key = e.key.toLowerCase();
        if (key === 'k') {
            inspector.hidden = !inspector.hidden;
        }
        else if (key === 'd') {
            stage.toggleDepthOfField();
        }
    });
    inspectorClose.addEventListener('click', () => {
        inspector.hidden = true;
    });
    const bindRange = (id, key) => {
        const input = document.getElementById(id);
        if (!input)
            return;
        input.addEventListener('input', () => {
            stage.updateChromaParams({ [key]: parseFloat(input.value) });
        });
    };
    bindRange('ctrl-similarity', 'similarity');
    bindRange('ctrl-smoothness', 'smoothness');
    bindRange('ctrl-spill', 'spillSuppression');
    bindRange('ctrl-edge', 'edgeColorCorrection');
    bindRange('ctrl-alpha', 'alphaScale');
    // Resize handling
    let resizeFrame;
    window.addEventListener('resize', () => {
        if (document.body.classList.contains('static-film') || resizeFrame) return;
        resizeFrame = requestAnimationFrame(() => {
            resizeFrame = 0;
            stage.setSize(innerWidth, innerHeight);
            lenis.resize();
            stage.markDirty();
        });
    });
    const smoothstep01 = (v, edge0, edge1) => {
        const t = Math.max(0, Math.min(1, (v - edge0) / Math.max(0.0001, edge1 - edge0)));
        return t * t * (3 - 2 * t);
    };
    // Typography & UI updater derived strictly from single master progress P (0..1)
    let lastChapter, previousTitleReveal;
    const updateTypographyAndUI = (p) => {
        if (p > 0.02) {
            scrollPrompt.classList.add('is-hidden');
        }
        else {
            scrollPrompt.classList.remove('is-hidden');
        }
        for (const {el, start, enter, leave, end} of chapterCopy) {
            const scrollFade = enter === start ? 1 : smoothstep01(p, start, enter);
            const fadeIn = el.id === 'quote-finale' ? scrollFade * stage.fireTitleReveal : scrollFade;
            const opacity = fadeIn * (1 - smoothstep01(p, leave, end));
            if (!opacity && el.style.opacity === '0') continue;
            el.style.opacity = String(opacity);
            el.setAttribute('aria-hidden', String(opacity < 0.2));
            if (opacity) {
                const shift = (1 - fadeIn) * 22 - smoothstep01(p, enter, end) * 12;
                el.style.transform = 'translate3d(0,' + shift.toFixed(2) + 'px,0)';
            }
        }
        if (studioEditorial && (p >= 0.892 || studioEditorial.style.opacity !== '0.0000')) {
            const sContainer = smoothstep01(p, 0.892, 0.916);
            const eyebrowIn = smoothstep01(p, 0.898, 0.942);
            const titleIn = smoothstep01(p, 0.922, 0.968);
            const tagIn = smoothstep01(p, 0.946, 0.986);
            studioEditorial.style.opacity = sContainer.toFixed(4);
            studioEditorial.setAttribute('aria-hidden', titleIn > 0.2 ? 'false' : 'true');
            if (studioEyebrow) {
                studioEyebrow.style.opacity = eyebrowIn.toFixed(4);
                const eyY = (1 - eyebrowIn) * -16;
                studioEyebrow.style.transform = `translate3d(-50%, ${eyY.toFixed(2)}px, 0)`;
            }
            if (studioTitleBlock) {
                studioTitleBlock.style.opacity = titleIn.toFixed(4);
                const titleY = (1 - titleIn) * 28;
                const titleScale = 0.93 + titleIn * 0.07;
                studioTitleBlock.style.transform = `translate3d(-50%, ${titleY.toFixed(2)}px, 0) scale(${titleScale.toFixed(4)})`;
            }
            if (studioTagline) {
                studioTagline.style.opacity = tagIn.toFixed(4);
                const tagY = (1 - tagIn) * 12;
                studioTagline.style.transform = `translate3d(0, ${tagY.toFixed(2)}px, 0)`;
            }
        }
        // Lift dark film vignette during blinding optical transitions so light sweeps edge-to-edge
        if (filmVignette) {
            const flashIn = smoothstep01(p, 0.692, 0.720);
            const flashOut = 1.0 - smoothstep01(p, 0.720, 0.754);
            const flashBell = Math.min(flashIn, flashOut);
            const portalIn = smoothstep01(p, 0.854, 0.888);
            const portalOut = 1.0 - smoothstep01(p, 0.888, 0.924);
            const portalBell = Math.min(portalIn, portalOut);
            const lift = Math.max(flashBell * 0.96, portalBell * 0.55);
            filmVignette.style.opacity = (1.0 - lift).toFixed(3);
        }
        // Switch bottom-right button cleanly to "Replay Film" on Section 07 finale
        const nowAtEnd = p >= 0.965;
        if (nowAtEnd !== isAtEnd) {
            isAtEnd = nowAtEnd;
            syncPlayLabel();
        }
        // Bottom hairline progress
        progressFill.style.transform = `scaleX(${p.toFixed(4)})`;
        // Active chapter indicator across all 7 live chapters:
        //   0 -> The Spark   (0.000..0.200)
        //   1 -> The Fire    (0.200..0.352)
        //   2 -> Shadows     (0.352..0.468)
        //   3 -> Zoetrope    (0.468..0.585)
        //   4 -> The Lantern (0.585..0.720)
        //   5 -> The Cinema  (0.720..0.888)
        //   6 -> The Studio  (0.888..1.000)
        const activeChapter = p < 0.20
            ? '0'
            : p < 0.352
                ? '1'
                : p < 0.468
                    ? '2'
                    : p < 0.585
                        ? '3'
                        : p < 0.720
                            ? '4'
                            : p < 0.888
                                ? '5'
                                : '6';
        if (activeChapter === lastChapter) return;
        lastChapter = activeChapter;
        if (!ready || !canRender(p)) {
            const frame = Number(activeChapter) + 1;
            poster.querySelector('source').srcset = '/assets/stills/phone-' + frame + '.jpg';
            poster.querySelector('img').src = '/assets/stills/wide-' + frame + '.jpg';
        }
        timelineButtons.forEach((btn) => {
            const active = btn.dataset.chapter === activeChapter;
            btn.classList.toggle('is-active', active);
            if (active) btn.setAttribute('aria-current', 'step');
            else btn.removeAttribute('aria-current');
            if (active) {
                const strip = btn.parentElement;
                if (strip.scrollWidth > strip.clientWidth) {
                    strip.scrollTo({ left: btn.offsetLeft - (strip.clientWidth - btn.offsetWidth) / 2, behavior: 'smooth' });
                }
            }
        });
    };
    // Single synchronized render loop — automatically pauses when tab is backgrounded
    let loopPaused = document.hidden;
    let pending = false;
    let gpuBusy = false;
    const scheduleNext = () => {
        if (!revealed || pending || loopPaused) return;
        pending = true;
        requestAnimationFrame(tick);
    };
    const tick = (now) => {
        pending = false;
        if (loopPaused)
            return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
        lastFrameTime = now;
        lenis.raf(now);
        // Auto-play cinema scroll when "Play Film" is active
        if (isPlayingFilm) {
            playbackProgress = Math.min(1, playbackProgress + dt * 0.020);
            lenis.scrollTo(playbackProgress * lenis.limit, { immediate: true });
            smoothProgress = playbackProgress;
            if (playbackProgress === 1) setPlayFilmState(false);
        }
        else {
            // Lenis eases wheel input. Native touch and keyboard already provide the actual position.
            smoothProgress = readProgress();
        }
        // Slow software renderers can have several frames queued. Keep the input
        // clock responsive and submit only the newest frame once the GPU is free.
        if (!ready || !canRender(smoothProgress)) {
            if (poster.classList.contains('is-ready')) {
                lastChapter = undefined;
                poster.classList.remove('is-ready');
            }
            // Keep native scroll, chapter links, and playback usable during scene preparation.
            if (previousLoadingPosition !== smoothProgress) updateTypographyAndUI(smoothProgress);
            previousLoadingPosition = smoothProgress;
            scheduleNext();
            return;
        }
        if (gpuBusy || studioModal.open) {
            scheduleNext();
            return;
        }
        const deltaP = smoothProgress - prevSmoothProgress;
        if (Math.abs(deltaP) > 0.00002) {
            scrollDirection = deltaP >= 0 ? 1 : -1;
            stage.markDirty();
        }
        prevSmoothProgress = smoothProgress;
        stage.renderStep(smoothProgress, scrollDirection);
        if (!poster.classList.contains('is-ready')) poster.classList.add('is-ready');
        if (stage.isSoftwareGl) {
            gpuBusy = true;
            stage.afterDraw(() => { gpuBusy = false; });
        }
        if (deltaP !== 0 || previousTitleReveal !== stage.fireTitleReveal) {
            updateTypographyAndUI(smoothProgress);
            previousTitleReveal = stage.fireTitleReveal;
        }
        scheduleNext();
    };
    document.addEventListener('visibilitychange', () => {
        loopPaused = document.hidden;
        if (!loopPaused) {
            lastFrameTime = performance.now();
            stage.markDirty();
            scheduleNext();
        }
    });
    canvas.addEventListener('webglcontextlost', () => {
        loopPaused = true;
        interrupt();
        lenis.destroy();
        stage.dispose();
        document.body.classList.add('static-film');
        document.querySelectorAll('.typography-layer [aria-hidden]').forEach(el => el.removeAttribute('aria-hidden'));
    }, {once: true});
    let previousLoadingPosition = -1;
    const startFilm = () => {
        if (document.body.classList.contains('static-film')) return;
        revealed = true;
        lenis.start();
        lenis.resize();
        document.querySelector('.chapter-timeline-bar').inert = false;
        watchChapters();
        if (performance.getEntriesByType('navigation')[0]?.type === 'navigate') seekHash();
        lastFrameTime = performance.now();
        stage.markDirty();
        scheduleNext();
    };
    if (revealed) startFilm();
    else window.addEventListener('flf:revealed', startFilm, {once:true});
    // Loading or decoder errors must never strand visitors on an inert timeline.
    let deadline;
    try {
        const loading = stage.loadAssets(manager).then(() => {
            // Draw exactly one warm frame. Submit the GPU fence before revealing it.
            stage.renderStep(0, 1);
            return new Promise(resolve => stage.afterDraw(resolve));
        });
        await Promise.race([loading, new Promise((_, reject) => {
            deadline = setTimeout(() => reject(new Error('Film loading timed out')), 25000);
        })]);
    } catch (error) {
        loopPaused = true;
        lenis.destroy();
        stage.dispose();
        throw error;
    } finally {
        clearTimeout(deadline);
    }
    if (document.body.classList.contains('static-film')) return;
    ready = true;
    prevSmoothProgress = smoothProgress;
    if (!revealed) {
        updateTypographyAndUI(0);
        poster.classList.add('is-ready');
    }
    scheduleNext();
}
