/* Gallery (/gallery.html): a pose-tracked visitor walks along the papers, grouped by wearable. Vanilla JS + canvas. */
(() => {
'use strict';
/* ================= phones =================
   iOS cannot lock the orientation, so on a phone this page only holds itself in an iframe (?stage) that is always
   landscape: turned 90 degrees by CSS while the phone is upright, straight once it is held sideways. Touch
   coordinates inside a turned iframe are already local, and the walk and the music survive the turn. */
if(document.documentElement.classList.contains('shell')){
  const f = document.createElement('iframe'), tip = document.createElement('div');
  f.className = 'phone'; f.title = 'Gallery'; f.allow = 'autoplay *; encrypted-media *'; f.src = '/gallery.html?stage' + location.hash;
  tip.className = 'turn'; tip.textContent = '↺ turn your phone sideways';
  const fit = () => {
    const w = innerWidth, h = innerHeight, up = h > w;
    f.style.width = Math.max(w,h)+'px'; f.style.height = Math.min(w,h)+'px'; f.style.transform = up ? `translateX(${w}px) rotate(90deg)` : 'none';
    if(!up) tip.classList.add('gone');
  };
  fit(); addEventListener('resize', fit); document.body.append(f, tip); setTimeout(() => tip.classList.add('gone'), 4000);
  return;
}
const PHONE = document.documentElement.classList.contains('is-phone');
if(PHONE){ const b = document.createElement('base'); b.target = '_top'; document.head.appendChild(b); }
/* ================= data: written into the page by gallery.njk from research.json, order from walk.json ================= */
const ART = JSON.parse(document.getElementById('art-data').textContent);
const ZONES = [
  {id:'phone',   sub:'smartphone · camera / PPG', gestures:['scan','bridge']},
  {id:'glasses', sub:'acoustic-sensing glasses · silent speech', gestures:['throat','listen','type']},
  {id:'watch',   sub:'commercial smartwatch · acoustic + PPG', gestures:['squat','wrist']},
];
const SHORT = {'remote-physiology-skin-tones':'Remote Physiology','ppg-as-a-bridge':'PPG as a Bridge','revoice':'ReVoice','sonispeech':'SoniSpeech','sonigan':'SoniGAN','sonicfit':'SonicFit','reliable-ppg-authentication':'Reliable PPG Auth'};
const N = ART.length;
const GESTURE_LABEL = {scan:'scanning',bridge:'bridging devices ·',throat:'hand on throat ·',listen:'listening to',type:'typing text ·',squat:'squatting ·',wrist:'checking the watch ·',idle:'warming up',wave:'waving goodbye'};
// body heading while viewing (0 = profile, PI/2 = facing the viewer); others turn toward the paper
const VIEW_H = {throat:.8, listen:.45, type:.6, squat:.3, wrist:.7};
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
ZONES.forEach(z => { z.items = ART.filter(a=>a.zone===z.id); z.items.forEach((a,j)=>{ a.gesture = z.gestures[j%z.gestures.length]; }); });
ART.forEach(a => {
  a.short = SHORT[a.slug] || a.title;
  const plain = a.authors.replace(/<[^>]+>/g,'');
  const first = plain.split(',')[0].trim();
  const me = (a.authors.match(/<u>(.*?)<\/u>/)||[])[1] || '';
  a.coFirst = me.includes('*');
  a.firstAuthor = first.replace('*','') === 'Jiacheng Liu' || a.coFirst;
  a.authorTag = a.firstAuthor ? (a.coFirst ? 'co-1st author' : '1st author') : '';
  a.vs = a.status ? `${a.venue} · ${a.status}` : a.venue;
});

/* ================= helpers ================= */
const $ = id => document.getElementById(id);
const html = document.documentElement;
const clamp = (v,a,b) => v<a?a:v>b?b:v;
const lerp = (a,b,t) => a+(b-a)*t;
const sstep = (a,b,x) => { const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
const TAU = Math.PI*2;
const mqRM = matchMedia('(prefers-reduced-motion: reduce)');
const mqList = matchMedia('(max-width: 720px)');
const mqDark = matchMedia('(prefers-color-scheme: dark)');
let RM = mqRM.matches, LIST = !PHONE && mqList.matches;

/* ================= theme ================= */
const themeBtn = $('theme');
let COL = {};
function isDark(){ const t = html.dataset.theme; return t ? t==='dark' : mqDark.matches; }
function readColors(){
  const cs = getComputedStyle(html), g = n => cs.getPropertyValue(n).trim();
  COL = {green:g('--green'),cyan:g('--cyan'),amber:g('--amber'),line:g('--line'),dim:g('--dim'),dimmer:g('--dimmer'),text:g('--text'),bg:g('--bg'),pane:g('--pane'),pink:g('--pink'),shadow:g('--shadow')};
  themeBtn.textContent = isDark() ? '☀ light' : '☾ dark';
  needDraw = true;
}
/* music: a Bilibili video in Bilibili's own player, loaded by the first click, or by musicAuto() below, which also starts it. The page cannot
   control it afterwards (no loop); pausing is done in the player. Folding it away, or the header leaving at the grass,
   only hides it, so the song goes on. */
const BILI_URL = 'https://player.bilibili.com/player.html?isOutside=true&bvid=BV1UKpMenENE&p=1&danmaku=0&autoplay=1';
const music = $('music'), musicBtn = $('musicBtn'), player = $('player'), playerScr = $('playerScr');
function musicLoad(){
  if(playerScr.firstChild) return;
  const f = document.createElement('iframe'); f.title = 'Bilibili: Khalil Fong, Twenty Three'; f.allow = 'autoplay *; encrypted-media *; fullscreen *';
  f.src = BILI_URL; playerScr.appendChild(f);
}
function musicOpen(on){
  if(on) musicLoad();
  music.classList.toggle('open', on); musicBtn.setAttribute('aria-expanded', on);
}
musicBtn.addEventListener('click', () => musicOpen(!music.classList.contains('open')));
addEventListener('pointerdown', e => { if(!music.contains(e.target)) musicOpen(false); }, true);
addEventListener('wheel', () => musicOpen(false), {passive:true, capture:true});      // walking folds it away, so it never covers a paper
addEventListener('keydown', e => { if(/^(Arrow|Escape)/.test(e.key)) musicOpen(false); }, true);
addEventListener('blur', () => setTimeout(() => { if(player.contains(document.activeElement)) document.activeElement.blur(); }, 200));   // keep the arrow keys working after a click in the player
/* Coming from another page of this site, the song starts by itself, folded away. Browsers allow sound only after a
   click or key press on the site; one that does not count the click on the menu gets the song at the first click or
   key press here, because loading it earlier would play it muted. A direct visit, reload or "back" stays silent. */
(function musicAuto(){
  const w = PHONE ? parent : window, from = w.document.referrer, nav = w.performance.getEntriesByType('navigation')[0];
  if(!from || new URL(from).origin !== location.origin || (nav && nav.type !== 'navigate')) return;
  const active = () => [w, window].some(x => x.navigator.userActivation && x.navigator.userActivation.hasBeenActive);
  if(active()){ musicLoad(); return; }
  const evs = ['click','keydown','touchend'];
  const go = () => { if(navigator.userActivation && !active()) return; evs.forEach(e => removeEventListener(e, go, true)); musicLoad(); };
  evs.forEach(e => addEventListener(e, go, true));
})();

themeBtn.addEventListener('click', () => { html.dataset.theme = isDark() ? 'light' : 'dark'; try{ localStorage.setItem('theme', html.dataset.theme); }catch(e){} readColors(); });
mqDark.addEventListener('change', readColors);

/* ================= skeleton: 22 SMPL joints ================= */
// 0 pelvis 1 L_hip 2 R_hip 3 spine1 4 L_knee 5 R_knee 6 spine2 7 L_ankle 8 R_ankle 9 spine3 10 L_foot 11 R_foot
// 12 neck 13 L_collar 14 R_collar 15 head 16 L_shoulder 17 R_shoulder 18 L_elbow 19 R_elbow 20 L_wrist 21 R_wrist
const PARENT = [-1,0,0,0,1,2,3,4,5,6,7,8,9,9,9,12,13,14,16,17,18,19];
const L_TH=.44, L_SH=.43, L_UA=.29, L_FA=.27, L_FT=.16;
const bump = (p,c,w) => { let d=p-c; d-=Math.round(d); return Math.exp(-(d/w)*(d/w)); };

function legFK(p, a, standH, standK, out, flat=0){
  const th = lerp(standH, .42*Math.cos(TAU*(p+.04)), a);
  const kn = lerp(standK, .07 + .22*bump(p,.12,.07) + 1.02*bump(p,.72,.12), a);
  const sa = th-kn;
  const kx = L_TH*Math.sin(th), ky = -L_TH*Math.cos(th);
  const ax = kx + L_SH*Math.sin(sa), ay = ky - L_SH*Math.cos(sa);
  const fa = sa*.75*(1-flat) - a*(.55*bump(p,.58,.08)) + a*.25*bump(p,.75,.1);
  out[0]=kx; out[1]=ky; out[2]=ax; out[3]=ay; out[4]=ax+L_FT*Math.cos(fa); out[5]=ay+L_FT*Math.sin(fa);
  return Math.min(ay-.075, out[5]-.015);
}
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]], sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s], dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const len=a=>Math.hypot(a[0],a[1],a[2]), norm=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
const vlerp=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
function ik(S, T, l1, l2, pole){
  let d = sub(T,S), dl = len(d); const dir = mul(d, 1/(dl||1));
  dl = clamp(dl, Math.abs(l1-l2)+1e-3, l1+l2-1e-3);
  const a = (l1*l1 - l2*l2 + dl*dl)/(2*dl), h = Math.sqrt(Math.max(0,l1*l1-a*a));
  let pd = sub(pole, mul(dir, dot(pole,dir))); pd = norm(pd);
  return [add(add(S, mul(dir,a)), mul(pd,h)), add(S, mul(dir,dl))];
}

