(() => {
'use strict';
const team=window.FIRELIGHT_TEAM, N=team.length, $=id=>document.getElementById(id), section=$('experience'), sticky=$('sticky'), scene=$('scene'), dialog=$('profile');
const mod=(n,m)=>((n%m)+m)%m, wrap=d=>mod(d+N/2,N)-N/2, pad=n=>String(n).padStart(2,'0');
let current=-1, pos=0, target=0, raf=0, reduced=matchMedia('(prefers-reduced-motion: reduce)').matches, lastFocus=null, pointer=null;
const avatars=[], pits=[], navs=[];
team.forEach((member,i)=>{
 const img=new Image();img.fetchPriority='low';img.loading='lazy';img.src=member.avatar;img.alt='';img.className='avatar';img.decoding='async';img.draggable=false;$('team-layer').append(img);avatars.push(img);
 const pit=new Image();pit.src=`/assets/team/foreground/pit-${pad(i+1)}.webp`;pit.alt='';pit.decoding='async';$('pit-layer').append(pit);pits.push(pit);
 const button=document.createElement('button');button.className='nav-person';button.type='button';button.setAttribute('aria-label',`View ${member.name}`);button.title=member.name;const thumb=new Image();thumb.src=member.portrait;thumb.alt='';button.append(thumb);button.addEventListener('click',()=>go(i));$('people-nav').append(button);navs.push(button);
 const card=document.createElement('button');card.className='card-person';card.type='button';const photo=document.createElement('div');photo.className='photo-wrap';const p=new Image();p.loading='lazy';p.decoding='async';p.src=member.portrait;p.alt=member.name;p.loading='lazy';photo.append(p);const number=document.createElement('span');number.textContent=pad(i+1);photo.append(number);card.append(photo);const name=document.createElement('div');name.className='card-title';name.textContent=member.name;const arrow=document.createElement('span');arrow.textContent='↗';name.append(arrow);card.append(name);const role=document.createElement('div');role.className='card-role';role.textContent=member.role;card.append(role);card.addEventListener('click',()=>openProfile(i));$('grid').append(card);
});
for(let i=0;i<18;i++){const ember=document.createElement('i');ember.className='ember';ember.style.setProperty('--x',String((i*37%150)-75));ember.style.setProperty('--drift',String((i*29%120)-60));ember.style.setProperty('--time',`${3+i%5*.6}s`);ember.style.setProperty('--delay',`${-i*.31}s`);$('embers').append(ember);}
function isPortraitScene(w=scene.clientWidth,h=scene.clientHeight){return w<=760||(w<=900&&h>w);}
function memberUpdate(i){if(i===current)return;current=i;const m=team[i];$('counter').innerHTML=`<i></i> ${pad(i+1)} / ${pad(N)}`;$('member-name').textContent=m.name;$('member-role').textContent=m.role;$('member-line').textContent=m.line;$('first-name').textContent=m.name.split(' ')[0];navs.forEach((b,j)=>{b.classList.toggle('active',i===j);if(i===j)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');});const navBar=$('people-nav'),activeNav=navs[i];if(navBar&&activeNav&&navBar.scrollWidth>navBar.clientWidth){navBar.scrollTo({left:activeNav.offsetLeft-(navBar.clientWidth-activeNav.offsetWidth)/2,behavior:reduced?'auto':'smooth'});}}
function paint(){const w=scene.clientWidth,h=scene.clientHeight,portrait=isPortraitScene(w,h);const center=w*(portrait?.5:.58),step=portrait?w*.68:Math.min(w*.35,Math.max(w*.24,h*.64)),arcDrop=h*.012,pitShift=Math.max(8,Math.round(w*.0085));const idx=mod(Math.round(pos),N);memberUpdate(idx);avatars.forEach((el,i)=>{const d=wrap(i-pos);const a=Math.abs(d);const opacity=Math.max(0,1-a*.72);el.style.transform=`translateX(calc(-50% + ${center-w/2+d*step}px)) translateY(${a*arcDrop}px) scale(${Math.max(.72,1-a*.12)})`;el.style.opacity=opacity;el.style.zIndex=String(Math.max(1,10-Math.round(a*3)));el.style.visibility=opacity<=0?'hidden':'visible';});
 // Panorama uses its actual repeated pixel period at displayed height. One whole turn = one whole strip.
 const period=h*4;$('panorama').style.backgroundPosition=`${-pos/N*period+center-period*.13}px center`;
 const frame=Math.floor(pos), frac=pos-frame;pits.forEach((el,i)=>{let alpha=i===mod(frame,N)?1-frac:i===mod(frame+1,N)?frac:0;el.style.opacity=alpha;el.style.transform=`translateX(${alpha===0?0:(i===mod(frame,N)?-frac:1-frac)*pitShift}px)`;});
 const deg=mod(pos/N*360,360);$('angle').textContent=String(Math.round(deg)%360).padStart(3,'0')+'°';$('dial').style.transform=`rotate(${deg}deg)`;$('progress').style.width=`${Math.max(0,Math.min(100,reduced?(idx+1)/N*100:pos/N*100))}%`;
}
let previousFrame = 0;
function animate(now){
  raf=0;
  const dt=previousFrame ? Math.min(50, now-previousFrame) : 16.67;
  const delta=target-pos;
  pos=reduced || Math.abs(delta)<.001 ? target : pos+delta*(1-Math.exp(-.012*dt));
  paint();
  previousFrame=pos===target ? 0 : now;
  if(pos!==target) schedule();
}
function schedule(){if(!raf)raf=requestAnimationFrame(animate);}
function start(){return window.scrollY+section.getBoundingClientRect().top-document.querySelector('.site-header').offsetHeight;}
function range(){return Math.max(1,section.offsetHeight-sticky.offsetHeight);}
function syncScroll(){
  if(reduced)return;
  const next=Math.max(0,Math.min(N,(scrollY-start())/range()*N));
  if(next===target)return;
  target=next;
  if(Math.abs(target-pos)>1.5)pos=target;
  schedule();
}
function go(i,step=0){const next=mod(i,N);if(reduced){target=next;pos=target;paint();}else {let raw=next;const nearEnd=target>N-.45;if(next===0&&((step>0&&current===N-1)||nearEnd))raw=N; if(step>0&&current===0&&nearEnd){pos=0;target=0;window.scrollTo({top:start(),behavior:'instant'});raw=1;}else if(step<0&&current===0&&!nearEnd){pos=N;target=N;window.scrollTo({top:start()+range(),behavior:'instant'});raw=N-1;} const jump=Math.abs(raw-target)>N/2; if(jump){pos=raw;target=raw;paint();}window.scrollTo({top:start()+range()*raw/N,behavior:jump?'instant':'smooth'});}
 $('announce').textContent=`${team[next].name}, ${team[next].role}, ${next+1} of ${N}`;
}
function openProfile(i){const m=team[i];lastFocus=document.activeElement;$('profile-image').src=m.portrait;$('profile-image').alt=m.name;$('profile-number').textContent=`STORYTELLER ${pad(i+1)} / ${pad(N)}`;$('profile-name').textContent=m.name;$('profile-role').textContent=m.role;$('profile-line').textContent=m.line;dialog.showModal();$('close-profile').focus();}
$('profile-btn').addEventListener('click',()=>openProfile(Math.max(0,current)));$('close-profile').addEventListener('click',()=>dialog.close());$('profile-return').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});dialog.addEventListener('close',()=>lastFocus?.focus({preventScroll:true}));
$('prev').addEventListener('click',()=>go(current-1,-1));$('next').addEventListener('click',()=>go(current+1,1));
scene.addEventListener('pointerdown',e=>{if(e.target.closest('button,a'))return;pointer={x:e.clientX,y:e.clientY};});scene.addEventListener('pointerup',e=>{if(!pointer)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;pointer=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.25){const step=dx<0?1:-1;go(current+step,step);}else if(Math.abs(dx)<8&&Math.abs(dy)<8){const rect=scene.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height,portrait=isPortraitScene(rect.width,rect.height);if(x>(portrait?.25:.43)&&x<(portrait?.75:.76)&&y>.12&&y<.8)openProfile(current);}});scene.addEventListener('pointercancel',()=>pointer=null);
sticky.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();const step=e.key==='ArrowRight'?1:-1;go(current+step,step);}});
function motion(){document.querySelector('.team-page').classList.toggle('reduce',reduced);$('motion').setAttribute('aria-pressed',String(reduced));$('motion').querySelector('span').textContent=reduced?'OFF':'ON';if(reduced){target=Math.max(0,current);pos=target;paint();}else{syncScroll();}}
$('motion').addEventListener('click',()=>{const wasInside=section.getBoundingClientRect().top<=document.querySelector('.site-header').offsetHeight+1&&section.getBoundingClientRect().bottom>0;const selected=Math.max(0,current);reduced=!reduced;motion();if(wasInside){window.scrollTo({top:start()+(reduced?0:range()*selected/N),behavior:'instant'});if(!reduced)syncScroll();}});matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',e=>{reduced=e.matches;motion();});window.addEventListener('scroll',syncScroll,{passive:true});window.addEventListener('resize',()=>{syncScroll();paint();});if('IntersectionObserver' in window){const io=new IntersectionObserver(entries=>{entries.forEach(e=>{scene.classList.toggle('is-offscreen',!e.isIntersecting);});},{threshold:0.01});io.observe(section);}motion();paint();
})();
