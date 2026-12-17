
const root = document.getElementById('flf-loader') ;
const box = document.querySelector ('#flf-loader .flf-case') ;
const status = document.getElementById('flf-stage') ;
const glow = document.querySelector ('#flf-loader .flf-bloom') ;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = innerWidth <= 820 || matchMedia('(pointer: coarse)').matches;
const started = performance.getEntriesByName('flf-start')[0]?.startTime ?? performance.now();
const key = 'flf:match:v1';
const clamp = (n ) => Math.min(1, Math.max(0, n));
const ease = (x ) => x < .5 ? 8*x*x*x*x : 1-8*(1-x)**4;
const assets = {fonts: 139388,logo: 42762,poster: matchMedia('(orientation: portrait)').matches ? 80842 : 349542,...(reduced?{}:{modules:1124040,'twilight_vista.webp':mobile?25992:224942,'distant_mountains.webp':mobile?25110:107424,'landscape_valley.webp':mobile?44300:169058,'cliff_wall_albedo.webp':mobile?272252:877902,'cave_micro_detail.webp':mobile?98944:506868,'s1_handL.webp':89340,'s1_handR.webp':83348})};
class Preloader {
total = 0;
loaded = 0;
shown = 0;
last = performance.now();
held = 0;
ignited = 0;
finished = false;
ready = false;
forced = false;
returning = false;
quick = false;
phase = 0;
timer = 0;
frame = 0;
ticker ;
effects ;
locked = [];
start() {
try { this.returning = sessionStorage.getItem(key) === '1'; } catch {}
this.total = Object.values(assets).reduce ((sum, n) => sum + (n || 0), 0);
if ('IntersectionObserver' in window) {
const stills = new IntersectionObserver(entries => {
for (const {target,isIntersecting} of entries) if (isIntersecting) {
target.classList.remove('flf-deferred');
stills.unobserve(target);
}
}, {rootMargin:'100px'});
document.querySelectorAll('.typography-layer > div:not(#quote-opening,.scroll-prompt)').forEach(el => {
el.classList.add('flf-deferred');
if (reduced) stills.observe(el);
});
if (!reduced) {
const fallback = new MutationObserver(() => {
if (!document.body.classList.contains('static-film')) return;
document.querySelectorAll('.flf-deferred').forEach(el => stills.observe(el));
fallback.disconnect();
});
fallback.observe(document.body, {attributes:true,attributeFilter:['class']});
}
}
document.body.classList.toggle('static-film', reduced);
this.locked = Array.from(document.querySelectorAll ('body > :is(header,main,nav,a,dialog,div):not([inert],#flf-loader)'));
this.locked.forEach(el => { el.inert = true; el.dataset.flfLock = ''; });
this.timer = window.setTimeout(() => this.complete(true), Math.max(0,12000 - (performance.now()-started)));
this.frame = requestAnimationFrame(this.tick);
}
report = (url ) => {
const name = url.split('/').pop() ;
this.loaded += assets[name] || 0;
delete assets[name];
if (this.returning && this.loaded >= .9*this.total && performance.now()-started < 1350) {
this.quick = true;
}
};
upgrade(ticker ) {
if (this.finished) return;
this.ticker = ticker;
cancelAnimationFrame(this.frame);
ticker.add(this.tick);
const visualModule = './match-effects.js';
import(visualModule).then(({upgrade}) => {
if (!this.finished && !this.ignited) this.effects = upgrade(box);
}).catch(() => { /* The CSS flame remains usable without WebGL. */ });
}
complete(forced = false) {
if (this.finished || this.ready) return;
this.ready = true;
this.forced = forced;
if (forced) this.quick = false;
if (forced) this.shown = 1;
}
tick = () => {
if (this.finished) return;
if (!this.ticker) this.frame = requestAnimationFrame(this.tick);
const now = performance.now();
const dt = Math.min(.05, (now - this.last)/1000);
this.last = now;
const actual = this.ready ? 1 : Math.min(.97, this.loaded/this.total);
const prev = this.shown;
const steps = this.quick && this.ready ? 6 : reduced ? 4 : 1;
for (let i=0;i<steps;i++) this.shown += (actual-this.shown)*.08;
if (this.ready && this.shown > .994) this.shown = 1;
const p = this.shown;
root.style.setProperty('--p', String(p));
root.style.setProperty('--heat', String(.48*p));
if (!this.held && p===1) this.held = now;
const pause = reduced ? 0 : this.quick ? 70 : 250;
if (this.held && !this.ignited && now-this.held>=pause) {
this.ignited = now;
if (!reduced) { box.classList.add('flf-lit'); this.effects?.burst(); }
}
const phase = this.ignited ? 3 : p<.3 ? 0 : p<.6 ? 1 : 2;
if (phase!==this.phase) {
this.phase = phase;
status.textContent = ['Gathering the kindling','Finding the spark','Almost there',"The fire's going"][phase];
}
this.effects?.tick(p,p-prev,dt,this.ignited ? (now-this.ignited)/1000 : -1);
if (!this.ignited) return;
const t = clamp((now-this.ignited)/(reduced ? 175 : this.quick ? 710 : 1760));
if (!reduced) {
const light = ease(clamp((t-.22)/.61));
const flame = box.querySelector ('.flf-flame') ;
flame.style.transform = 'translate(-50%,-100%) scale('+(.1+.85*(1-(1-clamp(t/.2))**3)+light*2.25)+')';
flame.style.opacity = String(1-ease(clamp((t-.48)/.21)));
glow.style.opacity = String(clamp(t*7)*(.22+.78*light));
glow.style.transform = 'translate(-50%,-50%) scale('+(.52+.68*t+light*5.3)+')';
}
root.style.opacity = String(1-ease(reduced ? t : clamp((t-.58)/.42)));
if (t>=1) this.finish();
};
finish() {
this.finished = true;
clearTimeout(this.timer);
cancelAnimationFrame(this.frame);
this.ticker?.remove(this.tick);
this.locked.forEach(el => { el.inert = false; delete el.dataset.flfLock; });
if (!this.forced && !reduced && !document.body.classList.contains('static-film')) {
try { sessionStorage.setItem(key,'1'); } catch {}
}
root.remove();
document.documentElement.classList.remove('flf-wait');
window.dispatchEvent(new Event('flf:revealed'));
this.effects?.dispose();
}
}
const preloader = new Preloader();
if (root && document.documentElement.classList.contains('flf-wait')) preloader.start();
const track = (name , work ) => work.finally(() => preloader.report(name));
const poster = document.querySelector ('#cinematic-poster img') ;
const logo = document.querySelector ('.brand-logo-img') ;
const fonts = Promise.allSettled([
document.fonts.load('500 1em "Cormorant Garamond"'),
document.fonts.load('italic 500 1em "Cormorant Garamond"'),
document.fonts.load('400 1em Manrope'),
document.fonts.load('800 1em Montserrat')
]).then(() => document.fonts.ready);
const mainModule = './main.js';
const film = reduced || !root ? Promise.resolve() : track('modules',import(mainModule))
.then(({init}) => init(preloader,mobile))
.catch(error => {
console.warn('Using the illustrated chapter view.',error);
document.body.classList.add('static-film');
document.querySelectorAll('.typography-layer [aria-hidden]').forEach(el=>el.removeAttribute('aria-hidden'));
});
Promise.allSettled([film,track('poster',poster.decode()),track('logo',logo.decode()),track('fonts',fonts)])
.then(() => preloader.complete());