function computePose(st){
  const {phase:ph, amp:a, g, gesture, heading, target, t} = st;
  const f = [Math.cos(heading),0,Math.sin(heading)];
  const root = add(st.root, mul(f, -.3*sstep(0,1,st.sit||0)));
  const l = [f[2],0,-f[0]];
  const W = (x,y,z) => [root[0]+x*f[0]+z*l[0], root[1]+y, root[2]+x*f[2]+z*l[2]];
  const toLocalDir = (x,y,z) => [x*f[0]+z*l[0], y, x*f[2]+z*l[2]];
  const sq = gesture==='squat' ? .5-.5*Math.cos(t*2.4) : 0;      // squat depth 0..1
  const leanG = ({listen:.2, scan:.05, squat:.5*sq, type:.06, wrist:.05})[gesture] || 0;
  const kL=[0,0,0,0,0,0], kR=[0,0,0,0,0,0];
  const pL = ((ph/TAU)%1+1)%1, pR = (pL+.5)%1;
  const bendStand = gesture==='listen' ? .14 : .05, flat = gesture==='squat' ? g : 0;
  // sitting / lying under the stars: sit, lie, reach are 0..1
  const sit = sstep(0,1,st.sit||0), lie = sstep(0,1,st.lie||0), reach = sstep(0,1,st.reach||0), mid = Math.sin(Math.PI*sit);
  const wig = sit*.05*Math.sin(t*1.6);
  const cL = legFK(pL, a*(1-g), lerp(lerp(.03,.1*(1-flat)+.95*sq,g), 2.2, sit), lerp(bendStand+.02+1.75*sq*g, 1.34, sit)+mid, kL, flat+.4*sit);
  const cR = legFK(pR, a*(1-g), lerp(lerp(.03,-.07*(1-flat)+.95*sq,g), 1.75, sit), lerp(bendStand+1.75*sq*g, .42, sit)+1.3*mid, kR, flat-4*wig);
  const hipDrop = .07;
  const pelvisY = hipDrop - Math.min(cL, cR);
  const sway = .022*a*(1-g)*Math.sin(ph);
  const spread = lerp(.095, .13, g);
  const breathe = .006*Math.sin(t*1.9);
  const J = new Array(22);
  J[0] = W(0, pelvisY, sway);
  J[1] = W(0, pelvisY-hipDrop, spread*.95+sway);
  J[2] = W(0, pelvisY-hipDrop, -spread*.95+sway);
  const hy = pelvisY-hipDrop;
  J[4] = W(kL[0], hy+kL[1], spread+sway*.5);  J[7] = W(kL[2], hy+kL[3], spread+.01);  J[10]= W(kL[4], hy+kL[5], spread+.03);
  J[5] = W(kR[0], hy+kR[1], -spread+sway*.5); J[8] = W(kR[2], hy+kR[3], -spread-.01); J[11]= W(kR[4], hy+kR[5], -spread-.03);
  const tw = -.13*a*(1-g)*Math.cos(ph) + (gesture==='scan' ? .18*g : gesture==='bridge' ? -.18*g : 0);
  const lean = .05*a*(1-g) + leanG*g + .45*mid - .5*sit - .95*lie;
  const ct=Math.cos(tw), stw=Math.sin(tw), cl=Math.cos(lean), sl=Math.sin(lean);
  const T = (x,y,z) => {
    let x1 = x*ct + z*stw, z1 = -x*stw + z*ct;
    let x2 = x1*cl + y*sl, y2 = -x1*sl + y*cl;
    return W(x2, pelvisY + y2, z1 + sway);
  };
  J[3]=T(0,.11,0); J[6]=T(0,.24+breathe*.5,0); J[9]=T(0,.37+breathe,0); J[12]=T(.01,.53+breathe,0);
  let hx=.025, hyH=.66+breathe;
  if(gesture==='listen') hx += .04*g;
  if(gesture==='wrist'||gesture==='type'){ hx += .035*g; hyH -= .015*g; }
  hx += -.05*sit*(1-lie) + .06*lie;
  J[15]=T(hx,hyH,0);
  J[13]=T(0,.48+breathe,.07); J[14]=T(0,.48+breathe,-.07);
  J[16]=T(-.01,.465+breathe,.185); J[17]=T(-.01,.465+breathe,-.185);
  const armFK = (side) => {
    const S = side>0 ? J[16] : J[17];
    const aph = side>0 ? ph+Math.PI : ph;
    const psi = .36*a*(1-g)*Math.cos(aph) + .03;
    const e = .18 + .3*a*(1-g)*Math.max(0,Math.cos(aph)) + (side<0 ? st.holdBend||0 : 0);
    const ex = L_UA*Math.sin(psi), ey = -L_UA*Math.cos(psi);
    const wx = ex + L_FA*Math.sin(psi+e), wy = ey - L_FA*Math.cos(psi+e);
    return add(S, toLocalDir(wx, wy, side*.05));
  };
  const py = pelvisY;
  let tgtL=null, tgtR=null, poleL=toLocalDir(-1,-.4,.5), poleR=toLocalDir(-1,-.4,-.5);
  switch(gesture){
    case 'scan': {                             // phone raised toward the paper, camera facing it
      const S=J[17]; tgtR = add(add(S, mul(norm(sub(target,S)), .44)), [0,.02,0]); poleR = toLocalDir(-.2,-1,-.6);
      tgtL = W(-.02, py+.03, .21); poleL = toLocalDir(-.6,0,1); break; }
    case 'bridge': {                           // phone at the chest, other arm reaching to the paper
      const S=J[16]; tgtL = add(S, mul(norm(sub(target,S)), .55)); poleL = toLocalDir(0,-1,.3);
      tgtR = W(.2, py+.26, -.26); poleR = toLocalDir(-.6,-1,-.6); break; }
    case 'throat':                             // fingers on the larynx, other hand speaking
      tgtR = W(.085, py+.52, -.03); poleR = toLocalDir(.2,-.7,-1);
      tgtL = W(.34, py+.3+.05*Math.sin(t*2.6), .3+.04*Math.sin(t*1.7)); poleL = toLocalDir(-.3,-1,.5); break;
    case 'listen':                             // hand cupped behind the ear, other on the hip
      tgtR = add(J[15], toLocalDir(-.02,.04,-.15)); poleR = toLocalDir(-.3,.1,-1);
      tgtL = W(-.02, py+.03, .21); poleL = toLocalDir(-.6,0,1); break;
    case 'type': {                             // typing on an invisible keyboard
      const o = .035*Math.sin(t*10), o2 = .035*Math.sin(t*10+2.4);
      tgtL = W(.37, py+.2+o, .12); tgtR = W(.37, py+.2+o2, -.12);
      poleL = toLocalDir(-.6,-1,.3); poleR = toLocalDir(-.6,-1,-.3); break; }
    case 'squat': {                            // squat with a front raise
      const an = .12+1.45*sq, d = toLocalDir(.54*Math.sin(an), -.54*Math.cos(an), 0);
      tgtL = add(J[16], d); tgtR = add(J[17], d); poleL = toLocalDir(-.3,-1,.3); poleR = toLocalDir(-.3,-1,-.3); break; }
    case 'wrist': {                            // watch raised to eye level, finger tapping it
      tgtL = W(.27, py+.46, .02); poleL = toLocalDir(0,-.5,1);
      const tap = .05*Math.max(0, Math.sin(t*3.2));
      tgtR = W(.23, py+.5+tap, -.05-tap); poleR = toLocalDir(0,-.5,-1); break; }
    case 'fold': tgtL = W(.18, py+.36, -.14); tgtR = W(.19, py+.38, .13);
      poleL = toLocalDir(0,-1,.7); poleR = toLocalDir(0,-1,-.7); break;
    case 'rest': {                             // hands on the ground behind, then under the head
      const side = z => { const S = z>0 ? J[16] : J[17], k = Math.sign(z);
        return vlerp(vlerp(armFK(k), W(-.42,.03,k*.25), sit), add(J[15], toLocalDir(-.02,-.05,k*.09)), lie); };
      tgtL = side(1); tgtR = vlerp(side(-1), add(J[17], mul(norm(toLocalDir(.55+.05*Math.sin(t*1.1),.85,0)), .54)), reach);
      poleL = vlerp(toLocalDir(-1,-.2,.4), toLocalDir(-.2,.3,1), lie); poleR = vlerp(toLocalDir(-1,-.2,-.4), toLocalDir(-.2,.3,-1), lie); break; }
    case 'wave': { const o = .09*Math.sin(t*7);
      tgtR = W(.05, py+.86, -.33+o); poleR = toLocalDir(0,-1,-1); break; }
    default: break;
  }
  const fkL = armFK(1), fkR = armFK(-1);
  const rL = ik(J[16], tgtL ? vlerp(fkL,tgtL,g) : fkL, L_UA, L_FA, norm(vlerp(toLocalDir(-1,-.4,.5), poleL, g)));
  const rR = ik(J[17], tgtR ? vlerp(fkR,tgtR,g) : fkR, L_UA, L_FA, norm(vlerp(toLocalDir(-1,-.4,-.5), poleR, g)));
  J[18]=rL[0]; J[20]=rL[1]; J[19]=rR[0]; J[21]=rR[1];
  return {J, f, l};
}

