const profiles=[
  {name:'Alex',events:[['9:00 AM','Design review'],['12:30 PM','Lunch with Jo'],['6:00 PM','Climbing']]},
  {name:'Sam',events:[['9:30 AM','Pilates'],['11:00 AM','Team meeting'],['7:00 PM','Dinner at Kissa']]}
];
const $=s=>document.querySelector(s);
const mirror=$('#mirror'),studio=$('#studio'),light=createLight($('canvas'));
let profile=0,timer,hideTimer;
function calendar(){
  const person=profiles[profile];
  mirror.dataset.profile=profile;
  $('h1').textContent='Good morning, '+person.name;
  $('ol').replaceChildren(...person.events.map(([at,label])=>{
    const row=document.createElement('li'),time=document.createElement('time');
    time.textContent=at;row.append(time,label);return row;
  }));
  $('#swap').setAttribute('aria-label','Switch to '+profiles[1-profile].name);
}
function mode(state){
  clearTimeout(timer);
  mirror.dataset.mode=state;
  const awake=!['leave','rest'].includes(state);
  light(state,profile);
  $('#power span').textContent=awake?'Sleep':'Wake';
  $('#power img').src=awake?'moon.svg':'sun.svg';
  $('#hold').setAttribute('aria-pressed',String(state==='sense'));
  $('.agenda').setAttribute('aria-hidden',String(state!=='day'));
  $('.clock').setAttribute('aria-hidden',String(state!=='day'));
}
function reveal(){calendar();mode('day')}
function approach(delay=1350){
  mode('sense');
  // Deliberately slowed sensor event for this motion study. A real match can
  // call reveal() immediately, even mid-bloom.
  timer=setTimeout(reveal,still.matches?280:delay);
}
function leave(replay=false){
  mode('leave');
  timer=setTimeout(()=>{
    mode('rest');
    if(replay)timer=setTimeout(()=>approach(),still.matches?100:240);
  },still.matches?220:610);
}
function togglePower(){
  if(['rest','leave'].includes(mirror.dataset.mode))approach();else leave();
}
function replay(){
  if(mirror.dataset.mode==='rest')approach();else leave(true);
}
function switchPerson(){
  profile=1-profile;
  approach(890);
}
function sense(){
  if(mirror.dataset.mode==='sense')reveal();else mode('sense');
}
function controls(show){
  clearTimeout(hideTimer);
  studio.inert=!show;
  $('#toggle').setAttribute('aria-expanded',String(show));
  $('#toggle').setAttribute('aria-label',(show?'Hide':'Show')+' simulation controls');
  if(show)hideTimer=setTimeout(()=>{if(!studio.matches(':focus-within'))controls(false)},6500);
}
$('#toggle').onclick=()=>{
  if(mirror.dataset.mode==='rest' && studio.inert)approach();
  else controls(studio.inert);
};
$('#toggle').onfocus=()=>{if($('#toggle').matches(':focus-visible'))controls(true)};
$('#close').onclick=()=>controls(false);
$('#replay').onclick=()=>{replay();controls(false)};
$('#swap').onclick=()=>{switchPerson();controls(false)};
$('#power').onclick=()=>{togglePower();controls(false)};
$('#hold').onclick=()=>{sense();controls(false)};
studio.onpointermove=()=>controls(true);
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
  if(e.code==='Space' && studio.contains(document.activeElement))return;
  const fn={Space:togglePower,KeyR:replay,KeyP:switchPerson,KeyS:sense,Escape:()=>controls(false)}[e.code];
  if(fn){e.preventDefault();controls(false);fn()}
});
calendar();
requestAnimationFrame(()=>requestAnimationFrame(()=>{
  if(mirror.dataset.mode==='rest' && !timer)approach();
}));