/* ================= drawing ================= */
function drawFigure(ctx, P, pose, opt){
  const J = pose.J, pts = J.map(p => P(p[0],p[1],p[2]));
  const k = pts[0][2];
  const alphaMul = opt.alpha ?? 1;
  const zc = J[0][2];
  const bones = [];
  for(let i=1;i<22;i++){ const p=PARENT[i]; bones.push([p,i,(J[p][2]+J[i][2])*.5]); }
  bones.sort((a,b)=>a[2]-b[2]);
  ctx.lineCap='round'; ctx.lineJoin='round';
  const lw = Math.max(1.3, k*.016)*(opt.lw ?? 1);
  for(const [p,i,z] of bones){
    const near = clamp((z - zc)/.16*.5+.5, 0, 1);
    ctx.globalAlpha = alphaMul*(opt.ghost ? 1 : (.45+.55*near));
    ctx.strokeStyle = opt.bone; ctx.lineWidth = lw*(opt.ghost?.6:1);
    ctx.beginPath(); ctx.moveTo(pts[p][0],pts[p][1]); ctx.lineTo(pts[i][0],pts[i][1]); ctx.stroke();
  }
  const hp = pts[15], hr = .1*k;
  ctx.globalAlpha = alphaMul; ctx.strokeStyle = opt.bone; ctx.lineWidth = lw*(opt.ghost?.6:1);
  ctx.beginPath(); ctx.arc(hp[0], hp[1]-hr*.35, hr, 0, TAU); ctx.stroke();
  if(opt.ghost){ ctx.globalAlpha=1; return; }
  const jr = Math.max(1.8, k*.013)*(opt.lw ?? 1);
  for(let i=0;i<22;i++){
    const near = clamp((J[i][2]-zc)/.16*.5+.5,0,1);
    ctx.globalAlpha = alphaMul*(.5+.5*near);
    ctx.fillStyle = opt.bg; ctx.beginPath(); ctx.arc(pts[i][0],pts[i][1],jr+1.2,0,TAU); ctx.fill();
    ctx.fillStyle = opt.joint; ctx.beginPath(); ctx.arc(pts[i][0],pts[i][1],jr,0,TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  return pts;
}
function rrect(c,x,y,w,h,r){ c.beginPath(); if(c.roundRect) c.roundRect(x,y,w,h,r); else c.rect(x,y,w,h); }
const easeBack = x => { const c=1.9; x=clamp(x,0,1); return 1 + (c+1)*Math.pow(x-1,3) + c*Math.pow(x-1,2); };

/* wearables, attached to joints. eq = {phone,glasses,watch} 0..1 ; opt.scan = scan weight; opt.panel = screen rect */
function drawDevices(ctx, P, pose, pts, eq, opt){
  const J = pose.J, f = pose.f, l = pose.l, k = pts[0][2], t = opt.t, lwm = opt.lw ?? 1;
  ctx.lineCap='round'; ctx.lineJoin='round';
  // ---- watch (left wrist) + acoustic chirp rings
  if(eq.watch > .01){
    const e = eq.watch, s = .3 + .7*easeBack(e), w = pts[20], ws = Math.max(3, k*.022)*s;
    ctx.globalAlpha = e; ctx.fillStyle = COL.amber; ctx.fillRect(w[0]-ws, w[1]-ws, ws*2, ws*2);
    if(opt.rings){
      ctx.strokeStyle = COL.amber; ctx.lineWidth = 1;
      for(let r=0;r<3;r++){ const q = ((t*0.9 + r/3)%1);
        ctx.globalAlpha = e*(1-q)*.45; ctx.beginPath(); ctx.arc(w[0], w[1], ws*1.6 + q*k*.17, 0, TAU); ctx.stroke(); }
    }
  }
  // ---- glasses (head) + temple sensor modules + ultrasonic arcs near the jaw
  if(eq.glasses > .01){
    const e = eq.glasses, drop = (1-easeBack(e))*.22;
    const Hc = add(J[15], [0, .035 + drop, 0]);
    const at = (fw, side, up) => P(...add(add(Hc, mul(f, fw)), add(mul(l, side), [0, up, 0])));
    const front = f[2] > -.15;                     // lenses on the visible side of the head?
    const lens = [at(.092, .056, .008), at(.092, -.056, .008)];
    const tmp = [at(-.02, .1, .02), at(-.02, -.1, .02)];
    const hinge = [at(.075, .095, .012), at(.075, -.095, .012)];
    ctx.globalAlpha = e*(front ? 1 : .45); ctx.strokeStyle = COL.text; ctx.lineWidth = Math.max(1.4, k*.013)*lwm;
    ctx.beginPath();
    for(let i=0;i<2;i++){ ctx.moveTo(hinge[i][0],hinge[i][1]); ctx.lineTo(tmp[i][0],tmp[i][1]); }
    ctx.moveTo(lens[0][0],lens[0][1]); ctx.lineTo(lens[1][0],lens[1][1]);
    ctx.stroke();
    const lr = Math.max(2.6, .046*k)*(.6+.4*e);
    for(let i=0;i<2;i++){ ctx.fillStyle = COL.bg; ctx.beginPath(); ctx.arc(lens[i][0],lens[i][1],lr,0,TAU); ctx.fill(); ctx.stroke(); }
    // amber acoustic modules on the temples
    ctx.globalAlpha = e; ctx.fillStyle = COL.amber;
    const ms = Math.max(2.8, .032*k)*lwm;
    for(let i=0;i<2;i++){ const m = at(.03, (i?-1:1)*.1, .015); ctx.fillRect(m[0]-ms, m[1]-ms*.6, ms*2, ms*1.2); }
    // faint ultrasonic arcs from near the mouth / jaw, in bursts
    if(opt.rings){
      const jaw = P(...add(add(Hc, mul(f, .07)), [0,-.1,0])), fwd = P(...add(add(Hc, mul(f, .3)), [0,-.1,0]));
      const ang = Math.atan2(fwd[1]-jaw[1], fwd[0]-jaw[0]);
      const cyc = (t % 2.6)/2.6;
      if(cyc < .55){
        ctx.strokeStyle = COL.amber; ctx.lineWidth = 2;
        for(let r=0;r<3;r++){ const q = clamp(cyc/.55*1.4 - r*.2, 0, 1); if(q<=0||q>=1) continue;
          ctx.globalAlpha = e*(1-q)*.6; ctx.beginPath(); ctx.arc(jaw[0], jaw[1], 4 + q*k*.16, ang-.7, ang+.7); ctx.stroke(); }
      }
    }
  }
  // ---- 'bridge': a PPG pulse travels from the phone through the body to the fingertip
  if(opt.pulse > .05){
    const path = [21,19,17,12,16,18,20], q = (t*.55)%1*(path.length-1);
    for(let r=0;r<5;r++){ const u = q - r*.12; if(u<0) break; const i = Math.min(path.length-2, u|0), v = u-i, A = pts[path[i]], B = pts[path[i+1]];
      ctx.globalAlpha = opt.pulse*(1-r*.19); ctx.fillStyle = COL.pink; ctx.beginPath(); ctx.arc(lerp(A[0],B[0],v), lerp(A[1],B[1],v), Math.max(2, k*(.026-r*.003)), 0, TAU); ctx.fill(); }
  }
  // ---- phone (right hand)
  if(eq.phone > .01){
    const e = eq.phone, s = .35 + .65*easeBack(e);
    const w = pts[21], el = pts[19];
    const af = Math.atan2(w[1]-el[1], w[0]-el[0]);
    const cx = w[0] + Math.cos(af)*.045*k*s, cy = w[1] + Math.sin(af)*.045*k*s;
    const sc = opt.scan || 0;
    let rot = af - Math.PI/2; const d = ((0-rot+Math.PI)%TAU+TAU)%TAU - Math.PI; rot += d*sc;
    const pw = .085*k*s, ph = .155*k*s;
    // scan beam onto the paper
    if(sc > .05 && opt.panel){
      const r = opt.panel, x = r[0] + r[2]*.04;
      ctx.globalAlpha = .1*sc*e; ctx.fillStyle = COL.cyan;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, r[1]); ctx.lineTo(x, r[1]+r[3]); ctx.closePath(); ctx.fill();
      const sy = r[1] + (Math.sin(t*1.8)*.5+.5)*r[3];
      ctx.globalAlpha = .7*sc*e; ctx.strokeStyle = COL.cyan; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(r[0], sy); ctx.lineTo(r[0]+r[2], sy); ctx.stroke();
      ctx.globalAlpha = .12*sc*e; ctx.fillStyle = COL.cyan; ctx.fillRect(r[0], sy-14, r[2], 14);
    }
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
    ctx.globalAlpha = e; ctx.fillStyle = COL.bg; ctx.strokeStyle = COL.amber; ctx.lineWidth = Math.max(1.4, k*.008)*lwm;
    rrect(ctx, -pw/2, -ph/2, pw, ph, Math.max(2, pw*.22)); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.cyan; ctx.beginPath(); ctx.arc(0, -ph/2 + ph*.14, Math.max(1.2, pw*.12), 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/* ================= wall layout (desktop) ================= */
const stage=$('stage'), viewport=$('viewport'), wall=$('wall'), track=$('track'), cv=$('fig'), ctx=cv.getContext('2d');
const mini=$('mini'), me=$('me'), flashEl=$('flash');
// the wall has its own position inside the window; only the narrow list scrolls the page
let pos = 0, anim = 0;
const getY = () => LIST ? scrollY : pos;
const setY = y => { if(LIST) scrollTo(0, y); else pos = clamp(y, 0, TOTAL); };
const CAM_D = 7, CAM_Y = 1.5, FIG_Z = 2.0, ART_CY = 1.95, PW = 3.5, PH = PW*9/16;
let VW=0, VH=0, F=0, S0=0, S1=0, HOR=0, DPR=1, OFF=0;
let keys=[], TOTAL=0, DWELL=0, WORLD_END=0, END_X=0, EDGE=0;
const artEls=[], miniBtns=[], zoneMini=[];

ART.forEach((a,i)=>{
  const b = document.createElement('button');
  b.type='button'; b.className='art'; b.dataset.i=i;
  b.setAttribute('aria-label', `Open “${a.title}”, ${a.vs}`);
  b.innerHTML = `<span class="spot"></span><img src="/${a.thumb}" alt="${esc(a.alt||a.title)}" decoding="async" draggable="false"><span class="box"></span><span class="tag">paper · ${a.venue}</span>`;
  wall.appendChild(b); artEls.push(b);
  const lab = document.createElement('div'); lab.className='label';
  lab.innerHTML = `<span class="n">${String(i+1).padStart(2,'0')}</span> / ${String(N).padStart(2,'0')} · ${a.zone}/<b>${esc(a.title)}</b>${esc(a.vs)}${a.authorTag ? `<br><span class="auth">${a.authorTag}</span>` : ''}`;
  wall.appendChild(lab); a.lab = lab;
  const m = document.createElement('button'); m.type='button'; m.tabIndex=-1; m.setAttribute('aria-label','Walk to '+a.title);
  m.addEventListener('click', ()=>goTo(i));
  mini.appendChild(m); miniBtns.push(m);
});
ZONES.forEach(z=>{
  const p = document.createElement('div'); p.className='plaque zone';
  p.innerHTML = `<span class="big"><span class="hash"># </span>${z.id}/</span>${z.sub}<br><span class="a">■</span> equip: ${z.id} · ${z.items.length} papers`;
  wall.appendChild(p); z.el = p;
  const g = document.createElement('div'); g.className='zg'; g.innerHTML = `<span>${z.id}/</span>`; mini.appendChild(g); z.mini = g;
});
const intro = document.createElement('div'); intro.className='plaque';
intro.innerHTML = `<span class="big"><span class="hash"># </span>research/</span>${N} papers <span class="c">·</span> 3 wearables<br>phone/ <span class="c">→</span> glasses/ <span class="c">→</span> watch/<br>subject: 1 visitor, 22 joints<br><span class="c">←</span> swipe to start walking`;
wall.appendChild(intro);
const outro = document.createElement('div'); outro.className='plaque';
outro.innerHTML = `<span class="big"><span class="hash"># </span>EOF</span>${N} / ${N} papers viewed<br>devices returned: phone, glasses, watch<br>session saved → <span class="c">visitor_001.npz</span><br><span class="c">→</span> swipe back to replay`;
wall.appendChild(outro);

function layout(){
  const prevFrac = TOTAL ? clamp(curS()/TOTAL,0,1) : 0;
  VW = stage.clientWidth || innerWidth; VH = stage.clientHeight || innerHeight;
  DPR = Math.min(devicePixelRatio||1, 2);
  cv.width = Math.round(VW*DPR); cv.height = Math.round(VH*DPR);
  F = Math.min(VH*1.27, VW*.8);
  S0 = F/CAM_D; S1 = F/(CAM_D-FIG_Z);
  HOR = VH*.94 - CAM_Y*S1;                       // feet near the bottom edge
  const U = clamp(S0/137, .82, 1.3); wall.style.setProperty('--u', U.toFixed(3));
  const LW = PHONE ? clamp(VW*.27, 160, 230) : 300*U; wall.style.setProperty('--lw', LW+'px');
  // world X positions: [sign] paper paper … [end] gap [sign] …
  let x = 5.2;
  ZONES.forEach(z=>{
    z.signX = x; x += 3.4 + PW/2;
    z.items.forEach((a,j)=>{ if(j) x += PW + 4.7; a.x = x; });
    z.endX = x + PW/2 + 2.1; x = z.endX + 2.4;
  });
  END_X = ZONES[ZONES.length-1].endX + 1.6;
  // the floor stops at EDGE, the wall a little later: from the goodbye wave only a small corner of grass shows
  EDGE = Math.max(END_X + 4.9, END_X + 1.1 + VW*.455/S0);
  WORLD_END = EDGE + VW*.045/S0 + .25;
  keys = [{cam:0, v:-(VW*.24)/S1, gesture:'idle', art:-1}];
  const xArt = Math.min(VW*.58, VW - PW/2*S0 - 18 - LW - 20);   // leave room for the wall label
  ART.forEach((a,i)=>{
    const cam = a.x - (xArt - VW/2)/S0;
    const artLeftPx = xArt - PW/2*S0;
    const visPx = Math.max(VW*.08, artLeftPx - Math.max(60, .12*S1) - .25*S1);
    keys.push({cam, v: cam + (visPx - VW/2)/S1, gesture:a.gesture, art:i});
  });
  keys.push({cam:END_X+1.1, v:END_X+1.1 - (VW*.16)/S1, gesture:'wave', art:-1});
  const STAR_X = EDGE + VW/2/S0 + 2.2;          // far enough out that the building has left the screen
  keys.push({cam:STAR_X, v:STAR_X - (VW*.14)/S1, gesture:'rest', art:-1});
  DWELL = VH*.22;
  let s = 0;
  keys.forEach((k,i)=>{
    k.d0 = s; k.d1 = s + (i===0 ? VH*.06 : DWELL);
    s = k.d1;
    if(i<keys.length-1){ k.walk = Math.max(VH*.5, Math.abs(keys[i+1].cam - k.cam)*S0*1.05); s += k.walk; }
  });
  TOTAL = s;
  OFF = VW/2 - keys[0].cam*S0;
  const wallH = HOR + CAM_Y*S0;
  wall.style.width = (WORLD_END*S0 + OFF + VW*.2) + 'px';
  wall.style.height = wallH + 'px';
  const sy = Y => HOR - (Y-CAM_Y)*S0;
  ART.forEach((a,i)=>{
    const el = artEls[i], w = PW*S0, h = PH*S0;
    el.style.width = w+'px'; el.style.height = ((w-18)*9/16+18)+'px';
    const hh = (w-18)*9/16+18; el.style.left = (OFF + a.x*S0 - w/2)+'px'; el.style.top = (sy(ART_CY) - hh/2)+'px';
    a.lab.style.left = (OFF + a.x*S0 + w/2 + 18)+'px';
    a.lab.style.top = (sy(ART_CY) - hh/2 + 4)+'px';
    a.px = OFF + a.x*S0;
  });
  ZONES.forEach(z=>{ z.el.style.left = (OFF + (z.signX-.2)*S0)+'px'; z.el.style.top = sy(3.1)+'px'; });
  intro.style.left = (OFF + (-.4)*S0)+'px'; intro.style.top = sy(2.9)+'px';
  outro.style.left = (OFF + (END_X+1.3)*S0)+'px'; outro.style.top = sy(2.9)+'px';
  const k0 = keys[0].cam, k1 = keys[N+1].cam, pc = c => (c-k0)/(k1-k0)*100;
  ART.forEach((a,i)=>{ miniBtns[i].style.left = pc(keys[i+1].cam)+'%'; });
  ZONES.forEach(z=>{
    const ks = z.items.map(a=>keys[ART.indexOf(a)+1].cam);
    const l = pc(Math.min(...ks)) - 2.2, r = pc(Math.max(...ks)) + 2.2;
    z.mini.style.left = l+'%'; z.mini.style.width = (r-l)+'%';
  });
  miniSpan = [k0,k1];
  if(!RM && prevFrac) { pos = sSm = prevFrac*TOTAL; }
  needDraw = true;
}
let miniSpan=[0,1];

function curS(){ return RM ? 0 : pos; }
function sample(s){
  for(let i=0;i<keys.length;i++){
    const k = keys[i];
    if(s <= k.d1 || i===keys.length-1){
      if(s >= k.d0 || i===0) return {cam:k.cam, v:k.v, gk:k, g:1, seg:null};
    }
    const n = keys[i+1];
    if(s < n.d0){
      const t = (s - k.d1)/k.walk;
      const e = t - Math.sin(TAU*t)/TAU;
      const gPrev = 1 - sstep(0,.24,t), gN = sstep(.76,1,t);
      return {cam:lerp(k.cam,n.cam,e), v:lerp(k.v,n.v,e), gk: gPrev>=gN? k : n, g: Math.max(gPrev,gN), seg:i, t};
    }
  }
  const k = keys[keys.length-1]; return {cam:k.cam, v:k.v, gk:k, g:1, seg:null};
}
function dwellTop(i){ const k = keys[i+1]; return k.d0 + DWELL*.5; }
function stopAnim(){ cancelAnimationFrame(anim); anim = 0; }
function animTo(y){                             // walk to a scroll position at a believable pace
  stopAnim(); const y0 = getY(), d = y - y0; if(Math.abs(d) < 1) return;
  const T = clamp(Math.abs(d)/1.1, 350, 2200); let t0 = 0;
  const step = n => { t0 = t0 || n; const u = Math.min(1, (n-t0)/T); setY(y0 + d*(1-Math.pow(1-u,2.4))); anim = u<1 ? requestAnimationFrame(step) : 0; };
  anim = requestAnimationFrame(step);
}
function release(v){                            // v: scroll px/ms at the end of a swipe
  if(Math.abs(v) < .15) return;
  const stops = [0, ...ART.map((_,i)=>dwellTop(i)), dwellTop(N), TOTAL];
  const ahead = stops.filter(y => v>0 ? y > pos+4 : y < pos-4); if(!ahead.length) return;
  animTo(v>0 ? ahead[0] : ahead[ahead.length-1]);      // one flick = one paper
}
function goTo(i, instant){
  i = clamp(i, 0, N-1);
  if(RM){ viewport.scrollTo({left: ART[i].px - VW*.5}); return; }
  if(!instant){ animTo(dwellTop(i)); return; }
  stopAnim(); pos = sSm = dwellTop(i); lastV = null;
}
function currentIndex(){
  if(RM){ const c = viewport.scrollLeft + VW*.5; let best=0, bd=1e9; ART.forEach((a,i)=>{const d=Math.abs(a.px-c); if(d<bd){bd=d;best=i;}}); return {i:best, exact: bd<30}; }
  const s = curS();
  for(let i=0;i<N;i++){ const k=keys[i+1]; if(s < k.d0) return {i, before:true}; if(s<=k.d1) return {i, exact:true}; }
  return {i:N, before:true};
}
/* which device is worn, from where the visitor appears against the wall */
function equipAt(vw){
  const eq = {phone:0, glasses:0, watch:0}; let zone = null;
  ZONES.forEach(z=>{
    const e = sstep(z.signX+.15, z.signX+1.25, vw) * (1 - sstep(z.endX-.6, z.endX+.5, vw));
    eq[z.id] = e;
    if(vw > z.signX && vw < z.endX) zone = z;
  });
  return {eq, zone};
}

/* ================= animation state ================= */
let sSm = 0, lastV = null, speed = 0, ampSm = 0, phase = 0, heading = .5, dirSign = 1, lastT = 0;
let needDraw = true, hudT = 0;
const ghosts = []; let ghostLastV = null;
const poseEl=$('pose'), devEl=$('dev'), zoneEl=$('zone');
let lastPoseTxt = '', worn = {phone:false,glasses:false,watch:false}, flashT = -9;

function angLerp(a,b,t){ let d = ((b-a+Math.PI)%TAU+TAU)%TAU - Math.PI; return a + d*t; }
function proj(cam){ return (X,Y,Z)=>{ const k = F/(CAM_D - Z); return [VW/2 + (X-cam)*k, HOR - (Y-CAM_Y)*k, k]; }; }
function drawFloor(cam){
  const P = proj(cam), baseY = HOR + CAM_Y*S0;
  ctx.strokeStyle = COL.line; ctx.lineWidth = 1; ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.moveTo(0, baseY+.5); ctx.lineTo(VW, baseY+.5); ctx.stroke();
  ctx.globalAlpha = .55;
  const x0 = Math.floor((cam - VW/2/S0*1.2)/1.5)*1.5, x1 = cam + VW/2/S0*1.2;
  ctx.beginPath();
  for(let X=x0; X<=x1; X+=1.5){ const a = P(X,0,0), b = P(X,0,CAM_D-1.2); ctx.moveTo(a[0],a[1]); ctx.lineTo(b[0],b[1]); }
  for(const Z of [1,2.6,4.2]){ const a=P(cam-30,0,Z), b=P(cam+30,0,Z); ctx.moveTo(a[0],a[1]); ctx.lineTo(b[0],b[1]); }
  ctx.stroke(); ctx.globalAlpha = 1;
}
function poseLabel(st){
  const k = st.gk;
  if(st.g > .55 && k.art>=0) return `${GESTURE_LABEL[k.gesture]} '${ART[k.art].short}'`;
  if(st.g > .55 && k.gesture==='wave') return 'waving goodbye';
  if(k.gesture==='rest' && egg.sit > .3) return egg.lie > .5 ? 'listening to the sky' : 'stargazing';
  if(st.g > .55 && k.gesture==='idle') return 'standing · calibrating';
  const nk = st.seg!=null ? (dirSign>0 ? keys[st.seg+1] : keys[st.seg]) : st.gk;
  return (dirSign>0 ? 'walking →' : 'walking ←') + (nk && nk.art>=0 ? ` '${ART[nk.art].short}'` : nk && nk.gesture==='wave' ? ' exit' : nk && nk.gesture==='rest' ? ' ?' : ' entrance');
}
function flash(txt, on){
  flashEl.textContent = txt; flashEl.classList.toggle('off', !on);
  flashEl.classList.add('show'); flashT = performance.now()/1000;
}

/* ================= easter egg: past the wall there is a night sky ================= */
const THOUGHTS = [
  "AI has grown so powerful.\nWhere, then, am I to go?",
  "Piece by piece, all of me seems to have become replaceable, as if my worth were slipping out of the room without a sound.",
  "Perhaps only the echoes of the real world remain unchanged, and the truths inside them, eternal and in hiding, still waiting in the shadows where AI's data runs thin.",
  "And yet AI is not something I can look away from.\nLet it be a wellspring, where one person may drink from the wisdom of all humankind, not a colossus that leaves us powerless and grieving in its shade.",
  "But what, then, am I to do....",
];
const ECHO_LINE = 2, REACH_LINE = 3;
const egg = {sit:0, lie:0, reach:0, hq:0, wait:0, line:-1, ch:0, hold:0, done:false};
const talk=$('talk'), talkTx=$('talkTx'), talkN=$('talkN'), talkSr=$('talkSr');
function showLine(i){
  egg.line = i; egg.ch = RM ? THOUGHTS[i].length : 0; egg.hold = 0; egg.shown = -1;
  talk.classList.toggle('echo', i===ECHO_LINE);
  talkN.textContent = `${i+1} / ${THOUGHTS.length}`; talkSr.textContent = THOUGHTS[i];
  talk.classList.add('show');
}
function closeTalk(){ egg.line = -1; talk.classList.remove('show'); talkSr.textContent = ''; }
function eggNext(){                             // finish the line, or move to the next one
  if(egg.line < 0) return;
  if(egg.ch < THOUGHTS[egg.line].length){ egg.ch = THOUGHTS[egg.line].length; return; }
  if(egg.line < THOUGHTS.length-1) showLine(egg.line+1); else { closeTalk(); egg.done = true; }
}
talk.addEventListener('click', eggNext);
function eggStep(dt, here){
  if(!here){
    if(egg.line>=0) closeTalk();
    egg.done = false; egg.wait = 0;
    egg.lie = Math.max(0, egg.lie - dt*2); egg.reach = Math.max(0, egg.reach - dt*3);
    if(egg.lie < .3) egg.sit = Math.max(0, egg.sit - dt*1.4);
    return;
  }
  egg.sit = RM ? 1 : Math.min(1, egg.sit + dt/1.7);
  egg.reach = clamp(egg.reach + (egg.line===REACH_LINE ? dt : -dt)*.9, 0, 1);
  if(egg.done){ egg.lie = Math.min(1, egg.lie + dt/2.2); return; }
  if(egg.sit < 1) return;
  if(egg.line < 0){ egg.wait += dt; if(egg.wait > 2) showLine(0); return; }
  const full = THOUGHTS[egg.line], before = egg.ch|0;
  if(egg.ch < full.length){                     // typing, with a breath at line ends
    const c = full[Math.max(0, before-1)];
    egg.ch = Math.min(full.length, egg.ch + dt*(c==='\n' ? 3 : /[.,?]/.test(c) ? (egg.line===THOUGHTS.length-1 ? 2.5 : 9) : egg.line===THOUGHTS.length-1 ? 14 : 30));
  } else { egg.hold += dt; if(egg.hold > (egg.line===ECHO_LINE ? 5.5 : egg.line===THOUGHTS.length-1 ? 5 : 3.6)) { eggNext(); if(egg.line<0) return; } }
  const n = egg.ch|0;
  if(n !== egg.shown){ egg.shown = n; const f = THOUGHTS[egg.line];     // hidden remainder keeps the box from resizing
    talkTx.innerHTML = esc(f.slice(0,n)) + '<span class="cr"></span><span class="rest">' + esc(f.slice(n)) + '</span>'; }
  if(egg.line===ECHO_LINE) drawSignals(dt);
}
// scrolling echo profile (jet colormap) and three IMU axes, both driven by the same made-up movement
const eC=$('sigEcho'), eX=eC.getContext('2d'), iC=$('sigImu'), iX=iC.getContext('2d');
let sigT = 0, sigCols = 0;
const jet = v => { v=clamp(v,0,1); const q=c=>Math.round(255*clamp(1.5-Math.abs(4*v-c),0,1)); return `rgb(${q(3)},${q(2)},${q(1)})`; };
const motion = u => Math.sin(u*1.7)*.6 + Math.sin(u*.63+1)*.4;
function echoCol(x, u){
  const H = eC.height, m = motion(u), act = .35+.65*Math.abs(Math.cos(u*1.7));
  for(let y=0;y<H;y++){ const d = y/H;
    const v = .1 + .75*Math.exp(-(((d-.1)/.045)**2)) + act*.8*Math.exp(-(((d-(.42+.16*m))/.06)**2)) + act*.5*Math.exp(-(((d-(.7+.12*Math.sin(u*1.1)))/.05)**2))
      + .16*Math.sin(d*46+u*9)*Math.exp(-d*1.3) + Math.random()*.12;
    eX.fillStyle = jet(v); eX.fillRect(x, y, 1, 1); }
}
function drawSignals(dt){
  const W = eC.width, SP = 26;                   // columns per second
  if(!sigCols){ for(let x=0;x<W;x++) echoCol(x, (x-W)/SP); sigCols = 1; }
  const a = sigT*SP|0; if(!RM || !sigT) sigT += dt; const n = Math.min(W, (sigT*SP|0) - a);
  if(n > 0){ eX.drawImage(eC, n, 0, W-n, eC.height, 0, 0, W-n, eC.height); for(let i=0;i<n;i++) echoCol(W-n+i, (a+i+1)/SP); }
  const w = iC.width, h = iC.height; iX.clearRect(0,0,w,h); iX.lineWidth = 1.6;
  ['#5BE49B','#56C7E8','#E8C46A'].forEach((c,k)=>{ iX.strokeStyle = c; iX.beginPath();
    for(let x=0;x<=w;x+=2){ const u = sigT + (x-w)/w*W/SP; const y = h*(.2+.3*k) - h*.13*(motion(u+k*.7) + .35*Math.sin(u*(11+k*3)) * Math.abs(Math.cos(u*1.7)) + .12*Math.sin(u*41+k)); x ? iX.lineTo(x,y) : iX.moveTo(x,y); }
    iX.stroke(); });
}
// sky
const hex = h => [1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const mixHex = (a,b,t) => { const A=hex(a), B=hex(b); return `rgb(${A.map((v,i)=>Math.round(lerp(v,B[i],t))).join(',')})`; };
const rnd = (()=>{ let q=7; return ()=>{ q=(q*16807)%2147483647; return q/2147483647; }; })();
const STARS = Array.from({length:420}, (_,i)=>{ const band = i%3===0; const x=rnd()*1.6-.3, y=rnd()*1.7-.5;
  return {x, y: band ? .62-.42*x+(rnd()+rnd()+rnd()-1.5)*.17 : y, r:band ? .4+rnd()*.7 : .5+rnd()*rnd()*1.7, p:rnd()*TAU, w:.6+rnd()*2.2, c:rnd()<.1?'#E8C46A':rnd()<.2?'#9FDCF0':'#E9EEF5'}; });
// constellations: phone, glasses, watch. [points], [edges], unit box
const CONST = [
  [[[.25,0],[.75,.04],[.78,.96],[.22,1],[.5,.86]], [[0,1],[1,2],[2,3],[3,0]]],
  [[[0,.3],[.12,.62],[.36,.64],[.44,.34],[.58,.34],[.66,.64],[.9,.62],[1,.3],[.22,.22],[.78,.22]], [[0,1],[1,2],[2,3],[3,8],[8,0],[3,4],[4,5],[5,6],[6,7],[7,9],[9,4]]],
  [[[.38,0],[.62,0],[.7,.3],[.7,.7],[.62,1],[.38,1],[.3,.7],[.3,.3],[.5,.5],[.6,.4]], [[0,7],[1,2],[7,2],[2,3],[3,6],[6,7],[6,5],[3,4],[8,9]]],
];
// Outdoors. With `out` = {P, cam}, only the region right of the building's end is painted: it has a daytime
// look of its own, and a = 0..1 takes it through dusk into night. Without `out` the night fills the canvas.
function drawNight(c, W, H, ground, a, t, par, out){
  if(RM) t = 40;
  const dk = isDark(), D = dk ? {s0:'#101B27', sm:'#172733', s1:'#1D2F3B', g0:'#173024', g1:'#10231B', b:'#3B7F59'} : {s0:'#CFE3EE', sm:'#E4ECEA', s1:'#F3F2E6', g0:'#CBDDB4', g1:'#B4CD9C', b:'#5E9560'};
  const ex = out ? out.P(EDGE,0,0) : null, en = out ? out.P(EDGE,0,CAM_D-1.2) : null, wx = out ? out.P(WORLD_END,0,0)[0] : 0;
  if(out && ex[0] > W && en[0] > W) return;
  c.save();
  let gr;
  if(out){
    c.beginPath(); c.moveTo(wx,0); c.lineTo(wx,ground); c.lineTo(ex[0],ground); c.lineTo(en[0],en[1]); c.lineTo(W+Math.abs(en[0])+9,en[1]); c.lineTo(W+Math.abs(en[0])+9,0); c.closePath(); c.clip();
  }
  const via = (day, dusk, night) => a < .4 ? mixHex(day, dusk, a/.4) : mixHex(dusk, night, (a-.4)/.6);
  gr = c.createLinearGradient(0,0,0,ground); gr.addColorStop(0,via(D.s0,'#28305C','#05070D')); gr.addColorStop(.6,via(D.sm,'#5A4A78','#0A1322')); gr.addColorStop(1,via(D.s1,dk?'#8A5B6E':'#C98274','#16263C'));
  c.fillStyle = gr; c.fillRect(0,0,W,ground);
  gr = c.createLinearGradient(0,ground,0,H); gr.addColorStop(0,via(D.g0,'#2C4038','#0C1720')); gr.addColorStop(1,via(D.g1,'#1B2B26','#060A0F')); c.fillStyle = gr; c.fillRect(0,ground,W,H-ground);
  const day = a; a = sstep(.3, 1, a);            // from here on: how far the stars are out
  if(a > 0){
  c.save(); c.globalAlpha = a;
  c.beginPath(); c.rect(0,0,W,ground); c.clip();
  // milky way glow
  c.save(); c.translate(W*.55, ground*.42); c.rotate(-Math.atan(.42*ground/W)); c.scale(1,.2); gr = c.createRadialGradient(0,0,0,0,0,W*.62);
  gr.addColorStop(0,'rgba(120,150,200,.17)'); gr.addColorStop(1,'rgba(120,150,200,0)'); c.fillStyle = gr; c.fillRect(-W,-W,2*W,2*W); c.restore();
  // stars wheel slowly around a point low on the right
  const rot = t*.0035, cs = Math.cos(rot), sn = Math.sin(rot), ox = W*.8, oy = ground*.9, off = par||0;
  for(const q of STARS){ const X=q.x*W-ox-off, Y=q.y*ground-oy, x=ox+X*cs-Y*sn, y=oy+X*sn+Y*cs; if(x<-3||x>W+3||y<-3||y>ground) continue;
    c.globalAlpha = a*(.45+.55*Math.sin(t*q.w+q.p)**2)*Math.min(1,(ground-y)/60); c.fillStyle = q.c; c.beginPath(); c.arc(x,y,q.r,0,TAU); c.fill(); }
  // constellations trace themselves once the visitor has sat down
  const u = Math.min(W*.13, ground*.2);
  CONST.forEach(([pt,ed],i)=>{ const k = clamp(egg.sit*1.2-.2 + 0, 0, 1)*a; if(k<=0) return;
    const bx = W*[.1,.3,.56][i] , by = ground*[.06,.07,.05][i] + Math.sin(t*.3+i)*2, sx = u*(i===1?1.35:.9), sy = u*(i===1?.8:1);
    const V = pt.map(([x,y])=>[bx+x*sx, by+y*sy]);
    c.strokeStyle = '#9FDCF0'; c.lineWidth = 1; c.globalAlpha = .34*k; c.beginPath();
    ed.forEach(([m,n],j)=>{ const e = clamp(k*ed.length*1.4 - j, 0, 1); c.moveTo(...V[m]); c.lineTo(lerp(V[m][0],V[n][0],e), lerp(V[m][1],V[n][1],e)); }); c.stroke();
    V.forEach(([x,y],j)=>{ c.globalAlpha = k*(.65+.35*Math.sin(t*1.7+j*2+i)); c.fillStyle = '#F2F6FA'; c.beginPath(); c.arc(x,y,1.9,0,TAU); c.fill(); }); });
  // a shooting star every few seconds
  if(!RM){ const n = Math.floor(t/4.3), q = (t/4.3-n)*5; if(q<1){ const z = Math.sin(n*127.1)*43758.5, z1 = z-Math.floor(z), x = W*(.25+.65*z1)-q*W*.2, y = ground*(.06+.3*((z1*7)%1))+q*ground*.2;
    const g2 = c.createLinearGradient(x,y,x+W*.09,y-ground*.09); g2.addColorStop(0,'rgba(255,255,255,.95)'); g2.addColorStop(1,'rgba(255,255,255,0)');
    c.globalAlpha = a*Math.sin(Math.PI*q); c.strokeStyle = g2; c.lineWidth = 1.7; c.beginPath(); c.moveTo(x,y); c.lineTo(x+W*.09,y-ground*.09); c.stroke(); } }
  c.restore();
  }
  c.restore(); c.save();
  if(out){ c.strokeStyle = COL.line; c.lineWidth = 2; c.beginPath(); c.moveTo(wx,0); c.lineTo(wx,ground); c.moveTo(ex[0],ground); c.lineTo(en[0],en[1]); c.stroke(); }
  // grass in a light wind, fixed to the ground so it moves past while walking
  c.strokeStyle = mixHex(D.b, '#1F3B38', Math.min(1,day*1.6)); c.lineWidth = 1.2; c.beginPath();
  const blade = (x,y,h,i) => { const w = h*(.35*Math.sin(t*1.3+i*.11)+.2); c.moveTo(x,y+1); c.quadraticCurveTo(x,y-h*.6,x+w,y-h); };
  const sh = out ? out.cam*S0 : 0, i0 = Math.floor((sh-W/2)/9)-1;
  for(let i=i0; i<i0+W/9+3; i++){ const x = i*9-sh+W/2+5*Math.sin(i*7.3); if(!out || x > ex[0]) blade(x, ground, 5+5*Math.abs(Math.sin(i*3.1)), i); }
  if(out){
    for(const [Z,step] of [[.5,.42],[1.2,.5],[2.1,.6],[2.9,.7]]){       // tufts across the field
      const n0 = Math.max(0, Math.floor((out.cam-W/2/S0-EDGE)/step)), n1 = (out.cam+W/2/S0-EDGE)/step;
      for(let n=n0; n<n1; n++){ const j = Math.sin(n*12.9+Z*7), q = out.P(EDGE+.12+(n+.4*j+.4)*step, 0, Z+.3*Math.sin(n*5.7)); for(let m=-1;m<2;m++) blade(q[0]+m*3, q[1], (.05+.03*Math.abs(j))*q[2]*(m?.7:1), n*3+m); }
    }
    for(let n=0;n<26;n++){ const q = out.P(EDGE+.03,0,n*.17); blade(q[0]+2, q[1], (.05+.035*Math.abs(Math.sin(n*4.1)))*q[2], n*2); }   // fringe along the boundary
  }
  c.stroke(); c.restore();
}
/* narrow layout: the sky is one last screen below the list */
const night=$('night'), sky=$('sky'), skx=sky.getContext('2d');
function nightFrame(t, dt){
  const b = night.getBoundingClientRect(), seen = innerHeight - b.top;
  if(seen <= 0){ eggStep(dt,false); return; }
  eggStep(dt, seen > innerHeight*.7);
  const W = night.clientWidth, H = night.clientHeight, D = Math.min(devicePixelRatio||1,2);
  if(sky.width !== Math.round(W*D) || sky.height !== Math.round(H*D)){ sky.width = Math.round(W*D); sky.height = Math.round(H*D); }
  skx.setTransform(D,0,0,D,0,0); drawNight(skx, W, H, H*.86, 1, t, 0);
  const k = Math.min(W/2.5, H*.24), P = (X,Y,Z)=>[W*.52 + X*k + Z*k*.12, H*.93 - Y*k + Z*k*.06, k];
  const pose = computePose({phase:0, amp:0, g:1, gesture:'rest', heading:.28, root:[0,0,0], target:[0,2,0], t:RM?0:t, sit:egg.sit, lie:egg.lie, reach:egg.reach});
  drawFigure(skx, P, pose, {bone:'#5BE49B', joint:'#56C7E8', bg:'#070B12'});
}

function frame(now){
  requestAnimationFrame(frame);
  if(LIST){ listFrame(now); return; }
  const t = now/1000, dt = Math.min(.05, lastT ? t-lastT : .016); lastT = t;
  if(RM){ if(needDraw) drawStatic(); return; }

  const last = keys[N+2];
  eggStep(dt, pos >= last.d0 && sSm >= last.d0 - 2);
  const target = egg.sit > .02 ? Math.max(pos, last.d0) : curS();        // stand up before walking back
  sSm += (target - sSm)*(1 - Math.exp(-dt*9));
  if(Math.abs(target-sSm)<.05) sSm = target;
  const st = sample(sSm);
  if(lastV===null) lastV = st.v;
  const dv = st.v - lastV; lastV = st.v;
  const inst = Math.abs(dv)/Math.max(dt,1e-3);
  speed += (inst - speed)*(1-Math.exp(-dt*8));
  if(Math.abs(dv) > 1e-4) dirSign = dv>0 ? 1 : -1;
  ampSm += (clamp(speed/1.1, 0, 1) - ampSm)*(1-Math.exp(-dt*7));
  phase += (dv*dirSign) / (1.42*Math.max(ampSm, .32)) * TAU;
  const k = st.gk, g = st.g, gs = sstep(0,1,g);
  const walkH = dirSign>0 ? .32 : Math.PI-.32;
  let viewH = walkH, tgtPt = [st.v+2, 1.9, 0];
  if(k.art>=0){ const a = ART[k.art]; tgtPt = [a.x - PW*.2, ART_CY, 0]; viewH = VIEW_H[k.gesture] ?? Math.atan2(-(FIG_Z-.2), a.x - st.v); }
  else if(k.gesture==='wave') viewH = Math.PI/2 - .25;
  else if(k.gesture==='rest') viewH = .28;
  else if(k.gesture==='idle') viewH = .65;
  heading = angLerp(heading, angLerp(walkH, viewH, gs), 1-Math.exp(-dt*7));
  // wearables
  const vw = st.cam + (st.v - st.cam)*S1/S0;
  const {eq, zone} = equipAt(vw);
  for(const id in eq){ const on = eq[id] > .5; if(on !== worn[id]){ worn[id] = on; flash(on ? `equipped: ${id}` : `removed: ${id}`, on); } }
  const scanning = k.gesture==='scan' ? gs : 0, pulse = k.gesture==='bridge' ? gs : 0;
  const pose = computePose({phase, amp:ampSm, g:gs, gesture:k.gesture, heading, root:[st.v,0,FIG_Z], target:tgtPt, t, holdBend: eq.phone*.55, sit:egg.sit, lie:egg.lie, reach:egg.reach});
  if(ghostLastV===null) ghostLastV = st.v;
  if(Math.abs(st.v-ghostLastV) > .42 && ampSm > .25){ ghosts.push({J:pose.J.map(p=>p.slice()), t}); ghostLastV = st.v; if(ghosts.length>6) ghosts.shift(); }
  let maxLit = 0; const lit = new Array(N).fill(0);
  if(k.art>=0){ lit[k.art] = sstep(.35,.95,g); maxLit = lit[k.art]; }
  for(let i=0;i<N;i++){
    const el = artEls[i], L = lit[i], D = maxLit*(1-L);
    if(Math.abs((el._l??-1)-L)>.004){ el.style.setProperty('--lit', L.toFixed(3)); el._l = L; }
    if(Math.abs((el._d??-1)-D)>.004){ el.style.setProperty('--dim', D.toFixed(3)); ART[i].lab.style.opacity = (1-.8*D).toFixed(3); el._d = D; }
  }
  wall.style.transform = `translate3d(${(-(st.cam - keys[0].cam)*S0).toFixed(2)}px,0,0)`;
  ctx.setTransform(DPR,0,0,DPR,0,0); ctx.clearRect(0,0,VW,VH);
  drawFloor(st.cam);
  const P = proj(st.cam);
  const nq = clamp((st.v - EDGE)/(keys[N+2].v - EDGE)*1.1, 0, 1), hq = sstep(-1.6, .1, st.v - EDGE);        // night falls once the visitor has stepped onto the grass
  if(hq !== egg.hq){ egg.hq = hq; $('top').style.opacity = 1-hq; $('top').style.visibility = hq>.98 ? 'hidden' : ''; }
  drawNight(ctx, VW, VH, HOR + CAM_Y*S0, nq, t, (st.cam-EDGE)*S0*.12, {P, cam:st.cam});
  const fq = sstep(.12,.3,nq), FC = nq > 0 ? {bone:mixHex(COL.green,'#5BE49B',fq), joint:mixHex(COL.cyan,'#56C7E8',fq), bg:mixHex(COL.bg,'#070B12',fq)} : {bone:COL.green, joint:COL.cyan, bg:COL.bg};
  const sc = P(st.v, 0, FIG_Z);
  ctx.fillStyle = COL.shadow; ctx.globalAlpha = .9;
  ctx.beginPath(); ctx.ellipse(sc[0], sc[1]+2, (.42+.3*egg.sit)*sc[2], .055*sc[2], 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  for(let i=0;i<ghosts.length;i++){
    const gh = ghosts[i], al = .2*((i+1)/ghosts.length)*Math.exp(-(t-gh.t)/1.1);
    if(al >= .01) drawFigure(ctx, P, {J:gh.J}, {bone:COL.cyan, joint:COL.cyan, bg:COL.bg, ghost:true, alpha:al});
  }
  let panel = null;
  if(scanning > 0){ const a = ART[k.art], p0 = P(a.x-PW/2, ART_CY+PH/2, 0), p1 = P(a.x+PW/2, ART_CY-PH/2, 0); panel = [p0[0]+8, p0[1]+8, p1[0]-p0[0]-16, p1[1]-p0[1]-16]; }
  const pts = drawFigure(ctx, P, pose, FC);
  drawDevices(ctx, P, pose, pts, eq, {t, rings:true, scan:scanning||pulse, panel, pulse});
  // flash tag follows the head
  if(flashEl.classList.contains('show')){
    flashEl.style.transform = `translate3d(${(pts[15][0]-30).toFixed(1)}px,${(pts[15][1]-.32*pts[0][2]).toFixed(1)}px,0)`;
    if(t - flashT > 1.6) flashEl.classList.remove('show');
  }
  me.style.left = (Math.min(1,(st.cam - miniSpan[0])/(miniSpan[1]-miniSpan[0]))*100).toFixed(2)+'%';
  if(t - hudT > .12){
    hudT = t;
    const dev = ['phone','glasses','watch'].find(id=>eq[id]>.5) || '—';
    if(devEl.textContent !== dev) devEl.textContent = dev;
    const zn = zone ? zone.id+'/' : (vw < ZONES[0].signX ? 'entrance' : st.v > EDGE ? 'outside' : vw > ZONES[ZONES.length-1].endX ? 'exit' : 'corridor');
    if(zoneEl.textContent !== zn) zoneEl.textContent = zn;
    const txt = poseLabel(st);
    if(txt!==lastPoseTxt){ poseEl.textContent = txt; lastPoseTxt = txt; }
    miniBtns.forEach((b,i)=>b.classList.toggle('on', lit[i]>.5));
    ZONES.forEach(z=>z.mini.classList.toggle('on', z===zone));
  }
}

function drawStatic(){
  needDraw = false;
  const cam = keys[0].cam + viewport.scrollLeft/S0;
  ctx.setTransform(DPR,0,0,DPR,0,0); ctx.clearRect(0,0,VW,VH);
  drawFloor(cam);
  const P = proj(cam), k0 = keys[0];
  const sc = P(k0.v,0,FIG_Z);
  ctx.fillStyle = COL.shadow; ctx.beginPath(); ctx.ellipse(sc[0], sc[1]+2, .42*sc[2], .055*sc[2], 0, 0, TAU); ctx.fill();
  const pose = computePose({phase:0, amp:0, g:1, gesture:'fold', heading:-.35, root:[k0.v,0,FIG_Z], target:[0,2,0], t:0});
  const pts = drawFigure(ctx, P, pose, {bone:COL.green, joint:COL.cyan, bg:COL.bg});
  drawDevices(ctx, P, pose, pts, {phone:0,glasses:0,watch:1}, {t:0, rings:false});
  poseEl.textContent = 'standing · viewing wall (motion reduced)';
  devEl.textContent = 'watch'; zoneEl.textContent = 'entrance';
  artEls.forEach(el=>{ el.style.setProperty('--lit','0'); el.style.setProperty('--dim','0'); });
  const ci = currentIndex();
  miniBtns.forEach((b,i)=>b.classList.toggle('on', i===ci.i));
  me.style.left = ((cam - miniSpan[0])/(miniSpan[1]-miniSpan[0])*100).toFixed(2)+'%';
}
viewport.addEventListener('scroll', ()=>{ if(RM) needDraw = true; }, {passive:true});
stage.addEventListener('wheel', e=>{ if(!RM || LIST || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; viewport.scrollLeft += e.deltaY; e.preventDefault(); }, {passive:false});

/* ================= input ================= */
// sideways trackpad / wheel swipe walks too; any wheel interrupts an automatic walk
stage.addEventListener('wheel', e=>{
  if(RM || LIST || lbOpen || e.ctrlKey) return;
  stopAnim(); e.preventDefault();
  setY(pos + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY)*(e.deltaMode ? 24 : 1.3));
}, {passive:false});
// narrow list: swipe left / right walks to the next / previous paper
let ls = null;
$('list').addEventListener('touchstart', e=>{ ls = e.touches.length===1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, {passive:true});
$('list').addEventListener('touchend', e=>{
  if(!ls) return; const dx = e.changedTouches[0].clientX-ls[0], dy = e.changedTouches[0].clientY-ls[1]; ls = null;
  if(Math.abs(dx) < 45 || Math.abs(dx) < 1.5*Math.abs(dy)) return;
  const mid = innerHeight*.5, d = cardEls.map(c=>{ const q=c.getBoundingClientRect(); return Math.abs(q.top+q.height*.4-mid); });
  const ni = d.indexOf(Math.min(...d)) + (dx<0?1:-1);
  if(ni >= N){ const y = scrollY + night.getBoundingClientRect().top; RM ? scrollTo(0,y) : animTo(y); return; }
  const c = cardEls[Math.max(ni,0)], q = c.getBoundingClientRect(), y = clamp(scrollY + q.top + q.height*.4 - mid, 0, html.scrollHeight-innerHeight);
  RM ? scrollTo(0, y) : animTo(y);
}, {passive:true});
addEventListener('touchstart', stopAnim, {passive:true});
addEventListener('keydown', e=>{
  if(lbOpen){
    if(e.key==='Escape'){ e.preventDefault(); closeLB(); }
    else if(e.key==='ArrowRight'){ e.preventDefault(); showLB(lbI+1); }
    else if(e.key==='ArrowLeft'){ e.preventDefault(); showLB(lbI-1); }
    else if(e.key==='Tab'){
      const f = [$('lbX'),$('lbP'),$('lbN'),$('lbAbs'),$('lbL')]; const i = f.indexOf(document.activeElement);
      e.preventDefault(); f[(i + (e.shiftKey?-1:1) + f.length)%f.length].focus();
    }
    return;
  }
  if((e.key==='Enter'||e.key===' ') && egg.line>=0 && !e.target.closest('a,button')){ e.preventDefault(); eggNext(); return; }
  if(LIST) return;
  if(e.key==='Enter' && !e.target.closest('a,button')){ const c = currentIndex(); if(c.exact){ e.preventDefault(); openLB(c.i, artEls[c.i]); } return; }
  if(e.key==='ArrowRight' || e.key==='ArrowLeft'){
    e.preventDefault();
    const c = currentIndex(), fwd = e.key==='ArrowRight';
    let i = fwd ? (c.exact ? c.i+1 : c.i) : (c.i-1);
    if(i<0){ if(!RM) animTo(0); else viewport.scrollTo({left:0}); return; }
    if(i>=N){ if(!RM) { if(pos >= keys[N+2].d0) eggNext(); else animTo(pos < dwellTop(N)-4 ? dwellTop(N) : TOTAL); } return; }
    goTo(i);
  }
});
let drag=null, suppressClick=false;
stage.addEventListener('pointerdown', e=>{
  if(e.button!==0 || RM) return;
  if(e.target.closest('.mini,.theme,.talk')) return;
  stopAnim(); drag = {x:e.clientX, y:e.clientY, s:pos, moved:false, id:e.pointerId, lx:e.clientX, lt:e.timeStamp, v:0};
});
addEventListener('pointermove', e=>{
  if(!drag || e.pointerId!==drag.id) return;
  const dx = e.clientX-drag.x;
  if(!drag.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY-drag.y)){ drag.moved = true; stage.classList.add('dragging'); }
  if(drag.moved){ 
    const dt = e.timeStamp - drag.lt; if(dt > 0){ drag.v = lerp(drag.v, -(e.clientX-drag.lx)*1.3/dt, .5); drag.lx = e.clientX; drag.lt = e.timeStamp; }
    setY(drag.s - dx*1.3); e.preventDefault(); }
}, {passive:false});
const endDrag = e=>{ if(!drag || e.pointerId!==drag.id) return; if(drag.moved){ if(e.timeStamp-drag.lt < 90) release(drag.v); suppressClick = true; setTimeout(()=>suppressClick=false, 0); } stage.classList.remove('dragging'); drag=null; };
addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);
stage.addEventListener('click', e=>{ if(suppressClick){ e.stopPropagation(); e.preventDefault(); } }, true);
stage.addEventListener('dragstart', e=>e.preventDefault());
let pointerFocus = false;
addEventListener('pointerdown', ()=>{ pointerFocus = true; }, true);
addEventListener('keydown', ()=>{ pointerFocus = false; }, true);
artEls.forEach((el,i)=>{
  el.addEventListener('click', ()=>openLB(i, el));
  el.addEventListener('focus', ()=>{
    viewport.scrollTop = 0; if(!RM) viewport.scrollLeft = 0;
    if(!pointerFocus){ const c=currentIndex(); if(!(c.exact && c.i===i)) goTo(i); }
  });
});

/* ================= lightbox ================= */
const lb=$('lb'), lbImg=$('lbImg'), lbT=$('lbT'), lbA=$('lbA'), lbV=$('lbV'), lbAbs=$('lbAbs'), lbL=$('lbL'), lbK=$('lbK');
let lbOpen=false, lbI=0, lbReturn=null, lbStart=0;
function showLB(i){
  lbI = (i+N)%N; const a = ART[lbI];
  lbImg.src = '/' + a.image; lbImg.alt = a.alt || a.title;
  lbT.innerHTML = `<span class="hash"># </span>${esc(a.title)}`;
  lbA.innerHTML = esc(a.authors).replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/g,'<b>$1</b>') + (a.authors.includes('*') ? '<small>* co-first authors</small>' : '');
  lbV.textContent = a.vs + (a.authorTag ? `  ·  ${a.authorTag}` : '');
  lbAbs.classList.toggle('empty', !a.abstract);
  lbAbs.innerHTML = a.abstract ? `<h3>ABSTRACT</h3>${esc(a.abstract)}` : 'Abstract not available yet';
  lbAbs.scrollTop = 0;
  lbL.href = `/papers/${a.slug}.html`;
  lbK.textContent = `${String(lbI+1).padStart(2,'0')} / ${String(N).padStart(2,'0')} · ${a.zone}/ · esc to close · ← → to browse`;
}
function openLB(i, from){
  lbReturn = from || document.activeElement; lbStart = i;
  showLB(i); lb.classList.add('open'); lbOpen = true;
  document.body.style.overflow = 'hidden';
  $('lbX').focus({preventScroll:true});
}
function closeLB(){
  lb.classList.remove('open'); lbOpen = false; document.body.style.overflow = '';
  if(lbI !== lbStart){
    if(LIST){ const c = cardEls[lbI]; c && c.scrollIntoView({block:'center'}); c && c.focus({preventScroll:true}); return; }
    goTo(lbI, true); artEls[lbI].focus({preventScroll:true}); return;
  }
  lbReturn && lbReturn.focus && lbReturn.focus({preventScroll:true});
}
$('lbX').addEventListener('click', closeLB);
$('lbP').addEventListener('click', ()=>showLB(lbI-1));
$('lbN').addEventListener('click', ()=>showLB(lbI+1));
lb.addEventListener('click', e=>{ if(e.target===lb) closeLB(); });
let sw=null;
lb.addEventListener('touchstart', e=>{ sw = e.touches[0].clientX; }, {passive:true});
lb.addEventListener('touchend', e=>{ if(sw===null) return; const dx = e.changedTouches[0].clientX - sw; if(Math.abs(dx)>60) showLB(lbI + (dx<0?1:-1)); sw=null; });

/* ================= list (narrow) mode ================= */
const cardsWrap = $('cards'), mcv = $('minifig'), mctx = mcv.getContext('2d'), pose2=$('pose2'), dev2=$('dev2');
const cardEls = [];
ZONES.forEach(z=>{
  const h=document.createElement('h2'); h.innerHTML=`<span class="hash"># </span>${z.id}/`; cardsWrap.appendChild(h);
  const s=document.createElement('p'); s.className='zs'; s.textContent = `${z.sub} · ${z.items.length} papers`; cardsWrap.appendChild(s);
  z.items.forEach(a=>{
    const i = ART.indexOf(a);
    const b = document.createElement('button'); b.type='button'; b.className='card';
    b.setAttribute('aria-label', `Open “${a.title}”, ${a.vs}`);
    b.innerHTML = `<div class="fr"><img src="/${a.thumb}" alt="${esc(a.alt||a.title)}" loading="lazy" decoding="async"></div><div class="cl"><span class="n">${String(i+1).padStart(2,'0')}</span> / ${String(N).padStart(2,'0')}<b>${esc(a.title)}</b>${esc(a.vs)}${a.authorTag?`<br><span class="auth">${a.authorTag}</span>`:''}</div>`;
    b.addEventListener('click', ()=>openLB(i,b));
    cardsWrap.appendChild(b); cardEls[i] = b;
  });
});
let lPhase=0, lLastY=null, lAmp=0, lHead=.3, lG=0, lGest='scan', lArt=-1, lT=0, lHud=0;
const lEq = {phone:0,glasses:0,watch:0};
function listFrame(now){
  const t = now/1000, dt = Math.min(.05, lT ? t-lT : .016); lT = t;
  const y = scrollY; if(lLastY===null) lLastY = y;
  const dy = y - lLastY; lLastY = y;
  const mid = innerHeight*.5; let best=-1, bd=1e9;
  cardEls.forEach((c,i)=>{ const r=c.getBoundingClientRect(); const d=Math.abs((r.top+r.height*.4)-mid); if(d<bd){bd=d;best=i;} });
  const near = best>=0 ? 1 - sstep(innerHeight*.15, innerHeight*.35, bd) : 0;
  const moving = clamp(Math.abs(dy)/dt/600, 0, 1);
  lG += ((RM ? 1 : best!==lArt ? 0 : near*(1-moving)) - lG)*(1-Math.exp(-dt*(best!==lArt ? 9 : 5)));
  if(RM && best>=0){ lArt = best; lGest = ART[best].gesture; }
  if(best>=0 && lG<.2){ lArt = best; lGest = ART[best].gesture; }
  // device follows the zone of the card nearest the centre (timed equip)
  const zid = best>=0 && bd < innerHeight*.6 ? ART[best].zone : null;
  for(const id in lEq){ lEq[id] = RM ? (id===zid?1:0) : clamp(lEq[id] + (id===zid ? dt : -dt)*2.2, 0, 1); }
  nightFrame(t, dt);
  lAmp += ((RM?0:moving) - lAmp)*(1-Math.exp(-dt*6));
  lPhase += dy*.006;
  const hT = angLerp(dy<0? Math.PI-.35 : .35, 1.05, sstep(0,1,lG));
  lHead = angLerp(lHead, hT, 1-Math.exp(-dt*6));
  const W=60, H=78;
  mctx.setTransform(mcv.width/W,0,0,mcv.height/H,0,0); mctx.clearRect(0,0,W,H);
  const k = H/2.15;
  const P = (X,Y,Z)=>[W/2 + X*k + Z*k*.18, H-5 - Y*k - Z*k*.06, k*2.4];
  mctx.strokeStyle = COL.line; mctx.lineWidth=1; mctx.beginPath(); mctx.moveTo(2,H-4.5); mctx.lineTo(W-2,H-4.5); mctx.stroke();
  const gest = lGest;
  const pose = computePose({phase:lPhase, amp:lAmp, g:sstep(0,1,lG), gesture:gest, heading:lHead, root:[0,0,0], target:[1.2,1.9,-.4], t, holdBend:lEq.phone*.55});
  const pts = drawFigure(mctx, P, pose, {bone:COL.green, joint:COL.cyan, bg:COL.bg, lw:1.05});
  drawDevices(mctx, P, pose, pts, lEq, {t, rings:!RM, lw:.6, scan:(gest==='scan'||gest==='bridge')?lG:0, pulse:gest==='bridge'&&!RM?lG:0});
  if(t-lHud>.15){
    lHud=t;
    const dv = ['phone','glasses','watch'].find(id=>lEq[id]>.5) || '—';
    dev2.textContent = dv;
    pose2.textContent = 'pose: ' + (lG>.55 && lArt>=0 ? `${GESTURE_LABEL[gest]} '${ART[lArt].short}'` : (lAmp>.1 ? 'walking' : 'standing'));
  }
}

/* ================= boot ================= */
function applyModes(){
  RM = mqRM.matches; LIST = !PHONE && mqList.matches;
  (LIST ? night : stage).appendChild(talk);
  html.classList.toggle('is-rm', RM); html.classList.toggle('is-list', LIST);
  $('hint').textContent = LIST ? 'Swipe or scroll to walk · tap a paper to open it.'
    : PHONE ? 'Swipe to walk · tap a paper to open it.' : 'Walk up to a paper, then click it to open.';
  if(!LIST) layout();
  if(RM) wall.style.transform='none';
  needDraw = true;
}
mqRM.addEventListener('change', applyModes); mqList.addEventListener('change', applyModes);
let rz; addEventListener('resize', ()=>{ clearTimeout(rz); rz = setTimeout(()=>{ if(!LIST) layout(); }, 80); });
readColors(); applyModes();
const m = location.hash.match(/^#paper-(\d+)/);
if(m && !LIST){ requestAnimationFrame(()=>{ goTo(+m[1]-1, true); }); }
if(document.fonts && document.fonts.ready) document.fonts.ready.then(()=>{ needDraw = true; });
requestAnimationFrame(frame);
})();
