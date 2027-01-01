// ==UserScript==
// @name         Poke'Catch 地下、团战、路闪与Mega石助手
// @namespace    pokecatch-ug-helper
// @version      3.16.9
// @description  路闪选路与自动用果（含室内形态遇敌、目标改道记录与无害弹窗自关）、Mega 保底与刷图、团战重抽、未来蛋序、地下 Mega 晶洞与神奇糖果优先、全起点重放和前瞻排班、可选好友借将与一键发车、化石与机台预测、五类挑战配队对比
// @match        https://pokecatch-online.app/*
// @grant        none
// @run-at       document-start
// @updateURL   https://raw.githubusercontent.com/cookie484/pokecatch-userscript/main/pokecatch.user.js
// @downloadURL https://raw.githubusercontent.com/cookie484/pokecatch-userscript/main/pokecatch.user.js
// ==/UserScript==

(function(){
'use strict';
if(location.origin !== 'https://pokecatch-online.app')return;
const RAID_CACHE_KEY ='puh-raid-cache-v1';
const ALLOWED_ORIGIN ='https://pokecatch-online.app';
const FAB_POS_KEY ='puh-fab-pos-v1';
const SHINY_CFG_KEY ='puh-shiny-cfg-v1';
const SHINY_HIST_KEY ='puh-shiny-hist-v2';
const MEGA_CFG_KEY ='puh-mega-cfg-v1';
const UG_CFG_KEY ='puh-ug-cfg-v1';
function loadUgCfg(){
const def ={maxRunMins:180};
try{
const o =JSON.parse(localStorage.getItem(UG_CFG_KEY));
if(!o || typeof o !== 'object')return def;
const m =Number(o.maxRunMins);
return{maxRunMins:Number.isFinite(m)&& m >= 0 ? m:180};
}catch{return def;}
}
function saveUgCfg(cfg){
try{localStorage.setItem(UG_CFG_KEY,JSON.stringify(cfg));}catch{}
}
let snifferActive =true;
let onRaidDataUpdated =null;
const origFetch =typeof window.fetch === 'function' ? window.fetch:null;
function loadRaidCache(){
try{const o =JSON.parse(localStorage.getItem(RAID_CACHE_KEY));return o && typeof o === 'object' ? o:null;}catch{return null;}
}
function saveRaidCache(obj){
try{
if(obj?.days && typeof obj.days === 'object'){
const ks =Object.keys(obj.days).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
if(ks.length > 5){const keep =new Set(ks.slice(-5));for(const k of ks)if(!keep.has(k))delete obj.days[k];}
}
localStorage.setItem(RAID_CACHE_KEY,JSON.stringify(obj));
}catch{}
}
function inspectRaidPayload(raw){
let d =Array.isArray(raw)&& raw.length === 1 ? raw[0]:raw;
if(d && typeof d === 'object' && d.data && typeof d.data === 'object' && !d.days)d =d.data;
if(!d || typeof d !== 'object')return;
if(d.days && typeof d.days === 'object' && !Array.isArray(d.days)){
const ks =Object.keys(d.days).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k));
if(ks.length){
const prev =loadRaidCache();
saveRaidCache({
today:(typeof d.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.today))? d.today:ks.sort().pop(),
from:d.from || prev?.from || null,
days:{...(prev?.days ||{}),...d.days},
draw:d.draw ?? null,drawFrom:d.drawFrom ?? null,
rerolled:d.rerolled ?? null,drawN:d.drawN ?? 0,
capturedAt:Date.now()
});
if(typeof onRaidDataUpdated === 'function')onRaidDataUpdated();
return;
}
}
if(typeof d.draw === 'string' && /^[a-z0-9_-]{3,20}$/i.test(d.draw)&&('rerolled' in d || Object.keys(d).length <= 4)){
const prev =loadRaidCache();
if(prev?.days){
prev.draw =d.draw;if(d.rerolled)prev.rerolled =d.rerolled;prev.capturedAt =Date.now();
saveRaidCache(prev);
if(typeof onRaidDataUpdated === 'function')onRaidDataUpdated();
}
}
}
let offeredCards=new Map(),loanFriends=new Map();
function updateOffers(list){
if(!Array.isArray(list))return;
const cards=new Map();
for(const friend of list){
if(friend?.status!=='accepted'||!friend.uid||!Array.isArray(friend.lend))continue;
for(const card of friend.lend){
if(!card?.u||!card.id||!card.level)continue;
const uid='f:'+friend.uid+':'+card.u;
cards.set(uid,{uid,id:+card.id,level:+card.level,xp:0,rank:+card.rank||0,shiny:!!card.shiny,
sb:card.shiny&&card.sb>=0?+card.sb:undefined,taste:card.taste,lent:{from:friend.uid,u:card.u}});
}
}
offeredCards=cards;
loanFriends=new Map(list.filter(f=>f?.status==='accepted').map(f=>[f.uid,{pts:f.pts,since:f.since,fpIn:f.fpIn}]));
}
const wrappedFetch =origFetch ? function(...args){
if(!snifferActive || location.origin !== ALLOWED_ORIGIN)return origFetch.apply(this,args);
const p =origFetch.apply(this,args);
try{
const url =typeof args[0] === 'string' ? args[0]:(args[0]?.url || '');
let reqUrl =null;
try{reqUrl =new URL(url,location.href);}catch{}
const isTrustedApiHost =!!(reqUrl &&(
reqUrl.origin === ALLOWED_ORIGIN ||
(reqUrl.protocol === 'https:' && /(?:^|\.)supabase\.co$/i.test(reqUrl.hostname))
));
if(isTrustedApiHost && /\/rest\/v1\/rpc\/friends_list$/.test(reqUrl.pathname)){
p.then(res=>res.ok?res.clone().json():null).then(updateOffers).catch(()=>{offeredCards.clear()});
}
if(isTrustedApiHost && /\/rest\/v1\/rpc\/raid_(?:today|reroll)$/.test(reqUrl.pathname)){
p.then(res =>{
if(!res?.ok || !res.clone)return;
if(!(res.headers?.get?.('content-type')|| '').includes('json'))return;
res.clone().json().then(inspectRaidPayload).catch(()=>{});
}).catch(()=>{});
}
}catch{}
return p;
}:null;
if(wrappedFetch){try{window.fetch =wrappedFetch;}catch{}}
function isPokeCatchPage(){
if(document.getElementById('screen-underground')|| document.getElementById('screen-adventure')|| document.getElementById('screen-raid'))return true;
if(/pok[eé]\s*'?catch/i.test(document.title || ''))return true;
if(localStorage.getItem('gachamon-save-v1'))return true;
return [...document.scripts].some(s => /(app|boot)\.[a-f0-9]{6,}\.js/i.test(s.src || '')&& /pokecatch/i.test(s.src || location.hostname));
}
function boot(){
if(!isPokeCatchPage()){
snifferActive =false;
try{if(wrappedFetch && window.fetch === wrappedFetch)window.fetch =origFetch;}catch{}
return;
}
if(!document.getElementById('puh-fab'))initHelper();
}
if(document.readyState === 'loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
else boot();
function initHelper(){
const TYPE_CN ={
normal:'一般',fire:'火',water:'水',electric:'电',grass:'草',ice:'冰',
fighting:'格斗',poison:'毒',ground:'地面',flying:'飞行',psychic:'超能',
bug:'虫',rock:'岩石',ghost:'幽灵',dragon:'龙',dark:'恶',steel:'钢',fairy:'妖精'
};
const TYPE_COLOR ={
normal:'#a8a77a',fire:'#ee8130',water:'#6390f0',electric:'#f7d02c',grass:'#7ac74c',
ice:'#96d9d6',fighting:'#c22e28',poison:'#a33ea1',ground:'#e2bf65',flying:'#a98ff3',
psychic:'#f95587',bug:'#a6b91a',rock:'#b6a136',ghost:'#735797',dragon:'#6f35fc',
dark:'#705746',steel:'#b7b7ce',fairy:'#d685ad'
};
const REGION_CN ={
kanto:'关都',johto:'城都',hoenn:'丰缘',sinnoh:'神奥',unova:'合众',
kalos:'卡洛斯',alola:'阿罗拉',galar:'伽勒尔',paldea:'帕底亚'
};
const STAT_CN ={hp:'HP',atk:'攻击',def:'防御',spa:'特攻',spd:'特防',spe:'速度'};
const THEME_FB ={
flooded:{name:'浸水',icon:'🌊'},volcanic:{name:'火山',icon:'🌋'},
crystal:{name:'水晶',icon:'💎'},dark:{name:'暗影',icon:'🌑'},
ancient:{name:'远古',icon:'🐉'},galleries:{name:'坑道',icon:'⛏️'},
lush:{name:'繁茂',icon:'🌿'},industrial:{name:'工业',icon:'🏭'},
frozen:{name:'冰封',icon:'❄️'},ossuary:{name:'骸骨',icon:'🦴'},
hideout:{name:'巢穴',icon:'🥷'},meteor:{name:'陨石',icon:'☄️'}
};
const FORM_CN ={
'Forme Solaire':'晴天','Forme Eau de Pluie':'雨天','Forme Blizzard':'雪云',
'Forme Attaque':'攻击','Forme Défense':'防御','Forme Vitesse':'速度',
'Cape Sable':'砂土','Cape Déchet':'垃圾','Mer Orient':'东海',
'Forme Chaleur':'加热','Forme Lavage':'清洗','Forme Froid':'结冰','Forme Hélice':'旋转','Forme Tonte':'切割',
'Forme Originelle':'起源','Forme Céleste':'天空','Forme Totémique':'灵兽','Forme Danse':'舞步',
'Kyurem Noir':'暗黑','Kyurem Blanc':'焰白','Forme Été':'夏','Forme Automne':'秋','Forme Hiver':'冬',
'Module Aqua':'水流','Module Choc':'闪电','Module Pyro':'火焰','Module Cryo':'冰冻',
'Méga':'Mega','Méga X':'Mega X','Méga Y':'Mega Y','Méga-X':'Mega X','Méga-Y':'Mega Y',
'Primo':'原始','Femelle':'雌性','Forme Assaut':'刀剑','Forme Parade':'盾牌',
'Forme Déchaînée':'解放','Hoopa Déchaîné':'解放',
'Fleur Jaune':'黄花','Fleur Orange':'橙花','Fleur Bleue':'蓝花','Fleur Blanche':'白花',
'Feu':'火','Eau':'水','Plante':'草','Électrik':'电','Glace':'冰','Combat':'格斗',
'Poison':'毒','Sol':'地面','Vol':'飞行','Psy':'超能','Insecte':'虫','Roche':'岩石',
'Spectre':'幽灵','Dragon':'龙','Ténèbres':'恶','Acier':'钢','Fée':'妖精'
};
const DEFAULT_BLACKLIST =[
'self-destruct','explosion','dream-eater','fissure','guillotine','horn-drill',
'counter','snore','last-resort','focus-punch','fake-out','belch','synchronoise','upper-hand'
];
const STATUS_IMMUNE ={
burn:['fire'],poison:['poison','steel'],freeze:['ice'],
paralysis:[],sleep:[],confusion:[]
};
const STATUS_SIG_CAP =new Set(['spore','sacred-fire','nuzzle','zap-cannon','inferno','dynamic-punch']);
const DEFAULT_CHART ={
normal:{rock:.5,ghost:0,steel:.5},fire:{fire:.5,water:.5,grass:2,ice:2,bug:2,rock:.5,dragon:.5,steel:2},
water:{fire:2,water:.5,grass:.5,ground:2,rock:2,dragon:.5},electric:{water:2,electric:.5,grass:.5,ground:0,flying:2,dragon:.5},
grass:{fire:.5,water:2,grass:.5,poison:.5,ground:2,flying:.5,bug:.5,rock:2,dragon:.5,steel:.5},
ice:{fire:.5,water:.5,grass:2,ice:.5,ground:2,flying:2,dragon:2,steel:.5},
fighting:{normal:2,ice:2,poison:.5,flying:.5,psychic:.5,bug:.5,rock:2,ghost:0,dark:2,steel:2,fairy:.5},
poison:{grass:2,poison:.5,ground:.5,rock:.5,ghost:.5,steel:0,fairy:2},
ground:{fire:2,electric:2,grass:.5,poison:2,flying:0,bug:.5,rock:2,steel:2},
flying:{electric:.5,grass:2,fighting:2,bug:2,rock:.5,steel:.5},
psychic:{fighting:2,poison:2,psychic:.5,dark:0,steel:.5},
bug:{fire:.5,grass:2,fighting:.5,poison:.5,flying:.5,psychic:2,ghost:.5,dark:2,steel:.5,fairy:.5},
rock:{fire:2,ice:2,fighting:.5,ground:.5,flying:2,bug:2,steel:.5},
ghost:{normal:0,psychic:2,ghost:2,dark:.5},dragon:{dragon:2,steel:.5,fairy:0},
dark:{fighting:.5,psychic:2,ghost:2,dark:.5,fairy:.5},
steel:{fire:.5,water:.5,electric:.5,ice:2,rock:2,steel:.5,fairy:2},
fairy:{fire:.5,fighting:2,poison:.5,dragon:2,dark:2,steel:.5}
};
const DEFAULT_LOOT_ITEMS =[
{id:'money',kind:'money',guard:false,w:[800,765,730,709.5,653,617,617]},
{id:'shards',kind:'shards',guard:false,w:[20,20,20,20,20,20,20]},
{id:'rare-candy',kind:'item',guard:true,w:[2,2,6,6,12,12,12]},
{id:'exp-candy-s',kind:'item',guard:true,w:[30,15,5,0,0,0,0]},
{id:'exp-candy-m',kind:'item',guard:true,w:[0,15,15,10,5,0,0]},
{id:'exp-candy-xl',kind:'item',guard:true,w:[0,0,10,15,15,15,15]},
{id:'exp-candy-big',kind:'item',guard:true,w:[0,0,0,0,10,15,15]},
{id:'stone',kind:'item',guard:true,w:[3,3,1.5,1.5,0.5,0.5,0.5]},
{id:'stone2',kind:'item',guard:true,w:[0,2,2,2,0.7,0.7,0.7]},
{id:'evo-item',kind:'item',guard:true,w:[0,0,0.25,0.75,1,1,1]},
{id:'evo-item-sinnoh',kind:'item',guard:true,w:[0,0.3,1.4,2.6,3,3,3]},
{id:'berry',kind:'item',guard:true,w:[8,8,8,4,4,2,2]},
{id:'berry2',kind:'item',guard:true,w:[0,5,10,10,20,20,20]},
{id:'starf-berry',kind:'item',guard:true,w:[0,0,0,0.75,3,4.5,4.5]},
{id:'geode0',kind:'geode',tier:0,guard:true,w:[3.2,2.8,2,2,1,1,1]},
{id:'geode1',kind:'geode',tier:1,guard:true,w:[0.6,2,2.8,3.2,2.8,2.8,2.8]},
{id:'geode2',kind:'geode',tier:2,guard:true,w:[0,0,1,1.6,2.8,3.4,3.4]},
{id:'geode3',kind:'geode',tier:3,guard:true,w:[0,0,0,0,0.9,2.4,2.4]},
{id:'geode4',kind:'geode',tier:4,guard:true,w:[0,0,0,0,0,0.1,0.3]},
{id:'fossil',kind:'fossil',guard:true,w:[0,0,0,2,3,4,4]},
{id:'plate',kind:'plate',guard:true,w:[0,0.15,0.6,0.6,1.2,1.2,1.2]}
];
const compareUg =(a,b)=> b.g4-a.g4 || b.candy-a.candy || b.g3-a.g3 ||
b.floors-a.floors || a.mins-b.mins ||(b.rate||0)-(a.rate||0);
const toRoman =n =>{
if(!n || n <= 0)return '0';
let r ='',v =n;
for(const [k,s] of [[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']])while(v >= k){r += s;v -= k;}
return r;
};
const esc =s => String(s).replace(/[&<>"']/g,c =>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const unescJs =s =>(s || '').replace(/\\u([0-9a-fA-F]{4})/g,(_,h)=> String.fromCharCode(parseInt(h,16))).replace(/\\(["'\\])/g,'$1');
const baseOfId =(id,dex)=>{
if(dex?.[id]?.num)return dex[id].num;
return id > 10000 ? Math.floor(id / 100):id;
};
function extractBlock(text,openIdx,openCh,closeCh){
if(openIdx < 0 || text[openIdx] !== openCh)return '';
let depth =0,q =null,e =false;
for(let i =openIdx;i < text.length;i++){
const c =text[i];
if(q){if(e)e =false;else if(c === '\\')e =true;else if(c === q)q =null;continue;}
if(c === '"' || c === "'" || c === '`'){q =c;continue;}
if(c === openCh)depth++;
else if(c === closeCh && --depth === 0)return text.slice(openIdx,i + 1);
}
return '';
}
function evalLit(lit,sandboxA =null,root ='a'){
if(!lit)return null;
try{
if(sandboxA)return(new Function(root,'e','"use strict"; return (' + lit + ');'))(sandboxA,x => x);
return(new Function('"use strict"; return (' + lit + ');'))();
}catch{
try{return JSON.parse(lit);}catch{return null;}
}
}
function splitTopObjects(slice){
const out =[];let depth =0,q =null,e =false,st =-1;
for(let i =0;i < slice.length;i++){
const c =slice[i];
if(q){if(e)e =false;else if(c === '\\')e =true;else if(c === q)q =null;continue;}
if(c === '"' || c === "'" || c === '`'){q =c;continue;}
if(c === '{'){if(depth === 0)st =i;depth++;}
else if(c === '}' && --depth === 0 && st >= 0){out.push(slice.slice(st,i + 1));st =-1;}
}
return out;
}
function mulberry32(seed){
let a =seed >>> 0;
return function(){
a |= 0;a =(a + 0x6d2b79f5)| 0;
let t =Math.imul(a ^(a >>> 15),1 | a);
t =(t + Math.imul(t ^(t >>> 7),61 | t))^ t;
return((t ^(t >>> 14))>>> 0)/ 4294967296;
};
}
function hashStr(s){
let h =2166136261;
for(let i =0;i < s.length;i++)h =Math.imul(h ^ s.charCodeAt(i),16777619);
return h >>> 0;
}
const CYRB_SEED =[24348,41597,15337,49222];
function cyrb53Roll(str){
let a =1779033703 ^((CYRB_SEED[0] << 16)| CYRB_SEED[1]);
let b =3144134277 ^((CYRB_SEED[2] << 16)| CYRB_SEED[3]);
for(let i =0;i < str.length;i++){
const c =str.charCodeAt(i);
a =Math.imul(a ^ c,2654435761);
b =Math.imul(b ^ c,1597334677);
}
a =Math.imul(a ^(a >>> 16),2246822507)^ Math.imul(b ^(b >>> 13),3266489909);
b =Math.imul(b ^(b >>> 16),2246822507)^ Math.imul(a ^(a >>> 13),3266489909);
return(4294967296 *(2097151 & b)+(a >>> 0))/ 9007199254740992;
}
const fixedRoll =(seedKey,kind,n,salt =0)=> cyrb53Roll(`${seedKey}|${kind}|${n}|${salt}`);
const getSeedKey =save => `${save?.trainer?.since ?? ''}:${save?.trainer?.id ?? ''}`;
const getWildN =save => Number.isFinite(save?.wildN)? save.wildN:Math.max(0,Math.floor(+save?.stats?.battles || 0));
let RISK_REPORT ={safe:true,level:'ok',issues:[],checkedAt:0};
function auditAntiCheat(appText){
const issues =[];
let killAuto =false,killFetch =false;
if(/\bisTrusted\b/.test(appText)){
issues.push('游戏源码新增了 isTrusted 点击来源校验，模拟点击可能被识别（已自动熔断自动切图）');
killAuto =true;
}
const ncIdx =appText.indexOf('native code');
if(ncIdx >= 0){
const winSlice =appText.slice(Math.max(0,ncIdx - 600),Math.min(appText.length,ncIdx + 300));
if(/\bfetch\b/.test(winSlice)){
issues.push('游戏原生防篡改检测列表新增了 fetch（已自动还原 window.fetch 停用团战旁听）');
killFetch =true;
}
if(/\b(?:dispatchEvent|HTMLElement|localStorage|click)\b/.test(winSlice)){
issues.push('游戏原生防篡改检测列表新增了 DOM/存储监控项（已自动熔断自动切图）');
killAuto =true;
}
}
if(/\b(?:puh-fab|puh-mask|GM_info|GM_xmlhttpRequest|tampermonkey|violentmonkey|pokecatch-helper|__pch)\b/i.test(appText)){
issues.push('游戏源码出现针对油猴/脚本/扩展特征的扫描关键词（已自动熔断自动切图）');
killAuto =true;
}
if(!appText.includes('24348,41597,15337,49222')|| !appText.includes('fixedRoll("wild"')){
issues.push('游戏路闪哈希种子或 fixedRoll("wild") 机制已变动，预测可能失效（已自动暂停自动切图）');
killAuto =true;
}
if(/\b(?:wild_open|wildServer|wildOpen)\b/.test(appText)){
issues.push('游戏可能已将路闪判定迁移至服务端（已自动暂停自动切图）');
killAuto =true;
}
if(killFetch){
snifferActive =false;
try{if(wrappedFetch && window.fetch === wrappedFetch && origFetch)window.fetch =origFetch;}catch{}
}
if(killAuto){
try{
const c =loadShinyCfg();
if(c.autoSwitch){c.autoSwitch =false;saveShinyCfg(c);}
const mc =loadMegaCfg();
if(mc.autoFarm){mc.autoFarm =false;saveMegaCfg(mc);}
}catch{}
autoState.activeJob =null;
autoState.armedTargetN =null;
autoState.lastStatus ='🚨 风控变动已自动熔断';
megaAutoState.lastStatus ='🚨 风控变动已自动熔断';
}
RISK_REPORT ={
safe:issues.length === 0,
level:issues.length ? 'danger':'ok',
issues,
killAuto,
killFetch,
checkedAt:Date.now()
};
return RISK_REPORT;
}
let META =null;
function extractI18n(text,byKey,byLower,byId){
if(!text || !/[\u4e00-\u9fff]/.test(text))return;
const addK =(k,v)=>{if(!k || !v || v.length > 32)return;if(!byKey[k])byKey[k] =v;const lk =k.toLowerCase();if(!byLower[lk])byLower[lk] =v;};
let m;
for(const re of [
/[{,\s]["']?(\d{1,6})["']?\s*:\s*\[\s*["']((?:[^"'\\]|\\.)*[\u4e00-\u9fff](?:[^"'\\]|\\.)*)["']/g,
/[{,\s]["']?(\d{1,6})["']?\s*:\s*\{[^{}]{0,80}?\b(?:name|n)\s*:\s*["']((?:[^"'\\]|\\.)*[\u4e00-\u9fff](?:[^"'\\]|\\.)*)["']/g,
/[{,\s]["']?(\d{1,6})["']?\s*:\s*["']((?:[^"'\\]|\\.)*[\u4e00-\u9fff](?:[^"'\\]|\\.)*)["']/g
]){
while((m =re.exec(text))!== null){const id =+m[1],v =unescJs(m[2]);if(id > 0 && id < 100000 && v.length <= 24 && !byId[id])byId[id] =v;}
}
const kvRe =/(?:"((?:[^"\\]|\\.)+)"|'((?:[^'\\]|\\.)+)'|([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_-]*))\s*:\s*(?:"((?:[^"\\]|\\.)*[\u4e00-\u9fff](?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*[\u4e00-\u9fff](?:[^'\\]|\\.)*)')/g;
while((m =kvRe.exec(text))!== null){
const k =unescJs(m[1] || m[2] || m[3]),v =unescJs(m[4] || m[5]);
if(/^\d{1,6}$/.test(k)){const id =+k;if(id > 0 && id < 100000 && !byId[id])byId[id] =v;}else addK(k,v);
}
}
function scanDomNames(map){
try{
document.querySelectorAll('[data-dex][title]').forEach(el =>{
const id =+el.dataset.dex,t =(el.getAttribute('title')|| '').split('·')[0].trim();
if(id > 0 && t && t !== '???' && /[\u4e00-\u9fff]/.test(t)&& t.length <= 24)map[id] =t;
});
}catch{}
return map;
}
const JS_CONTENT_TYPE_RE =/^\s*(?:(?:application|text)\/(?:x-)?javascript|text\/ecmascript|application\/ecmascript)(?:\s*;|$)/i;
function isTrustedGameScriptUrl(rawUrl){
if(!rawUrl || /^data:|^blob:/i.test(rawUrl))return false;
try{
const parsed =new URL(rawUrl,location.href);
return parsed.origin === ALLOWED_ORIGIN && /\.js$/i.test(parsed.pathname);
}catch{return false;}
}
function isJsResponse(res){
if(!res?.ok)return false;
if(res.url && !isTrustedGameScriptUrl(res.url))return false;
const ct =res.headers?.get?.('content-type');
return !ct || JS_CONTENT_TYPE_RE.test(ct);
}
async function timedRead(task,ms,label,controller){
let timer;
try{
return await Promise.race([task,new Promise((_,reject)=>{
timer=setTimeout(()=>{
reject(Error(label+'超时'));
controller?.abort();
},ms);
})]);
}finally{clearTimeout(timer);}
}
async function fetchCached(url,ms,label){
if(!isTrustedGameScriptUrl(url))return '';
try{
if('caches' in window){
const text=await timedRead((async()=>{
const hit=await caches.match(url,{ignoreVary:true});
return isJsResponse(hit)?hit.text():'';
})(),600,'读取浏览器缓存');
if(text)return text;
}
}catch{}
const controller=new AbortController(),f=origFetch||window.fetch;
return timedRead((async()=>{
const r=await f(url,{cache:'force-cache',mode:'same-origin',credentials:'same-origin',signal:controller.signal});
if(!isJsResponse(r))throw Error(label+'响应无效');
return r.text();
})(),ms,label,controller);
}
function calcMovePower(mk,cfg,moves,opts =null){
if(!opts?.learn && cfg.SIGNATURE_POWER?.[mk] != null)return cfg.SIGNATURE_POWER[mk];
if(cfg.MOVE_POWER_OVERRIDES?.[mk] != null)return cfg.MOVE_POWER_OVERRIDES[mk];
const base =moves[mk]?.power || 0;
const mh =cfg.MULTI_HIT?.[mk];
if(mh == null)return base;
if(Array.isArray(mh))return mh.reduce((a,b)=> a + b,0);
if(mh === '2-5'){
const odds =cfg.MULTI_HIT_ODDS || [.35,.35,.15,.15];
return base * odds.reduce((s,p,i)=> s + p *(i + 2),0);
}
return base * mh;
}
function calcMinPower(mk,cfg,moves){
if(cfg.MULTI_HIT?.[mk] === '2-5')return 2 *(moves[mk]?.power || 0);
return calcMovePower(mk,cfg,moves);
}
function calcMoveAcc(mk,cfg,moves,opts =null){
const pwr =calcMovePower(mk,cfg,moves,opts);
const [lo,hi,minAcc] =cfg.ACC_CURVE || [40,150,80];
if(pwr <= 0)return moves[mk]?.acc || 100;
return 100 -(100 - minAcc)* Math.min(1,Math.max(0,pwr - lo)/(hi - lo));
}
function buildAllLearnAll(meta){
const s =meta.rawCfg,h =meta.dex,moves =meta.moves,statusMoves =meta.statusMoves;
const p =mk => s.MOVE_POWER_OVERRIDES?.[mk] ?? calcMovePower(mk,s,moves,{learn:true});
const V ={137:[233],233:[474]};
const evoObj ={};
for(const [k,arr] of Object.entries(meta.evoFull))evoObj[k] =arr.map(x =>({...x}));
for(const [fid,arr] of Object.entries(V)){
if(!evoObj[fid])continue;
const f =evoObj[fid].filter(e => !arr.includes(e.to));
if(f.length)evoObj[fid] =f;else delete evoObj[fid];
}
meta.ugEvos=evoObj;
for(const d of Object.values(h)){
if(d.num===671 && !d.mega)d.learn=d.learn.filter(([,mk])=>mk!=='moonblast');
if(d.num===669 && !d.mega)d.learn=[...d.learn,[36,'giga-drain'],[54,'energy-ball']].filter(([,mk])=>moves[mk]);
}
const Y ={360:[[1,'confusion']],202:[[1,'confusion'],[40,'psychic']],235:[[1,'tackle'],[30,'body-slam']]};
for(const [id,list] of Object.entries(Y)){
if(h[id])h[id].learn =[...h[id].learn,...list.filter(([,mk])=> moves[mk])];
}
const ua ={379:['iron-head'],480:['mystical-power'],481:['mystical-power'],482:['mystical-power'],475:['psycho-cut']};
const Q =new Set([475]),z ={475:['feint','fury-cutter','false-swipe'],491:['hypnosis']};
const ta ={};
for(const [fid,list] of Object.entries(evoObj))for(const e of list)ta[e.to] ??={from:+fid,...e};
for(const [fid,list] of Object.entries(V))for(const tid of list)ta[tid] ??={from:+fid,family:true};
const bl =s.MOVE_BLACKLIST || DEFAULT_BLACKLIST;
const We =id =>{const e =ta[id] ||(!h[id]?.mega && ta[baseOfId(id,h)]);return e ?(e.level > 1 ? e.level:Math.max(20,We(e.from)+ 10)):0;};
const ca =mk => p(mk)> 0 && s.MOVE_POWER_OVERRIDES?.[mk] == null && !bl.includes(mk);
const ea =id =>(ta[id] && h[ta[id].from] ? ea(ta[id].from):id);
const levels={389:{'leaf-storm':70,'wood-hammer':75},475:{'brick-break':46,'leaf-blade':50,'zen-headbutt':54},
579:{'future-sight':60,'hammer-arm':68},503:{megahorn:75},99:{'hammer-arm':52},468:{'aura-sphere':40},110:{'heat-wave':55},491:{'dark-void':28}};
if(s.BASE_STATS){
levels[475]['night-slash']=68;
Object.assign(levels,{6:{"dragon-claw":44,"shadow-claw":55},
254:{"night-slash":70},
655:{"shadow-ball":70},
257:{"flare-blitz":88,"brave-bird":92,"close-combat":96,"high-jump-kick":100},
72571:{"flare-blitz":88,"brave-bird":92,"close-combat":96,"high-jump-kick":100},
181:{"fire-punch":92},
208:{"thunder-fang":89,"ice-fang":93,"fire-fang":97},
229:{"thunder-fang":56},
248:{"thunder-fang":94,"ice-fang":97,"fire-fang":100},
308:{"fire-punch":45,"ice-punch":50,"thunder-punch":55},
310:{"fire-fang":46},
373:{"thunder-fang":65},
445:{"fire-fang":77},
448:{"dark-pulse":43},
74751:{"leaf-blade":50,"night-slash":85},
73831:{"heat-crash":66},
516:{"hydro-pump":65},
168:{megahorn:85},
306:{"head-smash":90},
505:{"double-edge":85},
676:{"double-edge":85}});
}
const allDex =Object.values(h);
const E ={};
for(const M of allDex)for(const [,mk] of M.learn || [])(E[mk] ??= new Set()).add(ea(baseOfId(M.id,h)));
const N =mk =>{
const pwr =p(mk);
if(pwr >=(s.MOVE_FLOOR_FROM || 100)){
const hit =(s.MOVE_LEVELS || [[65,15],[80,30],[95,45],[110,65],[1 / 0,85]]).find(([cap])=> pwr <= cap);
return hit ? hit[1]:0;
}
return 0;
};
for(const M of allDex){
const Ae =mk =>{const mv =moves[mk];return mv ? p(mk)*(mv.cat === 'phys' ? M.stats.atk:M.stats.spa):0;};
const Xe =(M.learn || []).filter(i => !z[M.id]?.includes(i[1])).map(i => [i[0],i[1],M.id]);
const ja =new Set((M.learn || []).map(i => i[1]));
for(let id =M.mega || !ta[M.id] && !M.ownLearn ? baseOfId(M.id,h):M.id,S;(S =ta[id])&& h[S.from];id =S.from){
for(const O of h[S.from].learn || [])if(!ja.has(O[1])&& !Q.has(M.id)){ja.add(O[1]);Xe.push([O[0],O[1],S.from]);}
}
const wt =new Map(Xe.map(i => [i,i[0]]));
for(let i =Xe.length - 1;i >= 0;i--){
if((s.MOVE_RECHARGE || []).includes(Xe[i][1])|| !moves[Xe[i][1]])Xe.splice(i,1);
}
for(const i of Xe)if(i[0] > 0)i[0] =Math.max(i[0],N(i[1]));
const zt ={},ns =new Set();
for(const i of Xe)if(ca(i[1]))(zt[moves[i[1]].type] ??= []).push(i);
for(const list of Object.values(zt)){
const S =[];let O =0;
for(const ee of list.filter(u => u[0] > 0).sort((u,v)=> u[0] - v[0] || Ae(u[1])- Ae(v[1]))){
if(Ae(ee[1])> O){O =Ae(ee[1]);S.push(ee);}
else if((E[ee[1]]?.size || 2)> 1 && !ua[M.id]?.includes(ee[1]))ns.add(ee);
else{
const ue =S.findIndex(g => Ae(g[1])> Ae(ee[1]));
const ve =[...S.slice(ue),ee];
const Ma =ve.map(g => g[0]).sort((x,y)=> x - y);
const $a =[...ve].sort((x,y)=> Ae(x[1])- Ae(y[1])).map(g => [g[1],g[2]]);
ve.forEach((g,idx)=>{g[0] =Ma[idx];[g[1],g[2]] =$a[idx];});
S.push(ee);
}
}
for(const ee of list.filter(u => u[0] === 0).sort((u,v)=> Ae(u[1])- Ae(v[1]))){
const ue =Ae(ee[1]),ve =S.findIndex(g => Ae(g[1])> ue);
const Ma =S[(ve < 0 ? S.length:ve)- 1],$a =ve < 0 ? null:S[ve];
ee[0] =Ma && $a ? Math.round((Ma[0] + $a[0])/ 2):Ma ? Math.min(100,Ma[0] + 5):$a ? Math.max(1,$a[0] - 5):We(ee[2]);
S.splice(ve < 0 ? S.length:ve,0,ee);
}
}
for(const i of Xe)if(i[0] === 0)i[0] =We(i[2]);
for(const i of Xe)i[0] =Math.max(i[0],N(i[1]));
const ls =mk => !bl.includes(mk)&&(p(mk)> 0 || !!statusMoves[mk]);
const Ps =Xe.filter(i => !ns.has(i));
const Is =Ps.filter(i => p(i[1])> 0 && ls(i[1]));
let Gn =0;
for(const i of [...Is].sort((a,b)=> a[0] - b[0] || wt.get(a)- wt.get(b)|| Ae(a[1])- Ae(b[1]))){
if(Gn)i[0] =Math.min(i[0],Gn +(s.MOVE_GAP_MAX || 20));
Gn =i[0];
}
for(const t of new Set(Is.map(x => moves[x[1]].type))){
const S =Is.filter(ee => moves[ee[1]].type === t && ca(ee[1]));
const O =S.map(ee => ee[0]).sort((x,y)=> x - y);
[...S].sort((x,y)=> Ae(x[1])- Ae(y[1])|| x[0] - y[0]).forEach((ee,idx)=>{ee[0] =O[idx];});
}
const Fn =Ps.filter(i => ls(i[1])).sort((a,b)=> a[0] - b[0] ||(p(b[1])> 0)-(p(a[1])> 0)|| Ae(a[1])- Ae(b[1]));
const [fo,Eo] =s.MOVE_STEP || [4,5];
const Jo =idx => fo +((Math.imul(M.id * 64 + idx,2654435761)>>> 16)%(Eo - fo + 1));
const tr =fn =>{let cur =-Infinity;return Fn.map((O,idx)=>(cur =Math.max(O[0],cur + fn(idx))));};
let lr =[];
for(const fn of [Jo,...Array.from({length:fo},(_,k)=>()=> fo - k)]){
lr =tr(fn);if(Math.max(0,...lr)<= 100)break;
}
Fn.forEach((i,idx)=>{i[0] =lr[idx];});
let dr =0;
Fn.forEach((i,idx)=>{
if(p(i[1])> 0){
if(dr && i[0] > dr +(s.MOVE_GAP_MAX || 20))i[0] =Math.max(idx ? Fn[idx - 1][0] + Math.min(fo,i[0] - Fn[idx - 1][0]):0,dr +(s.MOVE_GAP_MAX || 20));
dr =i[0];
}
});
const j =Q.has(M.id)&& ta[M.id] && h[ta[M.id].from]?.learnAll;
if(j){const seen =new Set(Ps.map(x => x[1]));for(const S of j)if(!seen.has(S[1]))Ps.push([S[0],S[1],S[2]]);}
for(const [key,lv] of Object.entries(levels[M.id] ||(M.mega && levels[M.num])||{})){
const row=Ps.find(x=>x[1]===key);
const explicit=!M.mega||!!levels[M.id];
if(row){if(explicit)row[0]=lv;}
else if(explicit||!s.BASE_STATS||!Ps.some(([at,k])=>at<=lv&&ca(k)&&moves[k].type===moves[key].type&&Ae(k)>=Ae(key)))Ps.push([lv,key,M.id]);
}
M.learnAll =Ps.sort((a,b)=> a[0] - b[0]);
}
if(h[213])h[213].learnAll.push([101,'toxic',213]);
moves['become-god'] ={name:'Devenir Dieu',type:'normal',power:999,acc:100,cat:'phys'};
if(h[399])h[399].learnAll.push([101,'become-god',399]);
}
let metaPending=null;
async function loadMeta(force=false,onProgress){
if(!metaPending){
if(META&&!force){scanDomNames(META.domNames);return META;}
if(force)META=null;
const job={stage:'正在定位游戏主文件…'};
metaPending=job;
job.promise=readMeta(stage=>{
job.stage=stage;
job.notify?.(stage);
}).finally(()=>{metaPending=null});
}
if(onProgress){
metaPending.notify=onProgress;
onProgress(metaPending.stage);
}
return metaPending.promise;
}
async function readMeta(progress){
if(new URL(location.href).origin !== ALLOWED_ORIGIN)throw new Error('仅支持在 pokecatch-online.app 运行');
const byKey ={},byLower ={},byId ={},domNames =scanDomNames({}),scannedFiles =[];
let appText ='';
const urlSet =new Set();
for(const s of document.scripts)if(isTrustedGameScriptUrl(s.src))urlSet.add(s.src);
try{
for(const e of performance.getEntriesByType('resource')|| []){
if(isTrustedGameScriptUrl(e.name))urlSet.add(e.name);
}
}catch{}
const isApp =u => /\/app\.[a-z0-9._-]+\.js(?:[?#]|$)/i.test(u);
const pageFiles =[...urlSet];
const selectedApps =new Set(pageFiles.filter(isApp));
const bootUrls=selectedApps.size?[]:pageFiles.filter(u=>/boot(\.[a-z0-9]+)?\.js(?:[?#]|$)/i.test(u));
const cacheTask=timedRead((async()=>{
if(!('caches' in window))return [];
const names=await caches.keys();
const buckets=await Promise.allSettled(names.map(async name=>{
const bucket=await caches.open(name);
return(await bucket.keys()).map(r=>r.url).filter(isTrustedGameScriptUrl);
}));
return buckets.flatMap(r=>r.status==='fulfilled'?r.value:[]);
})(),1200,'读取缓存目录').catch(error=>({error}));
if(bootUrls.length){
progress('正在读取游戏启动文件…');
const boot=await Promise.allSettled(bootUrls.map(u=>fetchCached(u,5000,'游戏启动文件')));
for(const [i,r] of boot.entries()){
if(r.status!=='fulfilled')continue;
for(const m of r.value.match(/["']([^"']*(?:app|lang-zh)[^"']*\.js)["']/gi)||[]){
const url=new URL(m.slice(1,-1),bootUrls[i]).href;
if(!isTrustedGameScriptUrl(url))continue;
if(isApp(url))selectedApps.add(url);
urlSet.add(url);
}
}
if(!selectedApps.size&&boot.some(r=>r.status==='rejected'))throw Error('游戏启动文件读取失败或超时，请刷新游戏后重试');
}
let appUrls=[...selectedApps];
if(!appUrls.length){
progress('正在缓存中查找游戏主文件…');
const cached=await cacheTask;
if(cached.error)throw Error('无法读取游戏缓存目录，请刷新游戏后重试');
appUrls=[...new Set(cached.filter(isApp))];
}
progress('正在读取游戏主文件…');
const skipRe=/supabase|gtag|analytics|cloudflareinsights|plausible|sentry/i;
const mainUrls=appUrls.filter(src=>!skipRe.test(src));
const appTask=(async()=>{
const files=[];
for(let i=0;i<mainUrls.length;i+=2){
const batch=mainUrls.slice(i,i+2);
const texts=await Promise.all(batch.map(src=>fetchCached(src,15000,'游戏主文件')));
texts.forEach((text,j)=>files.push({src:batch[j],text}));
}
return files;
})();
async function loadNames(){
const cached=await cacheTask;
if(!cached.error)for(const url of cached)urlSet.add(url);
const urls=[...urlSet].filter(u=>!isApp(u)&&!bootUrls.includes(u)&&
!skipRe.test(u)&&!/\/vendor-three[.-]/i.test(u))
.sort((a,b)=>Number(/zh-hans/i.test(b))-Number(/zh-hans/i.test(a)));
for(let i=0;i<urls.length;i+=4){
const batch=urls.slice(i,i+4);
const texts=await Promise.allSettled(batch.map(u=>fetchCached(u,3000,'名称文件')));
for(const [j,r] of texts.entries()){
if(r.status!=='fulfilled'||!r.value||!/[\u4e00-\u9fff]/.test(r.value))continue;
extractI18n(r.value,byKey,byLower,byId);
const short=new URL(batch[j]).pathname.split('/').pop();
if(short&&!scannedFiles.includes(short))scannedFiles.push(short);
}
}
}
const namesReady=loadNames().catch(err=>console.warn('[探险] 名称补充失败',err.message));
const fetched=await appTask;
progress('正在校验游戏规则…');
await new Promise(resolve=>setTimeout(resolve,0));
const bundles =[];
for(const it of fetched){
const root=it.text.match(/(?:^|[^\w$.])([A-Za-z_$][\w$]*)\.POKEDEX=\[/)?.[1];
if(root && it.text.includes(root+'.CONFIG={'))bundles.push({...it,root});
}
const current =bundles.find(it=>selectedApps.has(it.src));
if(!current && bundles.length > 1)throw new Error('缓存存在多个游戏版本，无法确认当前主文件，请刷新游戏。');
const bundle=current || bundles[0];
if(!bundle)throw new Error('未找到同时包含图鉴与配置的游戏主文件，请刷新游戏后重试');
let{root}=bundle;
appText=bundle.text;
const verifiedBundles ={
'app.a8d6877e98.js':'a8d6877e98abb0276c9a0520c0fdcd29f847709432fad74938eeda8596b06623',
'app.ce02d6d06a.js':'ce02d6d06a5f00ee9448560c5ab1ab36f78f4e8bd06507600a5c25d2d88a8171',
'app.443c0fff1a.js':'443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682',
'app.a1d85fb417.js':'a1d85fb417e219a91033558c1585adf8fa86c87c79a43aa329e50549142d033f',
[engineRules.game.bundle]:engineRules.game.sha256
};
if(!globalThis.crypto?.subtle)throw Error('浏览器无法核验游戏规则');
const known=Object.values(verifiedBundles).includes(await battleHash(appText));
const blocked={};
let battleText=bundle.text;
let dataRoot=appText.match(/\.\.\.([A-Za-z_$][\w$]*)\.UNOWN\.ids\b/)?.[1] ||
appText.match(/([A-Za-z_$][\w$]*)\.CHANGELOG\?\.\[0\]\?\.title/)?.[1] || root;
if(!known){
const baseline=engineRules.modules;
appText=restoreDataNames(appText,root,dataRoot,baseline);
root=baseline.root;dataRoot=baseline.read;
const result=await moduleRules(appText,root,baseline,blocked);
appText=result.data;
battleText=result.battle;
}
const prefix=root+'.';
const dataBlock=(name,open='{')=>{
const key=prefix+name+'=';
const pos=appText.indexOf(key+open);
return pos<0 ? null:extractBlock(appText,pos+key.length,open,open==='[' ? ']':'}');
};
auditAntiCheat(bundle.text);
progress('正在解析图鉴和战斗数据…');
await new Promise(resolve=>setTimeout(resolve,0));
const stubA ={CHANGELOG:[{title:'v2'}],STORY:{REGIONS:[]}};
const rawCfg=evalLit(dataBlock('CONFIG'),stubA,dataRoot)||{};
const moves=evalLit(dataBlock('MOVES'))||{};
for(const [key,patch] of Object.entries(rawCfg.MOVE_DATA||{}))if(moves[key])Object.assign(moves[key],patch);
const typeChart=evalLit(dataBlock('TYPE_CHART'))|| DEFAULT_CHART;
function mergedData(name){
const data=evalLit(dataBlock(name))||{};
for(const m of appText.matchAll(/Object\.assign\(\s*([\w$]+)\.(HABITATS|ENCOUNTERS)\s*,\s*\{/g)){
if((m[1]!==root && m[1]!==dataRoot)|| m[2]!==name)continue;
Object.assign(data,evalLit(extractBlock(appText,m.index+m[0].length-1,'{','}'))||{});
}
return data;
}
const habitats=mergedData('HABITATS'),encounters=mergedData('ENCOUNTERS');
let storyData ={chapters:[],regions:[],rareWild:{},rareShare:0.03,mewChance:3e-4};
const unown=appText.slice(appText.indexOf(prefix+'UNOWN=function'),appText.indexOf(prefix+'SPECIALS=function'));
const letters=unown.match(/\[\.\.\."([A-Z]+)","!","\?"\]/)?.[1];
const offset=unown.match(/\?(\d+)\+[\w$]+:201\)/)?.[1];
const unownIds=letters&&offset?[201,...Array.from({length:letters.length+1},(_,i)=>Number(offset)+i+1)]:[201];
const storyBody=dataBlock('STORY');
if(storyBody){
const chPos =storyBody.indexOf('CHAPTERS:[');
const rwPos =storyBody.indexOf('RARE_WILD:{');
const regPos =storyBody.indexOf('REGIONS:[');
const mewM =storyBody.match(/\bMEW_CHANCE\s*:\s*([0-9.eE+-]+)/);
const rsM =storyBody.match(/\bRARE_SHARE\s*:\s*([0-9.eE+-]+)/);
const storySandbox ={UNOWN:{ids:unownIds}};
const evalStory =lit =>{
if(!lit)return null;
try{
const scope =new Proxy({[dataRoot]:storySandbox,e:x => x,Math,Object,Array,Number,String,Boolean,Infinity,NaN,undefined},{
has:()=> true,
get:(t,k)=>(k in t ? t[k]:{})
});
return(new Function('__s','with(__s){ return (' + lit + '); }'))(scope);
}catch{return null;}
};
const chapters =chPos >= 0 ?(evalStory(extractBlock(storyBody,chPos + 9,'[',']'))|| []):[];
const rareWild =rwPos >= 0 ?(evalStory(extractBlock(storyBody,rwPos + 10,'{','}'))||{}):{};
const storyRegions =regPos >= 0 ?(evalStory(extractBlock(storyBody,regPos + 8,'[',']'))|| []):[];
storyData ={
chapters,
regions:storyRegions,
rareWild,
rareShare:rsM ? +rsM[1]:0.03,
mewChance:mewM ? +mewM[1]:3e-4
};
}
let statusMoves ={};
const stIdx =appText.indexOf(prefix+'STATUS=function()');
if(stIdx >= 0){
const stHead =appText.slice(stIdx,stIdx + 90);
const stMatch =stHead.match(/\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*\{/);
if(stMatch){
const bracePos =stIdx + stMatch.index + stMatch[0].length - 1;
statusMoves =evalLit(extractBlock(appText,bracePos,'{','}'))||{};
}
}
const saveKey =rawCfg.SAVE_KEY || 'gachamon-save-v1';
const shinyBonus =rawCfg.SHINY_STAT_BONUS ?? 0.1;
const ugRaw =rawCfg.UNDERGROUND ||{};
const ugCfg ={
TEAM:ugRaw.TEAM ?? 3,
PER_DAY:ugRaw.PER_DAY ?? 8,PER_BOUGHT:ugRaw.PER_BOUGHT || [1,1,0],
SLOTS:ugRaw.SLOTS ?? 1,LOOT_MULT:ugRaw.LOOT_MULT ?? 1,
LV0:ugRaw.LV0 ?? 30,STEP:ugRaw.STEP ?? 0.7,
OVER:ugRaw.OVER ?? 0.007,FLOORS:ugRaw.FLOORS ?? 1000,CAMP:ugRaw.CAMP ?? 0.17,
GUARD_EVERY:ugRaw.GUARD_EVERY ?? 10,GUARD_MULT:ugRaw.GUARD_MULT ?? 2,
GUARD_POOL:ugRaw.GUARD_POOL ?? 10,STEP_MS:ugRaw.STEP_MS ?? 2800,
FLOOR_EXTRA:ugRaw.FLOOR_EXTRA ?? 0.83,
DEEP_FROM:ugRaw.DEEP_FROM ?? 200,DEEP_OVER:ugRaw.DEEP_OVER ?? 0.002,
DEEP2_FROM:ugRaw.DEEP2_FROM ?? 250,DEEP2_OVER:ugRaw.DEEP2_OVER ?? 0.003,
FOE_RANKS:ugRaw.FOE_RANKS || null,
EXTRA_FIGHTS:ugRaw.EXTRA_FIGHTS || null,
WALL_MS:ugRaw.WALL_MS ?? 45000,WALL_SLOW:ugRaw.WALL_SLOW || [1.8,1.8,1.2,1],
WALL_DEEP:ugRaw.WALL_DEEP,
WALL_FROM:ugRaw.WALL_FROM ||{25:40000,50:35000,75:30000,100:25000,150:10000},
START_FLOORS:ugRaw.START_FLOORS || [25,50,75,100,150],
START_BONUS:ugRaw.START_BONUS ||{50:1.05,75:1.1,100:1.15,150:1.3},
RANK_MAX:ugRaw.RANK_MAX ?? 5,RANK_STAT:ugRaw.RANK_STAT ?? 1.15,
LOOT:ugRaw.LOOT ||{
BANDS:[1,25,50,75,100,150,200],SHARDS:[1,1,1,1,2,2,2],
MONEY:[150,300,450,600,800,1000,1000],FIGHT:[100,150,200,250,300,350,350],
GUARD_SHARDS:[1,1,1,1,2,3,3],GUARD_MULT:3,WALL_ROLLS:2,GUARD_ROLLS:2,
ITEMS:DEFAULT_LOOT_ITEMS
}
};
const themes =(ugRaw.THEMES || [
{key:'flooded',name:'Inondés',types:['water','grass','electric']},
{key:'volcanic',name:'Volcaniques',types:['fire','rock','ground']},
{key:'crystal',name:'Cristaux',types:['ice','psychic','steel']},
{key:'dark',name:'Obscurs',types:['ghost','dark','poison']},
{key:'ancient',name:'Anciens',types:['dragon','fighting']},
{key:'galleries',name:'Galeries',types:['normal','bug','flying']}
]).map(t =>{
const fb =THEME_FB[t.key];
return{key:t.key,fr:t.name,name:fb?.name || byKey[t.name] || t.name,icon:fb?.icon || '🗺️',types:t.types};
});
const tastesCfg ={MAX:25,CAP:0.2,LIN:0.4,DIS0:0.2,...(rawCfg.TASTES ||{})};
const regions =[];
if(storyData.regions.length){
for(const r of storyData.regions){
if(r?.key && Array.isArray(r.dex)){
regions.push({
...r,key:r.key,name:REGION_CN[r.key] || r.name || r.key,
dex:r.dex,wip:!!r.wip,open:r.open !== false,
chapters:r.chapters || null,mythical:r.mythical || null
});
}
}
}
if(!regions.length){
for(const m of appText.matchAll(/REGIONS:\[/g)){
const blk =extractBlock(appText,m.index + 8,'[',']');
if(blk.includes('"kanto"')&& blk.includes('dex:[')){
for(const o of splitTopObjects(blk)){
const km =o.match(/\bkey:"([^"]+)"/),dm =o.match(/\bdex:\[(\d+),(\d+)\]/);
if(km && dm)regions.push({key:km[1],name:REGION_CN[km[1]] || km[1],dex:[+dm[1],+dm[2]],wip:/\bwip:(?:!0|true)\b/.test(o),open:true});
}
break;
}
}
}
const evoFull=evalLit(dataBlock('EVOLUTIONS'))||{};
const evos ={},preEvos ={};
for(const [f,list] of Object.entries(evoFull)){
const fid =+f,tos =(list || []).map(x => x.to).filter(Boolean);
if(tos.length){evos[fid] =tos;for(const t of tos)(preEvos[t] ||= []).push(fid);}
}
const parent ={};
const findRoot =x =>{if(parent[x] == null)parent[x] =x;while(parent[x] !== x){parent[x] =parent[parent[x]];x =parent[x];}return x;};
for(const [f,tos] of Object.entries(evos))for(const t of tos){const ra =findRoot(+f),rb =findRoot(t);if(ra !== rb)parent[Math.max(ra,rb)] =Math.min(ra,rb);}
await new Promise(resolve=>setTimeout(resolve,0));
const dex ={};let baseCount =0;
const rawDexArr=evalLit(dataBlock('POKEDEX','['))|| [];
if((!rawDexArr.length && !blocked.dispatch)|| !rawCfg.SAVE_KEY)throw new Error('游戏图鉴或存档配置解析失败');
for(const d of rawDexArr){
if(!d || !d.id)continue;
if(rawCfg.BASE_STATS?.[d.id])Object.assign(d.stats,rawCfg.BASE_STATS[d.id]);
const s =d.stats ||{hp:50,atk:50,def:50,spa:50,spd:50,spe:50};
dex[d.id] ={
id:d.id,num:d.id,name:d.name || `#${d.id}`,key:d.key || '',
types:d.types || ['normal'],stats:s,
bst:s.hp + s.atk + s.def + s.spa + s.spd + s.spe,
learn:Array.isArray(d.learn)? d.learn.map(x => x.slice()):[],
captureRate:d.captureRate ?? 45,
legendary:!!d.legendary,mythical:!!d.mythical,baby:!!d.baby,unique:!!d.unique
};
baseCount++;
}
const kalosObj=evalLit(dataBlock('KALOS'),{POKEDEX:rawDexArr},dataRoot);
const femaleForms ={};
const seasonForms ={};
let vivillonZones =[];
let formCount =0,megaCount =0;
const singleBases =new Set();
const fStart =appText.indexOf(prefix+'FORMS=function');
if(fStart >= 0){
const fBody =extractBlock(appText,appText.indexOf('{',fStart),'{','}');
const ownMatch=fBody.match(/\{\s*55501\s*:\s*\[/);
const ownLearn=ownMatch && evalLit(extractBlock(fBody,ownMatch.index,'{','}'));
let megaLearnMap ={};
const mlMatch =fBody.match(/\{\s*7\d{4}\s*:\s*\[/);
if(mlMatch)megaLearnMap =evalLit(extractBlock(fBody,mlMatch.index,'{','}'))||{};
let arrIdx =fBody.indexOf('[{id:35101');
if(arrIdx < 0){
const fm =fBody.match(/=\s*(\[\s*\{\s*id\s*:\s*\d+\s*,\s*base\s*:\s*\d+)/);
if(fm)arrIdx =fm.index + fm[0].indexOf('[');
}
const formsSandbox ={KALOS:kalosObj,POKEDEX:rawDexArr};
const fList =arrIdx >= 0 ? evalLit(extractBlock(fBody,arrIdx,'[',']'),formsSandbox,dataRoot):null;
const zoneIndex =fBody.indexOf('[[[[66603,');
if(zoneIndex >= 0)vivillonZones =evalLit(extractBlock(fBody,zoneIndex,'[',']'))|| [];
if(Array.isArray(fList)){
for(const f of fList){
if(!f || !f.id)continue;
if(f.female)femaleForms[f.base] =f.id;
if(f.season){
seasonForms[f.id] =f.season;
if(!seasonForms[f.base])seasonForms[f.base] ='spring';
}
if(f.evo){
evoFull[f.id] =f.evo;evos[f.id] =f.evo.map(x => x.to);
for(const id of evos[f.id])(preEvos[id] ||= []).push(f.id);
}
const b =dex[f.base];if(!b)continue;
const st =f.stats || b.stats;
let ln =(ownLearn?.[f.id]||b.learn).map(x => x.slice());
if(f.plate && moves.judgment){
const mk =`judgment-${f.plate}`;
moves[mk] ={...moves.judgment,type:f.plate};
ln =ln.map(([lv,mv])=> [lv,mv === 'judgment' ? mk:mv]);
}
const tech =f.techno || f.drive;
if(tech && moves['techno-blast']){
const mk =`techno-blast-${tech}`;
moves[mk] ={...moves['techno-blast'],type:tech};
ln =ln.map(([lv,mv])=> [lv,mv === 'techno-blast' ? mk:mv]);
}
for(const mk of [f.move,...(f.moves || [])].filter(x => x && moves[x]))ln.push([50,mk]);
const isMega =!!f.mega;
if(f.single)singleBases.add(f.base);
if(isMega && Array.isArray(megaLearnMap[f.id])){
for(const pair of megaLearnMap[f.id])if(Array.isArray(pair)&& moves[pair[1]])ln.push(pair.slice());
}
const formLabel =isMega
?(f.tag === 'P' ? 'Primo':(f.tag && f.tag.length > 1 ? `Méga ${f.tag[1]}`:(f.form || 'Méga')))
:(f.plate ?(TYPE_CN[f.plate] || f.plate):(f.form || ''));
dex[f.id] ={
...b,id:f.id,num:f.base,formRegion:f.region,form:formLabel,fullForm:!!f.full,mega:isMega,single:!!f.single,tag:f.tag || '',
types:f.types || b.types,stats:st,
bst:st.hp + st.atk + st.def + st.spa + st.spd + st.spe,
key:f.stats ?(f.slug || b.key):b.key,
slug:f.slug || '',
learn:ln,ownLearn:!!ownLearn?.[f.id],plate:f.plate || null,techno:tech || null
};
formCount++;
if(isMega)megaCount++;
}
for(const sb of singleBases)if(dex[sb])dex[sb].single =true;
}
}
if(dex[201] && unownIds.length>1)unownIds.forEach((id,i)=>{
dex[id]={...dex[201],id,num:201,form:(letters+'!?')[i]};
});
const specialsAt=appText.indexOf(prefix+'SPECIALS=function');
if(specialsAt>=0){
const list=evalLit(extractBlock(appText,appText.indexOf('[',specialsAt),'[',']'))||[];
for(const f of list){
const base=dex[f.base];if(!base)continue;
const stats=f.stats||base.stats;
dex[f.id]={...base,...f,num:f.base,ownLearn:true,name:f.label||f.name||base.name,unique:true,stats,
bst:Object.values(stats).reduce((a,b)=>a+b,0),learn:(f.learn||base.learn).filter(([,k])=>moves[k])};
}
}
for(const id of rawCfg.PENSION?.ONE_ONLY||[])if(dex[id])dex[id].unique=true;
let oneMegaPerTeam =false;
const ugFnIdx =bundle.text.indexOf(prefix+'Underground=function');
if(ugFnIdx >= 0){
const ugBody =extractBlock(bundle.text,bundle.text.indexOf('{',ugFnIdx),'{','}');
oneMegaPerTeam =/teamApart|isMegaMon/.test(ugBody);
}
if(!oneMegaPerTeam && bundle.text.includes('eventTeam')&&(bundle.text.includes('isMegaMon')|| bundle.text.includes('Une seule Méga'))){
oneMegaPerTeam =true;
}
const sinnoh =regions.find(r => r.key === 'sinnoh');
const guardRule ={regionKey:'sinnoh',range:sinnoh ? sinnoh.dex:[387,493]};
const chRegionMap =[];
for(let ci =0;ci < storyData.chapters.length;ci++){
const rk =storyData.chapters[ci]?.reg || 'kanto';
const reg =regions.find(r => r.key === rk)|| regions[0] ||{key:rk,name:REGION_CN[rk] || rk,dex:[1,151]};
chRegionMap[ci] =reg;
for(const step of storyData.chapters[ci].steps || []){
if(step.kind === 'route' && step.indoor == null && ['johto:Sommet','hoenn:Tour Mirage','unova:Tour Dragospire','kalos:Route Victoire','kalos:Route Victoire (sommet)'].includes(rk+':'+step.name))step.indoor =false;
}
}
const megaGems=evalLit(dataBlock('MEGA_GEMS','['))|| [];
const wildDropPos =appText.indexOf('[{gem:"venusaurite"');
const megaWildDrops =wildDropPos >= 0 ?(evalLit(extractBlock(appText,wildDropPos,'[',']'))|| []):[];
const spotDropPos =appText.indexOf('[{gem:"gengarite"');
const megaSpotDrops =spotDropPos >= 0 ?(evalLit(extractBlock(appText,spotDropPos,'[',']'))|| []):[];
const mcRaidPos =appText.indexOf('[{key:"slowbronite"');
const megaRaids =mcRaidPos >= 0 ?(evalLit(extractBlock(appText,mcRaidPos,'[',']'))|| []):[];
const megaData ={
gems:megaGems,
byKey:Object.fromEntries(megaGems.map(g => [g.key,g])),
wildDrops:megaWildDrops,
spotDrops:megaSpotDrops,
raids:megaRaids,
ugKeys:rawCfg.UNDERGROUND?.MEGA_STONES?.KEYS || ['aerodactylite','steelixite','sablenite'],
ugRate:rawCfg.UNDERGROUND?.MEGA_STONES?.RATE ?? 0.1,
spotPity:bundle.text.includes('.qd||=')&& bundle.text.includes('FROM:35,STEP:.005')? 35:
bundle.text.includes('.qd||=')&& bundle.text.includes('FROM:30,STEP:.005')? 31:0,
wildPity:bundle.text.includes('STEP:.005,FROM:{.01:100,.015:75,.03:50}'),
raidInclusive:/\.SHINY_FROM:\w+\.FROM,\w+=\w+\?\w+\.SHINY_STEP:\w+\.STEP;return Math\.min\(1,\w+\+Math\.max\(0,\w+-\w+\+1\)/.test(bundle.text),
calm:bundle.text.includes('MegaChapters.calm'),
chapterCfg:rawCfg.MEGA_CHAPTER ||{GEM:0.03,SHINY:0.1,EVENT:0.075}
};
const missingMap=[];
if(!storyData.chapters.some(ch=>ch?.steps?.length))missingMap.push('章节');
if(!Object.keys(habitats).length)missingMap.push('栖息地');
if(!Object.keys(encounters).length)missingMap.push('遇敌池');
const mapError=missingMap.length ? '无法解析'+missingMap.join('、')+'，已暂停自动切图和发车':'';
const replayCheck={reason:rawCfg.SOLO ? '':'非本地判定版本'};
let replay=rawCfg.SOLO && !mapError ? await undergroundReplay(battleText,current?.src||(!selectedApps.size&&isApp(bundle.src)?bundle.src:null),replayCheck,root,dataRoot):null;
if(blocked.practice)delete replayCheck.practice;
if(blocked.dispatch){replay=null;replayCheck.reason=blocked.dispatch;}
if(!known && !replay)blocked.dispatch=replayCheck.reason || mapError;
const meta ={
namesReady,blocked,saveKey,shinyBonus,version:bundle.text.match(/[\w$]+\.CHANGELOG=\[\{[^}]*?\b(v\d+\.\d+\.\d+)/)?.[1] || '未知',rankStat:ugCfg.RANK_STAT,rankMax:ugCfg.RANK_MAX,
femaleForms,seasonForms,vivillonZones,rawCfg,tastesCfg,typeChart,moves,statusMoves,hasMoves:Object.keys(moves).length>=50,
ugCfg,ugTeamRules:{oneMega:oneMegaPerTeam},
themes,themeMap:Object.fromEntries(themes.map(t => [t.key,t])),
regions,chRegionMap,storyData,habitats,encounters,megaData,
replay,replayCheck,mapError,
slotsGame:blocked.slots ? null:parseSlotsGame(bundle.text),
wildCatch:bundle.text.includes('"wildcatch"')&& Number.isFinite(rawCfg.CAPTURE_MAX)&& Number.isFinite(rawCfg.CAPTURE_BONUS),
evos,preEvos,evoFull,rootOf:id => findRoot(baseOfId(id,dex)),
guardRule,dex,byKey,byLower,byId,domNames,
compiledMoveCache:new Map(),poolCache:new Map(),crnScenarioCache:new Map(),
wildRoutePoolCache:new Map(),chapterClimateCache:new Map(),megaPlanCache:{key:'',plan:null},
statsInfo:{baseCount,formCount,megaCount,moveCount:Object.keys(moves).length,statusCount:Object.keys(statusMoves).length,scannedFiles}
};
await new Promise(resolve=>setTimeout(resolve,0));
buildAllLearnAll(meta);
META=meta;
return meta;
}
function resolveDex(id,meta){
if(meta.dex[id])return meta.dex[id];
const base =baseOfId(id,meta.dex);
if(base !== id && meta.dex[base]){
const b =meta.dex[base];
return(meta.dex[id] ={...b,id,num:base,mega:false,form:`形态${id % 100}`});
}
return null;
}
function unpackSlot(slot){
const z=slot?.res?.lz;
if(!Array.isArray(z)||z.length!==3||typeof z[1]!=='string'||!Array.isArray(z[2]))return slot;
const{lz,...res}=slot.res;
res.loot=z[0]===0?[]:z[1].split('/').map(row=>!row?[]:row.split(',').map(token=>{
const guard=token.endsWith('!'),v=token.slice(1,guard?-1:undefined),[a,b,c]=v.split('.');
const it=token[0]==='m'?{k:'money',n:+v}:token[0]==='s'?{k:'shards',n:+v}:
token[0]==='g'?{k:'geode',t:+v}:token[0]==='i'?{k:'item',id:z[2][+v]}:
token[0]==='p'?{k:'plate',type:a,t:+b}:{k:'fossil',id:+a,lv:+b,reg:c};
if(guard)it.guard=true;
return it;
}));
return{...slot,res};
}
function unpackSave(w){
if(Array.isArray(w?.under?.slots)&& w.under.slots.some(x=>x?.res?.lz))
w={...w,under:{...w.under,slots:w.under.slots.map(unpackSlot)}};
if(!w || typeof w !== 'object' || w.fmt !== 2 || !w.mz)return w;
const mz =w.mz,g ={...w},regs =mz.r || [],whs =mz.w || [];
delete g.mz;delete g.fmt;
g.mons =(mz.m || []).map(x =>{
if(!Array.isArray(x))return x;
const m ={shiny:false};
if(x[0] != null)m.uid =x[0];if(x[1] != null)m.id =x[1];
if(x[2] != null)m.level =x[2];if(x[3] != null)m.xp =x[3];
if(x[4] != null)m.reg =regs[x[4]];if(x[5] != null)m.where =whs[x[5]];
if(/^[0-9a-z]{8}/.test(x[0])&& Number.isSafeInteger(x[6])&& Math.abs(x[6])< 1e15)m.caughtAt =parseInt(x[0].slice(0,8),36)+ x[6];
if(x[7] && typeof x[7] === 'object')Object.assign(m,x[7]);
return m;
});
if(mz.dx === 1 && w.dex){
g.dex ={};
for(const [id,row] of Object.entries(w.dex)){
if(!Array.isArray(row)){g.dex[id] =row;continue;}
const [caught,firstAt,mask,shiny,n] =row;
const regions ={};
regs.forEach((key,i)=>{if(mask &(1 << i))regions[key] =1;});
g.dex[id] ={caught,firstAt,regs:regions,shiny,n};
}
}
if(Array.isArray(mz.s))g.seen=Object.fromEntries([...Object.keys(g.dex||{}),...mz.s].map(id=>[id,true]));
return g;
}
function cachedJson(key){
try{return JSON.parse(localStorage.getItem(key)||'null')}catch(err){console.warn('[探险] 无法读取 '+key,err);return null}
}
const saveCache =new Map();
function readSave(saveKey){
const tryK =k =>{
let r;
try{r =localStorage.getItem(k);}catch{return null;}
if(!r){saveCache.delete(k);return null;}
const cached =saveCache.get(k);
if(cached && cached.raw === r)return cached.val;
let val =null;
try{
const u =unpackSave(JSON.parse(r));
if(Array.isArray(u?.mons))val =Object.freeze(u);
}catch{}
saveCache.set(k,{raw:r,val});
return val;
};
return tryK(saveKey)|| tryK('gachamon-save-v1')||(()=>{throw new Error('未在 localStorage 找到存档 gachamon-save-v1');})();
}
const PARIS_FMT =new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function getParisTime(){
const p =Object.fromEntries(PARIS_FMT.formatToParts(new Date()).map(x => [x.type,x.value]));
const minsLeft =Math.max(0,1440 -(+p.hour * 60 + +p.minute));
return{day:`${p.year}-${p.month}-${p.day}`,minsLeft,hLeft:Math.floor(minsLeft / 60),mLeft:minsLeft % 60};
}
function getMonName(id,meta){
const d =resolveDex(id,meta);if(!d)return `#${id}`;
const b =d.num || id,slug =d.slug || d.key || '',sb =slug.split('-')[0];
if(id===90025||id===90125||id===90225)return meta.byId[id]||meta.byKey[d.name]||({90025:'戴帽子的皮卡丘',90125:'圣诞皮卡丘',90225:'插画家皮卡丘'})[id];
const exact =meta.byId[id] ||(slug ? meta.byKey[slug]:null);
if(exact &&(exact.includes('超级')|| /mega/i.test(exact)|| exact.includes('·')))return exact;
const nm =exact || meta.byId[b] || meta.byKey[d.name] || meta.byKey[d.key] || meta.byKey[sb] ||
meta.byLower[d.name.toLowerCase()] || meta.byLower[slug.toLowerCase()] || meta.byLower[sb.toLowerCase()] || meta.domNames[id] || meta.domNames[b];
const fLabel =d.form ?(FORM_CN[d.form] || meta.byKey[d.form] || d.form):(d.mega ? 'Mega':'');
const suf =fLabel ? `·${fLabel}`:'';
if(nm)return nm + suf;
const en =sb ? sb.replace(/^[a-z]/,c => c.toUpperCase()):'';
return(en && en.toLowerCase()!== d.name.toLowerCase()? `${d.name}/${en}`:d.name)+ suf;
}
function loadShinyCfg(){
const def ={
targets:[],matchFamily:true,autoMissing:true,catchFallback:true,allowBerry:true,
scanRange:5000,warnBefore:50,sound:true,showAll:false,
autoSwitch:false,autoTrigger:50,autoEatStarf:true,autoRazz:true,autoCloseModal:true
};
try{
const o =JSON.parse(localStorage.getItem(SHINY_CFG_KEY));
if(!o || typeof o !== 'object')return def;
return{
...def,...o,
targets:Array.isArray(o.targets)? o.targets.map(Number).filter(n => n > 0):[]
};
}catch{return def;}
}
function saveShinyCfg(cfg){
try{localStorage.setItem(SHINY_CFG_KEY,JSON.stringify(cfg));}catch{}
}
const INDOOR_AREA_RE =/cave|tunnel|tower|mansion|silph|power-plant|well|ruins-of-alph-interior|ice-path|whirl|mortar|falls|dragons-den|seafoam|mt-moon|victory-road|-b?\d+f\b|underground|dojo|rocket-hq|house|lab|department|game-corner|pokemon-center|mt-silver-(?!outside)/;
const INDOOR_BG_RE =/^(cave|gym|pokecenter)/;
const EXCL_ENC_RE =/gift|static|npc-trade|pokeflute|squirt-bottle|roaming|honey-tree|pokemon-ranger|feebas-tile/;
const SEASONS_LIST =['spring','summer','autumn','winter'];
const BURMY_CAPE ={412:{cave:41201,mountain:41201,town:41202}};
function getDayPhaseIdx(ts =Date.now()){
const hr =new Date(ts).getHours();
return hr >= 20 || hr < 8 ? 2:hr >= 10 ? 1:0;
}
const PHASE_KEYS =['morning','day','night'];
const PHASE_LABEL =['🌅 晨 (8-10)','☀️ 昼 (10-20)','🌙 夜 (20-8)'];
function getSeasonKey(ts =Date.now()){
const d =new Date(ts);
const dayNum =Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/ 864e5);
return SEASONS_LIST[Math.floor(dayNum / 3)% 4];
}
function isIndoorRoute(st){
if(!st)return false;
if(typeof st.indoor === 'boolean')return st.indoor;
if(INDOOR_BG_RE.test(st.bg || ''))return true;
return !!(st.areas?.length && st.areas.every(a => INDOOR_AREA_RE.test(a)));
}
function weatherHash(str){
let h =2166136261;
for(let i =0;i < str.length;i++)h =Math.imul(h ^ str.charCodeAt(i),16777619);
h ^= h >>> 16;h =Math.imul(h,2246822507);h ^= h >>> 13;h =Math.imul(h,3266489909);h ^= h >>> 16;
return(h >>> 0)/ 4294967296;
}
function getClimateWeights(st,chIdx,meta){
const wc =meta.rawCfg.WEATHER;
if(!wc)return null;
const base =(typeof st?.climate === 'string' ? wc.CLIMATES?.[st.climate]:st?.climate)|| wc.CLIMATES?.[st?.bg];
if(!base)return null;
const rk =meta.chRegionMap[chIdx]?.key;
const off =rk && wc.REGION_OFF?.[rk],rw =rk && wc.REGION_WEIGHTS?.[rk];
if(!off && !rw)return base;
const out ={...base};
for(const k of off || [])delete out[k];
for(const m of [rw?.all,rw?.[st.bg]])for(const [k,v] of Object.entries(m ||{}))if(out[k])out[k] *= v;
return Object.keys(out).length ? out:null;
}
function getRouteWeather(st,chIdx,slotIdx,phaseIdx,meta){
const wc =meta.rawCfg.WEATHER;
if(!wc || isIndoorRoute(st))return null;
const ch =meta.storyData.chapters[chIdx];
if(ch?.weather && st.name !== 'Parc de la pension'){
return Array.isArray(ch.weather)? ch.weather[slotIdx % ch.weather.length]:ch.weather;
}
const clim =getClimateWeights(st,chIdx,meta);
if(!clim)return null;
const key =st.name !== 'Parc de la pension' ? `ch${chIdx}`:st.name;
let pool =clim;
if(key !== st.name){
const cache =meta.chapterClimateCache ||(meta.chapterClimateCache =new Map());
let agg =cache.get(chIdx);
if(agg === undefined){
const sum ={};
for(const s2 of ch?.steps || []){
if(s2.kind !== 'route' || s2.indoor)continue;
for(const [k,v] of Object.entries(getClimateWeights(s2,chIdx,meta)||{}))sum[k] =(sum[k] || 0)+ v;
}
agg =Object.keys(sum).length ? sum:null;
cache.set(chIdx,agg);
}
if(agg)pool =agg;
}
let streak =0;
while(streak < 64 && weatherHash(`${key}|${slotIdx - streak}`)< wc.CHANCE)streak++;
if(streak % 2 === 0)return null;
const isNight =phaseIdx === 2;
const entries =Object.entries(pool).filter(([k])=> !(isNight && wc.TYPES?.[k]?.daylight));
if(!entries.length)return null;
const sum =entries.reduce((s,[,v])=> s + v,0);
let pick =weatherHash(`${slotIdx}|${key}`)* sum,chosen =entries[0][0];
for(const [k,v] of entries)if((pick -= v)<= 0){chosen =k;break;}
const ok =k => clim[k] && !(isNight && wc.TYPES?.[k]?.daylight);
return ok(chosen)? chosen:((wc.TRANSLATE?.[chosen] || []).find(ok)|| null);
}
function spotHash(n){
n =Math.imul(n ^(n >>> 16),2146121005);
n =Math.imul(n ^(n >>> 15),2221713035);
return((n ^(n >>> 16))>>> 0)/ 4294967296;
}
const spotMemo =new Map();
function getDailySpotZone(spot,parisDayNum){
const fromDay =spot.rare && Math.floor(Date.parse(spot.from)/ 864e5);
if(!spot.rare || parisDayNum < fromDay)return spot.zones[(Math.imul(parisDayNum,2654435761)>>> 0)% spot.zones.length];
let st =spotMemo.get(spot);
if(!st){
const [lo,hi] =spot.gap;
const common =spot.zones.filter(z => !spot.rare.some(r => r.includes(z)));
st ={days:[],lo,hi,common,round:[],seen:0,at:spot.rare.map(()=> 0),next:spot.rare.map((_,i)=> fromDay + 2 + i * 3)};
spotMemo.set(spot,st);
}
while(st.days.length <= parisDayNum - fromDay){
const cur =fromDay + st.days.length;
const ri =st.next.indexOf(cur);
if(ri >= 0){
const arr =spot.rare[ri],idx =st.at[ri]++;
st.days.push(arr[idx % arr.length]);
let nxt =cur + st.lo + Math.floor(spotHash(ri * 7919 + idx * 104729 + 1)*(st.hi - st.lo + 1));
if(st.next.includes(nxt))nxt +=(nxt - cur < st.hi ? 1:-1);
st.next[ri] =nxt;
}else{
if(!st.round.length){
const rd =Math.floor(st.seen / st.common.length),arr =[...st.common];
for(let i =arr.length - 1;i > 0;i--){const j =Math.floor(spotHash(rd * 31337 + i * 7 + 2)*(i + 1));[arr[i],arr[j]] =[arr[j],arr[i]];}
if(arr[0] === st.days[st.days.length - 1] && arr.length > 1)[arr[0],arr[1]] =[arr[1],arr[0]];
st.round =arr;
}
st.seen++;st.days.push(st.round.shift());
}
}
return st.days[parisDayNum - fromDay];
}
const habitatKeyOf =st => st?.habitat ? st.habitat:(st?.areas?.length ? `${st.name}|${st.areas.join('+')}`:(st?.species?.length ? `${st.name}|species`:null));
const zoneMatch =(a,b)=> a === b ||(!!b && b.startsWith(a + '|'));
function getHabitatDef(st,parisDayNum,meta){
const key =habitatKeyOf(st);
let baseHab =key ? meta.habitats?.[key]:null;
const safari =meta.rawCfg.SAFARI_DAYS;
if(baseHab && safari?.types?.length && zoneMatch(safari.zone,key)){
const type =safari.types[parisDayNum % safari.types.length];
baseHab =Object.fromEntries(Object.entries(baseHab).map(([k,v])=>[k,k !== 'lv' && v && typeof v === 'object' && !Array.isArray(v)?
Object.fromEntries(Object.entries(v).filter(([id])=>meta.dex[id]?.types.includes(type))):v]));
}
if(!baseHab)return null;
const cfg =meta.rawCfg;
const extras =[
...(cfg.DAILY_SPOTS || []).filter(sp => zoneMatch(getDailySpotZone(sp,parisDayNum),key)),
...Object.entries(cfg.ZONE_EXTRAS ||{}).filter(([k])=> zoneMatch(k,key)).map(([,v])=> v)
];
if(!extras.length)return baseHab;
const base ={...(baseHab.base ||{})};
const sumW =Object.values(baseHab.base ||{}).reduce((a,b)=> a + b,0);
const allow =[],conditions ={};
for(const ex of extras){
const pool =ex.pool ||{[ex.id]:1};
const pSum =Object.values(pool).reduce((a,b)=> a + b,0);
const addW =sumW * ex.share /(1 - ex.share);
for(const [idStr,w] of Object.entries(pool)){
const cid =BURMY_CAPE[idStr]?.[st.bg] ?? +idStr;
base[cid] =Math.round(((base[cid] || 0)+ addW * w / pSum)* 100)/ 100;
if(ex.babies)allow.push(cid);
}
for(const [key,changes] of Object.entries(ex.when ||{})){
const weights =conditions[key] ||={...baseHab[key]};
for(const [id,w] of Object.entries(changes))weights[id] =Math.round(((weights[id] || 0)+ addW*w/pSum)*100)/100;
}
}
return{...baseHab,...conditions,base,allow};
}
function buildHabitatPool(hab,st,chIdx,phaseIdx,weather,seasonKey,gifts,meta){
const reg =meta.chRegionMap[chIdx] || meta.regions[0];
const maxId =reg?.dex?.[1] ?? 151;
const isIndoor =isIndoorRoute(st);
const pk =PHASE_KEYS[phaseIdx];
const active =new Set();
if(!isIndoor){
active.add(pk);
if(pk === 'morning')active.add('day');
if(weather)active.add(weather);
if(seasonKey)active.add(seasonKey);
}
const seasonSet =new Set(SEASONS_LIST);
const seasonOf =id => meta.seasonForms?.[+id] || null;
const hourOf =id =>(+id === 550 ? 'night':+id === 55001 ? 'day':null);
const seasonMatch =id =>(seasonKey && seasonOf(id))? seasonKey:null;
const dayPhase =pk === 'night' ? 'night':'day';
const condMatch =(k,idStr)=> active.has(k)||(seasonSet.has(k)&& k === seasonMatch(idStr))||(k === dayPhase && !!hourOf(idStr));
const fn =hab.base ||{};
const ao ={...fn};
const blocked =new Set();
const zeroed =new Set();
for(const [k,obj] of Object.entries(hab)){
if(k.startsWith('quest:')&& !gifts?.[k.slice(6)]){
for(const idStr of Object.keys(obj ||{}))blocked.add(+idStr);
}
}
for(const [k,obj] of Object.entries(hab)){
if(k === 'base' || k === 'lv' || k === 'allow' || k.startsWith('quest:'))continue;
for(const [idStr,val] of Object.entries(obj ||{})){
if(!condMatch(k,idStr))continue;
if(val === 0)zeroed.add(idStr);
ao[idStr] =fn[idStr] > 0 ? ao[idStr] * val / fn[idStr]:val;
}
}
const seasonMap ={};
const activeSeason =SEASONS_LIST.find(s => active.has(s));
for(const sk of SEASONS_LIST){
for(const [idStr,val] of Object.entries(hab[sk] ||{}))if(val > 0)(seasonMap[idStr] ||= []).push(sk);
}
for(const [idStr,sks] of Object.entries(seasonMap)){
const effSeason =activeSeason || seasonMatch(idStr);
if(effSeason && !sks.includes(effSeason))zeroed.add(idStr);
}
for(const idStr of zeroed)ao[idStr] =0;
const levels =buildAreaPool(st.areas,st.lv,phaseIdx,meta,chIdx);
const base =levels.filter(e => basePreEvoId(e.id,meta)=== e.id);
const fallback =base.length ? base:levels;
const range =id =>{
const own =levels.filter(e => e.id === id);
const pool =own.length ? own:fallback;
let depth =0,cur =id;
while(meta.preEvos[cur]?.length && !meta.dex[meta.preEvos[cur][0]]?.baby){depth++;cur =meta.preEvos[cur][0];}
const plus =hab.lv?.[id] ?? depth *(meta.rawCfg.WILD_EVOLVED_LEVELS || 0);
return ['min','max'].map((key,i)=> Math.min(100,plus +(pool.length ?
(i ? Math.max:Math.min)(...pool.map(e => e[key])):(st.lv?.[i] ?? [2,5][i]))));
};
const allow =hab.allow || [],out =[];
for(const [idStr,w] of Object.entries(ao)){
const id =+idStr;
if(!(w > 0)|| blocked.has(id))continue;
const d =resolveDex(id,meta);
if(!d || d.legendary || d.mythical)continue;
if(d.baby && !allow.includes(id))continue;
const bId =baseOfId(id,meta.dex);
if(bId > maxId)continue;
let actual =id,[min,max] =range(actual);
while(meta.preEvos[actual]?.length){
const prev =meta.preEvos[actual][0],rule =meta.evoFull[prev]?.find(e => e.to === actual);
if(meta.dex[prev]?.baby || !(rule?.level > 1 && max < rule.level))break;
actual =prev;
[min,max] =range(actual);
}
const old =out.find(e => e.id === actual);
if(old){old.w += w;old.min =Math.min(old.min,min);old.max =Math.max(old.max,max);}
else out.push({id:actual,min,max,w});
}
return out;
}
function isRegionShinyDone(reg,save,meta){
if(!reg?.dex)return false;
const seen =new Set();
for(const id of Object.keys(save.dex ||{})){
const d =meta.dex[id];
if(save.dex[id] && d && !d.mega)seen.add(d.num);
}
return Object.values(meta.dex).every(d => d.id !== d.num || d.id < reg.dex[0] || d.id > reg.dex[1] || seen.has(d.id));
}
function regionDone(save,meta,key){
const list =meta.storyData.chapters,adv =save.adv ||{};
const indexes =list.map((c,i)=>(c.reg || 'kanto')=== key ? i:-1).filter(i => i >= 0);
const last =indexes.filter(i => list[i].league).at(-1)?? indexes.at(-1);
if(last == null)return false;
const gyms =list[last].steps.filter(s => s.kind === 'gym');
const badge =gyms.find(s => s.champion)?.badge,leader =gyms.at(-1)?.leader;
return adv.unlocked > last || !!(badge && adv.badges?.includes(badge))||
!!(last === list.length - 1 && leader && adv.paidLeaders?.[last + ':' + leader]);
}
const kalosCleared =(save,meta)=>regionDone(save,meta,'kalos');
function regionOpen(save,r){
return r.open || !!save.travel?.to?.includes(r.key);
}
function regionUnlocked(save,meta,key){
const first =meta.chRegionMap.findIndex(r=>r.key===key);
return first>=0 && regionOpen(save,meta.chRegionMap[first])&& save.adv?.unlocked>=first;
}
function routeBand(ci,st,meta){
if(st.lv)return st.lv;
const list =meta.storyData.chapters,reg =meta.chRegionMap[ci];
const ace =i =>{
if(!reg?.ace || meta.chRegionMap[i] !== reg)return null;
const n =list.slice(0,i).filter((c,j)=> meta.chRegionMap[j] === reg && c.ace == null).length;
return list[i].ace ??(reg.ace[0] + reg.ace[1]*n +(list[i].aceUp || 0));
};
const end =ace(ci),band =list[ci].lv ||(end == null ? null:[ace(ci-1)??(reg.base || 0)+2,end-1]);
if(!band)return null;
const steps =list[ci].steps.filter(s => s.kind === 'route'),index =steps.indexOf(st);
const at =i => Math.round(band[0] +(band[1]-band[0])/steps.length*i);
return [at(index),Math.max(at(index)+1,at(index+1))];
}
function basePreEvoId(id,meta){
let cur =id;
for(let guard =0;guard < 5;guard++){
const pre =meta.preEvos[cur]?.[0];
if(!pre || meta.dex[pre]?.baby)break;
cur =pre;
}
return cur;
}
function buildAreaPool(areas,lvBand,phaseIdx,meta,ci){
const offset =meta.chRegionMap[ci]?.offset || 0;
const encMap =meta.encounters ||{},tw =meta.rawCfg.TIME_WEIGHTS ||{};
const rwMap =meta.storyData.rareWild ||{},rareShare =meta.storyData.rareShare ?? 0.03;
const out =[];
for(const area of areas || []){
const list =encMap[area] || [];
const allStatic =list.length > 0 && list.every(e => /static/.test(e[4] || ''));
const indoor =INDOOR_AREA_RE.test(area);
for(const row of list){
const [id,mn,mx,wt,method,tArr] =row;
if(!meta.dex[id] || meta.dex[id].legendary || meta.dex[id].mythical || meta.dex[id].baby)continue;
if(EXCL_ENC_RE.test(method || '')&& !/walk|surf|rod/.test(method || '')&& !(allStatic && /static/.test(method || '')))continue;
if(mx >= 100)continue;
let w =indoor ?(tArr ? Math.max(...tArr):wt):(tArr ? tArr[phaseIdx]:(tw[id] ? wt * tw[id][phaseIdx]:wt));
if(!w || w <= 0)continue;
const isWalk =/walk/.test(method || '');
if(/rod/.test(method || '')&& !isWalk && !/surf/.test(method || ''))w *= 0.15;
else if(/surf/.test(method || '')&& !isWalk)w *= 0.5;
else if(/headbutt|rock-smash/.test(method || '')&& !isWalk)w *= 0.25;
out.push({id,min:lvBand ? lvBand[0]:Math.min(100,mn+offset),max:lvBand ? lvBand[1]:Math.min(100,mx+offset),w});
}
}
const rares =(areas || []).flatMap(a => rwMap[a] || []);
if(out.length && rares.length){
const sumW =out.reduce((s,x)=> s + x.w,0);
for(const r of rares){
const raw =typeof r === 'number' ? r:r.id;
const id =lvBand ? stageIds(raw,(lvBand[0]+lvBand[1])/2,ci,meta).at(-1):raw;
const share =r.final != null && id !== raw && !meta.evos[id]?.length ? r.final:(r.share ?? rareShare);
out.push({id,min:Math.min(...out.map(x=>x.min)),max:Math.max(...out.map(x=>x.max)),w:sumW*share});
}
}
const seen =new Set(out.map(x => x.id));
const extra =[];
for(const item of out){
const pre =basePreEvoId(item.id,meta);
if(pre !== item.id && !seen.has(pre)&& !meta.dex[pre]?.legendary && !meta.dex[pre]?.mythical){
seen.add(pre);
item.w /= 2;
extra.push({...item,id:pre});
}
}
return out.concat(extra);
}
function stageIds(id,lv,ci,meta){
const ids =[id],limit =meta.chRegionMap[ci]?.dex[1] ?? 151;
while(ids.length < 3){
const step =meta.evoFull[ids.at(-1)]?.find(x => x.level && x.level <= lv && baseOfId(x.to,meta.dex)<= limit);
if(!step)break;
ids.push(step.to);
}
return ids;
}
function wildTier(id,meta){
if(!meta.tierCache){
const shares ={},mega ={},familyPeak ={};
for(const h of Object.values(meta.habitats)){
for(const [key,changes] of Object.entries(h)){
if(key === 'lv' || key.startsWith('quest:'))continue;
const weights ={...h.base,...changes},total =Object.values(weights).reduce((a,b)=>a+b,0);
for(const [s,w] of Object.entries(weights)){
const b =baseOfId(+s,meta.dex);
if(total && w > 0)shares[b] =Math.max(shares[b] || 0,100*w/total);
}
}
}
for(const d of Object.values(meta.dex)){
if(d.mega)mega[d.num] =Math.max(mega[d.num] || 0,d.bst >= 600 ? 2:1);
if(d.id === d.num && !d.legendary && !d.mythical){
const root =basePreEvoId(d.id,meta);
familyPeak[root] =Math.max(familyPeak[root] || 0,d.bst);
}
}
meta.tierCache ={shares,mega,familyPeak,values:{}};
}
const{shares,mega,familyPeak,values}=meta.tierCache;
id =baseOfId(id,meta.dex);
if(values[id] != null)return values[id];
const d =meta.dex[id];
if(!d)return 0;
if(d.unique)return 4;
if(d.legendary || d.mythical)return 3;
if(d.baby)return Math.min(d.captureRate <= 45 ? 2:d.captureRate <= 120 ? 1:0,...(meta.evos[id] || []).map(v=>wildTier(v,meta)));
const prev =meta.preEvos[id]?.[0],hasPrev =prev && !meta.dex[prev]?.baby;
let share =shares[id] || 0;
for(let i=id;meta.preEvos[i]?.length && !meta.dex[meta.preEvos[i][0]]?.baby;){
i =meta.preEvos[i][0];share =Math.max(share,shares[i] || 0);
}
const root =basePreEvoId(id,meta);
const peak =Math.max(d.bst,familyPeak[root] || 0);
const bst =Math.max(d.bst,peak-100);
const sum =(share >= 15 ? 0:share >= 5 ? 1:2)+(bst >= 500 ? 2:bst >= 400 ? 1:0);
return values[id] =Math.max(sum >= 3 ? 2:sum === 2 ? 1:0,hasPrev ? Math.max(1,Math.min(2,wildTier(prev,meta))):0,meta.rawCfg.TIER_MIN?.[id] || 0,mega[id] || 0);
}
function stageOdds(id,lv,ci,ctx,meta){
const ids =stageIds(id,lv,ci,meta);
const weights =ids.map((v,i)=> meta.rawCfg.STAGE_ODDS[i]);
const sum =weights.reduce((a,b)=>a+b,0),reg =meta.chRegionMap[ci].key;
const parts =ids.map((v,i)=>{
const tier =ctx.rare && meta.rawCfg.TIERS[wildTier(v,meta)]?.key;
const mult =!ctx.rare ? 1:ctx.rare.only ? +(tier === ctx.rare.only):tier === ctx.rare.tier ? ctx.rare.mult:1;
return{id:v,p:weights[i]/sum*mult*(ctx.dex?.[v]?.regs?.[reg] ? 1:ctx.dexMult)};
});
const scale =parts.reduce((a,b)=>a+b.p,0);
parts.forEach((v,i)=> v.p =scale ? v.p/scale:weights[i]/sum);
return{parts,scale};
}
function getFallbackSeen(reg,ci,phaseIdx,meta){
const cache =(meta.fallbackSeenCache ||= new Map());
const key =`${reg.key}|${phaseIdx}`;
let st =cache.get(key);
if(!st){st ={nextCi:0,cur:new Set(),byCi:new Map()};cache.set(key,st);}
if(st.byCi.has(ci))return st.byCi.get(ci);
for(let i =st.nextCi;i <= ci;i++){
if(meta.chRegionMap[i] === reg){
for(const step of meta.storyData.chapters[i].steps){
if(step.pool){
for(const e of step.pool)st.cur.add(e.id);
}else if(step.species && step.lv){
for(const id of step.species)if(!meta.dex[id]?.baby)st.cur.add(id);
}else{
for(const e of buildAreaPool(step.areas,step.lv,phaseIdx,meta,i))st.cur.add(e.id);
}
}
}
st.byCi.set(i,new Set(st.cur));
}
st.nextCi =Math.max(st.nextCi,ci + 1);
return st.byCi.get(ci);
}
function fallbackPool(st,ci,ctx,weather,meta){
const raw =step => step.pool ||(step.species && step.lv ?
step.species.filter(id=>!meta.dex[id]?.baby).map(id=>({id,min:step.lv[0],max:step.lv[1],w:1})):null);
const cfg =meta.rawCfg.CONDITIONAL_WILD,reg =meta.chRegionMap[ci];
const effects =meta.rawCfg.WEATHER?.TYPES?.[weather]?.encounters ||{};
let pool =raw(st)|| buildAreaPool(st.areas,st.lv,ctx.phaseIdx,meta,ci);
if(!pool.length)return pool;
pool =pool.map(x=>({...x,w:(meta.dex[x.id]?.types || []).reduce((w,t)=>w*(effects[t]??1),x.w)}));
if(!cfg || !st.bg)return pool;
const total =pool.reduce((s,x)=>s+x.w,0),min =Math.min(...pool.map(e=>e.min)),max =Math.max(...pool.map(e=>e.max));
const active =[PHASE_KEYS[ctx.phaseIdx],weather],seen =getFallbackSeen(reg,ci,ctx.phaseIdx,meta);
for(const rule of cfg.RULES){
if(rule.area ? !st.areas?.includes(rule.area):rule.place ? rule.place !== st.name:isIndoorRoute(st)|| rule.bg && rule.bg !== st.bg)continue;
const on =rule.when.every(k=>active.includes(k));
if(on && rule.drop)for(const x of pool)if(rule.drop.includes(x.id))x.w *= cfg.DROP;
for(const [base,share] of rule.add || []){
const id =rule.evolve ? stageIds(base,(min+max)/2,ci,meta).at(-1):base,d =meta.dex[id];
if(id <= reg.dex[1] && d && !d.baby && !d.legendary && !d.mythical &&(rule.only || seen.has(id)))pool.push({id,min,max,w:total*share*(on ? 1:cfg.OFF)});
}
}
return pool;
}
function getChapterWildRoutes(chIdx,ctx,meta){
const{phaseIdx,weatherSlot,seasonKey,parisDayNum,gifts,giftsSig}=ctx;
const ck =chIdx + '|' + ctx.signature;
if(meta.wildRoutePoolCache.size > 600)meta.wildRoutePoolCache.clear();
if(meta.wildRoutePoolCache.has(ck))return meta.wildRoutePoolCache.get(ck);
const ch =meta.storyData.chapters[chIdx];
if(!ch || ch.league){meta.wildRoutePoolCache.set(ck,[]);return [];}
const reg =meta.chRegionMap[chIdx] || meta.regions[0];
const routes =[];
let wildBefore =0;
const isNight =phaseIdx === 2;
for(const step of ch.steps || []){
if(step.kind !== 'route' ||(step.tide &&(step.tide === 'low')!== ctx.lowTide))continue;
const st ={...step,lv:routeBand(chIdx,step,meta),pool:step.wild ? null:step.pool};
if(st.kind === 'route' &&((st.night && !isNight)||(st.day && isNight)))continue;
if(st.kind !== 'route')continue;
const wCount =Math.max(0,+st.wild || 0);
if(!wCount)continue;
const raid =ctx.kalos && chIdx<=ctx.unlocked && meta.megaData.raids.find(r=>r.reg===reg.key && r.chapter===ch.name && r.when && r.at.includes(st.name));
let weather =getRouteWeather(st,chIdx,weatherSlot,phaseIdx,meta);
if(!isIndoorRoute(st)&& !ch.weather && st.name!=='Parc de la pension'){
if(ctx.roaming[chIdx])weather =ctx.roaming[chIdx];
else if(raid && isMegaRaidActiveAt(raid,chIdx,step,weatherSlot,phaseIdx,meta,ctx.roamWindows))weather =raid.when;
else if(raid && meta.megaData.calm && raid.when===weather)
weather =({storm:'rain',blizzard:'snow'})[weather] || weather;
}
let pool =null;
const hab =getHabitatDef(st,parisDayNum,meta);
if(hab){
const hp =buildHabitatPool(hab,st,chIdx,phaseIdx,weather,seasonKey,gifts,meta);
if(hp.length)pool =hp;
}
if(!pool)pool =fallbackPool(st,chIdx,ctx,weather,meta);
const unweighted =pool;
if(ctx.rare || ctx.dexMult > 1){
const adjusted =pool.map(e=>({...e,w:e.w*stageOdds(e.id,e.max,chIdx,ctx,meta).scale}));
if(adjusted.some(e=>e.w > 0))pool =adjusted;
}
if(pool && pool.length){
const totalW =pool.reduce((s,x)=> s + x.w,0);
routes.push({
chIdx,chName:ch.name || `第${chIdx + 1}章`,
regKey:reg.key,regName:reg.name,mythical:reg.mythical || null,
routeName:st.name || '野外路线',weather,stepIndex:ch.steps.indexOf(step),
kStart:wildBefore,kEnd:wildBefore + wCount - 1,wildCount:wCount,
veil:st.veil && !gifts[st.veil.after] ? st.veil:null,
vivZone:ctx.vivZone,conditions:isIndoorRoute(st)? []:[phaseIdx === 2 ? 'night':'day',weather,seasonKey],
pool,totalW,unweighted,indoor:isIndoorRoute(st),
buffs:{rare:ctx.rare,dexMult:ctx.dexMult,dex:ctx.dexMult > 1 ? ctx.dex:null}
});
}
wildBefore += wCount;
}
meta.wildRoutePoolCache.set(ck,routes);
return routes;
}
function rollSpeciesInRoute(seedKey,n,route,meta,node =null){
let salt =0;
const next =()=> fixedRoll(seedKey,'wildsp',n,salt++);
const pick =pool =>{
let roll =next()*pool.reduce((s,e)=>s+e.w,0);
const e =pool.find(x=>(roll-=x.w)<=0)|| pool[0];
return{id:e.id,level:e.min+Math.floor(next()*(e.max-e.min+1))};
};
const form =id=>{
if(id === 666 && meta.vivillonZones.length){
const zone =meta.vivillonZones.find(x=>x[2] === route.vivZone)||
meta.vivillonZones.find(x=>x[1].test(Intl.DateTimeFormat().resolvedOptions().timeZone));
const u =fixedRoll(seedKey,'vivillon',n,0);
const group =zone[0][u < .6 ? 0:u-.6 < .3 ? 1:2];
return group[Math.floor(fixedRoll(seedKey,'vivillon',n,1)*group.length)];
}
return meta.femaleForms[id] && fixedRoll(seedKey,'female',n,0)< .5 ? meta.femaleForms[id]:id;
};
const fixed =(id,myth=false)=>{
const result =myth ? id:form(id);
return{id:result,myth,parts:[{id:result,p:1}]};
};
const pool =node?.special && node.pool?.length ? node.pool.filter(e=>!e.when || e.when.some(w=>route.conditions.includes(w))):null;
const raw =pool?.length ? pool:route.unweighted;
if(node?.phenom){
pick(raw);
const entries =[...Object.entries(meta.rawCfg.PHENOMENA.KINDS[node.phenom].pool),...Object.entries(node.phenomW?.[route.weather] ||{})];
let roll =next()*entries.reduce((s,e)=>s+e[1],0);
const kind =(entries.find(e=>(roll-=e[1])<=0)|| entries[0])[0];
if(kind === 'evolved'){
const ids =raw.map(e=>meta.evoFull[e.id]?.find(v=>baseOfId(v.to,meta.dex)<=meta.chRegionMap[route.chIdx].dex[1] && !meta.dex[v.to]?.legendary && !meta.dex[v.to]?.mythical)?.to).filter(Boolean);
return fixed(ids.length ? ids[Math.floor(next()*ids.length)]:+entries[0][0]);
}
if(kind !== 'local')return fixed(+kind);
}else if(route.mythical && next()< meta.storyData.mewChance)return fixed(route.mythical.id,true);
let weighted =route.pool;
if(pool?.length){
const adjusted =raw.map(e=>({...e,w:e.w*stageOdds(e.id,e.max,route.chIdx,route.buffs,meta).scale}));
weighted =adjusted.some(e=>e.w>0)? adjusted:raw;
}
const{id,level}=pick(weighted);
const{parts}=stageOdds(id,level,route.chIdx,route.buffs,meta);
for(const part of parts)part.id =form(part.id);
const best =parts.reduce((a,b)=>a.p >= b.p ? a:b);
return{id:best.id,level,parts,myth:false};
}
function activeBerry(save,meta,family,ts =Date.now()){
const b =save.buffs?.[family];
if(!(b?.until > ts)||(b.side === 'from' && save.link?.side === 'to'))return null;
return meta.rawCfg.BUFF_BERRIES?.[b.key] || null;
}
function makeRouteCtx(save,meta,ts =Date.now()){
const phaseIdx =meta.storyData.chapters[save.adv?.chapter]?.day && !(save.adv.unlocked > save.adv.chapter)? 1:getDayPhaseIdx(ts);
const slotMs =meta.rawCfg.WEATHER?.SLOT_MS || 1800000;
const weatherSlot =Math.floor(ts / slotMs);
const seasonKey =getSeasonKey(ts);
const d =new Date(ts);
const pParts =Object.fromEntries(PARIS_FMT.formatToParts(d).map(x => [x.type,x.value]));
const parisDay =`${pParts.year}-${pParts.month}-${pParts.day}`;
const parisDayNum =Math.floor(Date.parse(parisDay)/ 864e5);
const gifts =save.adv?.gifts ||{};
const giftsSig =Object.keys(gifts).filter(k => gifts[k]).sort().join(',');
const buff =family => activeBerry(save,meta,family,ts);
const rare =buff('rare'),dexMult =buff('dex')?.mult || 1,dex =save.dex ||{};
const lowTide =Math.floor(ts/10800000)%2 === 0,kalos =kalosCleared(save,meta);
const captured =dexMult > 1 ? Object.keys(dex).map(id=>id+Object.keys(dex[id]?.regs ||{}).join('.')).join(','):'';
const roaming ={};
for(const [id,spot] of Object.entries(save.roam?.at ||{})){
if(spot.until > ts && !save.roam.caught?.includes(+id))roaming[spot.ch] =meta.rawCfg.ROAMING?.WEATHER?.[id];
}
const vivZone =save.vivz?.z && ts-save.vivz.at < 30*864e5 ? save.vivz.z:null;
const unlocked =save.adv?.unlocked ?? 0;
const roamBuff=save.buffs?.roam;
const roamWindows=!roamBuff || roamBuff.side==='from' && save.link?.side==='to' ? []:
[[roamBuff.at??roamBuff.until-meta.rawCfg.BUFF_STACK*meta.rawCfg.BUFF_MIN*60000,roamBuff.until],roamBuff.was].filter(Boolean);
const signature =[unlocked,vivZone,JSON.stringify(roaming),JSON.stringify(roamWindows),phaseIdx,weatherSlot,seasonKey,parisDayNum,giftsSig,lowTide,kalos,rare?.only,rare?.tier,dexMult,hashStr(captured)].join('|');
return{unlocked,vivZone,roaming,roamWindows,phaseIdx,weatherSlot,seasonKey,parisDayNum,gifts,giftsSig,lowTide,kalos,rare,dexMult,dex,signature};
}
function catchRoll(seed,n){
return Math.max(...[0,1,2,3].map(i=>fixedRoll(seed,'wildcatch',n,i)));
}
function wildCatchRate(id,meta,mult){
const d =resolveDex(id,meta),t =meta.rawCfg;
if(!d || !meta.wildCatch)return NaN;
const rate =d.legendary || d.mythical ? t.LEGENDARY_CAPTURE_RATE:d.captureRate*t.CAPTURE_BONUS;
return Math.min(t.CAPTURE_MAX*mult,rate/255*mult);
}
const catchBerries ={'razz-berry':'蔓莓果','golden-razz-berry':'金色蔓莓果'};
function catchContext(save,meta,cfg){
const capture =save.adv?.capture,boost =activeBerry(save,meta,'capture')?.mult || 1;
const starf =!!activeBerry(save,meta,'shiny');
const canEat =!!(cfg.autoEatStarf && save.items?.['starf-berry'] > 0);
const restricted =!capture?.shiny && ['new','missing'].includes(capture?.target);
const blocked =!meta.wildCatch ? '当前版本无法核对捕获公式':
!capture?.on ? '请先在游戏中开启捕获':
restricted ? '请在游戏中开启优先捕获闪光，避免仅捕新种的限制':'';
const berries =Object.keys(catchBerries).map(key=>({key,mult:meta.rawCfg.BUFF_BERRIES[key].mult,
available:!!(cfg.autoSwitch && cfg.autoRazz && save.items?.[key]>0)}));
const renewAt =Date.now()+180000;
const best =berries.filter(b=>b.available).sort((a,b)=>b.mult-a.mult)[0];
const use =best &&(best.mult>boost ||(best.mult===boost && save.buffs?.capture?.until<=renewAt))? best:null;
const renewStarf =canEat && starf && save.buffs.shiny.until<=renewAt;
return{boost,starf,canEat,blocked,berries,use,renewStarf,
signature:JSON.stringify([boost,starf,canEat,blocked,use?.key,renewStarf,berries.map(x=>x.available)])};
}
function catchOption(part,roll,capture,meta){
const current =wildCatchRate(part.id,meta,capture.boost);
const passes =rate=>roll < Math.pow(rate,.25);
const passNow =passes(current);
const possible =!passNow && capture.berries.find(b=>b.mult>capture.boost && passes(wildCatchRate(part.id,meta,b.mult)));
const rate =capture.use ? wildCatchRate(part.id,meta,capture.use.mult):current;
const pass =passes(rate);
return{...part,current,passNow,pass,berry:pass ? capture.use?.key:undefined,possible:possible?.key,
rate,needsBoost:!passes(wildCatchRate(part.id,meta,1))};
}
const pct =v=>Number.isFinite(v)?(100*v).toFixed(2)+'%':'未知';
function canCatchOnRoute(route,id,meta){
const d =meta.dex[id];
return d && !d.legendary && !d.mythical && !route.veil?.ids?.includes(id)&&
!route.veil?.types?.some(t=>d.types.includes(t));
}
function shinyPool(save){
return [...(save.mons || []),...(save.under?.slots || []).flatMap(x=>x.mons || []),
...(save.pension?.mons || []).map(x=>x.mon),save.tradeOut?.mon,save.tradeIn?.mon,
...(save.worldOuts || []).map(x=>x?.mon),...(save.mktOut || []).map(x=>x.mon)].filter(m=>m?.shiny);
}
function shinyPoolKey(save){
return [save.link?.to,save.travel?.to?.join(','),shinyPool(save).map(m=>m.id+'@'+m.reg).join(',')].join('|');
}
function shinyStorage(save,meta){
const pool =shinyPool(save),open =meta.regions.filter(r=>regionOpen(save,r));
const kalos =open.some(r=>r.key==='kalos'),cache =new Map();
const root =id=>{
if(meta.dex[id]?.mega)id =baseOfId(id,meta.dex);
while(meta.preEvos[id]?.length)id =meta.preEvos[id][0];
return id;
};
const reached =id=>open.some(r=>r.dex && baseOfId(id,meta.dex)>=r.dex[0] && baseOfId(id,meta.dex)<=r.dex[1]);
const children =id=>(meta.evos[id] || []).filter(x=>meta.dex[x] && root(x)===root(id));
if(!meta.shinyStorageStatic){
const mega ={};
for(const d of Object.values(meta.dex))if(d.mega && !d.legendary && !d.mythical)(mega[d.num] ||= []).push(d.id);
const one =new Set([...(meta.rawCfg.PENSION?.ONE_ONLY || []),...Object.values(meta.rawCfg.PENSION?.LAYS ||{})]);
meta.shinyStorageStatic ={mega,one};
}
const{mega,one}=meta.shinyStorageStatic;
const side =reg=>!!save.link &&(reg==='kanto2'?'johto':reg || 'kanto')===save.link.to;
const bySideFamily =new Map();
for(const m of pool){
const fk =side(m.reg)+':'+root(m.id);
let famCounts =bySideFamily.get(fk);
if(!famCounts)bySideFamily.set(fk,(famCounts ={}));
famCounts[m.id] =(famCounts[m.id] || 0)+ 1;
}
function duplicates(id,reg){
const s =side(reg),key =id+':'+s;
if(cache.has(key))return cache.get(key);
const family =root(id);
const baseCounts =bySideFamily.get(s+':'+family);
const counts =baseCounts ?{...baseCounts}:{};
let first =family;
while(!reached(first)&& children(first).length===1)first=children(first)[0];
function overflow(){
let extra =0;
function free(x){
const branches =[...children(x),...(mega[x] || []).filter(v=>kalos || counts[v])];
const room =branches.reduce((n,v)=>n+free(v),0)+ Number(!!(counts[x] ||(meta.dex[x]?.mega ? kalos:reached(x))))
+ Number(x===first)-(counts[x] || 0);
if(room<0)extra-=room;
return Math.max(0,room);
}
free(family);
return !reached(first)&& !counts[first] ? Math.max(0,extra-1):extra;
}
let dup =false;
if(counts[id]){
const before =overflow();
counts[id]++;
dup =one.has(id)|| overflow()!==before;
}
cache.set(key,dup);
return dup;
}
return duplicates;
}
function shinyTradeAllowed(id,save,meta){
const d =meta.dex[id],cfg =meta.rawCfg.ONLINE_TRADE;
if(!cfg || !d || d.unique || d.mega || d.legendary || d.mythical || cfg.NO_SHINY?.includes(id))return false;
const base =baseOfId(id,meta.dex),prev =meta.preEvos[base]?.[0];
if(cfg.SHINY_BASE && prev && ![137,233].includes(prev)&& !meta.dex[prev]?.baby)return false;
if(!cfg.QUEST?.includes(id))return true;
if(meta.rawCfg.SOLO && save.dex?.[id]?.n===1 && !meta.rawCfg.PENSION.ONE_ONLY?.includes(id))return true;
if(cfg.QUEST_SHINY){
if(!meta.questGiftIndex){
const idx =new Map();
for(const area of Object.values(meta.habitats ||{})){
for(const [key,ids] of Object.entries(area ||{})){
if(!key.startsWith('quest:')|| !ids || typeof ids !== 'object')continue;
const gift =key.slice(6);
for(const sid of Object.getOwnPropertyNames(ids)){
let list =idx.get(sid);
if(!list)idx.set(sid,(list =[]));
if(!list.includes(gift))list.push(gift);
}
}
}
meta.questGiftIndex =idx;
}
const gifts =save.adv?.gifts;
if(gifts){
const direct =meta.questGiftIndex.get(String(id));
if(direct && direct.some(g => gifts[g]))return true;
const rootGifts =meta.questGiftIndex.get(String(meta.rootOf(id)));
if(rootGifts && rootGifts.some(g => gifts[g]))return true;
}
}
return false;
}
function switchWildN(save){
const n =getWildN(save),b =save.adv?.battle;
return b?.kind==='wild' && Number.isInteger(b.wk)&& b.wk+1===n ? b.wk:n;
}
function computeShinyForecast(save,meta,cfg,onlyN =null,curN =getWildN(save),
ctx =makeRouteCtx(save,meta),capture =catchContext(save,meta,cfg)){
const seedKey =getSeedKey(save);
const duplicates =shinyStorage(save,meta);
const phaseIdx =ctx.phaseIdx;
const baseRate =meta.rawCfg.SHINY_RATE ||(1 / 2048);
const maxUnlocked =Math.min((save.adv?.unlocked ?? 0),Math.max(0,meta.storyData.chapters.length - 1));
const scanRange =Math.min(20000,Math.max(500,+cfg.scanRange || 5000));
const regDoneMap ={};
for(const r of meta.regions)regDoneMap[r.key] =isRegionShinyDone(r,save,meta);
const unlockedRoutes =[];
for(let ci =0;ci <= maxUnlocked;ci++){
const rs =getChapterWildRoutes(ci,ctx,meta);
for(const r of rs)unlockedRoutes.push(r);
}
const ownedShinyRoots =new Set();
const ownedShinyIds =new Set();
const allOwned =[
...(save.mons || []),
...((save.under?.slots || []).flatMap(sl => sl.mons || [])),
...((save.pension?.mons || []).map(x => x?.mon).filter(Boolean))
];
for(const m of allOwned){
if(!m?.shiny)continue;
const b =baseOfId(m.id,meta.dex);
ownedShinyIds.add(b);
ownedShinyRoots.add(meta.rootOf(b));
}
for(const [id,d] of Object.entries(save.dex ||{}))if(d?.shiny){
const b =baseOfId(+id,meta.dex);
ownedShinyIds.add(b);ownedShinyRoots.add(meta.rootOf(b));
}
const converts =(id,rt)=>duplicates(id,rt.regKey)|| duplicates(id,meta.dex[id]?.formRegion || rt.regKey);
const targetPri =new Map();
const targetRootPri =new Map();
cfg.targets.forEach((id,idx)=>{
const b =baseOfId(id,meta.dex);
if(!targetPri.has(b))targetPri.set(b,idx + 1);
const rt =meta.rootOf(b);
if(!targetRootPri.has(rt))targetRootPri.set(rt,idx + 1);
});
const matchPriority =id =>{
const b =baseOfId(id,meta.dex);
if(cfg.targets.length){
if(targetPri.has(b))return{pri:targetPri.get(b),mode:'custom'};
if(cfg.matchFamily){
const rt =meta.rootOf(b);
if(targetRootPri.has(rt))return{pri:targetRootPri.get(rt),mode:'custom'};
}
}
if(cfg.autoMissing){
const rt =meta.rootOf(b);
const missing =cfg.matchFamily ? !ownedShinyRoots.has(rt):!ownedShinyIds.has(b);
if(missing)return{pri:cfg.targets.length + 1,mode:'missing'};
if(cfg.catchFallback){
if(!ownedShinyIds.has(b))return{pri:cfg.targets.length+2,mode:'fallback'};
if(shinyTradeAllowed(id,save,meta)){
const initial =basePreEvoId(b,meta)===b;
return{pri:cfg.targets.length+(initial?3:4),mode:'trade'};
}
}
}
return null;
};
const curChIdx =save.adv?.chapter ?? 0;
const curChRoutes =getChapterWildRoutes(curChIdx,ctx,meta);
const hasAnyTarget =cfg.targets.length > 0 || !!cfg.autoMissing;
const hits =[];
const allPoints =[];
const maxCatch =meta.rawCfg.CAPTURE_MAX*Math.max(capture.boost,...capture.berries.map(b=>b.mult));
const first =cfg.targets[0];
const priority =first &&{id:first,drawn:0,unavailable:0,converted:0,tooHigh:0,noBerry:0,selected:0,later:0};
for(let n =onlyN ?? getWildN(save);n <(onlyN == null ? curN+scanRange:onlyN+1);n++){
const r =fixedRoll(seedKey,'wild',n,0);
if(r >= baseRate * 4)continue;
const tier =r < baseRate ? 1:(r < baseRate * 2 ? 2:4);
const dist =n - curN;
const roll =catchRoll(seedKey,n);
const threshold =roll ** 4;
let curPreview =null;
if(curChRoutes.length){
const rt0 =curChRoutes[0];
const sp0 =rollSpeciesInRoute(seedKey,n,rt0,meta);
const done0 =!!regDoneMap[rt0.regKey];
const needBerry0 =tier === 4 ?(done0 ? 1:-1):(tier === 2 ?(done0 ? 0:1):0);
curPreview ={...catchOption({id:sp0.id},roll,capture,meta),converted:converts(sp0.id,rt0),uncatchable:!canCatchOnRoute(rt0,sp0.id,meta),myth:sp0.myth,route:rt0,needBerry:needBerry0};
}
const point ={n,dist,r,tier,curPreview,threshold};
allPoints.push(point);
if(!hasAnyTarget){point.reason ='未设置捕获目标';continue;}
const reasons =new Set();
let reachable =false,availableRoute =false;
const outOfReach =roll >= Math.pow(maxCatch,.25);
let bestMatch =null,drawn =false,eligible =false,firstOption;
for(const rt of unlockedRoutes){
const done =!!regDoneMap[rt.regKey];
const needBerry =tier === 1 ? 0:(tier === 2 ?(done ? 0:1):(done ? 1:-1));
const available =needBerry === 0 || needBerry === 1 && cfg.allowBerry &&(!cfg.autoSwitch || capture.starf || capture.canEat);
if(dist < rt.kStart && !(onlyN != null && rt.chIdx === curChIdx &&
countWildsToRoute(save.adv,rt.routeName).valid.includes(dist)))continue;
reachable =true;
if(available)availableRoute =true;
else if(!priority)continue;
const sp =rollSpeciesInRoute(seedKey,n,rt,meta);
const catchable =sp.parts.filter(p=>p.p>0 && canCatchOnRoute(rt,p.id,meta));
if(!catchable.length){
if(available)reasons.add('遮蔽或不可捕获');
continue;
}
if(priority && catchable.some(p=>baseOfId(p.id,meta.dex)===baseOfId(first,meta.dex))){
drawn =true;
if(available){
eligible =true;
const candidate =catchable.find(p=>baseOfId(p.id,meta.dex)===baseOfId(first,meta.dex)&& !converts(p.id,rt));
if(candidate)firstOption =catchOption(candidate,roll,capture,meta);
}
}
if(!available)continue;
const options =catchable.map(part=>{
const base =baseOfId(part.id,meta.dex),converted =converts(part.id,rt);
const mp =converted ? null:matchPriority(part.id);
return{...catchOption(part,roll,capture,meta),mp,converted,initial:basePreEvoId(base,meta)===base,
exact:mp?.mode==='custom' && base===baseOfId(cfg.targets[mp.pri-1],meta.dex)};
});
for(const x of options){
if(x.converted)x.skip ='重复转经验';
else if(!x.mp)x.skip =cfg.autoMissing && cfg.catchFallback ? '重复闪不可交易':'目标或补抓设置不匹配';
else if(!x.pass)x.skip =x.possible ? '需'+catchBerries[x.possible]+'，未启用或库存不足':'金色果也无法通过投球';
if(x.skip)reasons.add(x.skip);
}
const success =options.reduce((s,x)=>s+(x.pass && x.mp ? x.p:0),0);
const cost =(rt.kStart ? 600:0)+ rt.kStart*12 - rt.wildCount*5 -(rt.chIdx === curChIdx ? 800:0);
for(const part of options){
const{mp,initial,exact}=part;
if(!mp || part.p <= 0)continue;
if(!part.pass)continue;
const group =options.filter(x=>x.pass && x.mp?.pri===mp.pri && x.exact===exact);
const targetChance =group.reduce((s,x)=>s+x.p,0);
const initialChance =group.reduce((s,x)=>s+(x.initial ? x.p:0),0);
const rank =[mp.pri,+!exact,-Math.round(targetChance*1e9),-Math.round(success*1e9),
-Math.round(initialChance*1e9),+!initial,-part.p,cost,-part.rate];
const diff =bestMatch && rank.findIndex((v,i)=>v !== bestMatch.rank[i]);
if(!bestMatch ||(diff >= 0 && rank[diff] < bestMatch.rank[diff])){
bestMatch ={n,dist,r,tier,...mp,id:part.id,myth:sp.myth,route:rt,done,needBerry,rank,initial,prob:part.p,
options,success,targetChance,rate:part.rate,threshold,needsBoost:part.needsBoost,berry:part.berry,current:part.current};
}
}
}
if(bestMatch)hits.push(bestMatch);
else{
point.failed =true;
point.reason =outOfReach ? '达到或超过正常捕获上限 '+pct(maxCatch)+'，只能转经验或捕获失败':
!reachable ? '没有仍可切入的已解锁路线':
!availableRoute ?(tier===4 && !Object.values(regDoneMap).some(Boolean)? '需要地区满图鉴和星桃果':
!cfg.allowBerry ? '未勾选计入星桃果':'需要星桃果，当前未生效且不能自动补用'):
[...reasons].join(' · ');
}
if(drawn){
priority.drawn++;
if(!eligible)priority.unavailable++;
else if(!firstOption)priority.converted++;
else if(!firstOption.pass)priority[firstOption.possible ? 'noBerry':'tooHigh']++;
else if(bestMatch && baseOfId(bestMatch.id,meta.dex)===baseOfId(first,meta.dex))priority.selected++;
else priority.later++;
}
}
return{seedKey,curN,phaseIdx,weatherSlot:ctx.weatherSlot,seasonKey:ctx.seasonKey,regDoneMap,hits,allPoints,maxUnlocked,capture,priority};
}
function buildBacktestShinyRecords(save,meta){
if(shinyTracker.key !== getSeedKey(save))observeWildShinyBattle(save,meta);
const seedKey =getSeedKey(save);
const allOwned =[
...(save.mons || []),
...((save.under?.slots || []).flatMap(sl => sl.mons || [])),
...((save.pension?.mons || []).map(x => x?.mon).filter(Boolean))
];
const caughtWilds =allOwned
.filter(m => m && m.shiny && Number.isInteger(m.wk))
.sort((a,b)=>(b.caughtAt || 0)-(a.caughtAt || 0)|| b.wk - a.wk)
.slice(0,5);
const records =[];
for(const m of caughtWilds){
const ts =m.caughtAt || Date.now();
const ctx =makeRouteCtx(save,meta,ts);
const where =m.where || '';
const regKey =m.reg || '';
let matchedRoute =null;
for(let ci =0;ci < meta.storyData.chapters.length;ci++){
const chReg =meta.chRegionMap[ci]?.key || 'kanto';
if(regKey && chReg !== regKey)continue;
const rs =getChapterWildRoutes(ci,ctx,meta);
const hit =rs.find(r => r.routeName === where);
if(hit){matchedRoute =hit;break;}
}
if(!matchedRoute && where){
for(let ci =0;ci < meta.storyData.chapters.length;ci++){
const rs =getChapterWildRoutes(ci,ctx,meta);
const hit =rs.find(r => r.routeName === where);
if(hit){matchedRoute =hit;break;}
}
}
const liveSnap =shinyTracker.predByWk.get(m.wk)|| loadShinyHist().find(x => x.wk === m.wk);
let predId =liveSnap?.predId ?? null;
let predName =liveSnap?.predName || '未匹配路线';
let diag ='';
if(matchedRoute){
const sp =rollSpeciesInRoute(seedKey,m.wk,matchedRoute,meta);
if(predId == null){predId =sp.id;predName =getMonName(sp.id,meta);}
const spRoll0 =fixedRoll(seedKey,'wildsp',m.wk,0);
const spRoll1 =fixedRoll(seedKey,'wildsp',m.wk,1);
const poolStr =matchedRoute.pool.map(e => `${getMonName(e.id,meta)}(#${e.id}:${(e.w / matchedRoute.totalW * 100).toFixed(1)}%)`).join(', ');
diag =`wk=${m.wk} | reg=${matchedRoute.regKey} | ch=${matchedRoute.chName} | route=${matchedRoute.routeName} | phase=${PHASE_KEYS[ctx.phaseIdx]} | weather=${matchedRoute.weather || 'clear'} | season=${ctx.seasonKey} | roll0=${spRoll0.toFixed(6)} roll1=${spRoll1.toFixed(6)} | 池子=[${poolStr}]`;
}else{
diag =`wk=${m.wk} | reg=${regKey || '?'} | where=${where || '?'} | 未在章节路线中匹配到该地点名`;
}
const actualBase =baseOfId(m.id,meta.dex);
const predBase =predId != null ? baseOfId(predId,meta.dex):null;
const exactMatch =predBase != null && predBase === actualBase;
records.push({
wk:m.wk,
actualRoute:where,actualReg:regKey,
predId,replay:true,
predName,
actualId:m.id,
actualName:getMonName(m.id,meta),
chName:matchedRoute ? `${matchedRoute.regName}·${matchedRoute.chName} (${matchedRoute.routeName})`:(where || regKey || '未知'),
caught:true,
exactMatch,
at:ts,
diag
});
}
const byWk =new Map(records.map(r=>[r.wk,{...r,diag:'按当前存档回推，可能已进化 · '+r.diag,replay:true}]));
for(const h of loadShinyHist()){
const matched =!h.inferred && h.predId != null && h.actualId != null && h.actualShiny;
const old =byWk.get(h.wk);
if(old && !h.actualShiny)continue;
const plan =h.planRoute || h.routeName,actual =h.actualRoute || old?.actualRoute;
const reg =h.actualReg || old?.actualReg,planReg =meta.chRegionMap[h.chIdx]?.key;
const mismatch =!!(plan && actual && plan!==actual || h.actualCh!=null && h.chIdx!=null && h.actualCh!==h.chIdx);
const place =[REGION_CN[reg] || reg,meta.storyData.chapters[h.actualCh]?.name,actual].filter(Boolean).join(' · ');
const provenance =[plan ? '计划 '+[REGION_CN[planReg] || planReg,meta.storyData.chapters[h.chIdx]?.name,plan].filter(Boolean).join(' / '):'',
'实际 '+(place || '地点未记录'),h.switchState ||(h.replay ? '':'无切图确认记录')].filter(Boolean).join(' · ');
const tradeBlocked=mismatch && /交易选人窗|存在弹窗：你的宝可梦第1步/.test(h.switchState || '');
byWk.set(h.wk,{...h,caught:old ? true:h.caught,mismatch,tradeBlocked,unverified:!!plan && !actual,
chName:provenance,
exactMatch:matched ? h.predId === h.actualId:null,
family:matched && meta.rootOf(h.predId)=== meta.rootOf(h.actualId),
diag:provenance+' · '+(h.diag || '现场观察')});
}
return [...byWk.values()].sort((a,b)=>b.wk-a.wk).slice(0,5);
}
function loadShinyHist(){
try{
const arr =JSON.parse(localStorage.getItem(SHINY_HIST_KEY + ':' + shinyTracker.key));
return Array.isArray(arr)? arr.slice(0,5):[];
}catch{return [];}
}
function saveShinyHist(arr){
try{localStorage.setItem(SHINY_HIST_KEY + ':' + shinyTracker.key,JSON.stringify(arr.slice(0,5)));}catch{}
}
function pushShinyHist(rec){
const list =loadShinyHist().filter(x => x.wk !== rec.wk);
list.unshift(rec);
saveShinyHist(list.slice(0,5));
}
const shinyTracker ={key:null,predByWk:new Map(),pending:new Map(),last:null};
function markSwitch(n,state){
const snap =shinyTracker.predByWk.get(n);
if(snap)snap.switchState =state;
}
function snapshotDexCounts(dex){
return Object.fromEntries(Object.entries(dex ||{}).map(([id,d])=> [id,d?.caught || 0]));
}
function observeWildShinyBattle(save,meta){
const key =getSeedKey(save),adv =save.adv ||{},b =adv.battle;
const cur =getWildN(save),tracker =shinyTracker;
if(tracker.key !== key || cur < tracker.last?.n-1){
tracker.key =key;tracker.predByWk.clear();tracker.pending.clear();tracker.last =null;
shinyWatchCache.key ='';autoState.activeJob =null;
}
const last =tracker.last;
const totalCaught =save.stats?.caught || 0;
const counts =last && cur === last.n && tracker.pending.size === 0 && totalCaught === last.caught
? last.counts
:snapshotDexCounts(save.dex);
const now ={n:cur,counts,caught:totalCaught,battles:save.stats?.battles || 0,chapter:adv.chapter,berryUntil:save.buffs?.shiny?.until || 0};
tracker.last =now;
for(const wk of tracker.pending.keys())if(wk >= cur)tracker.pending.delete(wk);
if(last)for(const [wk,snap] of tracker.predByWk){
if(wk >= last.n && wk < cur)tracker.pending.set(wk,{...snap,wk,before:last});
if(wk < cur-100)tracker.predByWk.delete(wk);
}
if(b?.kind === 'wild' && Number.isInteger(b.wk)){
const wk =b.wk,foes =b.enemies || [];
const foe =foes.find(f=>f?.wk === wk && f.shiny)|| foes.find(f=>f?.shiny);
if(foe && !tracker.pending.get(wk)?.actualShiny){
const node =adv.nodes?.[adv.node],ci =adv.chapter;
let route =getChapterWildRoutes(ci,makeRouteCtx(save,meta),meta).find(r=>r.routeName === node?.name);
if(!route && node?.special && node.pool?.length){
const ctx =makeRouteCtx(save,meta);
const weather =getRouteWeather({...node,bg:'prairie',climate:null},ci,ctx.weatherSlot,ctx.phaseIdx,meta);
route ={chIdx:ci,weather,routeName:node.name,mythical:meta.chRegionMap[ci]?.mythical,
pool:node.pool,unweighted:node.pool,buffs:ctx,conditions:[ctx.phaseIdx===2?'night':'day',weather,ctx.seasonKey]};
}
let snap =tracker.predByWk.get(wk);
if(route && !snap){
const sp =rollSpeciesInRoute(key,wk,route,meta,node);
snap ={predId:sp.id,predName:getMonName(sp.id,meta),diag:'按实战节点回推',replay:true};
}
tracker.pending.set(wk,{...snap,wk,before:last || now,actualId:foe.id,actualShiny:true,
actualCh:ci,actualReg:meta.chRegionMap[ci]?.key,actualRoute:node?.name,
diag:[snap?.diag,node?.phenom ||(node?.special ? "特殊遇敌":null),snap?.routeName && snap.routeName!==node?.name ? "实际路线与计划不一致":null].filter(Boolean).join(" · ")});
}
}
for(const [wk,obs] of tracker.pending){
if(b?.wk === wk || adv.pending && cur === wk+1)continue;
const{before,...rec}=obs;
const mon =(save.mons || []).find(m=>m.shiny && m.wk === wk);
const single =before.n >= wk && cur === wk+1 && now.battles-before.battles <= 1 && now.chapter === before.chapter;
const added =+now.caught - before.caught;
const changed =Object.keys(counts).filter(id=>counts[id] >(before.counts[id] || 0));
const confirmedPoint =before.chapter === rec.chIdx && rec.tier <=(rec.done ? 2:1)*(before.berryUntil > Date.now()? 2:1);
if(!mon && !rec.actualShiny && single && before.n === wk && now.battles-before.battles === 1 &&
confirmedPoint && added === 1 && changed.length === 1 && save.dex?.[changed[0]]?.shiny &&
before.counts[changed[0]] > 0 && counts[changed[0]] === before.counts[changed[0]]+1){
rec.actualId =+changed[0];rec.actualShiny =true;rec.inferred =true;
}
const id =mon?.id ?? rec.actualId;
const duplicate =!mon && rec.actualShiny && single && added === 1 && changed.length === 1 &&
+changed[0] === id && counts[id] ===(before.counts[id] || 0)+1;
const caught =mon || duplicate ? true:rec.actualShiny && single && added === 0 && Number.isFinite(save.stats?.caught)? false:null;
if(mon || duplicate)shinyWatchCache.key ='';
pushShinyHist({...rec,actualId:id ?? null,actualName:id == null ? '未观测':getMonName(id,meta),
actualRoute:rec.actualRoute || mon?.where,actualReg:rec.actualReg || mon?.reg,
actualShiny:!!mon || !!rec.actualShiny,caught,duplicate:!!duplicate,at:mon?.caughtAt || Date.now(),
diag:[rec.diag || '事前预测',mon ? '新增闪光':duplicate ? '同种图鉴计数与捕获数各增加 1，推断重复转经验':caught === false ? '未捕获':'证据不足，结果未知'].filter(Boolean).join(' · ')});
tracker.pending.delete(wk);tracker.predByWk.delete(wk);
}
}
function eggResult(e,save,meta){
if(meta.rawCfg.PENSION?.SHINY_LOCK?.includes(+e.id))return false;
if(Number.isInteger(e.so))return e.so===1;
if('shiny' in e)return !!e.shiny;
const cfg =meta.rawCfg.PENSION;
if(!meta.rawCfg.SOLO || !cfg?.SHINY_RATE)return null;
const roll =Number.isInteger(e.k)? fixedRoll(getSeedKey(save),'egg',e.k):
e.uid!=null || e.laidAt!=null ? cyrb53Roll(String(e.uid ?? e.laidAt)):null;
if(roll==null)return null;
const parent =e.sp &&(+e.sp===2 ? cfg.SHINY_PARENT_RATE:cfg.SHINY_PARENT_RATE_OLD);
const rate =Math.max(cfg.SHINY_RATE,parent || 0)*(e.bx ? cfg.SHINY_BERRY_MULT:1)*(e.sd||1);
return Number.isFinite(rate)? roll<rate:null;
}
function eggStatus(save,meta){
const eggs =save.pension?.eggs || [];
const cfg=meta.rawCfg.PENSION,p=save.pension||{};
const unlocked=1+(cfg?.LEVELS||[]).filter(([pts,key])=>key==='eggs'&&(p.pts||0)>=pts).length;
const slots=Math.min(cfg?.INCUBATOR||4,Math.max(p.open?.eggs??1,eggs.length,unlocked));
const rows =eggs.flatMap(e=>{
if(!e.two)return [e];
const{two,so,sg,sig,bx,shiny,...shared}=e;
return [e,{...shared,...two,twin:true}];
}).map(e=>{
const fixed =Number.isInteger(e.so)|| 'shiny' in e;
const result =eggResult(e,save,meta);
const missed =!fixed && !e.place && result===false && !e.bx && eggResult({...e,bx:1},save,meta);
const label =meta.rawCfg.PENSION?.SHINY_LOCK?.includes(+e.id)?'普通 · 锁闪':result==null ? '待判定':result ? '✨ 闪光':missed ? '普通 · 漏喂靛莓':'普通';
const left =Math.ceil((e.hatchAt-Date.now())/60000);
const when =!Number.isFinite(left)? '':left<=0 ? '可破壳':
(left>=60 ? Math.floor(left/60)+'小时':'')+(left%60 ? left%60+'分':'');
const parent =e.place && !e.pa ? '奖励蛋':e.sp ? '闪光亲代':'普通亲代';
return `<div class="puh-egg-row">
          <div><b>${esc(getMonName(e.id,meta))}</b> <small>${Number.isInteger(e.k)?'#'+e.k:'旧蛋'}</small>
          <small>${e.twin?'双胞胎 · 第二颗 · ':e.two?'双胞胎 · 第一颗 · ':''}${parent}${e.bx?' · 已喂靛莓':''}${when?' · '+when:''}</small></div>
          <div style="color:${result?'#fde047':missed?'#fda4af':'#cbd5e1'}">${label}<small>${fixed?'存档结果':result==null?'等待开蛋':'本地预测'}</small></div>
        </div>`;
});
return `<div class="puh-card" id="puh-e-status"><b>🥚 孵化器 · ${eggs.length}/${slots}${eggs.length>=slots?' · 已满，腾位后才能产蛋':''}</b>${rows.join('')|| '<div class="puh-note">暂无在孵蛋</div>'}</div>`;
}
function eggBatch(save,meta,plan){
const p =save.pension ||{},cfg =meta.rawCfg.PENSION;
if(p.wait?.length)return '<b style="color:#fda4af">奖励蛋会占用蛋序，入槽后再安排四连。</b>';
const batch =plan.rows.slice(0,4);
const needs=r=>r.tradePair?!r.pass[2]:r.needs;
const last =batch.reduce((n,r)=>needs(r)? r.offset:n,0);
const add =Math.max(0,last-plan.queued),stock =save.items?.[cfg.SHINY_BERRY] || 0;
const tip =!add ?(last?'所需靛莓已覆盖':'无需喂果'):
last>(cfg.SHINY_BERRY_MAX || 1)? '队列上限不足，需分批喂果':
stock<add ? '需补 '+add+' 颗靛莓，库存不足':'现在连喂 '+add+' 颗靛莓，覆盖到第 '+last+' 颗';
return `<div style="margin:6px 0;line-height:1.65"><b>接下来 4 颗 · 按产蛋顺序</b>
        <div style="color:${add?'#fbbf24':'#4ade80'};font-weight:bold">${tip}</div>
        ${batch.map(r=>`<div style="display:flex;justify-content:space-between;gap:3px;color:${r.kind==='none'?'#94a3b8':'#fde68a'}">
          <span>${r.offset} · #${r.k}${r.twin?' 同窝':r.pair?' 双胎':''}</span><b>${r.tradePair?'同窝用闪亲':r.kind==='dex'?'✨ 普亲补图':r.kind==='trade'?'✨ 闪亲交易':'任意亲代'}</b>
          <span>${r.covered?'已覆盖':needs(r)?'需靛莓':r.offset<last?'随队消耗':'免果'}</span></div>`).join('')}</div>`;
}
function eggOverview(save,meta,plan){
const p =save.pension ||{},cfg =meta.rawCfg.PENSION,{rows,queued,overview}=plan;
const first =overview ? overview.first:rows[0];
const hit =overview ? overview.hit:rows.find(r=>r.kind!=='none');
const stock =save.items?.[cfg.SHINY_BERRY] || 0;
const others=plan.parents;
const parentInfo =!plan.hasDitto ? '缺少百变怪，培育屋无法产蛋':
!others.length ? '还需放入一只可繁殖的亲代':
others.length>1 ? '有多个亲代，目标蛋产出前建议只留百变怪和目标亲代':
'当前搭档 · '+(others[0].shiny?'✨ 闪光':'普通')+esc(getMonName(others[0].id,meta));
const purpose =r=>r.tradePair?'同窝用闪光亲代':r.kind==='dex'?'普通亲代补图鉴':'闪光亲代备交易';
const berry =r=>r.tradePair&&r.pass[2]?'同窝闪亲免果':!r.needs ? '不用喂果':r.covered ? '靛莓已覆盖':
r.offset<=4 ? '需靛莓 · 见四颗安排':'产出前喂靛莓';
const color =r=>r.kind==='dex'?'#f9a8d4':r.needs?'#93c5fd':'#fde68a';
const distance =r=>r.offset===1?'下一颗':'再生 '+r.offset+' 颗';
const before=hit?hit.offset-(hit.twin?2:1):0;
const upcoming =hit ? `<div class="puh-egg-focus" style="border-color:${color(hit)}">
        <div style="color:${color(hit)};font-size:16px;font-weight:bold">${distance(hit)} · ${purpose(hit)}</div>
        <div>${before===0?'现在安排亲代':'先过 '+before+' 颗，再安排亲代'} · ${berry(hit)}</div>
        <small>目标 #${hit.k}${!hit.tradePair&&hit.kind==='dex'?' · 建议换成缺闪的精灵':''}</small></div>`:'扫描范围内暂无闪点';
const row =r=>`<div class="puh-egg-row">
        <div><b>${distance(r)}</b><small>蛋序 #${r.k}${r.twin?' · 同窝第二颗':r.pair?' · 双胎第一颗':''}</small></div>
        <div style="color:${color(r)}"><b>${r.kind==='dex'?'普通亲代':'闪光亲代'} · ${berry(r)}</b>
          ${r.kind==='dex' && r.needs && r.pass[2]?'<small>换闪光亲代可不喂</small>':''}</div></div>`;
const dex =overview ? null:rows.filter(r=>r.kind==='dex');
const firstDex =overview ? overview.firstDex:dex[0];
const rare =overview ? overview.rare:[false,true].flatMap(needs=>dex.filter(r=>r.needs===needs).slice(0,5)).sort((a,b)=>a.k-b.k);
const near =overview ? overview.near:rows.slice(0,100).filter(r=>r.kind!=='none');
return `<div class="puh-card">
        <div class="puh-card-hd"><b>下一颗 #${first.k} · ${first.kind==='none'?'加果也不闪':'✨ 有闪光机会'}</b>
        <button class="puh-btn sm" id="puh-e-update">刷新</button></div>
        ${eggBatch(save,meta,plan)}
        ${p.wait?.length ? '':upcoming}
        ${!p.wait?.length && firstDex && firstDex!==hit?'<div style="color:#f9a8d4;margin-top:6px">补图鉴 · '+distance(firstDex)+' · '+berry(firstDex)+'</div>':''}
        <div class="puh-note">${parentInfo} · 闪光支援 ×${plan.boost} · 双胞胎 ${plan.twins}%</div>
        ${plan.twins?'<div class="puh-note">双胎共用亲代，连续消耗两次蛋序和靛莓。按当前搭档估算，特殊皮丘仅单胎。换搭档后请刷新。</div>':''}
        <div style="color:#93c5fd;margin-top:5px">🫐 靛莓 ${stock} 颗 · ${queued?'已覆盖后续 '+queued+' 颗培育蛋':'暂无加成'}</div>
        ${p.wait?.length?'<div style="color:#fda4af">有 '+p.wait.length+' 颗奖励蛋等待入槽，会占用蛋序。请在入槽后核对。</div>':''}
        </div>
        ${eggStatus(save,meta)}
        <div class="puh-card"><b style="color:#f9a8d4">📖 普通亲代补图鉴</b>
        <div class="puh-note">未来 15,000 颗内，免果和需果各列最近 5 颗。前 4 颗按顶部提示一次备果，更远的目标请在产蛋前确认。</div>
        ${rare.map(row).join('')|| '暂无普通亲代闪点'}</div>
        <div class="puh-card"><b style="color:#fde68a">✨ 未来 100 颗 · 按产蛋顺序</b>
        <div class="puh-note">粉色优先补图鉴，其余用闪光亲代备交易。孵化前请确认家族余位和交易资格。</div>
        ${near.map(row).join('')|| '未来 100 颗内暂无闪点'}</div>
        <div class="puh-note">按生成顺序计算，下一颗算第 1 颗。已产出的蛋不能补喂。页面随本地存档更新，不自动喂果或换亲代。</div>`;
}
function eggSnapshot(save,meta){
const p =save.pension ||{};
return JSON.stringify([getSeedKey(save),p.laid ?? save.stats?.hatched,p.bx,p.pts,p.open?.eggs,p.wait?.length,
save.items?.[meta.rawCfg.PENSION?.SHINY_BERRY],p.mons?.map(x=>[x.mon?.id,x.mon?.shiny,x.mon?.rank,x.mon?.noEgg,x.sup,x.lay]),
p.eggs?.map(e=>[e.uid,e.id,e.k,e.sp,e.bx,e.sd,e.two,e.shiny,e.so,e.hatchAt])]);
}
function eggTimerSnapshot(save){
const eggs =save.pension?.eggs || [];
if(!eggs.length)return '';
const now =Date.now();
return eggs.map(e=>Math.ceil((e.hatchAt-now)/60000)).join(',');
}
const EGG_FORECAST_CACHE_MAX =2;
const eggForecastCache =new Map();
const eggOverviewCache =new Map();
function eggForecastParams(save,meta){
const p =save.pension ||{},cfg =meta.rawCfg.PENSION;
if(!meta.rawCfg.SOLO || !cfg?.SHINY_RATE || !cfg.SHINY_PARENT_RATE || !cfg.SHINY_BERRY_MULT ||
save.trainer?.since == null || save.trainer.id == null)return null;
const start =Number.isFinite(p.laid)? p.laid:(+save.stats?.hatched || 0)+(p.eggs?.length || 0);
const seed =getSeedKey(save),queued =+p.bx || 0;
const supports=(p.mons||[]).filter(x=>x.sup&&!x.lay).map(x=>x.mon).filter(Boolean);
const support=key=>supports.find(m=>cfg.SUPPORTS?.[key]?.mons.includes(m.id));
const rank=m=>Math.min(5,Math.max(0,Math.floor(m.rank||0)))+(support('lift')?cfg.SUPPORTS.lift.v:0);
const ditto=support('eggs'),hatch=support('hatch');
const boost=ditto?.shiny?cfg.SUPPORTS.eggs.v[rank(ditto)]:1;
const twins=hatch?cfg.SUPPORTS.hatch.two[rank(hatch)]:0;
const parents=(p.mons||[]).filter(x=>!x.sup&&x.mon&&!x.mon.noEgg&&x.mon.id!==132&&!cfg.NO_EGG_FORMS?.includes(x.mon.id));
const spike=cfg.SPIKY_PICHU;
const spikeActive=!!(spike?.parents && cfg.ONE_ONLY?.includes(spike.form));
const rates =[cfg.SHINY_RATE,Math.max(cfg.SHINY_RATE,cfg.SHINY_PARENT_RATE)]
.flatMap(rate=>[rate*boost,rate*cfg.SHINY_BERRY_MULT*boost]);
const twinSig =!twins ? '0':spikeActive
? `${twins}|${spike.rate}|${parents.map(x=>spike.parents.includes(x.mon?.id)?'1':'0').join('')}`
:String(twins);
const keyBase =`${seed}|${start}|${queued}|${rates.join(',')}|${twinSig}`;
const hasDitto =!!ditto||!!p.mons?.some(x=>x.mon?.id===132&&(x.lay||!cfg.SUPPORTS));
return{start,seed,queued,boost,twins,parents,spike,spikeActive,rates,keyBase,hasDitto};
}
function eggForecast(save,meta,limit,overviewOnly=false){
const cache =overviewOnly ? eggOverviewCache:eggForecastCache;
const ctx =eggForecastParams(save,meta);
if(!ctx)return null;
const{start,seed,queued,boost,twins,parents,spike,spikeActive,rates,keyBase,hasDitto}=ctx;
const cacheKey =`${keyBase}|${limit}`;
let cached =cache.get(cacheKey);
if(cached){
cache.delete(cacheKey);
cache.set(cacheKey,cached);
}else{
const batch =[],near =[],dexFree =[],dexBerry =[],[r0,r1,r2,r3] =rates;
let hit =null,firstDex =null,prevPair =false,prevKind ='none',prevRow =null;
for(let offset=1;offset<=limit;offset++){
const k =start+offset-1,roll =fixedRoll(seed,'egg',k);
const p0 =roll<r0,p1 =roll<r1,p2 =roll<r2,p3 =roll<r3;
const kind =p1 ? 'dex':p3 ? 'trade':'none';
const needs =kind==='dex' ? !p0:kind==='trade' && !p2;
const isHit =kind!=='none';
const needDexFree =kind==='dex' && !needs && dexFree.length<5;
const needDexBerry =kind==='dex' && needs && dexBerry.length<5;
const keep =!overviewOnly || offset<=4 ||(offset<=100 && isHit)||(!hit && isHit)|| needDexFree || needDexBerry;
let isPair,isTwin =false,tradePair =false;
if(prevPair){
isTwin =true;
tradePair =prevKind==='trade' || kind==='trade';
if(prevRow)prevRow.tradePair =tradePair;
}else if(twins && fixedRoll(seed,'two',k)*100<twins){
const parent =parents[Math.floor(fixedRoll(seed,'egg',k,1)*parents.length)]?.mon;
const single =spikeActive && spike.parents.includes(parent?.id)&& fixedRoll(seed,'egg',k,2)<spike.rate;
isPair =!single;
}
let row =null;
if(keep){
row ={k,offset,pass:[p0,p1,p2,p3],kind,needs,covered:offset<=queued};
if(isTwin){row.twin =true;row.tradePair =tradePair;}
else if(isPair!==undefined)row.pair =isPair;
if(!overviewOnly || offset<=4)batch.push(row);
if(offset<=100 && isHit)near.push(row);
if(!hit && isHit)hit =row;
if(needDexFree)dexFree.push(row);
if(needDexBerry)dexBerry.push(row);
if(!firstDex && kind==='dex')firstDex =row;
}
prevPair =isPair;
prevKind =kind;
prevRow =row;
if(overviewOnly && offset>=100 && hit && dexFree.length>=5 && dexBerry.length>=5 && !prevPair)break;
}
const rare =[...dexFree,...dexBerry].sort((a,b)=>a.k-b.k);
cached ={rows:batch};
if(overviewOnly)cached.overview={first:batch[0],hit,firstDex,rare,near};
if(cache.size >= EGG_FORECAST_CACHE_MAX)cache.delete(cache.keys().next().value);
cache.set(cacheKey,cached);
}
return{...cached,queued,rates,boost,twins,parents:parents.map(x=>x.mon),hasDitto};
}
function eggOverviewForecast(save,meta,limit=15000){
return eggForecast(save,meta,limit,true);
}
const eggView ={limit:1000,filter:'hit',page:0,detail:false,snapshot:null,timerSnapshot:null};
function updateEggTabOnTick(body,save,meta){
const snap =eggSnapshot(save,meta);
if(eggView.snapshot !== snap){
const top =body.scrollTop;
renderEggTab(body,save,meta);
body.scrollTop =top;
return 'full';
}
const timerSnap =eggTimerSnapshot(save);
if(eggView.timerSnapshot !== timerSnap){
eggView.timerSnapshot =timerSnap;
const card =body.querySelector('#puh-e-status');
if(card){
card.outerHTML =eggStatus(save,meta);
return 'timer';
}
const top =body.scrollTop;
renderEggTab(body,save,meta);
body.scrollTop =top;
return 'full';
}
return 'none';
}
function renderEggTab(body,save,meta){
eggView.snapshot =eggSnapshot(save,meta);
eggView.timerSnapshot =eggTimerSnapshot(save);
const plan =eggView.detail ? eggForecast(save,meta,eggView.limit):eggOverviewForecast(save,meta,15000);
if(!plan){
body.innerHTML =eggStatus(save,meta)+'<div class="puh-card">当前为服务器判定或缺少预测参数，无法预报未来蛋序。</div>';
return;
}
const menu ='<div class="puh-card-hd"><b>🥚 '+(eggView.detail?'四种组合':'产蛋建议')+'</b><button class="puh-btn" id="puh-e-toggle">'+(eggView.detail?'返回建议':'详细对照')+'</button></div>';
const bind =()=>{
body.querySelector('#puh-e-toggle').onclick =()=>{
eggView.detail=!eggView.detail;
eggView.page=0;
renderAll(false);
body.scrollTop=0;
};
body.querySelector('#puh-e-update').onclick =()=>{eggView.page=0;renderAll(false);};
};
if(!eggView.detail){
body.innerHTML =menu+eggOverview(save,meta,plan);
bind();
return;
}
const{rows,rates}=plan;
const names ={dex:'普通亲代补图鉴',trade:'闪光亲代备交易',none:'两种亲代均不闪'};
const action =r=>r.kind==='none' ? '加果也不闪':!r.needs ? '无果也闪':
r.covered ? '需果 · 已覆盖':'需果 · 产蛋前喂';
const choices =[['hit','全部闪点'],['dex','普通可闪'],['trade','仅闪亲可闪'],['all','逐蛋查看']];
const list =rows.filter(r=>eggView.filter==='all' ||(eggView.filter==='hit' ? r.kind!=='none':r.kind===eggView.filter));
const pages =Math.max(1,Math.ceil(list.length/25));
eggView.page =Math.min(eggView.page,pages-1);
const opts =(pairs,v)=>pairs.map(([key,label])=>`<option value="${key}" ${key===v?'selected':''}>${label}</option>`).join('');
const nav =`<div class="puh-card-hd"><button class="puh-btn sm" id="puh-ep" ${eggView.page?'':'disabled'}>上一页</button>
        <span>${list.length} 条 · ${eggView.page+1}/${pages}</span><button class="puh-btn sm" id="puh-en" ${eggView.page+1<pages?'':'disabled'}>下一页</button></div>`;
body.innerHTML =menu+`<div class="puh-card"><div class="puh-card-hd">
        <button class="puh-btn sm" id="puh-e-update">刷新</button>
        <select class="puh-sel" aria-label="预测数量" id="puh-e-limit">${opts([100,500,1000,5000,15000].map(n=>[n,'未来 '+n+' 颗']),eggView.limit)}</select>
        <select class="puh-sel" aria-label="筛选蛋序" id="puh-e-filter">${opts(choices,eggView.filter)}</select></div>
        <div class="puh-note">第 1 颗指下一个新生成的蛋。奖励蛋也占序，已有蛋换亲代或喂果无效。多亲代会抽选，建议只留百变怪和目标亲代。备交易仅指闪光条件，孵化前请确认家族余位和交易限制。产蛋、领奖或喂果后请更新存档。</div>
        ${nav}<table style="width:100%;text-align:center;font-size:12px;color:#e5e7eb"><thead><tr><th>第几颗</th>${['普通','普+果','闪亲','闪+果'].map((x,i)=>`<th>${x}<br><small>${pct(rates[i])}</small></th>`).join('')}</tr></thead>
        <tbody>${list.slice(eggView.page*25,eggView.page*25+25).map(r=>`<tr><td><b>${r.offset}${r.twin?' 同窝':r.pair?' 双胎':''}</b><br><small>k=${r.k}</small></td>${r.pass.map(ok=>'<td>'+(ok?'✨':'—')+'</td>').join('')}</tr>
          <tr><td colspan="5" style="padding-bottom:8px;border-bottom:1px solid #374151;color:${r.kind==='dex'?'#4ade80':'#93c5fd'}">${names[r.kind]} · ${action(r)}</td></tr>`).join('')}</tbody></table>
        ${list.length?'':'此范围内没有符合条件的蛋。'}</div>`;
const redraw =page=>{eggView.page=page;renderEggTab(body,save,meta);body.scrollTop=0;};
body.querySelector('#puh-ep').onclick =()=>redraw(eggView.page-1);
body.querySelector('#puh-en').onclick =()=>redraw(eggView.page+1);
body.querySelector('#puh-e-limit').onchange =e=>{eggView.limit=+e.target.value;redraw(0);};
body.querySelector('#puh-e-filter').onchange =e=>{eggView.filter=e.target.value;redraw(0);};
bind();
}
function dailyRaid(save,meta,day){
const rs =save.raids ||{},reroll =rs.reroll?.day===day ? rs.reroll:null;
if(!meta.rawCfg.DAY_FILE?.ON){
const cache =loadRaidCache();
return{map:cache?.days?.[day],draw:reroll?.to ||(cache?.today===day ? cache.draw:null),note:'旧版团战缓存'};
}
const file =cachedJson('pokecatch.dayfile');
const data =file?.v===1 && file.day===day && file.raids;
const map =data?.days?.[day];
if(!map || !Object.keys(map).length)return{note:'今日文件尚未就绪。请等待游戏加载后点「重算」，巴黎零点后可能稍有延迟。'};
if(!data.drawFrom || day<data.drawFrom)return{map,note:'今日未启用抽区'};
const saved =save.dayDraw?.day===day && save.dayDraw.reg ? save.dayDraw:null;
const eligible =meta.regions.filter(r=>regionOpen(save,r)&& !r.wip && regionDone(save,meta,r.key)).map(r=>r.key);
const regs =saved ? saved.regs:eligible;
const trainer =save.trainer?.id;
const choose =(list,suffix)=>{
const score =key=>hashStr(data.seed+'|'+trainer+'|'+key+suffix);
return [...list].sort((x,y)=>score(x)-score(y)|| x.localeCompare(y))[0];
};
const canPredict =data.seed && trainer && regs?.length;
const draw =reroll?.to || saved?.reg ||(canPredict ? choose(regs,''):null);
const result ={map,draw,preview:!saved && !reroll};
const key =draw+'|'+day;
if(reroll || saved?.rerolled)result.note ='今日已重抽';
else if(!save.adv?.badges?.includes(meta.rawCfg.RAID.UNLOCK)&& !rs.ignoreLock)result.note ='团战尚未解锁';
else if(!canPredict)result.note ='缺少种子、训练家或已通关地区，暂不能预测重抽';
else if(regs.length<=1)result.note ='仅一个可参与地区';
else if(rs.tried?.[key] || rs.done?.[key] &&(rs.doneBoss?.[key]==null || rs.doneBoss[key]===map[draw])||
save.adv?.event?.raid && save.adv.event.date===day)result.note ='已挑战或正在进行团战，当前不能重抽';
else result.next =choose(regs.filter(r=>r!==draw),'|reroll');
return result;
}
function loadMegaCfg(){
const def ={autoFarm:false,needShiny:true,includeRaids:true,autoOptTeam:true,includeWild:true,includeSpot:true,filter:'missing'};
try{
const o =JSON.parse(localStorage.getItem(MEGA_CFG_KEY));
return o && typeof o === 'object' ?{...def,...o}:def;
}catch{return def;}
}
function saveMegaCfg(c){
try{localStorage.setItem(MEGA_CFG_KEY,JSON.stringify(c));}catch{}
}
const WEATHER_CN ={
rain:'雨天',storm:'雷暴',sun:'晴天',snow:'下雪',blizzard:'暴风雪',
fog:'雾天',gale:'大风',sand:'沙暴',night:'夜晚',day:'白天'
};
function megaGemOwned(save,key,isShiny){
const box =isShiny ? save.mega?.s:save.mega?.g;
const arr =box?.[key];
return Array.isArray(arr)&&((+arr[0] || 0)+(+arr[1] || 0))> 0;
}
function predictRollsUntil(seedKey,tag,startK,rate,maxScan =500,salt =0){
for(let i =0;i < maxScan;i++){
if(fixedRoll(seedKey,tag,startK + i,salt)< rate)return i + 1;
}
return null;
}
function isMegaRaidEventSlot(raidKey,slotIdx,eventRate){
let streak =0;
while(streak < 16 && weatherHash(`mraid:${raidKey}|${slotIdx - streak}`)< eventRate)streak++;
return streak % 2 === 1;
}
function isMegaRaidActiveAt(raid,chIdx,stepNode,slotIdx,phaseIdx,meta,windows=[]){
if(!stepNode)return false;
const ms=meta.rawCfg.WEATHER.SLOT_MS;
const starts=(slot,phase)=>isMegaRaidEventSlot(raid.key,slot,meta.megaData.chapterCfg.EVENT??0.075)||
(raid.when==='rain'||raid.when==='snow')&& getRouteWeather(stepNode,chIdx,slot,phase,meta)===raid.when;
return starts(slotIdx,phaseIdx)|| windows.some(([start,end])=>start<slotIdx*ms && end>(slotIdx-1)*ms)&&
starts(slotIdx-1,getDayPhaseIdx((slotIdx-1)*ms));
}
function nextGem(save,keys,tag,start,rate,salt,shinySalt,needShiny,pity =null){
const have =keys.map(key=>({key,n:megaGemOwned(save,key,false),s:megaGemOwned(save,key,true)}));
const seed =getSeedKey(save);
let dry =pity?.dry ??(have.some(x=>x.n || x.s)? 0:start);
for(let i=0;i<2000;i++){
const pool =have.filter(x=>!x.n || !x.s);
if(!pool.length || !needShiny && pool.every(x=>x.n))break;
const roll =offset=>fixedRoll(seed,tag,start+i,offset);
const chance =pity ? Math.min(1,rate+Math.max(0,dry+2-pity.FROM)*pity.STEP):rate;
if(roll(salt)>= chance){dry++;continue;}
dry =0;
const item =pool[Math.floor(roll(salt+1)*pool.length)];
const shiny =item.n ||(!item.s && roll(shinySalt)<0.1);
if(!shiny || needShiny)return{count:i+1,key:item.key,shiny};
item.s =true;
}
return null;
}
function nextRaidGem(save,raid,cfg,wantShiny,inclusive =true){
const key =raid.key,seed =getSeedKey(save),start =+save.mega?.r?.[key] || 0;
const normal =megaGemOwned(save,key,false),shinyOwned =megaGemOwned(save,key,true);
if(raid.shiny ? shinyOwned:normal &&(!wantShiny || shinyOwned))return null;
const pity =cfg.PITY,dry =save.mega?.dry?.[key] ||{n:start,s:Math.floor(start*cfg.SHINY)};
let n =dry.n,s =dry.s;
for(let i=0;i<5000;i++){
const shiny =!!raid.shiny ||(pity && normal)|| fixedRoll(seed,'mraid:'+key,start+i,0)<cfg.SHINY;
if(shiny ? shinyOwned || !wantShiny && !raid.shiny:normal)continue;
let rate =raid.gem ?? cfg.GEM;
if(raid.gem == null && pity){
const attempt =(shiny ? ++s:++n)+ Number(inclusive);
const extra =shiny ?(attempt-pity.SHINY_FROM)*pity.SHINY_STEP:(attempt-pity.FROM)*pity.STEP;
rate =Math.min(1,rate+Math.max(0,extra));
}
if(fixedRoll(seed,'mraid:'+key,start+i,1)<rate)return{count:i+1,shiny};
}
return null;
}
function nextSpotGem(save,key,pity,wantShiny=true){
const m =save.mega ||{},seed =getSeedKey(save),start =+m.q?.[key] || 0;
const owned =megaGemOwned(save,key,false)|| megaGemOwned(save,key,true);
let dry =m.qd?.[key] ??(owned ? 0:start),hasShiny =megaGemOwned(save,key,true);
for(let i=0;i<500;i++){
const rate =pity ? Math.min(1,.01+Math.max(0,dry+2-pity)*.005):.01;
if(fixedRoll(seed,'spot:'+key,start+i,0)>=rate){dry++;continue;}
if(wantShiny || hasShiny || fixedRoll(seed,'spot:'+key,start+i,1)>=.1)return i+1;
hasShiny =true;
dry =0;
}
return null;
}
function zoneTeamSize(save,id,validUids){
const valid =validUids || new Set((save.mons || []).map(m => m.uid));
return new Set((save.eventTeams?.['zone:' + id] || []).filter(uid => valid.has(uid))).size;
}
function computeMegaPlanner(save,meta,mCfg){
const md =meta.megaData;
const seedKey =getSeedKey(save);
const now =Date.now();
const ctx =makeRouteCtx(save,meta,now);
const slotMs =meta.rawCfg.WEATHER?.SLOT_MS || 1800000;
const maxUnlocked =Math.min((save.adv?.unlocked ?? 0),Math.max(0,meta.storyData.chapters.length - 1));
const kalosDone =ctx.kalos;
const neededUids =new Set();
for(const r of md.raids)for(const uid of save.eventTeams?.['zone:' +(9000000 + r.mega)] || [])neededUids.add(uid);
const validUids =new Set();
const teamUidSet =new Set(save.team || []);
const teamBaseIds =new Set();
const r5MaxN ={282:0,373:0,445:0};
const r5MaxS ={282:0,373:0,445:0};
const trackR5 =m =>{
if(!m)return;
const bid =baseOfId(m.id,meta.dex);
if(bid !== 282 && bid !== 373 && bid !== 445)return;
const rk =m.rank || 0;
if(m.shiny){if(rk > r5MaxS[bid])r5MaxS[bid] =rk;}
else if(rk > r5MaxN[bid])r5MaxN[bid] =rk;
};
for(const m of save.mons || []){
if(!m)continue;
if(neededUids.size && neededUids.has(m.uid))validUids.add(m.uid);
if(teamUidSet.size && teamUidSet.has(m.uid)&& m.id)teamBaseIds.add(baseOfId(m.id,meta.dex));
trackR5(m);
}
for(const sl of save.under?.slots || [])for(const m of sl?.mons || [])trackR5(m);
for(const x of save.pension?.mons || [])if(x?.mon)trackR5(x.mon);
for(const x of [save.tradeOut,save.tradeIn,...(save.worldOuts || []),...(save.mktOut || [])])if(x?.mon)trackR5(x.mon);
const raidZoneCounts =md.raids.map(r => zoneTeamSize(save,9000000 + r.mega,validUids));
const battles =save.stats?.battles || 0;
const spotCooldowns =md.spotDrops.map(sp =>{
const gap =battles - save.mega?.qb?.[sp.gem];
return gap >= 0 && gap < 15 ? 15 - gap:0;
});
const opened4 =Math.max(0,Math.floor(+(save.under?.opened?.[4])|| 0));
const stoneDry =save.under?.stoneDry ?? '';
const towerTop =Math.max(save.tower?.top || 0,save.tower?.best?.floor || 0);
const teamSig =[...teamBaseIds].sort((a,b)=> a - b).join(',');
const r5Sig =[282,373,445].map(id => `${r5MaxN[id]}:${r5MaxS[id]}`).join(',');
const cfgSig =[+!!mCfg.needShiny,+!!mCfg.includeRaids,+!!mCfg.autoOptTeam,+!!mCfg.includeWild,+!!mCfg.includeSpot].join('');
const cacheKey =[
seedKey,ctx.signature,JSON.stringify(save.mega || null),
spotCooldowns.join(','),opened4,stoneDry,towerTop,
teamSig,raidZoneCounts.join(','),r5Sig,cfgSig
].join('|');
const planCache =meta.megaPlanCache ||(meta.megaPlanCache ={key:'',plan:null});
if(planCache.plan && planCache.key === cacheKey){
return{...planCache.plan,now};
}
const rankMax =meta.ugCfg.RANK_MAX || 5;
const unlockedRoutes =[];
for(let ci =0;ci <= maxUnlocked;ci++){
for(const rt of getChapterWildRoutes(ci,ctx,meta))unlockedRoutes.push(rt);
}
const items =[];
const farmCandidates =[];
const atPlace =(r,p)=> p === r.routeName || p === r.regKey+':'+r.routeName || p === r.regKey+':*';
function wildLocation(rule){
const groups =new Map();
for(const r of unlockedRoutes){
if(rule.at && !rule.at.some(p=>atPlace(r,p))|| rule.when && !r.conditions.includes(rule.when))continue;
const weight =r.pool.reduce((s,e)=>s+(rule.fam.includes(e.id)? e.w:0),0);
if(!weight)continue;
const g =groups.get(r.chIdx)||{routes:[],expected:0};
g.routes.push(r);g.expected += r.wildCount*weight/r.totalW;
g.density =g.expected/(r.kEnd+1);
groups.set(r.chIdx,g);
}
return [...groups.values()].sort((a,b)=>b.density-a.density)[0];
}
const needMore =(hasN,hasS)=> !hasN || mCfg.needShiny && !hasS;
const raidMap =new Map();
for(let ri =0;ri < md.raids.length;ri++){
const r =md.raids[ri];
const hasN =megaGemOwned(save,r.key,false),hasS =megaGemOwned(save,r.key,true);
const chIdx =meta.storyData.chapters.findIndex(c =>(c.reg || 'kanto')=== r.reg && c.name === r.chapter);
const unlocked =chIdx >= 0 && chIdx <= maxUnlocked;
const ch =unlocked ? meta.storyData.chapters[chIdx]:null;
const stepNode =ch ?(ch.steps || []).find(st =>(st.kind === 'route' || !r.when)&&(r.at || []).includes(st.name)):null;
const need =r.shiny ? !hasS:needMore(hasN,hasS);
const activeNow =need && kalosDone && unlocked && !!stepNode &&(!r.when || !ctx.roaming[chIdx] || ctx.roaming[chIdx] === r.when)&& isMegaRaidActiveAt(r,chIdx,stepNode,ctx.weatherSlot,ctx.phaseIdx,meta,ctx.roamWindows);
let nextSlotAt =null;
if(need && !activeNow && unlocked){
for(let off =1;off <= 48;off++){
const sl =ctx.weatherSlot + off;
if(isMegaRaidActiveAt(r,chIdx,stepNode,sl,getDayPhaseIdx(sl * slotMs),meta,ctx.roamWindows)){
nextSlotAt =sl * slotMs;
break;
}
}
}
const prize =nextRaidGem(save,r,md.chapterCfg,mCfg.needShiny,md.raidInclusive);
const rollsToDrop =prize?.count;
const zoneId =9000000 + r.mega;
const teamCap =meta.rawCfg.TEAM_SIZE || 6;
const zoneTeamCount =raidZoneCounts[ri];
const hasFullTeam =zoneTeamCount >= teamCap;
const entry ={
key:r.key,megaId:r.mega,cat:'raid',catLabel:'⚡天气突袭',
hasN,hasS,need,unlocked,activeNow,nextSlotAt,chIdx,
hasZoneTeam:zoneTeamCount > 0,hasFullTeam,zoneTeamCount,teamCap,
place:`${REGION_CN[r.reg] || r.reg} · ${r.chapter} (${(r.at || []).join('/')})`,
cond:r.when ? WEATHER_CN[r.when] || r.when:'限时训练家突袭',
rollsToDrop,zoneId,
detail:(hasFullTeam ? '专属队已满':'专属队 '+zoneTeamCount+'/'+teamCap)+ ' · ' +
(prize ? '预计再胜 '+prize.count+' 场获得'+(prize.shiny ? '闪光':'普通')+'石':'已满足目标或 5000 场内无匹配')
};
raidMap.set(r.key,entry);
if(need && unlocked && activeNow && mCfg.includeRaids &&(mCfg.autoOptTeam || hasFullTeam)){
farmCandidates.push({...entry,prio:10 + Math.min(85,(rollsToDrop || 5001)/10)});
}
}
const wildMap =new Map();
for(const wd of md.wildDrops){
const gList =[].concat(wd.gem);
const tag =wd.tag || wd.gem;
const nCount =Math.max(0,Math.floor(+(save.mega?.n?.[tag])|| 0));
const pity =md.wildPity ?{FROM:({0.01:100,0.015:75,0.03:50})[wd.rate] ?? Math.round(1.5/wd.rate),
STEP:.005,dry:save.mega?.nd?.[tag]}:null;
const prize =nextGem(save,gList,'gem:'+tag,nCount,wd.rate,0,2,mCfg.needShiny,pity);
const rollsToDrop =prize?.count,location =wildLocation(wd);
const rt =location?.routes[0],condOk =!!rt && kalosDone;
for(const gk of gList){
const gDef =md.byKey[gk];
if(!gDef)continue;
const hasN =megaGemOwned(save,gk,false),hasS =megaGemOwned(save,gk,true);
const need =needMore(hasN,hasS);
const entry ={
key:gk,megaId:gDef.mega,cat:'wild',catLabel:'🌿野外掉落',
hasN,hasS,need,unlocked:!!rt,activeNow:!!rt && condOk,
routeNames:location?.routes.map(r=>r.routeName)|| [],chIdx:rt?.chIdx ?? -1,
place:rt ? `${rt.regName} · ${rt.chName} (${rt.routeName})`:(wd.at ? wd.at.join(' / '):'全图刷家族'),
cond:wd.when ?(WEATHER_CN[wd.when] || wd.when):'全天候',
rollsToDrop,
detail:'目标家族基础 '+(wd.rate*100).toFixed(1)+'% · '+(prize ? '预计再遇 '+prize.count+' 只符合条件的目标后获得 '+prize.key+(prize.shiny ? '（闪）':'（普）'):'已满足目标或 2000 次内无匹配')
};
wildMap.set(gk,entry);
if(need && rt && condOk && mCfg.includeWild){
if(!prize || prize.key === gk)farmCandidates.push({...entry,prio:100+Math.min(100000,(rollsToDrop || 2001)/location.density)});
}
}
}
const spotMap =new Map();
for(let si =0;si < md.spotDrops.length;si++){
const sp =md.spotDrops[si];
const gDef =md.byKey[sp.gem];
if(!gDef)continue;
const hasN =megaGemOwned(save,sp.gem,false),hasS =megaGemOwned(save,sp.gem,true);
const need =needMore(hasN,hasS);
const places =unlockedRoutes.filter(r=>atPlace(r,sp.at));
const rt =places.find(r=>!sp.when || r.conditions.includes(sp.when))|| places[0];
const condOk =kalosDone &&(!sp.when || rt?.conditions.includes(sp.when));
const teamOk =(sp.team || []).every(id => teamBaseIds.has(id));
const waitingPick =save.mega?.wait &&(sp.gem in save.mega.wait);
const rollsToDrop =waitingPick ? 0:nextSpotGem(save,sp.gem,md.spotPity,mCfg.needShiny);
const cooldown =spotCooldowns[si];
const minBattles =rollsToDrop ? cooldown+(rollsToDrop-1)*15:0;
const teamNames =(sp.team || []).map(id => getMonName(id,meta)).join('+');
const entry ={
key:sp.gem,megaId:gDef.mega,cat:'spot',catLabel:'🎒带队拾取',
hasN,hasS,need,unlocked:!!rt,activeNow:!!rt && condOk && teamOk,
chIdx:rt?.chIdx ?? -1,teamOk,waitingPick,
cooldown,
place:rt ? `${rt.regName} · ${rt.chName} (${rt.routeName})`:sp.at,
cond:`带【${teamNames}】${sp.when ? ' + ' +(WEATHER_CN[sp.when] || sp.when):''}`,
rollsToDrop,
detail:waitingPick ? '🔥 已刷新，前往地图拾取':!teamOk ? '需先将 '+teamNames+' 放入冒险队':
!need ? '已满足目标':rollsToDrop ? '第 '+rollsToDrop+' 次有效判定掉落 · 冷却还剩 '+cooldown+' 场 · 至少再战 '+minBattles+' 场，须重新生成符合条件的章节':'500 次判定内未命中'
};
spotMap.set(sp.gem,entry);
if(need && rt && mCfg.includeSpot &&(waitingPick || condOk && teamOk)){
farmCandidates.push({...entry,prio:waitingPick ? 0:100+(rollsToDrop ? minBattles:501*15)});
}
}
const geoPity =meta.rawCfg.UNDERGROUND?.MEGA_STONES?.PITY;
const stone =kalosDone && nextGem(save,md.ugKeys,'geode4',opened4,md.ugRate,20,22,mCfg.needShiny,
geoPity &&{...geoPity,dry:save.under?.stoneDry});
const r5Map ={gardevoirite:282,salamencite:373,garchompite:445};
const auProg =Array.isArray(save.mega?.au)? save.mega.au:[0,0];
for(const g of md.gems){
if(raidMap.has(g.key)){items.push(raidMap.get(g.key));continue;}
if(wildMap.has(g.key)){items.push(wildMap.get(g.key));continue;}
if(spotMap.has(g.key)){items.push(spotMap.get(g.key));continue;}
const hasN =megaGemOwned(save,g.key,false),hasS =megaGemOwned(save,g.key,true);
const need =needMore(hasN,hasS);
if(md.ugKeys.includes(g.key)){
items.push({
key:g.key,megaId:g.mega,cat:'ug',catLabel:'🪨地下晶洞',
hasN,hasS,need,unlocked:kalosDone,activeNow:false,chIdx:-1,
place:'地下探险 Mega 晶洞',cond:'开启 geode4 (基础 '+(md.ugRate*100)+'%)',
detail:!kalosDone ? '需先通关卡洛斯联盟':'当前已开 '+opened4+' 个 · '+(stone ? '预计再开 '+stone.count+' 个获得 '+stone.key+(stone.shiny ? '（闪）':'（普）'):'已满足目标或 2000 次内无匹配')
});
}else if(r5Map[g.key]){
const bid =r5Map[g.key];
const maxRkN =r5MaxN[bid];
const maxRkS =r5MaxS[bid];
items.push({
key:g.key,megaId:g.mega,cat:'ach',catLabel:'🏆地下R5',
hasN,hasS,need,unlocked:kalosDone,activeNow:false,chIdx:-1,
place:`将 ${getMonName(bid,meta)} 升至满阶 R${toRoman(rankMax)}`,cond:'普/闪分别升满',
detail:`当前最高：普 R${toRoman(maxRkN)} / 闪 R${toRoman(maxRkS)}`
});
}else if(g.key === 'metagrossite'){
items.push({
key:g.key,megaId:g.mega,cat:'ach',catLabel:'🗼对战塔',
hasN,hasS,need,unlocked:kalosDone,activeNow:false,chIdx:-1,
place:'对战塔 165层(普) / 200层(闪)',cond:'爬塔成就',
detail:`当前最高记录：${towerTop} 层`
});
}else if(g.key === 'kangaskhanite'){
items.push({
key:g.key,megaId:g.mega,cat:'ach',catLabel:'🥚培育屋',
hasN,hasS,need,unlocked:kalosDone,activeNow:false,chIdx:-1,
place:'培育屋孵出袋兽蛋',cond:'普蛋给普石 / 闪蛋给闪石',
detail:'孵出对应袋兽自动赠送'
});
}else if(g.key === 'audinite'){
items.push({
key:g.key,megaId:g.mega,cat:'ach',catLabel:'🥚培育屋',
hasN,hasS,need,unlocked:kalosDone,activeNow:false,chIdx:-1,
place:'差不多娃娃放培育屋陪伴孵 25 蛋',cond:'普/闪分别计数',
detail:`当前进度：普 ${auProg[0] || 0}/25 · 闪 ${auProg[1] || 0}/25`
});
}else if(g.key === 'alakazite'){
items.push({
key:g.key,megaId:g.mega,cat:'ach',catLabel:'🎰游戏厅',
hasN,hasS,need,unlocked:true,activeNow:false,chIdx:-1,
place:'游戏厅推币/弹珠台头奖',cond:'推落台边获得',
detail:'游戏厅专属奖励'
});
}else{
items.push({
key:g.key,megaId:g.mega,cat:'ach',catLabel:'✨其他',
hasN,hasS,need,unlocked:true,activeNow:false,chIdx:-1,
place:'剧情或特殊途径',cond:'-',detail:'-'
});
}
}
farmCandidates.sort((a,b)=> a.prio - b.prio);
const gotN =items.filter(x => x.hasN).length,gotS =items.filter(x => x.hasS).length;
const plan ={kalosDone,items,farmCandidates,gotN,gotS,total:items.length,now};
planCache.key =cacheKey;
planCache.plan =plan;
return{...plan};
}
function typeEff(atk,defs,chart){
let m =1;for(let i =0;i < defs.length;i++){const v =chart[atk]?.[defs[i]];if(v !== undefined)m *= v;}return m;
}
function tasteEff(v,cfg){
const m =Math.min(Math.max(+v || 0,0),cfg.MAX)/ cfg.MAX;
return cfg.CAP *((1 - cfg.LIN)*(1 -(1 - m)** 2)+ cfg.LIN * m);
}
function dexRegion(d,meta){
return !d?.mega && d?.formRegion || meta.regions.find(r=>d?.num>=r.dex[0] && d.num<=r.dex[1])?.key;
}
function shinyBonuses(save,meta){
const cfg =meta.rawCfg.SHINY_DEX;
if(!cfg?.ON)return{};
const excluded =new Set(meta.rawCfg.ONLINE_TRADE?.QUEST || []);
const seen =new Set(Object.keys(save.dex ||{}).filter(k=>save.dex[k]?.shiny).map(k=>baseOfId(+k,meta.dex)));
const bonus ={};
for(const r of meta.regions){
const ids =Object.values(meta.dex).filter(d=>d.id===d.num && d.id>=r.dex[0] && d.id<=r.dex[1] &&
!d.legendary && !d.mythical && !excluded.has(d.id));
const n =ids.filter(d=>seen.has(d.id)).length;
bonus[r.key] =ids.length ? Math.floor(n*cfg.STEPS/ids.length)*(cfg.MAX/cfg.STEPS):0;
}
return bonus;
}
function calcStats(mon,d,meta,ovLv =null,ovRk =null){
const lv =ovLv ??(mon.level || 5),rk =Math.min(meta.rankMax,Math.max(0,Math.floor(ovRk ??(mon.rank || 0))));
const shiny=mon.lent && mon.sb>=0 ? mon.sb/100:(meta.shinyByRegion?.[dexRegion(d,meta)] ?? meta.shinyBonus);
const arceus=mon.uid&&!mon.foe&&!mon.lent&&baseOfId(mon.id,meta.dex)===493 ? meta.arceusBonus||0:0;
const mult =(mon.shiny ? 1 + shiny:1)*(1+arceus)*(mon.statMult || 1)*(meta.rankStat ** rk);
const st =d.stats,tm =k => mon.taste?.h ?(1 + tasteEff(mon.taste.up?.[k] || 0,meta.tastesCfg)-(k === mon.taste.h ? meta.tastesCfg.DIS0:0)):1;
const f =k => Math.floor((Math.floor(2 * st[k] * lv / 100)+ 5)* mult * tm(k));
const rawHp =Math.floor((Math.floor(2 * st.hp * lv / 100)+ lv + 10)* mult);
const cfg =meta.rawCfg;
const hpScale =Math.min(cfg.HP_LEVEL_MAX ?? 2.5,1 +(cfg.HP_LEVEL_SCALE ?? 1.5)* lv / 100);
return{hp:Math.floor(rawHp * hpScale *(cfg.HP_BOOST ?? 1.1)*(mon.hpMult || 1)),atk:f('atk'),def:f('def'),spa:f('spa'),spd:f('spd'),spe:f('spe')};
}
function getCompiledMoves(id,lv,ban,meta){
const bk =ban?.length ? `${id}|${lv}|${[...ban].sort().join(',')}`:`${id}|${lv}`;
if(meta.compiledMoveCache.has(bk))return meta.compiledMoveCache.get(bk);
const d =resolveDex(id,meta),cfg =meta.rawCfg,bl =cfg.MOVE_BLACKLIST || DEFAULT_BLACKLIST;
let learn =d?.learnAll || d?.learn || [];
if(ban?.length){
const filt =learn.filter(([,mk])=> !ban.includes(mk));
if(filt.some(([rl,mk])=> rl <= lv && calcMovePower(mk,cfg,meta.moves)> 0))learn =filt;
}
const dmgMoves =[],stMoves =[];
for(const [rl,mk] of learn){
if(rl > lv || bl.includes(mk))continue;
const mv =meta.moves[mk];if(!mv)continue;
const pwr =calcMovePower(mk,cfg,meta.moves);
if(pwr > 0){
const stRaw =meta.statusMoves[mk] || null;
dmgMoves.push({
key:mk,type:mv.type,isPhys:mv.cat === 'phys',power:pwr,
minPower:calcMinPower(mk,cfg,meta.moves),acc:calcMoveAcc(mk,cfg,meta.moves),
stab:(d?.types || []).includes(mv.type)? 1.5:1.0,
mh:cfg.MULTI_HIT?.[mk] ?? null,basePwr:mv.power || 0,
stName:stRaw ? stRaw[0]:null,
stChance:stRaw ? Math.min(stRaw[1],STATUS_SIG_CAP.has(mk)? 75:30):0
});
}else{
const stRaw =meta.statusMoves[mk];
if(stRaw)stMoves.push({key:mk,type:mv.type,status:stRaw[0],chance:Math.min(mv.acc || stRaw[1],75)});
}
}
const pruned =[];
for(let i =0;i < dmgMoves.length;i++){
const b =dmgMoves[i];
let dom =false;
for(let j =0;j < dmgMoves.length;j++){
if(i === j)continue;
const a =dmgMoves[j];
if(a.type === b.type && a.isPhys === b.isPhys && a.power >= b.power && a.minPower >= b.minPower && a.acc >= b.acc &&(a.power > b.power || a.acc > b.acc || j < i)){
dom =true;
break;
}
}
if(!dom)pruned.push(b);
}
const out ={dmgMoves:pruned,stMoves};
meta.compiledMoveCache.set(bk,out);
return out;
}
function compileMon(mon,meta){
const d =resolveDex(mon.id,meta)||{types:['normal'],stats:{hp:50,atk:50,def:50,spa:50,spd:50,spe:50}};
const st =calcStats(mon,d,meta);
const{dmgMoves,stMoves}=getCompiledMoves(mon.id,mon.level || 5,mon.ban,meta);
return{
uid:mon.uid,id:mon.id,level:mon.level || 5,types:d.types,
st,maxHp:st.hp,hp:st.hp,dmgMoves,stMoves,
status:null,sleep:0,confused:0,bit:0,missGuard:false
};
}
const STRUGGLE_MV ={key:'struggle',type:'normal',isPhys:true,power:50,minPower:50,acc:100,stab:1,typeless:true,mh:null,basePwr:50,stName:null,stChance:0};
function calcHitDmg(att,def,mv,eff,crit,roll,lvGapBase,pwrOv =null,lvMult =null){
const aOff =mv.isPhys ? att.st.atk *(att.status === 'burn' ? 0.75:1):att.st.spa *(att.status === 'poison' ? 0.75:1);
const dDef =mv.isPhys ? def.st.def *(def.status === 'sleep' ? 0.75:1):def.st.spd *(def.status === 'freeze' ? 0.75:1);
const base =((2 * att.level)/ 5 + 2)*(pwrOv ?? mv.power)* aOff / Math.max(1,dDef)/ 50 + 2;
const lvm =lvMult ??(lvGapBase **(att.level - def.level));
return Math.max(1,Math.floor(base *(mv.typeless ? 1:mv.stab)* eff * lvm *(crit ? 1.5:1)* roll));
}
function pickBestMv(att,def,chart){
const list =att.dmgMoves;if(!list.length)return STRUGGLE_MV;
const aAtk =att.st.atk *(att.status === 'burn' ? 0.75:1),aSpa =att.st.spa *(att.status === 'poison' ? 0.75:1);
const dDef =Math.max(1,def.st.def *(def.status === 'sleep' ? 0.75:1)),dSpd =Math.max(1,def.st.spd *(def.status === 'freeze' ? 0.75:1));
const lvC =(2 * att.level)/ 5 + 2;
let best =null,bestSc =0;
for(let i =0;i < list.length;i++){
const mv =list[i],eff =typeEff(mv.type,def.types,chart);
if(eff <= 0)continue;
const sc =(lvC * mv.power *(mv.isPhys ? aAtk:aSpa)/(mv.isPhys ? dDef:dSpd)/ 50 + 2)*(mv.acc / 100)* mv.stab * eff;
if(sc > bestSc){bestSc =sc;best =mv;}
}
return best || STRUGGLE_MV;
}
function pickKillMv(att,def,isAlly,enemyMult,lvGapBase,chart,lvMult =null){
const list =att.dmgMoves;
if(!list.length)return null;
const aAtk =att.st.atk *(att.status === 'burn' ? 0.75:1),aSpa =att.st.spa *(att.status === 'poison' ? 0.75:1);
const dDef =Math.max(1,def.st.def *(def.status === 'sleep' ? 0.75:1)),dSpd =Math.max(1,def.st.spd *(def.status === 'freeze' ? 0.75:1));
const lvC =(2 * att.level)/ 5 + 2;
const lvm =lvMult ??(lvGapBase **(att.level - def.level));
let best =null;
for(let i =0;i < list.length;i++){
const mv =list[i],eff =typeEff(mv.type,def.types,chart);
if(eff <= 0)continue;
const base =lvC *(mv.minPower ?? mv.power)*(mv.isPhys ? aAtk:aSpa)/(mv.isPhys ? dDef:dSpd)/ 50 + 2;
let d =Math.max(1,Math.floor(base *(mv.typeless ? 1:mv.stab)* eff * lvm * 0.85));
if(!isAlly)d =Math.max(1,Math.round(d * enemyMult));
if(d >= def.hp &&(!best || mv.acc > best.acc ||(mv.acc === best.acc && mv.power > best.power)))best =mv;
}
return best;
}
function canGetStatus(def,st){
if(st === 'confusion')return !def.confused;
if(def.status)return false;
const imm =STATUS_IMMUNE[st];
if(!imm?.length)return true;
for(let i =0;i < imm.length;i++)if(def.types.includes(imm[i]))return false;
return true;
}
function pickStatusMv(att,def,chart){
let found =null;
for(let i =0;i < att.stMoves.length;i++){
const s =att.stMoves[i];
if(canGetStatus(def,s.status)&& typeEff(s.type,def.types,chart)!== 0)found =s;
}
return found;
}
function matchupTurns(a,d,dmgMult,lvGapBase,chart,lvMult =null){
const aSt =a.status,dSt =d.status;a.status =null;d.status =null;
const mv =pickBestMv(a,d,chart);
const eff =mv.typeless ? 1:typeEff(mv.type,d.types,chart);
const exp =eff ? calcHitDmg(a,d,mv,eff,false,0.925,lvGapBase,null,lvMult)* dmgMult *(mv.acc / 100):0;
a.status =aSt;d.status =dSt;
return{turns:exp > 0 ? Math.max(1,d.maxHp / exp):1000,eff};
}
function compiledXt(ally,foe,lvGapBase,chart,lvMultA2F =null,lvMultF2A =null){
return Math.log2(matchupTurns(foe,ally,1,lvGapBase,chart,lvMultF2A).turns / matchupTurns(ally,foe,1,lvGapBase,chart,lvMultA2F).turns);
}
function getMaxClearedDex(save,meta){
const done =meta.regions.filter(r=>!r.follows && regionDone(save,meta,r.key));
return Math.max(151,...done.map(r=>r.dex[1]));
}
function getThemePools(themeKey,maxDex,meta){
const ck =`${themeKey}|${maxDex}`;
if(meta.poolCache.has(ck))return meta.poolCache.get(ck);
const th =meta.themeMap[themeKey],[gMin,gMax] =meta.guardRule.range,ug =meta.ugCfg;
const baseAll =Object.values(meta.dex).filter(d => d.id === d.num && !d.legendary && !d.mythical && !d.baby && !d.unique);
const pickRange =(lo,hi)=> baseAll.filter(d => d.id >= lo && d.id <= hi && d.types.some(t => th.types.includes(t))&& !(meta.ugEvos[d.id] || []).some(e => e.to <= hi && meta.dex[e.to]));
const wild =pickRange(1,maxDex).map(d => d.id);
const guard =pickRange(gMin,gMax).sort((a,b)=> b.bst - a.bst).slice(0,ug.GUARD_POOL).map(d => d.id);
const finalWild =wild.length ? wild:guard;
const finalGuard =guard.length ? guard:finalWild;
const wSampleCfg =ug.FOE_RANKS ?{rank:2,statMult:1}:{rank:0,statMult:1.35};
const gSampleCfg =ug.FOE_RANKS ?{rank:3,statMult:ug.GUARD_MULT}:{rank:0,statMult:ug.GUARD_MULT * 1.35};
const step =Math.max(1,Math.ceil(finalWild.length / 16));
const sWild =[];for(let i =0;i < finalWild.length;i += step)sWild.push(compileMon({uid:`sw${finalWild[i]}`,id:finalWild[i],level:100,shiny:false,...wSampleCfg},meta));
const sGuard =finalGuard.map(id => compileMon({uid:`sg${id}`,id,level:100,shiny:false,...gSampleCfg},meta));
const out ={wild:finalWild,guard:finalGuard,sWild,sGuard};
meta.poolCache.set(ck,out);
return out;
}
function floorLv(f,ug){return Math.min(100,Math.round(ug.LV0 +(f - 1)* ug.STEP));}
function floorMult(f,ug){
const fr =ug.FOE_RANKS;
if(fr)return 1 + Math.max(0,f -(fr.FROM +(ug.RANK_MAX ?? 5)* fr.EVERY))*(fr.AFTER || 0);
const capF =Math.ceil((100 - ug.LV0)/ ug.STEP)+ 1;
const d1 =ug.DEEP_FROM || Infinity,d2 =Math.max(d1,ug.DEEP2_FROM || Infinity);
const o1 =ug.DEEP_OVER ?? ug.OVER,o2 =ug.DEEP2_OVER ?? o1;
return 1 + Math.max(0,Math.min(f,d1)- capF)* ug.OVER + Math.max(0,Math.min(f,d2)- d1)* o1 + Math.max(0,f - d2)* o2;
}
function foeRankRange(f,ug){
const fr =ug.FOE_RANKS;
if(!fr || f < fr.FROM)return null;
const t =(f - fr.FROM)/ fr.EVERY,mx =ug.RANK_MAX ?? 5;
if(t >= mx)return{low:mx,high:mx,p:1};
const hi =Math.floor(t)+ 1;
return{low:hi - 1,high:hi,p:t % 1};
}
async function trialTeams(G,input,tell,sliced,signal){
const{ctx,save}=structuredClone(input),{kind,id,day,tier,from}=ctx;
const M=G.Game,A=G.Adventure,L=G.LegendZones,C=G.CONFIG,candy=kind==='candy',bloc=kind==='bloc',league=kind==='league';
const size=candy?C.CANDY_RUN.TEAM:bloc?C.BLOC_BOSS.TEAM:C.TEAM_SIZE;
const elite=league || !!tier,zone=kind==='zone'?L.get(id):null;
if(kind==='zone' &&(!zone || zone.mch || zone.wb))throw Error('当前特殊区域不支持战斗试算');
if(league && !tier)throw Error('请先选择可挑战的精英联盟等级');
const target=zone?(tier?L.eliteFoe(zone):L.foe(zone)):null;
const cap=candy||bloc?100:zone&&!tier?zone.level:C.MAX_LEVEL;
let stamp=performance.now();
async function rest(){
if(signal?.aborted)throw UG_CANCEL;
if(sliced && performance.now()-stamp>=8){await new Promise(r=>setTimeout(r,0));stamp=performance.now()}
}
const seed=i=>{let x=(i+7)*2654435761>>>0;return()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296)};
G.TabLock={mine:()=>false};
const raw=M.freshState();
raw.mega={g:{},s:{},r0:1};
const initial=()=>Object.assign(structuredClone(raw),{trainer:save.trainer,dex:save.dex,link:save.link?structuredClone(save.link):null,autoSwitch:save.autoSwitch,muted:true,elite:structuredClone(save.elite||{}),seen:save.seen||{},travel:structuredClone(save.travel||raw.travel)});
const pool=initial();pool.mons=save.mons;G.setReplayState(pool);
const arceus=save.arceus||save.mons.filter(m=>M.isArceus?.(m.id));
Object.assign(A.ensure(),save.adv);
if(zone?.mega)G.MegaRaid.gone=()=>false;
const opponents=[];
if(zone)opponents.push(target);
if(bloc)opponents.push(day.boss);
if(candy)opponents.push(...G.CandyRun.poolOf(day.type).sort((x,y)=>y.stats.atk+y.stats.spa-x.stats.atk-x.stats.spa).slice(0,10).map(x=>x.id));
if(league){
A.state.league={reg:id,tier,back:0,tries:1};G.nodes.league();
for(const node of A.state.nodes)for(const pair of node.team||[])opponents.push(pair[0]);
A.state.league=null;
}
if(!opponents.length || opponents.some(x=>!M.DEX[x]))throw Error('无法识别本场对手');
const candidates=[];
tell('筛选可出战的队员…');
const loans=zone||league?save.loans||[]:[];
const mult=(type,types)=>types.reduce((q,t)=>q*(G.TYPE_CHART[type]?.[t]??1),1);
const oppInfo=opponents.map(oid=>{const d=M.DEX[oid];return{d,typeKey:d.types.join('/')}});
for(const m of [...M.allMons(),...loans]){
if(!m?.uid || !M.DEX[m.id])continue;
if(m.lent){
if(!loans.includes(m)||M.isLegend(m.id))continue;
m.level=Math.min(m.level,C.MAX_LEVEL);
if(m.sb>=0)m.sb=Math.min(m.sb,Math.round((C.SHINY_DEX?.MAX||0)*100));
}else if(zone?M.can(m,'zone',id):league?M.can(m,'region',id):!(bloc?G.BlocBoss:G.CandyRun).allowed(m))continue;
const unit={...m,level:Math.min(m.level,cap)},stats=M.cardStats(unit);
const monTypes=M.DEX[m.id].types,speFactor=1+stats.spe/1600,byType=new Map();
const scores=oppInfo.map(({d,typeKey})=>{
let entry=byType.get(typeKey);
if(entry===undefined){
const move=M.bestMoveAgainst(unit,d.types);
if(!move)entry=null;
else{
const moveMult=mult(move.type,d.types);
const stab=monTypes.includes(move.type)?1.5:1;
const threat=Math.max(.25,...d.types.map(t=>mult(t,monTypes)));
entry={move,moveMult,stab,sqrtTerm:Math.sqrt(stats.hp*(stats.def+stats.spd)/threat)};
}
byType.set(typeKey,entry);
}
if(!entry)return 0;
const{move,moveMult,stab,sqrtTerm}=entry;
const damage=(move.cat==='spec'?stats.spa/d.stats.spd:stats.atk/d.stats.def)*Math.max(1,move.power)*moveMult*stab;
return damage*sqrtTerm*speFactor;
});
candidates.push({m,scores,legend:M.isLegend(m.id),key:elite?M.speciesOf(m):M.beingOf(m),score:scores.reduce((a,b)=>a+b,0)/scores.length});
if(candidates.length%15===0)await rest();
}
candidates.sort((a,b)=>b.score-a.score);
const own=candidates.filter(x=>!x.m.lent),friends=candidates.filter(x=>x.m.lent);
const megas=own.filter(x=>M.isMegaMon(x.m));
const shortlist=new Set([...own.slice(0,64),...friends.slice(0,16),...megas.slice(0,8)]);
const extras=new Set();
for(const x of own){
if((elite && x.legend)|| G.Mega.byMega?.[x.m.id] || extras.has(x.key))continue;
extras.add(x.key);shortlist.add(x);
if(extras.size>=size*2)break;
}
for(let k=0;k<opponents.length;k++){
let t0=null,t1=null,t2=null,s0=-Infinity,s1=-Infinity,s2=-Infinity;
for(let i=0;i<candidates.length;i++){
const c=candidates[i],s=c.scores[k];
if(!t0||s>s0){t2=t1;s2=s1;t1=t0;s1=s0;t0=c;s0=s}
else if(!t1||s>s1){t2=t1;s2=s1;t1=c;s1=s}
else if(!t2||s>s2){t2=c;s2=s}
}
if(t0)shortlist.add(t0);
if(t1)shortlist.add(t1);
if(t2)shortlist.add(t2);
}
const squads=[],seen=new Set(),rng=seed(42);
const budget=candy?12:24;
function addSquad(members){
const key=members[0].m.uid+'|'+members.slice(1).map(x=>x.m.uid).sort().join('|');
if(seen.has(key)||squads.length>=budget)return;
seen.add(key);
squads.push({members,wins:0,total:0,time:0,samples:0,power:members.reduce((n,x)=>n+x.score,0)});
}
for(let v=0;v<96 && squads.length<budget;v++){
await rest();
const forced=v%3===1?friends[Math.floor(v/3)%16]:v%3===2?(megas[Math.floor(v/3)]||own[size+Math.floor(v/3)]):null;
const picked=[],coverage=opponents.map(()=>0);
while(picked.length<size){
let winner=null,best=-1;
for(const x of shortlist){
if(!picked.length&&forced&&x!==forced)continue;
if(x.m.lent&&(v%3===0||picked.some(y=>y.m.lent)))continue;
if(picked.some(y=>y===x || y.key===x.key || M.teamApart(y.m,x.m)))continue;
if(elite && x.legend && picked.filter(y=>y.legend).length>=C.ELITE.LEGENDS)continue;
const complement=x.scores.reduce((s,t,k)=>s+t/(1+coverage[k]/(candidates[0].score||1)),0)/coverage.length;
let value=(x.score+complement*(v%4))*(v===0?1:1+rng()*(.14+.08*(v%8)));
if(!forced && v>0 && v<=size && x===squads[0]?.members[v-1])continue;
if(value>best){best=value;winner=x}
}
if(!winner)break;
picked.push(winner);winner.scores.forEach((t,k)=>coverage[k]+=t);
}
if(!picked.length)continue;
if(picked.length<(squads[0]?.members.length||0))continue;
if(picked.length>(squads[0]?.members.length||0)){squads.length=0;seen.clear()}
addSquad(picked);
if(!picked.some(x=>M.isMegaMon(x.m))){
for(const x of megas){
const i=picked.findIndex(y=>!y.m.lent&&y.m.id===G.FORMS.baseOf(x.m.id));
if(i<0||picked.some((y,j)=>i!==j&&(x.key===y.key||M.teamApart(y.m,x.m))))continue;
const pair=picked.slice();pair[i]=x;
if(elite&&pair.filter(y=>y.legend).length>C.ELITE.LEGENDS)continue;
addSquad(pair);
if(squads.length>=budget)break;
}
}
await rest();
}
if(!squads.length)throw Error('无法组成符合条件的队伍');
const stages=bloc?G.BlocBoss.stepsOf(day.taste):[];
const next=bloc?stages.findIndex((_,k)=>G.BlocBoss.eqStep(k,day.taste)>(save.bloc?.best??-1)):0;
const goal=bloc?(next<0?stages.length-1:Math.min(stages.length-1,Math.max(1,next))):candy?Math.max(from+9,(save.candy?.best||0)+1):1;
async function trial(q,n){
const team=structuredClone(q.members.map(x=>x.m)),uids=team.map(x=>x.uid);
const loan=team.find(m=>m.lent);
G.FriendLend=loan?{mon:uid=>uid===loan.uid?loan:null,step:()=>false}:undefined;
const s=initial();Object.assign(s,{mons:team.filter(m=>!m.lent),team:uids.slice(),road:uids.slice(),eventTeams:{[ctx.key]:uids.slice()}});
if(team.some(m=>M.isArceus?.(m.id)))s.mons.push(...arceus.filter(m=>!uids.includes(m.uid)));
G.setReplayState(s);
const result=M.sandbox(s,()=>{
M.setDice(M.awayDice('practice|'+ctx.key+'|'+n));
const adv=A.ensure();Object.assign(adv,save.adv,{zone:null,league:null,tower:null,event:null,pending:null});
if(bloc){
const r=G.BlocBoss.plan(team,day,Math.floor(seed(n)()*2147483646)+1);
return [r.step>=goal,r.step+1-r.pct,r.dur];
}
if(zone)adv.zone={id,foe:target,level:cap,back:adv.chapter,...tier?{elite:Math.min(5,tier===7?1:tier)}:{},...tier===6?{chroma:2}:{},...tier===7?{mcap:true}:{}};
if(league)adv.league={reg:id,tier,back:adv.chapter,tries:1,team:uids.slice()};
if(candy){
adv.tower={kind:'candy',back:adv.chapter};
G.CandyRun.state().run={day:day.day,type:day.type,floor:from,from,ms:0,got:{},skipPaid:from===1,mons:team.map(m=>({uid:'c:'+m.uid,src:m.uid,id:m.id,rank:m.rank,level:Math.min(m.level,100),xp:0,shiny:m.shiny,taste:m.taste,ban:m.ban}))};
}
G.nodes[kind]();M.healTeam();
if(loan&&!M.activeTeam().includes(loan.uid))throw Error('游戏未将借将加入模拟队伍，请重新检查名单');
});
if(result)return result;
let highest=from-1,i=0,progress=0;
while(i<6000){
const outcome=M.sandbox(s,()=>{
const end=sliced?Math.min(i+24,6000):6000;
while(i<end){
i++;
const battle=s.adv.battle,node=s.adv.node;
A.addTime(C.ACTION_MS);
const events=A.step(),sec=i*C.ACTION_MS/1000;
if(!candy && battle?.enemies?.length){
const left=battle.enemies.reduce((sum,m)=>sum+Math.max(0,m.hp||0)/Math.max(1,m.maxHp||m.hp||1),0);
progress=Math.max(progress,node-left/battle.enemies.length);
}
for(const ev of events){
if(ev.type==='towerFloor')highest=ev.floor;
if(ev.type==='towerEnd')return [ev.floor>=goal,ev.floor,sec];
if(ev.type==='zoneShut'||ev.type==='zoneOver'||ev.type==='waiting')throw Error('当前挑战状态无法重放，请检查等级或前置条件');
if(ev.type==='defeat'||(ev.type==='fled'&&!candy&&zone&&battle?.kind==='static')||ev.type==='zoneLoop')return [false,candy?highest:progress,sec];
if(ev.type==='eliteWin'||ev.type==='leagueEliteDone'||(zone&&ev.type==='victory'&&ev.kind==='static'))return [true,1,sec];
}
}
});
if(outcome)return outcome;
await rest();
}
throw Error('试算达到步数上限，未计为胜负');
}
const duration=q=>q.wins?q.time/q.wins:Infinity;
const progress=(x,y)=>y.total/y.samples-x.total/x.samples;
const cmp=(x,y)=>y.wins/y.samples-x.wins/x.samples ||(candy||bloc||!x.wins?progress(x,y):0)|| duration(x)-duration(y)|| y.power-x.power;
const speed=(x,y)=>duration(x)-duration(y)||cmp(x,y);
let finalists=squads;
try{
for(const [rounds,keep] of [[candy?1:3,candy?5:9],[candy?3:10,3],[candy?6:32,3]]){
for(const q of finalists){
tell('试算 '+(finalists.indexOf(q)+1)+' / '+finalists.length+' 队 · 每队 '+rounds+' 局');
while(q.samples<rounds){
const [won,value,seconds]=await trial(q,q.samples);
M.setDice(null);
if(candy&&G.CandyRun.run())G.CandyRun.finish();
q.wins+=+won;q.total+=value;if(won)q.time+=seconds;q.samples++;
await rest();
}
}
if(rounds!==(candy?6:32)){
const fast=[...finalists].sort(speed).slice(0,3);
finalists=[...new Set([...finalists.sort(cmp).slice(0,keep),...fast])];
}
}
}finally{M.setDice(null)}
const rank=order=>[...finalists].sort(order).slice(0,3).map(q=>({ids:q.members.map(x=>x.m.uid),rate:q.wins/q.samples,avg:q.total/q.samples,secs:q.wins?duration(q):null,n:q.samples,wins:q.wins}));
return{owned:own.length,borrowed:friends.length,borrowTeams:squads.filter(q=>q.members.some(x=>x.m.lent)).length,
megaTeams:squads.filter(q=>q.members.some(x=>M.isMegaMon(x.m))).length,count:squads.length,goal,size,rows:rank(cmp),speedRows:rank(speed)};
}
function simulateUgTeam(game,team,theme,start,seq){
const loan=team.find(m=>m.lent);
game.FriendLend=loan?{mon:uid=>uid===loan.uid?loan:null}:undefined;
return game.Underground.simulate(team,theme,start,seq);
}
function battleSources(src,root,dataRoot=root){
const prefix=root+'.',readPrefix=dataRoot+'.';
const part=(start,end,anchor)=>{
const i=anchor ? src.lastIndexOf(start,src.indexOf(anchor)):src.indexOf(start);
const j=src.indexOf(end,i+start.length);
if(i<0 || j<=i || anchor && !src.slice(i,j).includes(anchor))throw Error('无法定位 '+(anchor||start));
return src.slice(i,j);
};
const game=part('function(){const ',','+prefix+'Mega=function',prefix+'Game={get S()');
const adv=part('function(){const ',','+prefix+'Underground=function',prefix+'Adventure={');
const ug=part(prefix+'Underground=function',','+prefix+'Events=function');
const state=game.match(/\.Game=\{get S\(\)\{return ([\w$]+)\}/)?.[1];
const fresh=game.match(/,freshState:([\w$]+),/)?.[1];
const pauseId=ug.match(/new Promise\(([\w$]+)=>([\w$]+)\(\1,0\)\)/)?.[2];
const sim=ug.match(/,simulate:([\w$]+)\}/)?.[1];
const loot=/,loot:[\w$]+\([\w$]+,[\w$]+,[\w$]+,[\w$]+\),foes:/;
if(!state || !fresh || !game.includes('let '+state+';')|| !adv.includes('='+readPrefix+'Game,{rand:'))throw Error('战斗模块接口变化');
const send=ug.match(/Number\.isInteger\(([\w$]+)\(\)\.n\)&&\1\(\)\.n>=0\?\1\(\)\.n:0,([\w$]+)=([\w$]+);if\([\w$]+\.Cloud\?\.eggServer\)/);
const call=ug.match(/\}\}const [\w$]+=await ([\w$]+)\([\w$]+,[\w$]+,[\w$]+,([\w$]+)\);if\(/);
const invalidSend=!pauseId || !sim || !loot.test(ug)|| !send || !call || call[1]!==sim || call[2]!==send[2] ||
!ug.includes(send[1]+'().n='+send[3]+'+1;')||
!ug.includes('.awayDice(`under|${')|| !ug.includes('}|fight`)')|| !ug.includes('}|plan`)')||
!ug.includes('.fixedRoll("under",`${')|| !ug.includes('.slots.push(');
const shared=[
'"use strict"; const '+root+'={}, '+(dataRoot===root?'':dataRoot+'='+root+', ')+'e=x=>x, '+pauseId+'=pause',
part(prefix+'POKEDEX=[',','+prefix+'I18n=function'),
part('(()=>{const ',','+prefix+'SaveWire=function','='+readPrefix+'CONFIG.TASTES,'),
part(prefix+'STATUS=function','if('+readPrefix+'STORY.KALOS_PREVIEW='),
'('+game.replace('let '+state+';',()=> 'let '+state+'='+fresh+'();'+prefix+'setReplayState=v=>{'+state+'=v};')+')',
part(prefix+'Mega=function',','+prefix+'LEAGUE_TEAMS='),
'('+adv+')'
].join(';\n')+';\n';
const code=shared+ug.replace(loot,',loot:[],foes:')+';\nreturn '+root;
const practice=(legacy=false)=>{
const heads=Array.from(adv.matchAll(/function ([\w$]+)\(\)\{/g),m=>[m[1],adv.slice(m.index,m.index+100).split('function ',2)[1]]);
const node=re=>{
const matches=heads.filter(([,h])=>re.test(h));
if(matches.length!==1)throw Error('当前版本的配队战斗入口变化');
return matches[0][0];
};
const nodes=prefix+'nodes={zone:'+node(/\.LegendZones\.get\([\w$]+\(\)\.zone\.id\)/)+',league:'+node(/tier:[\w$]+\}=.*\.league,.*\.ELITE\.LEAGUE/)+',candy:'+node(/nodes:\[.*\.floorNode\(.*\.run\(\)\.floor/)+'};';
const key=prefix+'Adventure={';
const habitatCode=dataRoot===root?'':part(prefix+'HABITATS={',','+prefix+'STATUS=function')+';';
const box=(legacy ? code.slice(0,-('return '+root).length):shared).replace(key,()=>nodes+key)
.replace(prefix+'STATUS=function',()=>habitatCode+prefix+'STATUS=function')+
part(prefix+'CandyRun=function',','+prefix+'Fete=function')+';'+part(prefix+'MegaRaid=function',','+prefix+'Noel=function')+
';('+part('function(){',','+prefix+'Roaming=function',prefix+'LegendZones={')+');return '+root;
return box;
};
const clock=src.match(/([\w$]+)=Object\.freeze\(\{now:([\w$]+)\.performance\.now\.bind\(\2\.performance\)\}\)/)?.[1];
function forEngine(text){
if(!clock)throw Error('战斗计时接口变化');
return text.replace('e=x=>x, ',()=>clock+'=performance, e=helperValue=>helperValue, ')
.replace(/\.setReplayState=v=>\{([\w$]+)=v\}/,'.setReplayState=helperState=>{$1=helperState}');
}
return{code,practice,forEngine,invalidSend};
}
function battleRules(text){
return text.replace(/,ALL_BEFORE:Date\.UTC\(\d+,\d+,\d+\),LAST:/,',LAST:').replace(/,DEV_WORD:\{PLAY_MS:[\de*]+,BADGES:\d+(?:,ALL_BEFORE:Date\.UTC\(\d+,\d+,\d+\))?\},PACE:/,',PACE:')
.replace(/,CLOUD_PAUSE:![01],DEVICE_MARK:![01],LEAN_PUSH:![01],SAVE_SLIM:![01],SAVE_BLOB:![01],START_MONEY:/,',START_MONEY:');
}
function restoreRules(text,offsets,fixed,bindings){
const ids=new Map(),names=/[a-zA-Z_$][\w$]*/y,out=[];
let pos=0,skip=0;
for(let i=0;i<offsets.length;i++){
const byte=offsets.charCodeAt(i);
skip=skip*128+(byte&127);
if(byte&128)continue;
names.lastIndex=pos+skip;
const name=names.exec(text)?.[0];
if(!name || fixed.has(name))return null;
if(!ids.has(name)){
if(ids.size>=bindings.length)return null;
ids.set(name,bindings[ids.size]);
}
out.push(text.slice(pos,pos+skip),ids.get(name));
pos=names.lastIndex;skip=0;
}
out.push(text.slice(pos));
return out.join('');
}
async function battleHash(text){
const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
function restoreDataNames(src,root,read,base){
if(!root || !read || root===read)throw Error('无法识别游戏数据接口');
if(root===base.root && read===base.read)return src;
if(read!==base.read){
const title=src.match(/([\w$]+)\.CHANGELOG\?\.\[0\]\?\.title/)?.[1];
const ids=src.match(/\.\.\.([\w$]+)\.UNOWN\.ids\b/)?.[1];
if(title!==read || ids!==read)throw Error('游戏数据读取接口变化，请更新助手');
}
const [writes,reads]=base.members.map(keys=>new Set(keys));
return src.replace(/(^|\.\.\.|[^\w$.])([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)/g,(raw,before,id,key)=>{
if(id===root && writes.has(key))return before+base.root+'.'+key;
if(id===read && reads.has(key))return before+base.read+'.'+key;
if((id===base.root && id!==root && writes.has(key))||
(id===base.read && id!==read && reads.has(key)))return before+'__mixedAlias.'+key;
return raw;
});
}
async function moduleRules(src,root,baseline,blocked={}){
const prefix=root+'.',data=[],hashes={};
const fights='dispatch practice',map='dispatch practice shiny mega';
const dex=map+' egg fossil raid',rolls=map+' egg fossil slots';
function block(features,reason){
for(const key of features.split(' '))blocked[key] ||= reason+'变化，请更新助手';
}
function slice(start,end){
const i=src.indexOf(start),j=src.indexOf(end,i+start.length);
return i<0 || j<0 ? '':src.slice(i,j);
}
async function check(name,features,text,metadata=false){
if(!baseline && !text)throw Error('缺少校验区段 '+name);
hashes[name]=text && await battleHash(text);
if(baseline &&(!text || hashes[name]!==baseline.hashes[name]))block(features,name);
else if(metadata)data.push(text);
}
const range=(from,to)=>slice(prefix+from,prefix+to);
await check('图鉴',dex,range('POKEDEX=[','EVOLUTIONS='),true);
await check('进化',map+' egg',range('EVOLUTIONS=','MOVES='),true);
await check('招式',fights+' raid',range('MOVES=','ENCOUNTERS='),true);
await check('遇敌',map,range('ENCOUNTERS=','UNOWN='),true);
await check('形态',dex,range('UNOWN=','CONFIG='),true);
await check('属性',fights+' raid',range('TYPES=','I18n='),true);
await check('天气','shiny mega',range('DAYTIME=','HABITATS='));
await check('栖息地',map,range('HABITATS=','STATUS='),true);
await check('状态',fights+' raid',range('STATUS=','STORY='),true);
await check('章节',map+' raid fossil',range('STORY=','SCENES='),true);
await check('Mega','mega '+fights,range('Mega=function','LEAGUE_TEAMS='),true);
await check('Mega 章节','mega',range('MegaChapters=function','Sfx='),true);
await check('团战','raid',range('Raids=function','WorldBoss='));
await check('每日数据','raid practice',range('DayFile=','POKEDEX='));
await check('机台赔率','slots',slice('seven:{pay:',',K=()=>($.CASINOS'));
await check('机台结算','slots',slice('function yr(){const A=Ve','function Go(A){'));
await check('随机数',rolls,slice('sr.SHINY_RATE,','function sc()'));
await check('随机数接口',rolls,slice('eggsWaitingN:','DITTO:'));
await check('蛋序','egg',slice('const ci=132,sr=','sr.SHINY_RATE,'));
await check('产蛋','egg',slice('function sc()','function Dl()'));
await check('孵化','egg',slice('function Cl(s){return"shiny"','function F(s,y=qe())'));
await check('路闪序号','shiny mega',slice('function Dl()','function Yl()'));
await check('闪率','shiny fossil mega',slice('function Ia(s){const y=je()','function is(s)'));
await check('野外结算','shiny mega',slice('function $e(E,j=jt)',prefix+'Adventure={'));
await check('化石序号','fossil',slice('function Yl()','function Cl(s){return"shiny"'));
await check('化石结算','fossil',slice('function It(ta,Da,yt)','function Tt(ta,Da=null'));
await check('晶洞','mega',slice('function mn(ta,Da)','function Ua(ta)'));
const config=slice(prefix+'CONFIG={',','+prefix+'ITEM_NAMES=');
if(!config)throw Error('游戏配置边界变化');
if(!baseline)return{root,hashes,config};
if(!config.startsWith(prefix+'CONFIG={SAVE_KEY:')|| config.split(',get VERSION')[0]!==baseline.config.split(',get VERSION')[0])throw Error('存档配置未核验');
const groups=[
['CONFIG=',dex+' slots'],[',START_MONEY:',map+' raid'],
[',SHINY_RATE:','shiny fossil mega'],[',SHINY_STAT_BONUS:',fights+' raid'],
[',TIME_WEIGHTS:',map],[',PACE:',fights],
[',PENSION:','egg shiny'],[',SHINY_LOCK:','egg'],[',BERRY_BADGES:',map+' raid'],
[',CANDY_RUN:','practice'],[',SAFARI_DAYS:',map],[',MEGA_RAID:','practice'],
[',MEGA_CHAPTER:','mega'],[',STALL_ROUNDS:',fights+' raid'],
[',BUFF_MIN:','shiny mega'],[',UNDERGROUND:','dispatch fossil mega'],[',STONE_SPENT_MONEY:',fights],
[',WORLDBOSS:',fights],[',RAID:','raid'],[',COINS:','slots'],[',EVENT_SHOP:',fights],
[',SOLO:',dex+' slots'],[',DAY_FILE:','raid practice'],[',FRIENDS:',map],[',ACC_CURVE:',fights+' raid']
];
const split=text=>{
text=battleRules(text);
let pos=0;
return groups.map(([key],i)=>{
const end=i+1===groups.length ? text.length:text.indexOf(groups[i+1][0],pos+key.length);
if(end<0)throw Error('游戏配置结构变化');
const part=text.slice(pos,end);
pos=end;
return part;
});
};
if(config!==baseline.config){
const old=split(baseline.config);
split(config).forEach((part,i)=>{
const [key,features]=groups[i];
if(part!==old[i])block(features,key.replace(/[,:=]/g,'')+' 配置');
});
}
data.push(baseline.config);
return{data:data.join('\n'),battle:config===baseline.config ? src:src.replace(config,()=>baseline.config)};
}
const engineRules=JSON.parse([
"{\"modules\":{\"root\":\"cs\",\"hashes\":{\"图鉴\":\"5530458a5ba8095df0b35ec8c0e5de8709c33e0908eacf866b5e484d4a62c5d0\",\"进化\":\"a1011f8742144685bba48a7f22bba2638eb6c4d59e067daf33d7829ad3f8ccf7\",\"招式\":\"9e3735ad220535d04e31ccd9621a7994400cd0dbf12b9121219c01b5622f32d2\",\"遇敌\":\"8766b7439e096bc6792713bd541bc21fddf09ab7a1d8d862e7ff36355cf8cf04\",\"形态\":\"bc3983d607f4edeb6ee981e74557cf48e903e82544fee74df5862b0c012409ae\",\"属性\":\"8feac906d60eb3bca0a0a604b5bcfe60a60dfb84265c11ff2dbc5726bdbdffef\",\"天气\":\"51fed6ac8c5e0fcb139f7f4332798e4f892baf8fb13113cade822dc69d0c3460\",\"栖息地\":\"7d1c956672f8004bdcdb8c34ec706fd3b3bab2a11d07817fcb8818dff9b6a572\",\"状态\":\"04537ac365153790380a5d2918975858ff12258467950a00d84ab16ef0e44f77\",\"章节\":\"b454facfc77",
"9e17e6739661e8d30bb35cc92157259e0806490828f91134ef464\",\"Mega\":\"cae919629e3b0ba84f16203dd1ef1047044bfbc89c76ca82c65b5c89315a02e3\",\"Mega 章节\":\"e6aa00437e586b8b8e6153ccc01d8d938f4acada7e30133f0873f7118348a263\",\"团战\":\"e80c51a88a531d4b42b00bf3b8acd4f98bfaaf14a1eda4eb1f757c7e8b85ed91\",\"每日数据\":\"3ae4baeffad889b782dc8ad06a23b82dd394d7305ae7fb957ad8994e59bbbd85\",\"机台赔率\":\"4f554f1333f1c9a26e415f900069b043582b640997f0aec1ceedcb0003e2d0ad\",\"机台结算\":\"2ce6e1c41d3651d7d46e3f2ea5308f33cf43703ef08929b14271dd26237ac88f\",\"随机数\":\"0dd8d357fe0f9ddb0f2ecb71d67566deb9fa53ff96726813006244b09d2b1cff\",\"随机数接口\":\"07696853b886b269b5dfe7b101a603423e651c428c5c5da189c95ece4a492998\",\"蛋序\":\"31c524783ddf9657d976473a680c5598999944186c3d6b",
"db1a211febfdbe0d11\",\"产蛋\":\"dc7b52317dac8b925e7f9b5c0a114ddec8acb8d685b0d8bb34a64a26b3ad8afe\",\"孵化\":\"84dcbc3cfc7e59835e03d65f390d6ed2366beddadf3c1d5446a2414e4430b0b9\",\"路闪序号\":\"bb9ce4081eedb878173489e974d378afce9dbddf0d5df79164237a9feb3b2a6d\",\"闪率\":\"3f3ffc972de2dd7f15810d1f83c9e536722033ae528d97ae5ba9c10a019cd052\",\"野外结算\":\"53685d9c91ba4038a885141099cb6578a5e3ce254554c09f546c0b7c88c70e39\",\"化石序号\":\"710e0da7512fc4472e5b9451f05c514003722f17d47fb9b6021d7ddc7fa364d6\",\"化石结算\":\"0f599ec30a82ba4a1c865dd09c8ceec4d7b86ff1dea38e560affe33ad171d120\",\"晶洞\":\"442cb728ba27a76de5d1eb8363958f50369b8f85447fca89559a2a383583cd81\"},\"config\":\"cs.CONFIG={SAVE_KEY:\\\"gachamon-save-v1\\\",get VERSION(){return/v(\\\\d+(?:\\\\.\\\\d+)+)/.ex",
"ec(a.CHANGELOG?.[0]?.title||\\\"\\\")?.[1]||\\\"?\\\"},CLOUD_PAUSE:!1,DEVICE_MARK:!1,LEAN_PUSH:!0,SAVE_SLIM:!0,SAVE_BLOB:!0,START_MONEY:3e3,START_ITEMS:{},TEAM_SIZE:6,RAIL_TILE_MAX:60,SHINY_RATE:1/2048,SHINY_STAT_BONUS:.1,ARCEUS_FORM_STAT:.01,ARCEUS_ALL_STAT:.2,SHINY_DEX:{ON:!0,MAX:.2,STEPS:10},MAX_LEVEL:100,LEVEL_CAP_MARGIN:0,LEAGUE_DONE_CAP:100,LEAGUE_CAP_MARGIN:3,TIME_WEIGHTS:{10:[1.5,1,.3],11:[1.5,1,.3],13:[1.5,1,.3],14:[1.5,1,.3],16:[1.5,1,.2],17:[1.5,1,.2],21:[1,1,.2],22:[1,1,.2],69:[1,1,.3],70:[1,1,.3],19:[.6,.6,1.8],20:[.6,.6,1.8],43:[.3,.3,2],44:[.3,.3,2],48:[.3,.3,2],49:[.3,.3,2],52:[.5,.5,2],35:[.5,.5,2],92:[.5,.5,2],93:[.5,.5,2],96:[.5,.5,1.8],41:[.7,.7,1.5]},FURFROU_TRIMS:{spe:{atk:6760",
"1,spd:67601,def:67604,spa:67604},atk:{spe:67608,spd:67608,def:67606,spa:67606},spa:{spe:67609,def:67609,atk:67603,spd:67603},def:{spe:67602,spa:67602,atk:67603,spd:67603},spd:{spe:67605,atk:67605,def:67607,spa:67607}},FLIP_EVOLUTIONS:{687:!0},TIME_EVOLUTIONS:{196:\\\"day\\\",197:\\\"night\\\",461:\\\"night\\\",472:\\\"night\\\",113:\\\"day\\\",448:\\\"day\\\",315:\\\"day\\\",358:\\\"night\\\",413:\\\"day\\\",41301:\\\"day\\\",41302:\\\"day\\\",414:\\\"night\\\",697:\\\"day\\\",699:\\\"night\\\",675:\\\"night\\\"},WEATHER:{SLOT_MS:36e5,CHANCE:.54,CLIMATES:{prairie:{rain:2,sun:2,storm:.5},town:{rain:2,sun:1},forest:{rain:3,sun:1,storm:.5},lake:{rain:3,sun:1,storm:1},pier:{rain:3,sun:1,storm:1},beach:{sun:3,rain:1,storm:.5},mountain:{rain:2,sun:1,snow:1",
",storm:.5}},REGION_OFF:{kanto:[\\\"sun\\\"],johto:[\\\"sun\\\"]},REGION_WEIGHTS:{sinnoh:{all:{sun:.5},mountain:{snow:2}}},TRANSLATE:{rain:[\\\"snow\\\"],storm:[\\\"rain\\\",\\\"snow\\\"],snow:[\\\"rain\\\",\\\"blizzard\\\"],sun:[],sand:[],ash:[],fog:[],blizzard:[\\\"snow\\\",\\\"rain\\\"],breeze:[],gale:[],psyche:[]},TYPES:{rain:{name:\\\"Pluie\\\",icon:\\\"🌧️\\\",encounters:{water:1.6,electric:1.2,fire:.6},damage:{water:1.1,fire:.9}},storm:{name:\\\"Orage\\\",icon:\\\"⛈️\\\",encounters:{electric:1.8,water:1.4,fire:.5},damage:{water:1.1,electric:1.1,fire:.9}},sun:{name:\\\"Soleil ardent\\\",icon:\\\"🔆\\\",daylight:!0,encounters:{fire:1.6,grass:1.3,water:.7},damage:{fire:1.1,water:.9}},sand:{name:\\\"Tempête de sable\\\",icon:\\\"🌪️\\\",encounters:{ground:",
"1.6,rock:1.6,steel:1.4,grass:.7}},snow:{name:\\\"Neige\\\",icon:\\\"❄️\\\",encounters:{ice:2,water:1.2,fire:.6,grass:.7}},ash:{name:\\\"Cendres\\\",icon:\\\"🌋\\\",encounters:{fire:1.4,ground:1.2,grass:.6,water:.7}},fog:{name:\\\"Brouillard\\\",icon:\\\"🌫️\\\",encounters:{ghost:1.8,psychic:1.3,flying:.6},damage:{ghost:1.1}},blizzard:{name:\\\"Blizzard\\\",icon:\\\"🌨️\\\",encounters:{ice:2.6,water:1.1,fire:.25,grass:.5,bug:.5},damage:{ice:1.1,fire:.9}},breeze:{name:\\\"Vent léger\\\",icon:\\\"🍃\\\",encounters:{flying:1.5,dragon:1.2}},gale:{name:\\\"Bourrasque\\\",icon:\\\"🌬️\\\",encounters:{flying:1.8,dragon:1.2,bug:.6},damage:{flying:1.1}},psyche:{name:\\\"Champ Psychique\\\",icon:\\\"🔮\\\",encounters:{psychic:1.6},damage:{psychic:1.1}}}},CO",
"NDITIONAL_WILD:{OFF:0,DROP:.2,RULES:[{bg:\\\"prairie\\\",when:[\\\"morning\\\"],add:[[165,.06],[187,.06]]},{bg:\\\"prairie\\\",when:[\\\"day\\\"],add:[[128,.03],[203,.05]]},{bg:\\\"prairie\\\",when:[\\\"night\\\"],add:[[163,.07],[43,.06],[228,.05]],drop:[16,21,10]},{bg:\\\"forest\\\",when:[\\\"morning\\\"],add:[[10,.06],[13,.06],[191,.05]]},{bg:\\\"forest\\\",when:[\\\"day\\\"],add:[[123,.03],[127,.03]]},{bg:\\\"forest\\\",when:[\\\"night\\\"],add:[[92,.08],[167,.06],[164,.04],[198,.03]],drop:[10,11,13,14,16,17]},{bg:\\\"town\\\",when:[\\\"night\\\"],add:[[52,.06],[198,.05],[200,.03]]},{bg:\\\"lake\\\",when:[\\\"night\\\"],add:[[170,.06],[211,.05]]},{bg:\\\"pier\\\",when:[\\\"night\\\"],add:[[170,.06],[211,.05]]},{bg:\\\"beach\\\",when:[\\\"day\\\"],add:[[90,.06]]},{bg:",
"\\\"beach\\\",when:[\\\"night\\\"],add:[[120,.06],[170,.05]]},{bg:\\\"mountain\\\",when:[\\\"day\\\"],add:[[74,.06]]},{bg:\\\"mountain\\\",when:[\\\"night\\\"],add:[[35,.05],[229,.03],[200,.03]]},{area:\\\"gsc:celadon-city-area\\\",when:[\\\"day\\\"],only:!0,add:[[133,.005]]},{area:\\\"kanto-route-1-area\\\",when:[\\\"rain\\\"],only:!0,evolve:!0,add:[[7,.05]]}]},NIGHT_DAMAGE:{ghost:1.1,dark:1.1},NIGHT_SLEEP:.35,TIER_MIN:{283:1,349:2,350:2,610:2,531:2,587:2,529:2,580:2,594:2,442:2,511:1,513:1,515:1,570:2,176:2,132:2,682:2,684:2,479:2,636:2,1:2,4:2,7:2,152:2,155:2,158:2,252:2,255:2,258:2,387:2,390:2,393:2,495:2,498:2,501:2,650:2,653:2,656:2,138:2,140:2,142:2,345:2,347:2,408:2,410:2,564:2,566:2,696:2,698:2,147:2,246:2,371:2,374:2,443",
":2,633:2,704:2},TIERS:[{key:\\\"common\\\",label:\\\"Commun\\\",ball:\\\"poke-ball\\\",color:\\\"#9aa4b1\\\",level:[2,8]},{key:\\\"uncommon\\\",label:\\\"Peu commun\\\",ball:\\\"great-ball\\\",color:\\\"#3b82f6\\\",level:[8,18]},{key:\\\"rare\\\",label:\\\"Rare\\\",ball:\\\"ultra-ball\\\",color:\\\"#a855f7\\\",level:[15,30]},{key:\\\"legendary\\\",label:\\\"Légendaire\\\",ball:\\\"ultra-ball\\\",color:\\\"#f5c518\\\",level:[50,60]},{key:\\\"unique\\\",label:\\\"Unique\\\",ball:\\\"master-ball\\\",color:\\\"#ff5fa2\\\",level:[5,100]},{key:\\\"mega\\\",label:\\\"Suprême\\\",ball:\\\"ultra-ball\\\",color:\\\"#f5b84a\\\",level:[50,60]}],CAPTURE_BONUS:.6,CAPTURE_MAX:.6,LEGENDARY_CAPTURE_RATE:3,LEGEND_PITY:{FROM:250,STEP:.001},ROAMING:{GROUPS:[{ids:[243,244,245],unlock:\\\"Maître Johto\\\",regio",
"ns:[\\\"johto\\\"]},{ids:[380,381],unlock:\\\"Maître Hoenn\\\",regions:[\\\"hoenn\\\"]},{ids:[481],unlock:\\\"Maître Sinnoh\\\",regions:[\\\"sinnoh\\\"]},{ids:[641,642],unlock:\\\"Maître Unys\\\",regions:[\\\"unova\\\"]}],STAY_MIN:15,CATCH:.04,MIN_LEVEL:100,WEATHER:{243:\\\"storm\\\",244:\\\"sun\\\",245:\\\"rain\\\",380:\\\"breeze\\\",381:\\\"breeze\\\",641:\\\"gale\\\",642:\\\"storm\\\"}},STEP_MS:650,TEAM_APART:[[643,[64602]],[644,[64601]]],SPEEDS:[1,4],SPEED_PACE:{4:2.5},OFFLINE_MAX_MS:8*3600*1e3,OFFLINE_ITEM_RATE:1,OFFLINE_STEP_MS:1120,ACTION_MS:2800,OFFLINE_MAX_LEVELS:1/0,OFFLINE_XP_MULT:1,CEREMONY_MS:8e3,DEV_WORD:{PLAY_MS:3*36e5,BADGES:2,ALL_BEFORE:Date.UTC(2026,11,29),LAST:\\\"Maître Sinnoh\\\"},WHATS_NEW:{ON:!0,FROM:Date.UTC(2026,11,30,23,30),",
"SHOW:[\\\"pension\\\",\\\"arceus\\\",\\\"mega\\\"]},PACE:{firstMin:10,lastMin:400,chapters:14},get CHAPTER_TIME_RATIO(){return(this.PACE.lastMin/this.PACE.firstMin)**(1/(this.PACE.chapters-1))},XP_LOW:{BELOW:10,MAX:3},XP_WINS_PER_LEVEL:15,XP_GROWTH_FROM:10,XP_SCALE:3,REGION_XP:{johto:1.25,hoenn:1.25,sinnoh:1.35,unova:1.35,kalos:1.35},XP_GROWTH_EXTRA:1,get XP_LEVEL_GROWTH(){return this.CHAPTER_TIME_RATIO**(1/8)*this.XP_GROWTH_EXTRA},XP_BASE_REF:60,XP_ACTIVE_BONUS:1.1,CANDY_LEVEL_SHARE:3,EXP_CANDY_MULT:.6,DUPLICATE_CANDIES:1,DUP_XP_MARGIN:10,DUP_XP_GAP_POW:1.5,DRAIN:{},BUDDY_XP_MULT:1.3,BUDDY_KOS:[5,10,20,50,50,50],BUDDY_RAMP_LEVEL:20,PENSION:{LAYS:{490:489,489:489},SPIKY_PICHU:{egg:172,form:17201,parents",
":[25,26],rate:.01},NO_EGG_FORMS:[17201],ONE_ONLY:[17201],SHINY_LOCK:[490],EGG_ART:{490:\\\"manaphy-egg\\\",636:\\\"larvesta-egg\\\"},BERRIES:{\\\"berry-oran\\\":{name:\\\"Baie Oran\\\",minutes:5,weight:18,rarity:\\\"Commune\\\",src:\\\"assets/ui/berry-oran.png\\\",bounds:[7,7,26,25]},\\\"berry-pecha\\\":{name:\\\"Baie Pêcha\\\",minutes:15,weight:8,rarity:\\\"Peu commune\\\",src:\\\"assets/ui/berry-pecha.png\\\",bounds:[6,6,26,26]},\\\"berry-sitrus\\\":{name:\\\"Baie Sitrus\\\",minutes:30,weight:3,rarity:\\\"Rare\\\",src:\\\"assets/ui/berry-sitrus.png\\\",bounds:[7,6,25,26]}},SLOTS:4,OFFLINE_MS:8*3600*1e3,INCUBATOR:4,POINTS:{xp:1,berry:4,egg:250,past:500},LEVELS:[[60,\\\"slots\\\"],[800,\\\"eggs\\\"],[2500,\\\"support\\\"],[6e3,\\\"slots\\\"],[13e3,\\\"eggs\\\"],[25e",
"3,\\\"slots\\\"],[44e3,\\\"eggs\\\"]],SUPPORT:2,SUPPORTS:{eggs:{hold:4,mons:[132],v:[1.05,1.08,1.1,1.15,1.2,1.25,1.3]},hatch:{hold:4,mons:[113,440,242],v:[260,250,240,230,220,210,210],two:[10,12,14,16,18,20,25]},level:{hold:4,mons:[241,115,517,765],v:[10,20,30,40,50,60,70]},juice:{mons:[357,420,669,213],v:[.5,.75,1,1.25,1.5,2,2.5],every:20,max:48},find:{each:1,mons:[263,446],v:[60,50,40,30,20,15,12],odds:[[62,28,10],[58,30,12],[54,31,15],[50,32,18],[45,33,22],[38,34,28],[30,35,35]],shiny:[0,0,0,1,1.5,2,2.5]},seek:{each:1,mons:[399,163,417,504,216,43,19,272,167,276,190,177,161,120,278,396],of:{399:\\\"berry-oran\\\",163:\\\"berry-oran\\\",417:\\\"berry-pecha\\\",504:\\\"berry-sitrus\\\",216:\\\"berry-sitrus\\\",43:\\\"bel",
"ue-berry\\\",19:\\\"cheri-berry\\\",272:\\\"pinap-berry\\\",167:\\\"golden-razz-berry\\\",276:\\\"bluk-berry\\\",190:\\\"nanab-berry\\\",177:\\\"enigma-berry\\\",161:\\\"lansat-berry\\\",120:\\\"starf-berry\\\",278:\\\"rowap-berry\\\",396:\\\"pomeg-berry\\\"},v:{\\\"berry-oran\\\":[30,25,20,15,10,5,4],\\\"berry-pecha\\\":[90,75,60,45,30,15,12],\\\"berry-sitrus\\\":[180,150,120,90,60,30,24],\\\"belue-berry\\\":[2880,2160,1440,1080,720,480,360],\\\"cheri-berry\\\":[360,300,240,180,150,120,90],\\\"pinap-berry\\\":[360,300,240,180,150,120,90],\\\"golden-razz-berry\\\":[480,420,360,300,240,180,135],\\\"bluk-berry\\\":[480,420,360,300,240,180,135],\\\"nanab-berry\\\":[480,420,360,300,240,180,135],\\\"enigma-berry\\\":[480,420,360,300,240,180,135],\\\"lansat-berry\\\":[480,420,360,3",
"00,240,180,135],\\\"rowap-berry\\\":[720,600,480,360,240,180,135],\\\"pomeg-berry\\\":[720,600,480,360,240,180,135],\\\"starf-berry\\\":[4320,2880,2160,1440,1080,720,540]}},xp:{add:1,mons:[531],v:[.1,.15,.2,.3,.4,.5,.65]},typexp:{add:1,mons:[682,307,36,226,322,200],v:[.15,.25,.35,.45,.6,.8,1],of:{682:[\\\"grass\\\",\\\"bug\\\",\\\"poison\\\"],307:[\\\"fighting\\\",\\\"psychic\\\",\\\"steel\\\"],36:[\\\"fairy\\\",\\\"normal\\\",\\\"dragon\\\"],226:[\\\"water\\\",\\\"ice\\\",\\\"flying\\\"],322:[\\\"fire\\\",\\\"rock\\\",\\\"ground\\\"],200:[\\\"ghost\\\",\\\"dark\\\",\\\"electric\\\"]}},money:{each:1,mons:[325,366,52,198,509,707],v:[6e3,12e3,25e3,4e4,6e4,8e4,1e5],every:15},sweet:{each:1,mons:[108,316],v:[12,8,6,4,2,1,.75]},candy:{each:1,mons:[684,582,415],v:[120,60,30,20,40,",
"18,14],size:[\\\"xl\\\",\\\"xl\\\",\\\"xl\\\",\\\"xl\\\",\\\"big\\\",\\\"big\\\",\\\"big\\\"]},geode:{each:1,mons:[50,74,299,659,95,524,302],v:[12,10,8,6,5,3.5,3],up:[.05,.1,.15,.2,.3,.45,.5],top:[.2,.35],badge:\\\"Forêt\\\"},copy:{myth:1,mons:[151],v:1},away:{myth:1,mons:[251],v:8,fill:12},spare:{myth:1,mons:[492],v:[10,9,8,7,6,5,4],gives:[1,1,2,3,3,4,4]},lift:{myth:1,hold:4,mons:[494],v:1},polish:{myth:1,hold:4,mons:[719],v:1,badge:\\\"Forêt\\\"}},CANDY_MIN:5,EGG_MIN:240,HATCH_MIN:270,EGG_LEVEL:5,SHINY_RATE:1/512,SHINY_PARENT_RATE:1/16,SHINY_PARENT_RATE_OLD:.1,SHINY_BERRY:\\\"belue-berry\\\",SHINY_BERRY_MULT:2,SHINY_BERRY_MAX:4,NO_EGG:[137,442,479,47901,47902,47903,47904,47905,556,707],QUEST_EGG:[442,479,47901,47902,47903,47904,",
"47905],SHINY_CANDY_MULT:5,FUN:50,DUPLICATE_CANDIES:30,UNLOCK:()=>!0,UNLOCK_TEXT:\\\"Se débloque avec le Badge Cascade (Ondine)\\\"},BERRY_BADGES:{\\\"berry-pecha\\\":3,\\\"golden-razz-berry\\\":3,\\\"bluk-berry\\\":3,\\\"berry-sitrus\\\":6,\\\"nanab-berry\\\":6,\\\"enigma-berry\\\":6,\\\"starf-berry\\\":8,\\\"belue-berry\\\":8},WILD_MONEY:n=>0,TRAINER_MONEY:n=>30*n,MONEY_GAIN:.9,TRAINER_LEVEL_BONUS:[0,1],TRAINER_EVOLVED_CHANCE:.75,DOUBLE_CHANCE:.3,TRIPLE:{CHANCE:.15,REGIONS:[\\\"unova\\\"]},WILD_EVOLVED_LEVELS:2,STAGE_ODDS:[70,25,5],TRAINER_ITEM_EVO_LEVEL:40,GYM_TRAINERS:{counts:[1,2,2,3],below:[4,2,2],damage:.8},BOSS_POWER:{from:\\\"unova\\\",max:1.4,mid:1.25,normal:[.9,1.1]},LEAGUE_TRAINERS:{below:[6,5,4,3],sizes:[2,2,3,3],money:1.8",
",moneyWon:.5,reward:1.25,xp:{kanto:2.4,johto:2.2,hoenn:2,sinnoh:2,unova:2,kalos:2},replayMoney:.5},BEHIND_MONEY:[.75,.6,.5],LEADER_REPLAY_MONEY:.1,ENEMY_DAMAGE:{wild:.85,trainer:.9,static:1},POWER_SLOPE:2,TYPE_POWER:{strong:3,weak:-3,immune:-5,exposed:-2,resists:2},ENCOUNTER_EDGE:{wild:0,trainer:0,static:-4,gym:-7},DUEL_RUNS:200,SPEED_WEAR:[.6,1.4],TYPE_EFF_MAX:4,TYPE_EFF_MIN:0,CRIT_CHANCE:1/24,CRIT_MULT:1.5,HP_LEVEL_SCALE:1.5,HP_LEVEL_MAX:2.5,HP_BOOST:1.1,LEVEL_GAP:1.06,COUNTER_READY:5,GYM_DAMAGE:1.3,GYM_HP_MULT:1.3,GYM_TEAM_EXP:.7,ENEMY_HP_PER_ALLY:.7,BOSS_ZONE_TOTAL:1,STATUS_FX:{STAT:{burn:[\\\"atk\\\",.75],poison:[\\\"spa\\\",.75],sleep:[\\\"def\\\",.75],freeze:[\\\"spd\\\",.75]},DOT_TURNS:5,PARA_TURNS:",
"3},BOSS_STATUS:{HURT:60,DOT_TURNS:4,LOCK_MAX:2,LOCK_CD:2,PARA_BLOCK:.2,FADE:{sleep:[2,1],freeze:[2,1],paralysis:[3,2,1]}},STATUS_SURE:.15,STATUS_TEAM:[1,.5],STATUS_PARA_COST:1,FETE:{ON:!0,FROM:\\\"2026-11-17T15:00:00+01:00\\\",TO:\\\"2026-11-24T15:00:00+01:00\\\",NEW_FROM:\\\"2026-11-21T12:00:00+01:00\\\"},NOEL:{ON:!0,FROM:\\\"2026-12-06T00:00:00+01:00\\\",TO:\\\"2027-01-01T00:00:00+01:00\\\",FIRST:6,LAST:25,UPTO:25},FETE15:(()=>{const n=\\\"2026-11-24T16:00:00+01:00\\\",S=R=>new Date(Date.parse(n)+R*864e5).toISOString().replace(\\\".000Z\\\",\\\"Z\\\");return{ON:!0,FROM:n,TO:S(7),OPEN:[...[0,1,2,3].map(S),\\\"2026-11-27T21:00:00Z\\\"],STARTERS:{kanto:[1,4,7],johto:[152,155,158],hoenn:[252,255,258],sinnoh:[387,390,393],unova:[",
"495,498,501]}}})(),TOWER:{STEPS:{from:\\\"2026-11-09\\\",EVERY:10,BP:15,EGGS:[80,150,200],FRAME:90,GOLD:100,TOP:{from:110,bp:20,catchup:\\\"2026-11-23\\\"}},LOOK_FLOOR:100,SHOP:[{id:\\\"golden-razz-berry\\\",price:40},{id:\\\"cheri-berry\\\",price:40},{id:\\\"bluk-berry\\\",price:40},{id:\\\"nanab-berry\\\",price:40},{id:\\\"enigma-berry\\\",price:40},{id:\\\"rare-candy\\\",price:100,desc:\\\"Fait monter un Pokémon d'un niveau.\\\"},{id:\\\"exp-candy-xl\\\",price:15,desc:\\\"Donne énormément d'XP à un Pokémon.\\\"},{id:\\\"exp-candy-big\\\",price:50,desc:\\\"Une montagne d'XP pour un Pokémon.\\\"},{id:\\\"starf-berry\\\",price:325,minFloor:75},{id:\\\"rowap-berry\\\",price:40,ship:\\\"unova\\\",roam:!0},{id:\\\"pomeg-berry\\\",price:40,ship:\\\"kalos\\\",region:",
"\\\"kalos\\\"},{id:\\\"belue-berry\\\",price:250,minFloor:75,ship:\\\"unova\\\"},{id:\\\"auroraticket\\\",price:1e3,once:!0,minFloor:40,desc:\\\"Ouvre l'Île Aurore, où Deoxys attend : une de ses formes chaque semaine.\\\"},...[\\\"spicy\\\",\\\"sour\\\",\\\"dry\\\",\\\"bitter\\\",\\\"sweet\\\"].map(n=>({id:\\\"taste-\\\"+n,price:20,region:\\\"unova\\\"})),{id:\\\"mystery-candy\\\",price:150,region:\\\"unova\\\",league:\\\"unova\\\"}],MARGIN:10,ABOVE:10,LOG_EVERY:10,SIZE:3,LEVEL_START:50,LEVEL_STEP:1.5,LEVEL_MAX:100,BP_FLOOR:5,BP_BOSS:20,RANKS:{CURVE:[[35,0],[65,3],[85,6],[160,15]],BOSS:2,OVER_PT:.1},SHINY:{FLOORS:[201,211,221],STAT:15},THEME_FLOORS:10,BOSS_EVERY:10,BOSS_LEVEL:3,BOSS_TOP:8,MAX_DEX:721},TASTES:{MAX:25,CAP:.2,LIN:.4,LIKE0:.1,DIS0:.2,RAI",
"SED:2,FLAVORS:{atk:\\\"spicy\\\",def:\\\"sour\\\",spa:\\\"dry\\\",spd:\\\"bitter\\\",spe:\\\"sweet\\\"}},CANDY_RUN:{MORE:[\\\"kalos\\\"],UNLOCK:\\\"Maître Hoenn\\\",TEAM:6,SIZE:6,CURVE:[[1,80],[56,100]],RANK_FROM:60,RANK_EVERY:5,OVER_AFTER:.04,CAMP:5,STARTS:[1],STEP:5,K:1,K2:1,OVER_PAY:.21,SIZES:[[90,\\\"exp-candy-xl\\\"],[1/0,\\\"exp-candy-big\\\"]],SB_N:5,SB_AT:10,SB_EVERY:10,SB_SLOW:30,SB_SLOW_EVERY:20,SKIP_PAY:10,SB_DAY:1/0},SAFARI_DAYS:{zone:\\\"Safari des Amis\\\",types:[\\\"grass\\\",\\\"fire\\\",\\\"water\\\",\\\"bug\\\",\\\"electric\\\",\\\"rock\\\",\\\"fairy\\\",\\\"ground\\\",\\\"ghost\\\",\\\"flying\\\",\\\"ice\\\",\\\"fighting\\\",\\\"psychic\\\",\\\"poison\\\",\\\"dragon\\\",\\\"normal\\\",\\\"steel\\\",\\\"dark\\\"]},DAILY_SPOTS:[{id:349,share:.01,zones:[\\\"Route 119|rse:hoenn-route-119-",
"area\\\",\\\"Route 120|rse:hoenn-route-120-area\\\",\\\"Route 118|rse:hoenn-route-118-area\\\",\\\"Route 117|rse:hoenn-route-117-area\\\",\\\"Route 114|rse:hoenn-route-114-area\\\"]},{id:349,share:.01,zones:[\\\"Mont Couronné|dppt:mt-coronet-1f-route-207+dppt:mt-coronet-b1f\\\"]},{pool:{412:30,415:25,420:20,265:10,190:8,214:5,446:2},when:{sun:{42101:10}},share:.15,babies:!0,honey:!0,zones:[\\\"Route 205 (sud)\\\",\\\"Route 206\\\",\\\"Route 208\\\",\\\"Route 209\\\",\\\"Route 210 (sud)\\\",\\\"Route 211\\\",\\\"Route 212 (nord)\\\",\\\"Route 214\\\",\\\"Route 215\\\",\\\"Route 218\\\",\\\"Pré de Floraville\\\",\\\"Les Éoliennes\\\",\\\"Forêt Vestigion\\\",\\\"Square Paisible\\\"],rare:[[\\\"Square Paisible\\\"],[\\\"Route 206\\\",\\\"Route 211\\\"]],gap:[7,14],from:\\\"2026-11-02\\\"",
"}],SOULS:{item:\\\"soul\\\",rate:.2,need:108,region:\\\"sinnoh\\\",type:\\\"ghost\\\",once:\\\"spiritomb\\\"},CELLS:{item:\\\"zygarde-cell\\\",rate:.05,need:100,region:\\\"kalos\\\",owns:[716,717]},ILLUSION:[570,571],HORDE:{REGION:\\\"kalos\\\",CHANCE:.025,SIZE:5,LEVELS:[2,4],HP:.8,RIPOSTE:.5,ONLY:[703]},PHENOMENA:{REGIONS:[\\\"unova\\\"],CHANCE:[.05,.1],ITEM:.2,KINDS:{grass:{bg:[\\\"prairie\\\",\\\"forest\\\",\\\"town\\\"],pool:{531:5,587:5,evolved:15,local:75}},dust:{bg:[\\\"cave\\\",\\\"mountain\\\"],pool:{529:5,530:1,evolved:15,local:79}},shadow:{bg:[\\\"pier\\\"],pool:{580:5,581:1,evolved:15,local:79}},ripple:{bg:[\\\"lake\\\",\\\"beach\\\"],pool:{594:5,evolved:15,local:80}}}},ZONE_EXTRAS:{\\\"Jardin Trophée\\\":{share:.1,pool:{25:1,35:1,39:1,52:1,77:1,",
"183:1,113:.5,352:1,311:1,312:1}}},LEGEND_ZONE:{ROAM_HP:4,ROAM_POWER:.6,WILD:4,WILD_LV:[12,6],HP:3,POWER:.5,COUNTER:.3,RAGE:8,BURST:1,RAGE_TEAM:!0,RIDDLE_WAIT:12e4,AURA:1},ELITE:{ON:!0,OVER:.1,FREEZE_MS:9e5,TIERS:[1,2,3,4,5],REWARDS:{1:\\\"gem\\\",2:\\\"gem\\\",3:\\\"gem\\\",4:\\\"gem\\\",5:\\\"frame\\\"},REWORK_AT:\\\"2026-12-07T20:45:00Z\\\",HURT:{1:44,2:48,3:52,4:56,5:60},RESIST:{1:.92,2:.84,3:.76,4:.68,5:.6},BASE:{hp:2.7,power:1},HP:{1:1,2:1,3:1,4:1,5:1},POWER:{1:1,2:1,3:1,4:1,5:1},LEGENDS:1,ITEMS:{\\\"griseous-orb\\\":[487,1],\\\"prison-bottle\\\":[720,1],\\\"burn-drive\\\":[649,1],\\\"douse-drive\\\":[649,2],\\\"shock-drive\\\":[649,3],\\\"chill-drive\\\":[649,4]},ITEMS_FROM:\\\"2026-11-20T23:30:00Z\\\",LEAGUE:{POWER:{1:1,2:1,3:1,4:1,5:1",
"},FRAMES:[5]},CHROMA:{ON:!0,CATCH:.01,STAT:.15}},MEGA_RAID:{ON:!0,PITY:{FROM:250,STEP:.001},REWARDS:{1:\\\"gem\\\",2:\\\"gem\\\",3:\\\"frame\\\",4:\\\"gem\\\",5:\\\"gem\\\"}},MEGA_CHAPTER:{GEM:.03,SHINY:.1,POWER:.6,HP:4,EVENT:.075,PITY:{FROM:30,STEP:.005,SHINY_FROM:10,SHINY_STEP:.01}},STALL_ROUNDS:8,STATUS_MOVE_CHANCE:.3,STATUS_RESIST:{STEP:.6,FLOOR:.25,EDGE_LANDS:6,ON:[\\\"sleep\\\",\\\"freeze\\\",\\\"paralysis\\\"]},FULL_PARA_CHANCE:.25,THAW_CHANCE:.2,CONFUSION_SELF_HIT:.33,MAX_ROUNDS:200,ITEM_EVENT_CHANCE:.7,TOWN_EVENT:{chance:1,pickedMs:10*60*1e3,minMs:2*60*1e3,weights:{item:70,money:20,rare:10},money:[800,2500],rareAbove:2,newBonus:3,candySizes:[60,30,10],itemWeights:{expCandy:35,stone:5,\\\"cheri-berry\\\":4,\\\"bluk-berry",
"\\\":3,\\\"berry-oran\\\":7.25,\\\"berry-pecha\\\":3,\\\"berry-sitrus\\\":2,\\\"golden-razz-berry\\\":4,\\\"nanab-berry\\\":4,\\\"enigma-berry\\\":4,\\\"pinap-berry\\\":3,\\\"lansat-berry\\\":3,\\\"starf-berry\\\":2.25,\\\"rowap-berry\\\":4,\\\"belue-berry\\\":3.5,\\\"pomeg-berry\\\":4}},BERRY_HEAL:.25,BUFF_MIN:60,BUFF_STACK:8,BUFF_TOPUP:5,BUFF_BERRIES:{\\\"razz-berry\\\":{name:\\\"Baie Framby\\\",family:\\\"capture\\\",mult:1.25,rank:1},\\\"golden-razz-berry\\\":{name:\\\"Baie Framby dorée\\\",family:\\\"capture\\\",mult:1.5,rank:2},\\\"cheri-berry\\\":{name:\\\"Baie Ceriz\\\",family:\\\"rare\\\",mult:1,only:\\\"common\\\"},\\\"bluk-berry\\\":{name:\\\"Baie Remu\\\",family:\\\"rare\\\",mult:2,tier:\\\"uncommon\\\"},\\\"nanab-berry\\\":{name:\\\"Baie Nanab\\\",family:\\\"rare\\\",mult:2,tier:\\\"rare\\\"},\\\"eni",
"gma-berry\\\":{name:\\\"Baie Enigma\\\",family:\\\"dex\\\",mult:3},\\\"pinap-berry\\\":{name:\\\"Baie Nanana\\\",family:\\\"xp\\\",mult:1.25},\\\"lansat-berry\\\":{name:\\\"Baie Lansat\\\",family:\\\"money\\\",mult:1.25},\\\"starf-berry\\\":{name:\\\"Baie Frista\\\",family:\\\"shiny\\\",mult:2},\\\"rowap-berry\\\":{name:\\\"Baie Pommo\\\",family:\\\"roam\\\",mult:2},\\\"pomeg-berry\\\":{name:\\\"Baie Grena\\\",family:\\\"horde\\\",mult:2}},UNDERGROUND:{OPEN_BADGE:\\\"Forêt\\\",TEAM:3,PER_DAY:8,PER_BOUGHT:[1,1,0],SLOTS:1,SLOT_BUY:[150,500,1e3],LOOT_MULT:1.2,LV0:30,STEP:.7,OVER:.007,FLOORS:1e3,CAMP:.17,GUARD_EVERY:10,GUARD_MULT:2,GUARD_POOL:10,STEP_MS:2800,FLOOR_EXTRA:.83,DEEP_FROM:200,DEEP_OVER:.002,DEEP2_FROM:250,DEEP2_OVER:.003,FOE_RANKS:{FROM:100,EVERY:50,AFTER:",
".01},EXTRA_FIGHTS:{FROM:250,TO:400,MAX:2},WALL_MS:3e4,WALL_SLOW:[1.8,1.8,1.2,1],WALL_FROM:{25:28e3,50:25e3,75:22e3,100:18e3,150:1e4},WALL_DEEP:{FROM:250,MS:5e3},START_FLOORS:[25,50,75,100,150],START_BONUS:{50:1.05,75:1.1,100:1.15,150:1.3},SCENE:\\\"sinnoh-souterrains-sinnoh\\\",PLACE:\\\"Souterrains\\\",THEMES:[{key:\\\"flooded\\\",name:\\\"Inondés\\\",types:[\\\"water\\\",\\\"grass\\\",\\\"electric\\\"]},{key:\\\"volcanic\\\",name:\\\"Volcaniques\\\",types:[\\\"fire\\\",\\\"rock\\\",\\\"ground\\\"]},{key:\\\"crystal\\\",name:\\\"Cristaux\\\",types:[\\\"ice\\\",\\\"psychic\\\",\\\"steel\\\"]},{key:\\\"dark\\\",name:\\\"Obscurs\\\",types:[\\\"ghost\\\",\\\"dark\\\",\\\"poison\\\"]},{key:\\\"ancient\\\",name:\\\"Anciens\\\",types:[\\\"dragon\\\",\\\"fighting\\\",\\\"fairy\\\"]},{key:\\\"galleries\\\",na",
"me:\\\"Galeries\\\",types:[\\\"normal\\\",\\\"bug\\\",\\\"flying\\\"]},{key:\\\"lush\\\",name:\\\"Luxuriants\\\",types:[\\\"grass\\\",\\\"bug\\\",\\\"fairy\\\"]},{key:\\\"industrial\\\",name:\\\"Industriels\\\",types:[\\\"electric\\\",\\\"steel\\\",\\\"poison\\\"]},{key:\\\"frozen\\\",name:\\\"Gelés\\\",types:[\\\"ice\\\",\\\"water\\\",\\\"flying\\\"]},{key:\\\"ossuary\\\",name:\\\"Ossuaire\\\",types:[\\\"ghost\\\",\\\"ground\\\",\\\"rock\\\"]},{key:\\\"hideout\\\",name:\\\"Repaire\\\",types:[\\\"fighting\\\",\\\"dark\\\",\\\"normal\\\"]},{key:\\\"meteor\\\",name:\\\"Météorite\\\",types:[\\\"dragon\\\",\\\"fire\\\",\\\"psychic\\\"]}],LOOT:{PAST:[\\\"cheri-berry\\\",\\\"pinap-berry\\\",\\\"lansat-berry\\\",\\\"golden-razz-berry\\\",\\\"nanab-berry\\\",\\\"enigma-berry\\\",\\\"bluk-berry\\\",\\\"starf-berry\\\"],BANDS:[1,25,50,75,100,150,200,250],MONEY:[150,",
"300,450,600,800,1e3,1e3,1e3],FIGHT:[100,150,200,250,300,350,350,350],SHARDS:[1,1,1,1,2,2,2,2],GUARD_SHARDS:[1,1,1,1,2,3,3,3],GUARD_MULT:3,WALL_ROLLS:2,GUARD_ROLLS:2,PLATE_THEME:4,ITEMS:[{id:\\\"money\\\",kind:\\\"money\\\",guard:!0,w:[806,774.8,743.4,720.55,673.3,636.8,636.8,636.8],g:[2,3.2,4.4,3.68,6.7,6.55,6.55,6.55]},{id:\\\"shards\\\",kind:\\\"shards\\\",w:[20,20,20,20,20,20,20,20]},{id:\\\"rare-candy\\\",kind:\\\"item\\\",guard:!0,w:[2.1,2.2,6.8,6.7,13.9,13.9,13.9,13.9],g:[2.3,2.5,8,7.9,17,16.9,16.9,16.9]},{id:\\\"exp-candy-s\\\",kind:\\\"item\\\",guard:!0,w:[31.9,16.5,5.6,0,0,0,0,0],g:[34.9,19,6.6,0,0,0,0,0]},{id:\\\"exp-candy-m\\\",kind:\\\"item\\\",guard:!0,w:[0,16.5,16.9,11.2,5.8,0,0,0],g:[0,19,19.9,13.1,7.1,0,0,0]},{id:\\",
"\"exp-candy-xl\\\",kind:\\\"item\\\",guard:!0,w:[0,0,11.3,16.8,17.4,17.4,17.4,17.4],g:[0,0,13.3,19.6,21.3,21.2,21.2,21.2]},{id:\\\"exp-candy-big\\\",kind:\\\"item\\\",guard:!0,w:[0,0,0,0,11.6,17.4,17.4,17.4],g:[0,0,0,0,14.2,21.2,21.2,21.2]},{id:\\\"stone\\\",kind:\\\"item\\\",of:[\\\"fire-stone\\\",\\\"water-stone\\\",\\\"thunder-stone\\\",\\\"leaf-stone\\\",\\\"moon-stone\\\"],guard:!0,w:[3,3,1.5,1.5,.5,.5,.5,.5]},{id:\\\"stone2\\\",kind:\\\"item\\\",of:[\\\"sun-stone\\\",\\\"shiny-stone\\\",\\\"dusk-stone\\\",\\\"dawn-stone\\\",\\\"ice-stone\\\"],guard:!0,w:[0,2,2,2,.7,.7,.7,.7]},{id:\\\"evo-item\\\",kind:\\\"item\\\",of:[\\\"kings-rock\\\",\\\"metal-coat\\\",\\\"dragon-scale\\\",\\\"prism-scale\\\",\\\"deep-sea-tooth\\\",\\\"deep-sea-scale\\\"],guard:!0,w:[0,0,.25,.75,1,1,1,1]},{id:\\\"evo-i",
"tem-sinnoh\\\",kind:\\\"item\\\",of:[\\\"oval-stone\\\",\\\"protector\\\",\\\"electirizer\\\",\\\"magmarizer\\\",\\\"reaper-cloth\\\",\\\"razor-claw\\\",\\\"razor-fang\\\"],guard:!0,w:[0,.3,1.4,2.6,3,3,3,3]},{id:\\\"geode0\\\",kind:\\\"geode\\\",tier:0,guard:!0,w:[3.2,2.8,2,2,1,1,1,1],g:[3.87,3.56,2.62,2.43,1.36,1.27,1.27,1.27]},{id:\\\"geode1\\\",kind:\\\"geode\\\",tier:1,guard:!0,w:[.6,2,2.8,3.2,2.8,2.8,2.8,2.8],g:[.73,2.54,3.67,3.89,3.81,3.56,3.55,3.55]},{id:\\\"geode2\\\",kind:\\\"geode\\\",tier:2,guard:!0,w:[0,0,1,1.6,2.8,3.4,3.4,3.4],g:[0,0,1.31,1.95,3.81,4.33,4.31,4.31]},{id:\\\"geode3\\\",kind:\\\"geode\\\",tier:3,guard:!0,w:[0,0,0,0,.9,2.4,2.4,2.4],g:[0,0,0,0,1.22,3.06,3.04,3.04]},{id:\\\"geode4\\\",kind:\\\"geode\\\",tier:4,guard:!0,w:[0,0,0,0,0,.1,.3,.4",
"5],g:[0,0,0,0,0,.13,.38,.57]},{id:\\\"fossil\\\",kind:\\\"fossil\\\",guard:!0,w:[0,0,0,2,3,4,4,4]},{id:\\\"plate\\\",kind:\\\"plate\\\",guard:!0,w:[0,.15,.6,.6,1.2,1.2,1.2,1.2]}],GEODES:[\\\"Géode commune\\\",\\\"Géode peu commune\\\",\\\"Géode rare\\\",\\\"Géode légendaire\\\",\\\"Géode suprême\\\"],PLATES:{fire:\\\"Plaque Flamme\\\",water:\\\"Plaque Hydro\\\",grass:\\\"Plaque Herbe\\\",electric:\\\"Plaque Volt\\\",ice:\\\"Plaque Glace\\\",fighting:\\\"Plaque Poing\\\",poison:\\\"Plaque Toxique\\\",ground:\\\"Plaque Terre\\\",flying:\\\"Plaque Ciel\\\",psychic:\\\"Plaque Esprit\\\",bug:\\\"Plaque Insecte\\\",rock:\\\"Plaque Roc\\\",ghost:\\\"Plaque Fantôme\\\",dragon:\\\"Plaque Draco\\\",dark:\\\"Plaque Ombre\\\",steel:\\\"Plaque Fer\\\",fairy:\\\"Plaque Pixie\\\"},FOSSILS:{kanto:[[138,30],[1",
"40,30],[142,30]],hoenn:[[345,38],[347,38]],sinnoh:[[408,15],[410,15]],unova:[[564,25],[566,25]],kalos:[[696,26],[698,26]]},FOSSIL_AFTER:[\\\"unova\\\",\\\"kalos\\\"]},GEODE_UP:[.1,.06,.03],MEGA_STONES:{KEYS:[\\\"aerodactylite\\\",\\\"steelixite\\\",\\\"sablenite\\\"],RATE:.1,PITY:{FROM:10,STEP:.025}},GEM_PRICE:[100,170,340,1e3,5e3],GEM_SHARDS:[5,10,20,50],GEM_FUSE:3,GEM_FUSE_MEGA:5,GEM_FUSE_TOP:2,OFFER:8,OFFER_HOURS:3,REROLL:5e3,RANK_MAX:5,RANK_STAT:1.15,RANK_XP:1.5,RECORD_FROM:Date.UTC(2026,11,8),MILESTONES:[{floor:100,geode:3,look:\\\"roark\\\"},{floor:150,frame:\\\"vein\\\"},{floor:200,geode:3,look:\\\"byron\\\"}]},STONE_SPENT_MONEY:[50,150],EVENT:{ENABLED:!1,ANNOUNCE_MIN:10,OPEN_MIN:60,RIVAL_MIN:[10,60],RIVAL_MASTER_CH",
"ANCE:.3,RIVAL_MASTER_MIN:[10,15],LEVEL:100,WILD_SPREAD:4,EDGE:{wild:-3,trainer:-6},SHARDS_PER_LOOP:10,SHARDS_LEGEND:5,RECORDS:{BASE_S:260,FIELD:80,TOP:10},PRIVATE:{TRACES:50,OPEN_MIN:60}},BLOC_BOSS:{MORE:[\\\"kalos\\\"],TEAM:10,RIPOSTE_S:150,HIT_S:1.1,SPECIAL_S:12,SPECIAL_X:3,BOSS_S:5,SPREAD_X:.5,LIKE:.2,BST:560,HP_K:200,TEAM_K:1,BOSS_K:1,STEPS:[{lv:50},{lv:70,g:1},{lv:85,g:2},{lv:100,g:2},{lv:100,r:1,g:3},{lv:100,r:2,g:3},{lv:100,r:3,g:4},{lv:100,r:4,g:5},{lv:100,r:5,rb:3},...[6,7,8,9,10].map(n=>({lv:100,r:n,g:2}))],MULTI:{TASTE:\\\"all\\\",STEPS:[{lv:50},{lv:70,g:2},{lv:78,rb:1,hp:.3},{lv:85,g:3},{lv:92,rb:1,hp:.3},{lv:100,g:3},{lv:100,r:1,g:4},{lv:100,r:1.5,rb:1,hp:.3},{lv:100,r:2,g:4},{lv:100,r:",
"2.5,rb:1,hp:.3},{lv:100,r:3,g:5},{lv:100,r:4,g:5},{lv:100,r:5,rb:1},...[6,7,8,9,10].map(n=>({lv:100,r:n,g:2}))]},BOSSES:[143,217,463,631,317,89,518,321,71,450,306,604,473,297,214,279],MOVES:{143:[\\\"body-slam\\\",\\\"crunch\\\",\\\"earthquake\\\"],217:[\\\"body-slam\\\",\\\"crunch\\\",\\\"close-combat\\\"],463:[\\\"body-slam\\\",\\\"power-whip\\\",\\\"earthquake\\\"],631:[\\\"fire-blast\\\",\\\"heat-wave\\\",\\\"crunch\\\"],317:[\\\"sludge-bomb\\\",\\\"gunk-shot\\\",\\\"earthquake\\\"],89:[\\\"gunk-shot\\\",\\\"sludge-bomb\\\",\\\"fire-blast\\\"],518:[\\\"psychic\\\",\\\"zen-headbutt\\\",\\\"hyper-voice\\\"],321:[\\\"hydro-pump\\\",\\\"water-spout\\\",\\\"earthquake\\\"],71:[\\\"power-whip\\\",\\\"leaf-blade\\\",\\\"sludge-bomb\\\"],450:[\\\"earthquake\\\",\\\"stone-edge\\\",\\\"crunch\\\"],306:[\\\"head-smash",
"\\\",\\\"iron-tail\\\",\\\"earthquake\\\"],604:[\\\"wild-charge\\\",\\\"thunderbolt\\\",\\\"crunch\\\"],473:[\\\"icicle-crash\\\",\\\"earthquake\\\",\\\"ice-shard\\\"],297:[\\\"close-combat\\\",\\\"brick-break\\\",\\\"stone-edge\\\"],214:[\\\"megahorn\\\",\\\"close-combat\\\",\\\"stone-edge\\\"],279:[\\\"hurricane\\\",\\\"hydro-pump\\\",\\\"air-slash\\\"]},SPREAD:[\\\"earthquake\\\",\\\"heat-wave\\\",\\\"hyper-voice\\\",\\\"water-spout\\\"],FRAMES:[3,6,8]},WORLDBOSS:{SHIELD_DAYS:3,CAPTURE_H:24,PER_DAY:3,TEAM:6,BARS:4,UNLOCK:\\\"sinnoh\\\",RUN_S:60,REF:1300,RUN_EXP:.5,MIN_S:20,MAX_S:80,DPS:1,SPREAD:.1,TYPE_BONUS:1.5,FALL_DAYS:2,PART:.35,MIN_HP:5e5,BOOST:[[.5,2],[.8,1.5]],CATCH:.01},RAID:{EPOCH:\\\"2026-10-13\\\",NO_BOSS:[137,233,556,707],NO_RARE:\\\"2026-10-30\\\",RARE_OUT:[{from:\\\"2026-1",
"1-08\\\",ids:[38,55,59,65,73,78,89,91,121,169,213,217,232,321,344,350,407,437,450,473,476]},{from:\\\"2026-11-18\\\",ids:[529,531,580,587,594,610,611]}],NO_SPECIAL:[442,412,415,420,421,446],THEMES:[{key:\\\"halloween\\\",name:\\\"Halloween\\\",icon:\\\"🎃\\\",color:\\\"#ff8a1f\\\",light:\\\"#5a4890\\\",sky:\\\"souls\\\",days:[\\\"2026-10-30\\\",\\\"2026-10-31\\\",\\\"2026-11-01\\\"],bosses:{kanto:[42,94,96],johto:[200,197,228],hoenn:[302,359,355]}}],UNLOCK:\\\"Maître\\\",LEVEL:100,MINE:2,ALLIES:2,LENT:4,LEGENDS:1,BOTS:6,BOT_LEVEL:[97,100],BOT_STATS:1,BOT_RANK:[1,3],BOT_FIT:4,NPC:{FILL:20,STEPS:[110,200],ACTION_MS:2800,SPEED:[[2.5,.6],[2,.25],[1,.15]],SHINY:.05},RUN:[\\\"boss\\\"],WILD_SPREAD:4,CATCH:.01,PITY:150,CATCH_LEVEL:5,PLACES:{water:",
"{scene:10,weather:\\\"rain\\\"},electric:{scene:1,weather:\\\"storm\\\"},fire:{scene:3,weather:\\\"sun\\\"},grass:{scene:12,weather:\\\"sun\\\"},ice:{scene:\\\"johto-route-glace\\\",bg:\\\"mountain\\\",weather:\\\"snow\\\"},ground:{scene:3,weather:\\\"sand\\\"},rock:{scene:3,weather:\\\"sand\\\"},steel:{scene:3,weather:\\\"sand\\\"},bug:{scene:12},poison:{scene:18},ghost:{scene:16},dark:{scene:15},psychic:{scene:25},fighting:{scene:54},flying:{scene:7},dragon:{scene:18},fairy:{scene:17},normal:{scene:1}},PLACES_BY_REGION:{hoenn:{water:\\\"hoenn-pleine-mer\\\",electric:\\\"hoenn-piste-cyclable-maritime\\\",fire:\\\"hoenn-sommet-mont-chimnee\\\",grass:\\\"hoenn-jungle-route-119\\\",ice:\\\"hoenn-grotte-trefonds-glace\\\",ground:\\\"hoenn-desert-route-111",
"\\\",rock:\\\"hoenn-desert-route-111\\\",steel:\\\"hoenn-desert-route-111\\\",bug:\\\"hoenn-bois-clementi\\\",poison:\\\"hoenn-lisiere-humide\\\",ghost:\\\"hoenn-mont-memoria-interieur\\\",dark:\\\"hoenn-planque-aqua\\\",psychic:\\\"hoenn-pilier-celeste-interieur\\\",fighting:\\\"hoenn-grotte-granite\\\",flying:\\\"hoenn-cimetronelle\\\",dragon:\\\"hoenn-site-meteore\\\",fairy:\\\"hoenn-vergers-est-hoenn\\\",normal:\\\"hoenn-prairie-tropicale\\\"}},WEATHER_BOOST:1.2,AURA:1,BOSS:{HP:3.3,POWER:.7,BST_REF:500,HP_EXP:1.8,POWER_EXP:1,ADJ:{1:.88,19:.9,23:.83,24:.86,29:.79,30:.84,31:.77,32:.79,33:.79,34:.79,39:.88,40:.89,43:.73,44:.82,45:.89,56:.83,57:.9,66:.74,67:.73,68:.88,73:.84,80:.89,83:.87,84:.87,86:.81,88:.66,89:.85,96:.74,97:.77,103:.86,10",
"7:.84,108:.78,115:.76,118:.92,122:.88,128:.83,130:.94,133:.83,143:.84,147:.88,161:.71,162:.87,185:.68,199:.89,206:.8,209:.83,210:.85,211:.86,216:.84,217:.71,218:.83,220:.86,221:.84,224:.85,230:.74,236:.88,241:.78,261:.76,262:.89,287:.76,288:.9,289:.76,294:.92,295:.89,296:.79,297:.87,300:.84,302:.81,327:.92,328:.74,335:.89,338:.83,348:.92,355:.84,356:.79,363:.89,371:.91,372:.95,374:.91,375:.93,393:.82,394:.86,395:.88,398:.84,399:.84,438:.86,442:.93,452:.88,463:.88,473:.89,477:.83,499:.9,506:.88,507:.94,517:.86,518:.91,554:.79,559:.81,562:.78,563:.86,590:.93,607:.73,608:.84,609:.89,610:.89,618:.92,621:.69,622:.79,626:.78,628:.85,674:.95,690:.65,691:.93,692:.92,696:.78,697:.84,708:.81,709:.81}}",
"},COINS:{trainerChance:0,trainer:[1,5]},CASINOS:[{name:\\\"Casino de Céladopole\\\",city:\\\"Céladopole\\\",regions:[\\\"kanto\\\"],after:\\\"Foudre\\\",bet:2500,prizes:[{id:63,level:9,price:24},{id:35,level:8,price:48},{id:30,level:17,price:100},{id:147,level:18,price:240},{id:123,level:25,price:360},{id:137,level:26,price:600}]},{name:\\\"Casino de Doublonville\\\",city:\\\"Doublonville\\\",regions:[\\\"johto\\\"],after:\\\"Plaine\\\",bet:2500,prizes:[{id:63,level:10,price:80},{id:23,level:12,price:160},{id:27,level:12,price:160},{id:104,level:18,price:320},{id:202,level:20,price:640},{id:147,level:25,price:1200},{id:233,level:30,price:2400}]},{name:\\\"Casino de Lavandia\\\",city:\\\"Lavandia\\\",regions:[\\\"hoenn\\\"],after:\\\"Dyn",
"amo\\\",bet:2500,prizes:[{id:311,level:25,price:250},{id:312,level:25,price:250},{id:352,level:27,price:500},{id:359,level:30,price:1e3},{id:371,level:30,price:1500},{id:374,level:32,price:2500}]},{name:\\\"Casino de Voilaroc\\\",city:\\\"Voilaroc\\\",regions:[\\\"sinnoh\\\"],after:\\\"Pavé\\\",bet:2500,prizes:[{id:417,level:28,price:300},{id:441,level:28,price:300},{id:436,level:30,price:1200},{id:447,level:30,price:2e3},{id:474,level:35,price:3e3,noEgg:!0}]},{name:\\\"Casino de Méanville\\\",city:\\\"Méanville\\\",regions:[\\\"unova\\\"],after:\\\"Volt\\\",bet:2500,prizes:[{id:572,level:25,price:250},{id:561,level:30,price:500},{id:556,level:30,price:1e3},{id:633,level:32,price:2500}]},{name:\\\"Casino d'Illumis\\\",city:\\\"Ill",
"umis\\\",regions:[\\\"kalos\\\"],after:\\\"Tension\\\",bet:2500,prizes:[{id:702,level:40,price:300},{id:133,level:40,price:600},{id:707,level:42,price:1200},{id:704,level:40,price:2500}]}],EVENT_SHOP:[{id:\\\"rare-candy\\\",cost:\\\"shards\\\",price:30,amount:3,label:\\\"3 Super Bonbons\\\",desc:\\\"Fait monter un Pokémon d'un niveau.\\\"}],WISH:{mon:385,rare:[\\\"egg\\\",\\\"geode\\\"],gifts:{\\\"berry-sitrus\\\":{n:[20,25,35,50,75,120],w:[20,19,17,16,15,13]},\\\"golden-razz-berry\\\":{n:[8,9,10,12,15,20],w:[17,16,14,12,13,12]},\\\"exp-candy-big\\\":{n:[6,10,15,28,40,80],w:[21,20,18,17,16,16]},money:{n:[15e4,25e4,4e5,7e5,1e6,2e6],w:[19,18,16,15,15,15]},\\\"rare-candy\\\":{n:[2,3,5,8,12,20],w:[0,0,11,10,10,11]},geode:{n:[0,0,1,2,3,4],w:[0,5",
",5,5,5,5]},hatch:{n:[1,1,1,1,1,1],w:[0,0,0,8,7,6]},\\\"belue-berry\\\":{n:[1,2,3,4,5,8],w:[9,9,7,6,6,7]},\\\"starf-berry\\\":{n:[1,2,2,3,4,5],w:[6,6,5,5,5,6]},levels:{n:[20,30,40,50,70,100],w:[8,7,7,6,5,4]},egg:{n:[1,1,1,1,1,1],w:[0,0,0,0,3,5]}}},EXP_CANDIES:{\\\"exp-candy-s\\\":{xp:1e3,price:1200,badges:0},\\\"exp-candy-m\\\":{xp:15e3,price:7200,badges:3},\\\"exp-candy-xl\\\":{xp:25e4,price:48e3,badges:6},\\\"exp-candy-big\\\":{xp:1e6,price:96e3,badges:8}},SHOP_QTY:[1,10],SHOP:[{id:\\\"exp-candy-s\\\",kind:\\\"item\\\",qty:!0,desc:\\\"Donne de l'XP à un Pokémon.\\\"},{id:\\\"exp-candy-m\\\",kind:\\\"item\\\",qty:!0,desc:\\\"Donne beaucoup d'XP à un Pokémon.\\\"},{id:\\\"exp-candy-xl\\\",kind:\\\"item\\\",qty:!0,desc:\\\"Donne énormément d'XP à un ",
"Pokémon.\\\"},{id:\\\"exp-candy-big\\\",kind:\\\"item\\\",qty:!0,desc:\\\"Une montagne d'XP pour un Pokémon.\\\"},{id:\\\"fire-stone\\\",kind:\\\"item\\\",price:1e5,desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"water-stone\\\",kind:\\\"item\\\",price:1e5,desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"thunder-stone\\\",kind:\\\"item\\\",price:1e5,desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"leaf-stone\\\",kind:\\\"item\\\",price:1e5,desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"moon-stone\\\",kind:\\\"item\\\",price:1e5,desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"link-cable\\\",kind:\\\"item\\\",price:5e5,desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"sun-stone\\\",kind:\\\"item\\\",price:1e5,region:\\\"johto\\\",desc:\\\"Fait évoluer certains Poké",
"mon.\\\"},{id:\\\"soothe-bell\\\",kind:\\\"item\\\",price:5e5,once:\\\"soothe-bell\\\",desc:\\\"Fait évoluer certains Pokémon (amitié).\\\"},{id:\\\"kings-rock\\\",kind:\\\"item\\\",price:5e5,once:\\\"kings-rock\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"metal-coat\\\",kind:\\\"item\\\",price:5e5,once:\\\"metal-coat\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"dragon-scale\\\",kind:\\\"item\\\",price:5e5,once:\\\"dragon-scale\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"prism-scale\\\",kind:\\\"item\\\",price:5e5,once:\\\"prism-scale\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"deep-sea-tooth\\\",kind:\\\"item\\\",price:5e5,once:\\\"deep-sea-tooth\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"deep-sea-scale\\\",kind:\\\"item\\\",price:",
"5e5,once:\\\"deep-sea-scale\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"shiny-stone\\\",kind:\\\"item\\\",price:1e5,region:\\\"sinnoh\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"dusk-stone\\\",kind:\\\"item\\\",price:1e5,region:\\\"sinnoh\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"dawn-stone\\\",kind:\\\"item\\\",price:1e5,region:\\\"sinnoh\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"ice-stone\\\",kind:\\\"item\\\",price:1e5,region:\\\"sinnoh\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"oval-stone\\\",kind:\\\"item\\\",price:5e5,once:\\\"oval-stone\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"protector\\\",kind:\\\"item\\\",price:5e5,once:\\\"protector\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"electirizer",
"\\\",kind:\\\"item\\\",price:5e5,once:\\\"electirizer\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"magmarizer\\\",kind:\\\"item\\\",price:5e5,once:\\\"magmarizer\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"reaper-cloth\\\",kind:\\\"item\\\",price:5e5,once:\\\"reaper-cloth\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"razor-claw\\\",kind:\\\"item\\\",price:5e5,once:\\\"razor-claw\\\",desc:\\\"Fait évoluer certains Pokémon (la nuit).\\\"},{id:\\\"razor-fang\\\",kind:\\\"item\\\",price:5e5,once:\\\"razor-fang\\\",desc:\\\"Fait évoluer certains Pokémon (la nuit).\\\"},{id:\\\"sachet\\\",kind:\\\"item\\\",price:5e5,once:\\\"sachet\\\",desc:\\\"Fait évoluer certains Pokémon.\\\"},{id:\\\"whipped-dream\\\",kind:\\\"item\\\",price:5e5,once:\\\"whipped-dream\\\",desc:\\",
"\"Fait évoluer certains Pokémon.\\\"}],SELL:{RATE:.25,VALUE:{\\\"rare-candy\\\":2e4,\\\"berry-oran\\\":2e3,\\\"berry-pecha\\\":2e3,\\\"berry-sitrus\\\":4e3,\\\"razz-berry\\\":4e3,\\\"pinap-berry\\\":4e3,\\\"cheri-berry\\\":4e3,\\\"bluk-berry\\\":12e3,\\\"nanab-berry\\\":12e3,\\\"golden-razz-berry\\\":12e3,\\\"lansat-berry\\\":12e3,\\\"enigma-berry\\\":12e3,\\\"rowap-berry\\\":12e3,\\\"pomeg-berry\\\":12e3,\\\"belue-berry\\\":4e4,\\\"starf-berry\\\":4e4,\\\"helix-fossil\\\":4e4,\\\"dome-fossil\\\":4e4,\\\"old-amber\\\":4e4,\\\"root-fossil\\\":4e4,\\\"claw-fossil\\\":4e4,\\\"skull-fossil\\\":4e4,\\\"armor-fossil\\\":4e4,\\\"cover-fossil\\\":4e4,\\\"plume-fossil\\\":4e4,\\\"jaw-fossil\\\":4e4,\\\"sail-fossil\\\":4e4}},PLAYER_NAMES:[\\\"Sacha_92\\\",\\\"LéaDuBourg\\\",\\\"xX_Dracaufeu_Xx\\\",\\\"Mimi.ptitard\\\",\\\"ProfC",
"henFan\\\",\\\"Nico_Shiny\\\",\\\"Ondine4ever\\\",\\\"KantoKid\\\",\\\"Bubu\\\",\\\"Rocket_Jessie\\\",\\\"Margaux\\\",\\\"TeamMystic\\\",\\\"PikaPika\\\",\\\"Hugo.CramoisIle\\\",\\\"Zelda_K\\\",\\\"Grodoudou\\\"],SOLO:!0,DAY_FILE:{ON:!0,URL:\\\"https://qglircqqrtgdvxawisoz.supabase.co/storage/v1/object/public/day/\\\"},FRIENDS:{GIFT:[{id:\\\"exp-candy-s\\\",qty:[3,3],w:[45,40,30,15,5]},{id:\\\"exp-candy-m\\\",qty:[1,1],w:[25,27,30,30,25]},{of:[\\\"cheri-berry\\\",\\\"pinap-berry\\\"],qty:[1,2],w:[25,23,20,18,15]},{of:[\\\"nanab-berry\\\",\\\"golden-razz-berry\\\"],qty:[1,1],w:[0,2,5,10,12]},{id:\\\"exp-candy-xl\\\",qty:[1,1],w:[4,6,10,17,25]},{id:\\\"rare-candy\\\",qty:[1,1],w:[1,2,5,10,18]}],LEVELS:[1,15,40,80],BONUS:[1.03,1.06,1.1,1.15],SHINY_EGG:.01,LOOT:[.03,.06,.1,.1",
"5],KEEP_H:24},WORLD_TRADE:{ON:!0,BASE:8,K:2.5,MIN:1,MAX:60,JITTER:.2,PER_SPECIES:5,PER_MAX:10,HELD:.1,LIFE:90,LIFE_MAX:240,BOARD_SHINY:.2,SHINY_MORE:3,SHINY_ONLINE:!0,SHINY_NEW:[[0,.15]],SHINY_DAILY:0,SHINY_DEMAND:[.45,.8,2.5],SHINY_WAIT:1.5,SHINY_LAST:3,SHINY_LAST_HALF:18,SHINY_OFFERS:3,HOT:[.1,7,14],SHINY_DUP:.08,OFFERS:3,WISH_MAX:5,WISH_RATE:.032,ANY_SHARE:.3,MYSTERY_SHARE:.02,FORM_SWAP:.5,SHINY_ACCEPT:.1,SHINY_FLOOR:.15,SHINY_TICK:[0,20,8,12],SHINY_TICK_FIRST:[0,.06,.13,.8],SHINY_TICK_DECAY:.82,SHINY_TICK_P:[0,.009,.009,.12],SHINY_SLOW:[3,3,3,12],SHINY_MIN:[3,3,3,12],SHINY_LIFE:180,SHINY_TARGET:[180,180,90,120],SHINY_AFTER:.25,SHINY_SURE:[0,0,0,1],SHINY_MYST:{EVERY:[7.5,15,10],FIRST:[2,8",
"],P:[.02,.108],BANDS:[[.8,1.25],[.5,1],[0,.8]],POP:2/3},SHINY_MOOD:[[.15,.3,.6],[.6,1,1],[.2,2,1.6],[.05,3,2.5]],SHINY_BAND:1.8,NORMAL_BAND:1.8,SHINY_GOLDEN:[\\\"2026-12-19T15\\\"]},ONLINE_TRADE:{LEVEL:5,HOURS:6,FEE:[3e4,12e4,45e4],SHINY_FEE:5,SHINY_BASE:!1,REFRESH_MS:15*6e4,POST_COOLDOWN_MS:10*6e4,QUEST:[442,479,47901,47902,47903,47904,47905,636,637,610,611,612,17201],NO_SHINY:[132],QUEST_SHINY:!0},MARKET:{OPEN:!1,TAX:.3,FLAT:[5e4,15e4,5e5],SHINY_FLAT:[5e5,1e6,25e5],BUYS:3,SHINY_BUYS:1,MAX:3,DAYS:3,MIN_PRICE:1e3,LIST:120,REFRESH_MS:10*6e4,LEVEL:5},ACC_CURVE:[40,150,80],MOVE_POWER_OVERRIDES:{\\\"seismic-toss\\\":60,\\\"night-shade\\\":60,\\\"dragon-rage\\\":60,\\\"sonic-boom\\\":40,psywave:50,\\\"super-fang\\\":60,",
"bide:0,magnitude:70,flail:40,reversal:40,present:40,\\\"hidden-power\\\":60,\\\"beat-up\\\":30,\\\"heavy-slam\\\":80,\\\"heat-crash\\\":80,\\\"crush-grip\\\":100,\\\"low-kick\\\":60,\\\"grass-knot\\\":60,\\\"gyro-ball\\\":60,\\\"electro-ball\\\":60,fling:40,\\\"roar-of-time\\\":100,\\\"prismatic-laser\\\":100,eternabeam:100,\\\"meteor-assault\\\":100,\\\"rock-wrecker\\\":100,\\\"blast-burn\\\":100,\\\"hydro-cannon\\\":100,\\\"frenzy-plant\\\":100,\\\"hyper-beam\\\":90,\\\"giga-impact\\\":90,\\\"blue-flare\\\":140},SIGNATURE_POWER:{psystrike:130,aeroblast:150,\\\"sacred-fire\\\":160,\\\"origin-pulse\\\":160,\\\"roar-of-time\\\":140,\\\"spacial-rend\\\":140,\\\"magma-storm\\\":140,\\\"mist-ball\\\":130,\\\"luster-purge\\\":130,\\\"secret-sword\\\":130,\\\"sacred-sword\\\":130,\\\"oblivion-wing\\\":150,\\\"tho",
"usand-arrows\\\":110,\\\"thousand-waves\\\":110,\\\"lands-wrath\\\":110,\\\"core-enforcer\\\":130,\\\"diamond-storm\\\":130,\\\"hyperspace-hole\\\":130,\\\"hyperspace-fury\\\":105,\\\"crush-grip\\\":120,geomancy:130},BASE_STATS:{184:{atk:90},660:{atk:95},308:{atk:100},289:{atk:100,spa:60,spe:60}},MOVE_DATA:{geomancy:{power:100,cat:\\\"spec\\\"}},MULTI_HIT:{\\\"double-kick\\\":2,bonemerang:2,twineedle:2,\\\"double-hit\\\":2,\\\"dual-chop\\\":2,\\\"gear-grind\\\":2,\\\"twin-beam\\\":2,\\\"double-iron-bash\\\":2,\\\"dragon-darts\\\":2,\\\"dual-wingbeat\\\":2,\\\"surging-strikes\\\":3,\\\"triple-dive\\\":3,\\\"triple-kick\\\":[10,20,30],\\\"triple-axel\\\":[20,40,60],\\\"fury-attack\\\":\\\"2-5\\\",\\\"fury-swipes\\\":\\\"2-5\\\",\\\"pin-missile\\\":\\\"2-5\\\",\\\"bullet-seed\\\":\\\"2-5\\\",\\\"icicle-spear",
"\\\":\\\"2-5\\\",\\\"rock-blast\\\":\\\"2-5\\\",\\\"arm-thrust\\\":\\\"2-5\\\",\\\"bone-rush\\\":\\\"2-5\\\",\\\"double-slap\\\":\\\"2-5\\\",\\\"comet-punch\\\":\\\"2-5\\\",\\\"spike-cannon\\\":\\\"2-5\\\",barrage:\\\"2-5\\\",\\\"tail-slap\\\":\\\"2-5\\\",\\\"water-shuriken\\\":\\\"2-5\\\",\\\"scale-shot\\\":\\\"2-5\\\"},POWER_IF:{hex:{foe:[\\\"burn\\\",\\\"poison\\\",\\\"paralysis\\\",\\\"sleep\\\",\\\"freeze\\\"]},venoshock:{foe:[\\\"poison\\\"]},facade:{self:[\\\"burn\\\",\\\"poison\\\",\\\"paralysis\\\"],fullAtk:!0},brine:{half:!0},\\\"wake-up-slap\\\":{foe:[\\\"sleep\\\"],cure:!0},\\\"smelling-salts\\\":{foe:[\\\"paralysis\\\"],cure:!0}},POWER_HP:{eruption:{user:!0},\\\"water-spout\\\":{user:!0},\\\"crush-grip\\\":{foe:!0},flail:{low:[[1,200],[4,150],[9,100],[16,80],[32,40],[48,20]]},reversal:{low:[[1,200],[4,150],[9,100],[16",
",80],[32,40],[48,20]]}},POWER_HP_MEAN:.6,MULTI_HIT_ODDS:[.35,.35,.15,.15],MULTI_HIT_GAP_MS:110,MOVE_LEVELS:[[65,15],[80,30],[95,45],[110,65],[1/0,85]],MOVE_FLOOR_FROM:100,MOVE_GAP_MAX:20,MOVE_STEP:[4,5],MOVE_RECHARGE:[],MOVE_BLACKLIST:[\\\"self-destruct\\\",\\\"explosion\\\",\\\"dream-eater\\\",\\\"fissure\\\",\\\"guillotine\\\",\\\"horn-drill\\\",\\\"counter\\\",\\\"snore\\\",\\\"last-resort\\\",\\\"focus-punch\\\",\\\"fake-out\\\",\\\"belch\\\",\\\"synchronoise\\\",\\\"upper-hand\\\"]}\",\"read\":\"a\",\"members\":[[\"CHANGELOG\",\"TabLock\",\"addEventListener\",\"Clock\",\"CDN\",\"DayFile\",\"dispatchEvent\",\"POKEDEX\",\"EVOLUTIONS\",\"MOVES\",\"ITEM_NAMES\",\"ENCOUNTERS\",\"BASE_EXP\",\"UNOWN\",\"I18N_DATA\",\"SPECIALS\",\"KALOS\",\"MEGA_GEMS\",\"FORMS\",\"CONFIG\",\"TYPES\",\"TYPE_CHART\",\"",
"I18n\",\"LANG_PICK\",\"I18N\",\"_t\",\"DAYTIME\",\"WEATHER\",\"HABITATS\",\"STATUS\",\"STORY\",\"SCENES\",\"TASTES\",\"SaveWire\",\"LOOTZ\",\"SaveBlob\",\"crypto\",\"Game\",\"Mega\",\"LEAGUE_TEAMS\",\"CHEAT\",\"Adventure\",\"Underground\",\"Events\",\"RAID_SWAPS\",\"Raids\",\"RAID_SECRET\",\"WorldBoss\",\"Tower\",\"CandyRun\",\"BlocBoss\",\"Fete\",\"Fete15\",\"MegaRaid\",\"Noel\",\"XmasScene\",\"LegendZones\",\"Roaming\",\"MegaChapters\",\"Sfx\",\"Music\",\"SPRITE_BOUNDS\",\"ART_STILL\",\"ICON_REV\",\"devicePixelRatio\",\"Screens\",\"UI\",\"Install\",\"Tastes\",\"Perf\",\"Kept\",\"EliteFrames\",\"GodFrame\",\"Frames\",\"IntersectionObserver\",\"BadgeShine\",\"BattleFX\",\"FX_MOVES\",\"BurstFX\",\"ArceusMorph\",\"CaptureFX\",\"innerHeight\",\"matchMedia\",\"MegaFx\",\"ItemFX\",\"BerryFX\",\"LinkFx\",\"MegaEvolveFx\",\"Tri",
"mFx\",\"RaidDraw\",\"HealFX\",\"ShinyGlint\",\"GiftFx\",\"GeodeFx\",\"RankFx\",\"WeatherFx\",\"VGrid\",\"EventUI\",\"ELITE_WORTH\",\"EliteTeam\",\"EventTeam\",\"GAME_INTRO\",\"TravelFx\",\"RegionMenu\",\"WorldBossView\",\"MegaTease\",\"PensionScene\",\"removeEventListener\",\"requestIdleCallback\",\"scrollY\",\"scrollTo\",\"LAZY_THREE\",\"CoinPusher3D\",\"CoinPusher\",\"CasinoPushOn\",\"WORLD_POP\",\"WORLD_SHINY\",\"WorldTrade\",\"MarketFx\",\"TrainerCard\",\"Names\",\"Cloud\",\"LEAVE\",\"PARTSX\",\"PUSHC\",\"screen\",\"onbeforeunload\",\"supabase\",\"Gifts\",\"FriendGifts\",\"FriendLend\",\"ADMIN_FILES\",\"Theme\",\"Options\",\"Changelog\",\"CHANGELOG_TR\",\"NOTES_AT\",\"WhatsNewFx\",\"WhatsNew\",\"Guide\",\"News\",\"Title\",\"Update\",\"BUILD\",\"ONLINE\",\"SPREAD\",\"Sleep\",\"SupportFun\",\"Wish\",\"CatchUp",
"\",\"open\",\"DevWord\",\"visualViewport\",\"__seal\",\"setTimeout\",\"setInterval\",\"App\"],[\"Game\",\"CONFIG\",\"Cloud\",\"Clock\",\"ENCOUNTERS\",\"BASE_EXP\",\"POKEDEX\",\"I18n\",\"MOVES\",\"_t\",\"EVOLUTIONS\",\"ITEM_NAMES\",\"KALOS\",\"TYPES\",\"WEATHER\",\"CHANGELOG\",\"STORY\",\"SCENES\",\"Adventure\",\"DAYTIME\",\"Roaming\",\"MegaChapters\",\"LegendZones\",\"UNOWN\",\"FORMS\",\"Update\",\"STATUS\",\"SaveWire\",\"TASTES\",\"Tower\",\"Underground\",\"TabLock\",\"FriendLend\",\"HABITATS\",\"SPECIALS\",\"TYPE_CHART\",\"CandyRun\",\"Raids\",\"Mega\",\"UI\",\"Fete\",\"MEGA_GEMS\",\"LEAGUE_TEAMS\",\"Events\",\"Fete15\",\"MegaRaid\",\"WorldBoss\",\"BadgeShine\",\"Frames\",\"News\",\"RAID_SWAPS\",\"DayFile\",\"FriendGifts\",\"EventUI\",\"Screens\",\"Perf\",\"ICON_REV\",\"SPRITE_BOUNDS\",\"ART_STILL\",\"TrainerCard\",\"Taste",
"s\",\"ArceusMorph\",\"Wish\",\"App\",\"RankFx\",\"Sfx\",\"LinkFx\",\"WorldBossView\",\"TrimFx\",\"Guide\",\"EliteFrames\",\"GodFrame\",\"BlocBoss\",\"FX_MOVES\",\"WeatherFx\",\"BattleFX\",\"ShinyGlint\",\"CaptureFX\",\"MegaFx\",\"Kept\",\"VGrid\",\"ELITE_WORTH\",\"EliteTeam\",\"Music\",\"HealFX\",\"ItemFX\",\"DevWord\",\"CatchUp\",\"BerryFX\",\"EventTeam\",\"RaidDraw\",\"Noel\",\"MegaTease\",\"XmasScene\",\"GeodeFx\",\"MegaEvolveFx\",\"PensionScene\",\"CoinPusher3D\",\"GiftFx\",\"WORLD_POP\",\"WORLD_SHINY\",\"WorldTrade\",\"MarketFx\",\"Names\",\"Gifts\",\"SaveBlob\",\"Changelog\",\"WhatsNewFx\",\"CasinoPushOn\",\"Install\",\"Sleep\",\"RegionMenu\",\"WhatsNew\",\"Title\",\"Options\"]]},\"game\":{\"bundle\":\"app.b24eef4629.js\",\"sha256\":\"b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9\"},",
"\"ug\":{\"hash\":\"96b2e3506261d39369e59c5520cb353c8bc3c1a1328d763ece9a1498ce19c41a\",\"offsets\":\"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",
"QQHAQIDAQEBBwIKCQUBAhETDAEBBQEBCwMHCwEIAhUlCQsQEwUDDBUDAQcDAQUNCQUWAQgBAwEIBAQNHAEDBQcGAgYHAQEDAgsCBhYGBwgODgwFCxgCEAIYERICGQsjCgECDBsQAhYDGgIMDQgQFgMBAwYECQMBFxUBBg4QAxoICBEcASUbAQECBgcPCQEBBQEFEggIBg0LAgMKAwoBAxYVBgYODREBDgECAQYSCAIGCRUGBxMJEQkFA18PIQoBDQIOAwElDxMZAQoDIAcMBhEGCAkLCggPFAIOIBUBDQIRAgQHFQQFCxEFEh0KAQMBCwIOAwEDAQ4CCQEEBBIGBAQVCAcKEgcXBQgBAgEGAQkDAQENFAYEEAYHEggHCwIHCAUXEQQEAwYGDAYaFwYVBQYIBwYHDBAEBgEBBBAhBAQFBAQCAQEGBAQCBg4CAwICAgYDAQ0RBAEIAQEHCSAaBREEAgkBBxAJBwgDCQsOBwoJARcKARcBAQkDAQoLARIFJgUNCAwJAg4SGQETCSAQAgECEQUBBgsBDAQOAwQFAhwXBxIjEAIPCAgJERIZDigSEDEaPA8MHwwHAwcSEToKCAkKAQgIKRU7ODAFNAMIAQsCCw0CGgIBDgUQDxAKGBgKARgGDQIKBQ0EEhgHRzUXDQQeHAMUICqBEioDCAIBCgwBCQkBDgEJAQ8KBhIBF",
"QsIBgYJBwUMDAESAwQJAgEBAQECAQEIJQIKBgYHLQwDBiQ0DQMQCgEKAgMMDAIXBQUBAgUGAwEBBwIJCwYEBBQHBAwBAQcODAcNAgEHCQsYCAUBAgIBCQgRAQETAQsLAg0NAQYDAQQBAwsMAQ4NBQUDAw0EFgEQBwgHCQsHFgEXAhUGAwoQAwEBAQgWBAIBCgELAgEJAgUHAQEICgMBBgICAQgCEQEDAkUPBQECBQIZAhcBAQ0DBAkIARUBAQQLCAMMCgEIAgYUDwMFAQ0BEAEXBg0CEAEOCQMGBRYXGgwFBw4GBgUiCAoKCAkKCgoJCAgGBgcJCwwMCwsJEBQLCA0LDQgNDAsIBwoJDA8JCAsLCgoSDgsLCg0KDAsICggICAkLCQUICwkLBwcICwkMCwwKEQkQCwsKDBARCQ8ICRAMCAkJCgwLDgsNDQYKDAcKCA0LDAkJCQcKCggJCwkKDAkJDAoICRASEAcJCgkMBQkMCgsKCQwICgsKCgoJCQoLCgkLCwwLCwkMDQoNDQkICgYJDQcJCwwMDQgJCwsLCQkGCg0KDgoFBggKCQUGCwkLDgwMDA4PDA0NDAsODAcMEA4OCggKDAoKCQoICgsRCQoPEQ4IBwsKCw0NCwwNDg0ODQ4KCwkLDgwMDQ0NDgsKCQsJCgoLCgoODQ0KDwgHCg8SEBIKCRAOCw0NEA0RC",
"QoJDgsKDAcMDAsMBxcFBgUIAQ8UBQMFBBQFAwYEAQIPAwEGGQIIAQoCBQEJAR0BCAkCAQoBAQIXAggCARoBAQoCARoBAQoCAQMBAQoBARcBAQQLAQMBAgMBAQIBAQEDFwECCAIBCQsJAQMBCwIHIwgnISUBCQEJAQMBAQUBDQsBCAIBDgEDAQUBBgEFAQcBDwcBAwEHAQcBBwENAQIDDg8JAQMBCwIDCAEICgUSEg4VEAEKAQECAQEBBgMQAQEIAgYJCQkFAQIDAQECAQECBgMKCgwBBxIEAQctBQoFCRcPCQEDAQsCAwgBBQ4VEAEIAQEBAgEBBwYBEQoBAQEDAwECAwEBAgEBAQQDAQcFCQUCEwkBBwILIAQKGgINDgIJAREFCQ4BEwkBCRAIBQUGFwEaDwEDAQYIAQIMBAMNBBYNDwYHDA0UAQcLAgYCBRQBAgYCFwEDAQYBHhUCCAwNBAkECgYFAwoaCwkKDAEEAQIFFgMFEwQBB2MBCgEHBRAgCQdsECsEAQc3DQoFFgcIBQgYBwIBAQoBAwECBgIICQEWAg4cAhsCEysCExQCBxIRAg8rAQEWBwsICgluDQMGCQMOAYEDAQEPAhIJAh0HGAEBCAEBBhABAQcBAwUPExQCBxIRAg4CBxQFAwUSCAUBAQELAQUHBgsVAQEBCAEBAgEKBgMDAQEDBgEIAQEBF",
"AEJAgkCAQQEBgwPCQIDAQIDAQEEAQEFDwYHDwENBAYGJBILAwsBCQ8GBBABCAEBBgMPAwEFCAECBwEFBAEFBQwBCQEBCgMBBw84AQMBAgYCCA0BFgIHGQIbAgwoAhMUAgcSEQIINAEIAQoCAQIBCQIBFAEJAgkCAQsEAQcMDwkCAwUEAw8GBAgMAgEDAQECAQEEAgEECgEFCRECAQUHAgEFDQkBKwkGDA0CAQMBAQQHAQEDDAEKCgMFCwwBFgYEBIlBAgEBBAUJAgMCAwUCAwcCAQQJBgoKDhgGAQwNBAEGAQcCAQEBBAUeBgIOAwEBAQMBAQMBCisBAgYXBwECBgUBCQEWAQkBAQkEAwEMCwIBBgEgCAgBAwENEQEEAQMHAgEBAQ8FAgEBAQEdCQEBAgEBCQUICAEOAQgBFAEBAQEBDAMBAQoBAQEBAQUIFgEBAQEIAQEBAQEGEwEBAgEBAgEBAgEBAgEIAQgYAQcBAgkBAhQBAQUFCAQCCAQKAQoVBAsBAQgBCAQIAQEHBwgFBBUBCQEIARAEAwECAQYBHwgIAQMBDQwBBAcHgwAMAR0OIAcGCgwBCAEHAwEIAwYTEQEBAQEFBAUpAQIRAwEKCgMBAwEGAgYFBAgFBwYJDAIFBgEKAQ8TAQgYFwEJAgEZAwEBAgINAQYHAQEGAQgYAQsBBgkBAhUFAQUFCAQGA",
"Q0EDgEBDAEMBAgBBgoLCAIBBAkBCggCBgUCCAYCEAECCQEIBBQDARABAgEBBwcIOioFBQQEAgEBBAEBBAEBAgsHBAgJBQYgBwoHAQMBKwcPExQCBxIRAgwQAQEFAQULAgEBBBUDAgYTGAETAggBGgIIASAPCxMFAhsFAhoKAQEGCgEEAhMSARYCDQIBBwUPARYBEgUUCQYDCQQOBAELDQEKCQECFQIHAgEEAgEHAgUOCgECARMRDwwBAQUmAQYDGxgBBw4OBwIBBAYTARYCAQcECgYDLQcoDQEFBAgBCAEHAQoCAQMMAQMKCQIMAggDAQkBCRQCBwEBCgELAgwDHQcEGwIHBAEYBwoBBgIHAgMBAQkKAQYMDw0EDQEBDwoBAQEJATILDgIGAgkCDgEQDA0BAgcCBwIDDAEECwMNAgYCAQIIAgEFCgwBFgIYBF8KCA0JDgkKBgYHCA0HBwYHBggJBwUICAcIBwcGDAsHCwoMBgsGCwsHDAcJDAwIBwgYAQgBBwEMBggCAV8FCwwBEgINAggNBwIOAgcMAQEKAQMVBBUIBQoIAgkBAgMKAQUDBQYDCoE5BgoFBwsFEQEFDBgTAQQUAg8MAwEPEgMUERUECBATAQMJARcDCQcDCwEDCQ0GGAoHCQEWFgkTFw8MCgECAQIBAgECAQIjIyELCwkDDQkhFx0gAQITGBMUD",
"QgJBRAMFQEECgIQEQMNAgcKGA4DAQIDCQEQAQwMAQkPAQoHFgEIAREBBAgOCRMJCwEHBwwEHw4NEwkLBREBCBMFBAkDCAkFCAESAg0CEA0GDgEMARYBEgIPAhkCEgQKBwIFBgIJBQEGBgIIBwIJBwwLBwwBBhwEAQIBAQwBBAEBDAkJAQoKCgEMFCMBEQ4BEwEEAwMBAgMCAQIBAwsTAQYcARQCEBwBAgIBAwEBAgEBAwEBAQwJCQEKCgEVIwERDgETAQMBAgMBAQIBCBAJCwECAwILBAoIDQ8TAQYcARQCEBYBAgIBAwEDCBwBAgECAwIBAwEBAQwJCQEKCgELDgYMIwERDgETAQMBAgMBAQIEFg4BExABEgECAwEPAQgQCQsBAgMCCwQKCA0PEwEDEBEMAQYWEAEUAhgBBBABAgEBAQEBAQEBAQECAgIBAQEBCgIJAQUJCAkICQEKCgEYIwERDgETAQMCBAECAwIBAgQWDgETERQCBQESAQIDAg8BCBMJDQEHCQsBAgwEBwYHCQkSBgEIAwoIDRgBCAENAQoCAQgSAgQSEQkKCwoJEgQMCAQNCBILCg0JAQ0BBAkKAg4CBwoTChAKAgEEDwMECgIgAgEEBwIJAggCAQoBAQMHAwEHDgsBAQEECAECAQQEBwgBAgIhAQIMDAMBCwoBAQEBCwECAQQEBwgBAgIZA",
"goBDAIMDAQGAQwHAgEKARQJAQEFDAEJAQMBCwYBCAMBAgUCAQEBAQEJAQ0EBQINCwEMAgEBCgEBAQEJAQQBDQEBAQsNDgQMAgwNEA4BAQEBAQQMCgYZBRAEEwEJEAEBAQIFEA0NBA8DBgoBEgQBIAQDCQoDBQsBCgUIBgMKBQkBBgkBBAsCDgILCgkPAQkBAwEGDQUCBw0FAhEECwcBEgkPAgEBAQECBAoCAQEIAwQMDgoFBQMCAQEMAQsBBgEGBwQFBw8BBw4KAQgJBQIGDgQIAQEFAwUFAwoEBQIGCgQLCAgGCwoODxQBCQEOAQIOBgECCA0BBgMKAwYLAQIDAQMMBB0BCAEBCQoHAQUHBgMBCAEJAQMBDQMFBwYDBAoBAQYKBwEFCQEBAQQFDgEDAQMBDwUFAwMLBgIGAQcBAgskBAoBAgEKARIDCBIKHBAEDRsBAQEBCAEBAQIBAQEIAQoSAhQRIQIJDAEDCQMEAQQBEQEEBQIGAQoVAQEBAg8YBwgBBQMMDwIBBAQKIgwMAxkLAiANCwEBAQgBCQEDAQoBAwsEBAIDDgoQBAUUDQ8CARENCwEBBQECAQoQAgwBCAMBAggKBBADBQ0HBQsUDQEFAQkBCBEMEAoSAgENBAoXBAEEBwEHAQkFDAECCgEBAQYLCgEFBwMDFwEJDQcBFAIBEgoVEQQBCwoRAQECA",
"QkBAwEGDQUCBw0FAhEECwcJBxUHCAgCBQYTAQwCBQMCCAEFAg8JAwMHDQEEEAEIAQIBBwIBAgMKBAUKBwUECgUFAwECAwsGCQUBCwcBAgoJEwkTFRVtBgkMAQgMCgMIFA8GAwYKCwYKDAEIAgECAQEEAQMLARILARQBGBIBAQgBHRIHAQgSEhMBBQYIAQIFAQ4DCwIKBAUBDQQIFBYLAQMDCw4BCQEBDQEOBQsBBgIBBAQLAQEOAQEPAQYMBAgPBAIBAQoGAgoVDAYQBREBCgMKDAEHBwYBAgEEAQIBAwYQBAYEBgcBCAsYBgEIAgEDAwINBgECEhcCCAEBAgEELgIBDAEfCAIBCAkPAQQOARIBDAEIAQMBAgUTAg4BEwIBAgkbAyoLBAIECAoBCAEBAgEMCAECAQIBAgEGGQIBAQIVGwQBAQoEBwMPBwUHDxMBAwEEBA4ECAEJCA8KAQMBBAEBChIBEwkBAQQHAQEPAQYBAQsJBgwBExIBAQgBEQETAgEPAQYBARYEBgcLAQEBAQ0BCQkBDQQFCAULAQwEBQ4FEgMJBRAMERICAgkTChMCBwECAhQCBgICASoCAQMFAwUDAwEDAwQSAgEHCwEBBwQFBw4BBwcKAgEBBwEFAQUIAgEIAwEGAQgBAQEUBQIHCQEUBQIHCQEJAQgCBgIBBgMBAxkBCwsBCQ0NBQIMD",
"QUCDgEGAQQBChEBAgICEAMHDwMOAwEBAgEECgUFCREDAQoFAgQECQESEwETBRgBFRACBgwBEwULCQ0gARMCAQUMCwcBAxoBAgEDBgEEAQwCAQQCAQEEBgUCAQIBBAECAQECCAQCEwILAgUNBBgBEwELBgENBgELAQUNARMDAQIHAQIBAgMKAwUMBAEBChALAQQEAgQGCQEKBAIEBgELAgQNAgECAwEEEgwQAgIEBgQBBAYCBwMLBAIYAQYBCgEJAQcJCwUJBQ0BBgcMEwQKAQEBFAUEAQoBBQkCBwYFBAsHBAMOBQYOBQYGBxYJGxEBCQEJDQIMCQcBDQUTCAESDRwJAgUCCQUPCwEIBAEKCAEIAhgKAQgTBwkKDxEQEAwEBQsBARQEAQEMAQELDgoSDgUJDgUHBhMQBAYPAwsTCAIBCgEBAQkGCAIBBAMCAgEKAQEFCAEBAQEJAgkPBAoNAQECAQ0DBwsCBQcPBAEJAQECAQgBAQcBDAgBAQECAQwBAQELBAYECwEBAgICCwcNAwcLAgEGCAEBAQEBAQIJBQcQAgEEAgcBBwEJBAYCCAMLAQEBAQMBAQgCCQEIAwcBAQIDAQEBCQEJAQMBCQ4ECAEBBwEJDAkKCAgOBAMOBQYOBQkDEhIJAQEEBQIBAQECAQgZARADBAgBAQQBBgkJChMDBAQEAwQBAQ4FBg4FD",
"g8JAg0HBBcGCAMNAgEQAQMFEAQIAQYBBgEDCAEBBAULFAQCAQcGAgYGCggJChABCwYVBwEJAQkBCg8CBgcJCAMRBwcQCQwBAwcSAgEGBAwBAQgBEgINEAEFBgIIAgcJAQsFBgUKIQkCBwEEFwEGBwECFRQCDAIICQECCQYBCAUaAQgCAQMBBg0IDwIHDAEJBQ4RAQYHDwcGEQEBAgIMDwIXEAUCCgYDDQcCBwcFBAQVGwQHCAEJBwsGBgkLEwkYAQYHERYICgEBBhsNBwEUAQoGBgEBBAEdCwUTCwkNBAsBAQkKDgQWBgcLAQgBEgEFAQEGAgMBCQEDAQ4KAQQFDgEJAwEKAQkBCgkMDQIBAgoNAg8aAQgBCgUJAQM8AQ4CFwYCEA0TAQgBDAEKAgESDgIQEAwCDgEHAQgcEgEDAQQQFAEFAQEBAQQBCQMEAQQBAQIBDQIdDgMMAwwBHwoBCQEDAQQOAQQCAg0OCgEDDAEXAQEBAQQMAwEBEQYIBhUCFQcWAwIBAQMBAw4HEwQTBAMXBQoBAQEBCAEPBBoQBQ8PFhQECAEDCQEDAQcBEQEEBAIBBQENBQ0VGQQNEQEBAgENAh0OAwwDDAEfDgEDCQEDAQQNAQQOAgEFAQ0BARUQFAEFAQEBAQgBAwkDBAEEAREBBAQCAQUBDQEOAQsBDAMLGAMOEAEKDwIICw4BC",
"QIRAQkCDwEBCQMGAgUUBQoKGgEKCAEIAhEMCQMBCQkCGAcHAhEBAwULAQkCCgEFAgwBAwECCgsKBQEEAQ0WHQUHCAUGEwoHBxWCWAEGFRAQAR4FAw5WAQEBCAEOAQcHCAcDGQgLCgoWAQoGAQwJAgICCg0CDxABEQETDgQBAgUUCQURBRABBgEJCh0NBAkBAgEBBRsDAQoBARABEgIBDCYNHQgBCgUFAwcNAQgBAwEKBQMGDgMZBAgBCg0CEQcJCgoCAQsBEREKDAIfDAEBAQICBR0MCAIBCgEKDQIWEwoJDhIBAQEIAREBBwIBAQkMAQoBAQEMIgQJDw0BAQEHBwkKAQUHCgMBAQsTAgEBAQoOBwsCCgkHDAcMAgYHCBIMCgcMCBASBwcMAhMCCAgHBiQHCwEHCRABAQsBAwEKAgEIAQcDAg0TAxAEAgwbDgQJAgoFDQoHCggNCg0EAQ4CERMECwcQDBIIBwoiFgcJDRAOEBEOCQQIGBEICQEBAQsXAQULAQkCCQMEAgsJCggKCAgGBwgHDwYQCREMAwEGAwoTEQMBCgMIDAkPFg8MDQQUEBIBBAgHAwEBAQEDCAIDFQgDDw8JBwkIAw8qEAEOAwcJCwcHAwQIAw8YCwwKDgUIBQ0BCgcLBgEBAhACEAQQBgIIAw8XCgEBAQIBAQgCEwEOCQMLBAsTAQwDCggBC",
"gkJAwgOCQoWAQMBBAYCCwoCEAoGAgcIDgECAQEBAQIDBgIFCiYOEAcOCRIKChYMCQEYFwERBAkFCQogDgUCHgcBBQEKCQEQEQ4HCAoXCQsREQcIChQLEA8HCAoYCxETBwcLCAsJDwkHDAgKIwYKIwkQEgcKDgIHBwkECgoSCg0BCAwLCwwOEBAUEA0HGwoYHRcSChMBBw0BBQ4OKxIHCAwSCQEBAQMKEAELAQ0NAgEBCAIRFQYKAQMTEAoHIwMJAQMIAwsNFQEIAQMBDAkCAg4KEQgPAQYCCgkJBA8MCggKAQgBCgQBCwIVAwwBAgwVCQEDAQgiBgsICQUWCQEXCgYQAhEMKRIVFBoJAQoBAwcREgwGGgEIAQMBBwwCEwMPCg4HAwwMCAoSDhIDDBYBCAEGDg0CDiABDwYKCQEPDQ4QCwwNCwYHDQUIAwwUAQgBAwEIAQgGAgYEFA4OBw0QARMBBAoKCQEPDQ4QCwwNCwYHBwMDDBQJAQcUAQwBDAwCDwECDA4CAQUYChAJARELCzoBBAkKAQMBCwEBCgsDDgMCDw0OGAQDCQgLCQEPDQ4QDg8LDA0CCgcHBggCAxQBCwEHGQEMAQECEgEGEQECDAgKAQsBAwEDARUBCAELGQcOCwcMDQoKCQcGBxcJCAwEBAQDCBgGEhoBFQkBGAEgBxALERQQDxYJAREPCQ0JF",
"gEUHhEKDRAKIi8MARMUCggJDRAOEBEMFhA5BwkNEAsNDBwKEB4UAQ0BDgICIhAaEBAPCwcMBxMBDQQVGAEdDgUSBwELDAcICAkRDRobBTYBCAERAQMBDgEGFgUCBRYBAQEBAQgDEQYBAQEBAQEBAhUBCwIBAgIGBSAFBAUJEwIKAggXBwkIBggBCAIDBwEECQoCBA8GBAQECQcCBwcJCgUMAQkCAQUDCAkHGiEBDgEPBQEZAQUDAgIVDgUCAQIcBQoIFgMEAQ4DBQUQARYBAgE1DAMGCAwWBAUOEgUJARITKgEJIBIQBhQNDwoUCRIEBgsBAQgBEQICDwUBDgkLBxIBAQEGCxMQAQEBAhQGDgoCCBcHCQgGEwEBAQgBAQEGAQUDEQkIEAcIDh4JDA4FKAEIDAMHCw0GBwcIBQESAQEIAg8HAQwIDh4JDBMBCAwDBwsNBgcIGAEBCAEDAQ0BBgIBAgcCAQYOAgENCQYLAwoCBQYKEgEIAwQHCwULBAYHAgsECgEEDQECCxUDBAkBDw0OEAwMDQYFBQELAgoIEAcECQgSAwINAREQCBAMBgUFCAwECgoHCQIFFQMMEQECDAkCChMJAQgGAggBDg0IDgQBCQEKCAEGAhABAQYCFBAHCQ0QCgICCgYrBgoUGwwHEwYMBQEdCCwBAQEIAREFAgQTAgoCCBcHCQgGCAEPF",
"QUECQcCBwoIFB4JDwEBCAEDARENBAsBBAESCQEPDQ4QDg8MCwwNBgYKAwwRCRQJAQMKAQ4MEgEGAxEaAQoBFAgKBQgNCwoKBwoEEgkBBxMBCwECDA4BCQEMCQEMGgEnAQEBCQ0EAQIMBAwBChcOCQUCAQoBEBACBgEHARgHDQcOAQEBAQgBCwUMDwEKDAQCBRMBAQUBDAEBAQgBCgUIAQEBAQgBCgkEBQ4JBg8JBwUHBQsBEAIBAQMKCgEBAQsBAQgBCgwJCg4KBwcHDwUBARIJASsLCgsbJgMPCQEMDAIJCAkBCQEBCwsCAgwBEgMHAwMKAQEQBAIJAQULAQkCAQMDBQYBBQEIAQUBCAEFCQEJCwcFGgUBGAUBDAELAgEOBhEGBgUFBAgBAQEBAQYKCQEGDwcFBQQBAwEBAQEBAgIBAQgBAQECAQMBAQEGCAEDEQERAQcNBgsKCwsBBgkBCRYBAQEGAQMCBgIGAwUEDAECAQECBy8RDAQCBQIICgcMAgUCCQQFDAEGBQwQBwEPCw0CBgUJAQMWAQEFBwIFBQ0EAQIDBgMNCAEBAQEFCggIAQMIDgEDAQYGCwIRAQEFDQceCBQEBhkDAwEMAQEGCBMBBgcCCAEOBAIGBg0BAQgCAQEBAQEDAQECDg8GBwEFAQIBAQsBAQgBCQIBCQIBBQsDBQYBDQUCBQoBAQEBA",
"QoBAQUBCAUBCAEBBQEIBQEIAQoKCQMCAQEBASMBAQECAQ4KAQIODRAODBQBAQEBCAEGAgYFBAUBAQcCAQULAQMBAgEBAQYQBAsGBAUGBwYFFQEBBgUUAQEGBgUBBQECCgEXAQQDAQYTAQcRCQoLCgsJDQEJAQkJBAUFBQUPAQEIAQwBBQsBBQsBEQECAQkBBgcNBQIBAQ4FCAMIAwoDCQMSAQMJAgEBBQkBAwEBAQQIBQkBAwEBAwcLCAECCQEDAQkJIggCAQwYGQECAQ4BAQEBAwMNAQMQBxQIDwEFBgMHAgcMAgYBBQYDBwIHDAIGDQsDAQsKAQUHBAEFBwkJEAEJAgEJAgEBAQIBAQECARABEgMIAQEBAgkDCQIDFAEBAQIJAwYBAwoJCggBEwEJARIJBxMRAQEBBgcGAgYDBQQMAQULAQULAQkCAQkGDQEEBQMJBgEJAhkRAQcCAQoCAQELAQMDBRcTAQ4EDAIBBREBBQsKAQEJAQcKDwMLAQYKAQ0HDgIBCgQKBRUFBwIBCAIBCgEFAhwBBQIKCgcKAwkBAR0BAQENAQ0BCwESCQEIAQcOBRMBBgkBAQIBAQEKAQkBBwEBDQEBBgIBCQEBAQUCAQYHAQEBAQgEAgEBAQkBAQERAQEBAQ4FEAcmBQ0TAQECBw0HAgEBARcBAQUBBw0BAQEDAQEBDwEBBgIFB",
"QYGCBMBCxUVAgwBHgsDAQEDAgEJAQIBAhsCAgEBBAgODwECAQEGCgYCAQoBFAkJCgESAgEBCAEPAgoHBAwBEAEBAgMHAQ0UAwUBAggWAQIHDAkSGwEBCAELAQ0BBgUBCAkFAQ8GAgoBHgEBDAQECQkLAQcECRAFFwUUAQMBBgkHCQEHBRQFAQECAQEBAgEBAQIBCQYBARYfAgsDAQoBDQIGAgoBBwEJAhIECRICAQ4BAQYCDgEXAgEBARMBAQEGCQEBAgEEAQEDARoBOAMBAw0NAQMBBAEhAQEIDAEBCxgBAQEFDQEJAQUCDAEDAQoBAQMBAg0QCQEDAQoCAxIJAQMBDQQBDggCDgQMAQgCEQQKAQcCCQMBAQ8BBQEDAQMBAQEECQYIDwUCDwEBAR0DCwkBAwMCHQcMCxgIBwoHBQESAg8HCAMYAQgBCAIJEAMTFgsBAQEBCwEJAQEODQgEBwICCwMIBQkNBhADDxACCAUTAgcJHQEBCAELBQMEEwENAQcGAgcFCQEGAgYFCQgIAgIGBQoMDwELAgcGBgsOAQIJDhYFCQIBAQQBAQIBAQgBBgIGBQQFAQEBAQIBDAwBBgUMAQcBAQEBAQELGA4BBwEBAQEHAwEBAQEHAw4BBQUGAhAIBgoHAgEDAQEEFwEBBQsZCQEDAQEBBQwDAw0ECAEBAQIEBAoDBgoBGAEDB",
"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",
"QEBBQEEAgEBAgIBAQEDCgkBAQgBBwUBAQkBAQECAQECCQcFFBYBAhABDAsCBwgBAQEKCgELCwEJAQEBCQkUBAQHCAcGAQUBAQIMAQEBBQEBBgMbAQEBAQwBAQECARELEQEBAQEMAQECBAoBCgEBAQEHCgEBAQIJAQEIAQcFAQEJAQEBAgEBAgkHBRQWAQIQAQwLAgcIAQEBCgoBCwsBCQEBAQkJCScKDBgMAw0EBwgHEAQBDAIJAQENCgEBAQoCBwUCAQcHBRsBBw0GCwoLCwEGCQEJAQEBAQcBAQUOAQkLAQQCCRkDBwMLAQUDBwEHBxEEAgEFCwEIAwoHCQIIAQgBAwsBAgsBCggHAQcNBgsKCwsBBgkBDAEBCAEFCwEFCw0JCwEEAgkZAwcDCwEFCgcJAQcHEQQKAQMLAQILAQcPAQEIAQEOAQcNBgsKCwsBBgkBDAEBAQgBBgISEQcGCwECAQcCBw0CBwYTIgEBAQIKAQEQCQEBAgEBCQEBCCIKDBMEBwgHCwwCCQEBBgcHDxAODAcBBBkYAwwDDAkRAwsBAQgBBwwHBAoBBwMmCAERAQQBAw0DAg4TAQEIAQEHAg4DBgISCgYXEx8XAzI6AQ0EARELASsLAQsLDwkGCwgBBw4XCAkKDgkBAQYPBwEBAQUBAgEHCAUTAQICBwMGAwEDBgIBAQEKAQIBAgEBA",
"QEBAwEBAQECAQEBAQILBgEBAQoBAQMKAQIaCwIJAQECAQEJAQEIAQwGBwwHCzsKDA4GBAQXDAMKBAcIBwcCDgEGAQMBAQcBCgEIAgkKCwUIDQ8JAhcIDxUEAQwCCQEBEQEBAgYBAQ8MAgkBAQ0HAQIFEAUOAgEDAQQJCAkLEQEBAQsBAwEZBwMNEwIPBhkOAw0BEw4DCgoHAQgCAgcKFAcJDgkIHgoGDg8JCgwKDxQKHwQEEwEIAgEIAgEDBAsHAgERBgMDBxMBAgEVBw4TARQQAQgBAhUIAwUQDgkODg0ICQEGDgIcAxAYAQ4MCAwXBgIIARABAQkCBgIaCwYBCwQJDQgHCxkEJAMODwMHAQEMAgcUAwQIBxAMBgsCGAcMBg8DBwUOCQkXGwYHGAMECBkJEQ4DDQMHAQoXBwEOAQsJARAQDQMbIwYDBA0NAQYBBgYLAQEKBAcKEQ0PCi8UAQYBAgsbCgICFA0MDhAbEA0DBBMBAQoPIhQBBgILGwoCAhQNDA4QGxANAwQRARIKCBYBGBIbDxcHBxAECiAEGBoNAwQOAQEGBwQBDg0KAQIbCQkCEBsjCQsPBAcNAwcBBAYBBxELLgEHEREXAQYBAgMJCAsBAwoJBgIFBwsUBgIHDBEMGggDBwgVAQURAQgMAwcMDQwIAgYVDRQMFAwCBwwNEx8CHAIQBxEBCAwDB",
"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",
"QQLEQENBAEBBwENBA0BCQYBAwUBCAMBARcHAgcVAgkGCQwBDwMHAQgSIQMFAwIBAwoBBgEIDQQBDgEFDgEFBw8GAhMBBxgNCQgBCwEKCgYCBwoJAgkIDwEDAQEBAwcOEggJAQEOAQIKCgwBEQgODiwRBQILDgICBwEBBwQEBwUGCAUIAQIWAQgBBj4JAScPFQIIAggKCQYCAQ0IDAELAQMBEg0NAhMSBxAXCQECCAcCBwMQFQQBDQEECgUaAwEJAQkEBQwNBwQQBg0CERAEBQ4RCwIBAQQCAwMEAgEHChIBBAIDAQQGEwIBCAEDCQEDAQEPBAUCAQwIAQwBAggSBg0RAx8CEwIIDAEWEgMMBAEEBQ0BAQEBAQEKAQgCAQEBBwIKCwkaAQEBAgEBAQMBARABAgwDCgUBCAIRAgEBARMmCQIjCgIgASUbAQEaBwgXGgEBAQIQAhkICRUDGgEBHAEDAQMKBBECAQoBCAIBAQEHAgkBBgIYAQEBAQIJAQMBAQEBCAEJAQIQAhgIAQIJAQMBAQgCAQgLAQECAQoBAQICDgEFEAEVAg8BDQIBEQIQAwERAwoDAQkBAwEBEBcGBwELAQEBDgQHCAEBEAELAQMRBQYQAgEBBQECAQIBCgEBEwMDCQIBDwEMAQwBAQEDEgEBAQEKFwEBAQEIAQMEAQMBAQICAQEBDAMBAQsDA",
"gMICgEBAQEBAQICBgULDAMCAQcBAhYBBwMFFgQDCgEBAg8BCQIEAQEEDxABFRQBEAINAQEEEQYJCgEBAQERTwQODAQBDQgDDgkDDAcGBwsNCAYNDQIPDgkKAQgBCQwKAQMBAw0LAQEBBgMGAQcNCAIYAggIAQgCGgIFDQkPBQcBDQ8BAQ4OECEMChIBAQIBCAEFAQEBCAEEAQ8QBxIHAQoBAwEBAgMQARMHAREJBQQEAw0EBgkaAwoDDgMCDgEHAgsFBAYOAwIPAQ4CCwUEBg4BAg0BAgwQAQEPDQUHAgEOBQgCAQwFBQ0KBA0ECggKBA8GAgYFBgUHCQEDAwYKEQYLAQEBCAEBAQECAQYHDwEJAQQXEQkHAQsIARYEBwcCAQcJCA4OEh8CGAYIBggJFxMBEwgJAQISAggEAQ4BFwQIAQgBBwgHAQkNCBEBAwEBAQ0EEAEOAQkECxQCCwgJBAIHDwEJBwcTDQsUBRMBAQYKAQEFDgYMDyMHDiUOAQEFAQUCCAcSBwgHAQQZBxQGCAgbDQIZBQ0PCgEKEAEDBgUGAxYBCjWBFAEDBAYYBwEBAQEFAQ81AQEFDggBAwgFDQQBBgQUAhEIAwwIAQgBCwgEDwsLDwUCFwcFDAYHCwUFBQYEBgUGDgISAQEMCAUCBgcHCBMkCQsBAwoVAQwECxEBCAoRAQEBDwELAQIBC",
"AsBDAgBCQEDAgkBAgYXAhIBFAYGAQgHAQITAhoBCAEOAgYJAgELCggVAQgBAwEMAgYGEwEBBhIHDgIDCA0QFAIKCwIFEgQGCAUIBwoJEAEHAQoIERMEDQYQBAYHCggBAQIKBwkOBA0BAwcKCAcBAQgBGQsMCA8QAQEBAQcBAQEIAgEBDAQGBwITCQ8GDAcGBwgMAQEIAQwBARUBAgUCEwEKAwUEDQEIAgEHAQMCAQkIAgIEAwQEBAULAgQKAgMDAQkBAwQEAQIEBAgCAwsIAQkBEBcFFgEBCAEDAQwEDggCAREPCQ0EEgEIAQoBCg4BAQgGCgcFCwwBEwgUBwEWAgcKDAcKARYCBwoWBRAJCQIOCgIFBBwECAELAgUFAQcJBQUXAgwCBQMLBAoBAQgBAwEbARcCFwUBAhMBAQYBBgQBAgwDCQEHAQYFAQoHARsBAQ0EAQsBCwIBAgEEAQMBCAgECA4BBQEOAg4EBQYBCAcLAQgBBgEPAQYCBRcOAwUnAQ0CBwUHBgcLGhELCgsCBwYHFRcREQMMEwoIEgEKFQULAQcIBwgFFAYBBwcLCQEDDAMECQoQAQEJBwYJCQgHAQkBCwkdDQEJBQ8BCAEOBQwCBQEFAQIBAgEKEwEJEAUHDgkJDwECCxYCBxICDgoCBQsJAQECAQEHCwUDBBEFBQYSAxEGDAEOCQECDgEPA",
"QEIAQMBCAUBAQkVAgMECAYCAQ0GAgsOAQUXAQMIAQsBCAEBBAEBBggCEQMMAgwBAgEGERUBAQgBAwEBAgEBAgEIDBUNAQQECwYCAQENBgIGAwYGAQgLAQ0DCQECAQsNAQMBAgESAQcQAgEPAQcBAQ0JCQsTBAsFDwQBBQUKBQUPAgsBCgMKGwYBAgEEAQIBCgcRAgEHAQsCBQMaBAwIBQkQAQMBAgEDDwwJAQMBBg0GCwgJCRACAQkLEgIBCBIQAQoDFAQBCBACAREJEwoPDggBAwECAQMPAxQQCw0UCQEIAQoDCBcFBxkMBg4IDQEBCgEDAQECCQUBChAEAwEMAwMFBRgEDAMGBgEJDAEHCgEICwEVAQgBCQEDAQwBAQUBBQgGAQgBCQEEAQcBBgECAQkBAwEJAQIMERECBR0HEhIBAQopAQcBBwYDJQYBBwgdCAYFBQcLAQEIAQECAQwHCRARBA4NAQkEAgESAwECAQIJAwYKARQGBw4BAwYOCgECAwECAQIJBgoBAQgBCAIBBxMBAQICBgEBBhcBEwIGAwEGCgYJDA8UBxUMBAcCEA0GDAoIegECAQEBCQEHAQgBFgcLCAcJCwoKCw0KCgsKCAsJBgcJBwkJCQUJBgoICQsRCAkICQoICQkLCQkICgoIBwgICwgGCQgICQoCAQESCg0=\",\"fixed\":[\"perfo",
"rmance\",\"pause\",\"Object\",\"Set\",\"Map\",\"Intl\",\"Date\",\"Math\",\"Number\",\"Boolean\",\"Array\",\"WeakSet\",\"document\",\"localStorage\",\"JSON\",\"String\",\"isNaN\",\"console\",\"Error\",\"CustomEvent\",\"parseInt\",\"location\",\"Promise\",\"s\"],\"bindings\":[\"cs\",\"a\",\"Eo\",\"e\",\"helperValue\",\"Un\",\"S\",\"R\",\"de\",\"$\",\"te\",\"Z\",\"ft\",\"n\",\"jt\",\"q\",\"L\",\"se\",\"fe\",\"wt\",\"re\",\"ie\",\"kt\",\"B\",\"Qe\",\"oe\",\"Mt\",\"Ue\",\"qt\",\"ut\",\"P\",\"nt\",\"We\",\"zt\",\"X\",\"d\",\"Ft\",\"la\",\"ye\",\"ht\",\"ze\",\"qe\",\"Gt\",\"St\",\"O\",\"Be\",\"rt\",\"ke\",\"he\",\"Jd\",\"xc\",\"Pc\",\"Ic\",\"Sc\",\"yc\",\"y\",\"wa\",\"I\",\"H\",\"Us\",\"ce\",\"qo\",\"Vr\",\"He\",\"Ke\",\"Qt\",\"yi\",\"sl\",\"dl\",\"Zl\",\"fc\",\"gc\",\"pc\",\"ea\",\"ka\",\"rn\",\"Nn\",\"Ms\",\"Xs\",\"lo\",\"So\",\"ur\",\"Sr\",\"Vo\",\"Dr\",\"_i\",\"helperState\",\"ts\",\"hr\",\"Di\",\"bo\",\"gt\",\"Nr\",\"ra\",\"Ui",
"\",\"w\",\"Nt\",\"fi\",\"Lt\",\"ge\",\"$t\",\"At\",\"vn\",\"Ne\",\"Ce\",\"Fe\",\"Ze\",\"zo\",\"pe\",\"gi\",\"Ee\",\"st\",\"tt\",\"ne\",\"$e\",\"K\",\"ee\",\"J\",\"Re\",\"V\",\"b\",\"Y\",\"we\",\"Se\",\"Te\",\"le\",\"Fn\",\"Is\",\"Ua\",\"Os\",\"$s\",\"Ds\",\"Yi\",\"Le\",\"De\",\"be\",\"Me\",\"et\",\"Oe\",\"h\",\"D\",\"ae\",\"ue\",\"xe\",\"Je\",\"ot\",\"Ot\",\"Ve\",\"It\",\"Ct\",\"Tt\",\"Rt\",\"Jt\",\"at\",\"na\",\"Kt\",\"Fa\",\"sn\",\"vt\",\"ga\",\"ha\",\"ma\",\"gn\",\"mn\",\"ys\",\"Dn\",\"je\",\"Ia\",\"on\",\"Wn\",\"dn\",\"Pn\",\"On\",\"un\",\"qn\",\"ls\",\"hs\",\"ws\",\"Pi\",\"ii\",\"Js\",\"vs\",\"Vs\",\"Xt\",\"Qa\",\"Ta\",\"Ja\",\"en\",\"is\",\"Yn\",\"Zn\",\"Ns\",\"Ps\",\"Ls\",\"Na\",\"Xa\",\"Gn\",\"ta\",\"Da\",\"yt\",\"_\",\"z\",\"Ie\",\"bt\",\"fa\",\"ba\",\"an\",\"Va\",\"ln\",\"as\",\"Sa\",\"cn\",\"$n\",\"Kn\",\"Qn\",\"ss\",\"_s\",\"us\",\"jn\",\"Hs\",\"qs\",\"no\",\"Qo\",\"Do\",\"xo\",\"js\",\"mo\",\"kr\",\"xr\",\"ar\",\"ct\",\"$o\",\"Hr\",\"ya\",\"Xe\",\"Ti\",\"Et",
"\",\"_t\",\"Ht\",\"Zt\",\"Ra\",\"Ga\",\"li\",\"wn\",\"za\",\"In\",\"Xn\",\"fn\",\"fs\",\"Ye\",\"tn\",\"hn\",\"Rn\",\"Fr\",\"Cn\",\"Jn\",\"Vn\",\"Zs\",\"Ao\",\"Ws\",\"uo\",\"Dt\",\"va\",\"aa\",\"Ca\",\"zn\",\"xn\",\"yn\",\"Cs\",\"eo\",\"Es\",\"oo\",\"yr\",\"zs\",\"Go\",\"mr\",\"Zr\",\"ni\",\"si\",\"Yo\",\"ro\",\"Jr\",\"M\",\"Ut\",\"nr\",\"or\",\"Ar\",\"Fo\",\"fr\",\"Cr\",\"Ei\",\"Br\",\"pi\",\"qr\",\"xi\",\"Fi\",\"Ae\",\"Vt\",\"pa\",\"oa\",\"Wa\",\"bn\",\"Hn\",\"Ss\",\"Ts\",\"fo\",\"ao\",\"so\",\"Ro\",\"Ka\",\"gr\",\"Rr\",\"Po\",\"Jo\",\"E\",\"Mr\",\"Qr\",\"Lr\",\"bs\",\"Gs\",\"ve\",\"lt\",\"mt\",\"yo\",\"jo\",\"ua\",\"Oa\",\"Ha\",\"_n\",\"ms\",\"En\",\"Ln\",\"Wo\",\"Oo\",\"Bo\",\"As\",\"Yr\",\"yl\",\"po\",\"Ko\",\"Mo\",\"rr\",\"Er\",\"zr\",\"ui\",\"ir\",\"Oi\",\"ji\",\"Si\",\"ul\",\"bi\",\"Ni\",\"j\",\"dt\",\"me\",\"Ma\",\"qa\",\"$a\",\"An\",\"es\",\"ds\",\"ja\",\"Qs\",\"Uo\",\"go\",\"pr\",\"Or\",\"$r\",\"Zo\",\"ps\",\"qi\",\"No\",\"wo\",\"Ur\",\"Xo\",\"Q\",\"Pe\",\"i",
"t\",\"xt\",\"da\",\"La\",\"ca\",\"Ba\",\"os\",\"ks\",\"io\",\"to\",\"Co\",\"br\",\"tr\",\"dr\",\"Za\",\"co\",\"_o\",\"Rs\",\"Ys\",\"er\",\"ei\",\"Ri\",\"ti\",\"Tr\",\"ki\",\"Ci\",\"tl\",\"ci\",\"sr\",\"rl\",\"Ll\",\"ll\",\"bl\",\"vl\",\"kl\",\"$l\",\"Kr\",\"Pr\",\"wr\",\"Ii\",\"Sl\",\"Nl\",\"Xi\",\"Ol\",\"Ir\",\"vr\",\"Gr\",\"wi\",\"fl\",\"Tl\",\"al\",\"Jl\",\"wl\",\"Bi\",\"Pl\",\"Il\",\"pl\",\"Hl\",\"ac\",\"Fl\",\"vi\",\"ai\",\"Zi\",\"_r\",\"hi\",\"Ai\",\"Xl\",\"nl\",\"jr\",\"Hi\",\"Vi\",\"Ki\",\"Fs\",\"Wr\",\"zl\",\"dc\",\"Ul\",\"nc\",\"ic\",\"_l\",\"lc\",\"el\",\"cl\",\"Wl\",\"zi\",\"ql\",\"sc\",\"Dl\",\"Yl\",\"Cl\",\"uc\",\"oc\",\"rc\",\"Rl\",\"Bl\",\"Ql\",\"ec\",\"_e\",\"Pa\",\"Sn\",\"xs\",\"ho\",\"jl\",\"Lo\",\"lr\",\"cr\",\"ri\",\"mi\",\"hl\",\"il\",\"Vl\",\"Gl\",\"Gi\",\"oi\",\"Ji\",\"Ml\",\"Kl\",\"Pt\",\"xa\",\"Yt\",\"Wi\",\"Qi\",\"tc\",\"G\",\"pt\",\"sa\",\"x\",\"Aa\",\"Tn\",\"ns\",\"Ks\",\"vo\",\"Io\",\"Xr\",\"Li\",\"El\",\"Al\",\"m\",\"r\",\"o\",\"l\",\"u\"",
",\"f\",\"p\",\"g\",\"k\",\"F\",\"C\",\"W\",\"Ge\",\"Bt\",\"ia\",\"_a\",\"pn\",\"Ya\",\"nn\",\"kn\",\"Ea\",\"Mn\",\"Bn\",\"rs\",\"Bs\",\"Ho\",\"ko\",\"gs\",\"A\",\"Wt\",\"t\",\"c\",\"i\",\"v\",\"N\",\"T\",\"U\"]},\"practice\":{\"hash\":\"d2eca426fac5112bc87f6cad2e33ba4696935958d3502978da088bf28a22146c\",\"offsets\":\"FAUBAg4BAgIImqoxx0KC/zmHNvAgiCyCphyGFIGUEYgigspxhlODy3WJRIGySIQyGCsBBgEDBwYBDgILEAERDTAxCgEIGAgBEAUEAQ8YCAEDDgIKAQMWCQkCCAgIEwIBCQcbg3wECAUOAgYKCAsqCQcICQcICQcRBAcEHhYGAgMxDgIKBQoNCQUCBgkIAg4CEQUCBQoCBQb6EhUqFTOKERqINxiCW4FIjGkBAQECDhgRFRYGhWgBAg4ZCAgSiRQBAg4bESMLEBcbESMLcgEBAg4bEioKhHUWGgIOAgYMBy8EAQcMBQwJCAINAggBAgcHCwEHAgEDCxYDDhoEChUDCQ0DBAQBAgUHDgQIAQECAQkMBQQICwwKDgsNEA8PFwgXDQkBEAccBh0vBw0BBQEOAQYJHhEKARcHHAYeLwcNAQUBEgEDAQcHAQ8EBwoCCRMCAgcDCgs",
"KBQYLAQgBFAQHAwsLCAoZFQENGA0BDgYBAQIGAQUFATgsAQ8BKw4CCgUKDQEFAgUUBQMEBAEEAQIBAgEJCgEIARIeBgIIAhMIBwECBQEDAQcBAwQIAggGAgYBAgYCCQwBAgEPAQIPFAECAQwGAggCGIViDFcEAgEFCQQGDwELAQkBBwgHAQYBGwECBgIGBA8BCAMCAgkICQQCAgECBwIGBgIGAQYFCgECDQIKAwUJAhUBAQoOBA4PAQUBAh4BCQEECAELAgEDAgELAQsBFgQBEhQIAg0DBhABAQYNAQEJAggJAQMBCwIcCwENBQgIBwIBFwgJCwkKCA4MDg4ODQcCAQIBAQ4CAQ4EAREEAQoEARICAQ5Rym4SBYs7HQEWAj0EG4d+EM55DYIUDe56GjYfAQUBLhwBBQGMGIUIiUUBDyEBCRQFAwoBBYIoAQgUBwYMCQwGBQsBBgMBDQMECgIBBAECAQEBAQgBCgUBCAECCAIHCwEDBAIEAwEQBQIHEAEBCQQEBgEGBwMDEgEGFgEBAgELBgEIAQIHBAcjFAEBBhsEFgMZBQUFBQwBAQQBBgkKAQELAQsBCQEIAgMCAQsBAwECAQkIAQEHAQEaAQ4BBQIEAQsBBAEGAwIBAgEHAQ8BBQgCAwoBAwEBAQkBCwYBCAwNAQcbAQsGARABDAQBAQcBDQESAQ4GBAQQCwE",
"BFAEIAgMFAQwDCgEIAgMCAQwDEwYNIQEGCQ4GEQEIDQkGBAQDAwYBBgECDgkbCA8IBggFBgYFBwYKBgYHB4OdJBmQd2cMHBUgJxw0MSA6HBocKBwVGx8cFSsdHBUaAQIKGQEBCRAKCgwODgEHAgELCSZSAQIFAgsJCQoRAQgBAQkJNRMUBAESAQEFEBcZCAgNDAcNFBwBCQ8OEQwNFAYICgcJBwtLBxZFBxaBL4JkDAECBwsFEQEFDFe8MQEBCA8CGgs2IgEIAQOBPgIGAgoYBSABCAEJARUKAQIIAgoNCAEIExMREQgBJyAHFAIUDQsBolQBCBIiAwYIDgcMCwUMDQYBDwkFCxoBAQEIAQkQAQUIBxIQAQgCAQoCCgQCAQUDAQEOBA0TDR4PCAECDR4VBhgYAiwBAwICBw4aJQEBCAEIFAoBCAkSEAIHAgYCCgYBCQQBAQEIBAMFCAwBgXMIASsFDR4ODgEKCwEHAQgDAgEMAQoGEQgBAQUDCAcBKgQBCAaKSR8BBQ6GUggQAhYCFgIXAhYCFgkcCQIgAiACIQIfAh8RGRgBAwsRCRgQGTWJVAgPEAEODAIMAgwTAgcHEhkTCA8JGRYQGwgBFwUDBSIBAwkREgQFDQgBIgwPEAILFBAJCQEVAQESEgEBEBYIARIFAwUOAwULCA8GIyEMEQ0CARAbCAgQFBMaCww",
"FGQEjEhARDREBBSEBDgwCDwgBCAIRARQJCwIXAQMUAQkCEQEQAQcGDwwIAQcBDwYTBhYEEgQTDgkDCQ4DCQsIDwIBCAwDDQgTGwkTDAIUGwYNBQkIARMFAwUUDQInDwIPAgoFDQEIAQ4TAgcMEQkBCwYGBgEQDQkCCRMQAhMTCBECAQ4UBQkDCQEJAQ4RDAMFCQwIARYNFgcHFRAFBRcMAwoMFwEKARkNAQgBEhABCRAMDBUCIwEIDQoCBgESEwMcDAEFAQwBAQ8BARcBCAEPIBAKEw8HAQUOAQoNBQIGEgECARYMAggIBwEFDAEBDwEBCA0GEwECAQIBAgEMAQECDAECDAoDEwEIFQkHAgsWAgcgAS14ASEOJA8UJxcNAgj1A4LBQtkuEYgXEaEyEYKSLYExgWCBQIECwhcaAQgBDgEKDBIFEwEGAQgJAwEHDgkTAgELAgoUBBoEChoEAgsBDAINERgCDQINDxsZFAUDAQEbFysEFwEvAQERAQoCBAEBAgEZAQgTCQktIBMQGQoRFgYVBBoPIxMJAhsDCgYIDwgVbhMCBg4NCwQHCwUIGQIMCwIBJiAEH0oEBwltED6HTBATFwQBARMOEwwEAQEeBAYWEQEYCwELAQkTAQ4EByEcBAUBCgEMExQNAREBJQsBCwIRFAQCCAsBAgEDBygQAxEKAwQLFQIGCgkhAQE",
"iAgEBBAEHARAEAQ4FBw0FBQcEBA8JBQMBDwEKBAMYAQcIDgQBCA0EAQ0EEwQBAQcBBxYMEgkIDQQIAg0BAwQFAQUBCQEFAQEBBQYKAQ4RBQUNAQsCAQUBBgUHAgIBBQILAQMBAgUIAQMBBQEKAwQGCgEEBAEDBAUBBAYMBAgCDwEDAQUBDQEBBQELAgEFAgECAwgFAQgBAgQCDQQIDgcMBwEFCAMIAw0EAQoEARAEAQ0EAQwBAxkEAQcPAwEIAwUDAQgCAQgBCg0HCAEDBAUFAgUDAQUBBgMNBAEQAQ4MBQIHEwEIAgcMAgEGAQUCCwEDAQYIAQMBBQEGBA4BBAQBCgEIAgEMAQMEBgEJAQkBBQEHAQILAQIUFAEEAQcNBgEDCgQBAQkOBBcDAQcBFAEBDgoBBAQBCAMKAQQBCQIEARANAQEQAQQBCgEQAQ0BDAgBGggJBQIQBAEFBgcEBBABEwgIJgEGAgYCCwoEDAkGAgUCAQYHDAcIAQYBBQcBCAcBAwQRJSgEDxcSDi0DBhtBDBYKARoKDw0KEQwCBAcNBAgEBAgEBQoFCAoEGQUCBwUEEAQQBAcRDh0bBRoeFFpRgSwBAxADAQgGSCQLBQovAQ8DAgMNBDMkUwEKAwMKDAEdCgEKBAMBAQQIBQEECQ0GBA8CAQoPDAQUBwQRARMKCQULBgMLDwwNDhgCCQs",
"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",
"BAwECBgIICQEWAg4cAhsCEysCExQCBxIRAg8rAQEWBwsICgluDQMGCQMOAYEDAQEPAhIJAh0HGAEBCAEBBhABAQcBAwUPExQCBxIRAg4CBxQFAwUSCAUBAQELAQUHBgsVAQEBCAEBAgEKBgMDAQEDBgEIAQEBFAEJAgkCAQQEBgwPCQIDAQIDAQEEAQEFDwYHDwENBAYGJBILAwsBCQ8GBBABCAEBBgMPAwEFCAECBwEFBAEFBQwBCQEBCgMBBw84AQMBAgYCCA0BFgIHGQIbAgwoAhMUAgcSEQIINAEIAQoCAQIBCQIBFAEJAgkCAQsEAQcMDwkCAwUEAw8GBAgMAgEDAQECAQEEAgEECgEFCRECAQUHAgEFDQkBKwkGDA0CAQMBAQQHAQEDDAEKCgMFCwwBFgYEBIlBAgEBBAUJAgMCAwUCAwcCAQQJBgoKDhgGAQwNBAEGAQcCAQEBBAUeBgIOAwEBAQMBAQMBCisBAgYXBwECBgUBCQEWAQkBAQkEAwEMCwIBBgEgCAgBAwENEQEEAQMHAgEBAQ8FAgEBAQEdCQEBAgEBCQUICAEOAQgBFAEBAQEBDAMBAQoBAQEBAQUIFgEBAQEIAQEBAQEGEwEBAgEBAgEBAgEBAgEIAQgYAQcBAgkBAhQBAQUFCAQCCAQKAQoVBAsBAQgBCAQIAQEHBwgFBBUBCQEIARA",
"EAwECAQYBHwgIAQMBDQwBBAcHgwAMAR0OIAcGCgwBCAEHAwEIAwYTEQEBAQEFBAUpAQIRAwEKCgMBAwEGAgYFBAgFBwYJDAIFBgEKAQ8TAQgYFwEJAgEZAwEBAgINAQYHAQEGAQgYAQsBBgkBAhUFAQUFCAQGAQ0EDgEBDAEMBAgBBgoLCAIBBAkBCggCBgUCCAYCEAECCQEIBBQDARABAgEBBwcIOioFBQQEAgEBBAEBBAEBAgsHBAgJBQYgBwoHAQMBKwcPExQCBxIRAgwQAQEFAQULAgEBBBUDAgYTGAETAggBGgIIASAPCxMFAhsFAhoKAQEGCgEEAhMSARYCDQIBBwUPARYBEgUUCQYDCQQOBAELDQEKCQECFQIHAgEEAgEHAgUOCgECARMRDwwBAQUmAQYDGxgBBw4OBwIBBAYTARYCAQcECgYDLQcoDQEFBAgBCAEHAQoCAQMMAQMKCQIMAggDAQkBCRQCBwEBCgELAgwDHQcEGwIHBAEYBwoBBgIHAgMBAQkKAQYMDw0EDQEBDwoBAQEJATILDgIGAgkCDgEQDA0BAgcCBwIDDAEECwMNAgYCAQIIAgEFCgwBFgIYBF8KCA0JDgkKBgYHCA0HBwYHBggJBwUICAcIBwcGDAsHCwoMBgsGCwsHDAcJDAwIBwgYAQgBBwEMBggCAV8FCwwBEgINAggNBwI",
"OAgcMAQEKAQMVBBUIBQoIAgkBAgMKAQUDBQYDCoE5BgoFBwsFEQEFDBgTAQQUAg8MAwEPEgMUERUECBATAQMJARcDCQcDCwEDCQ0GGAoHCQEWFgkTFw8MCgECAQIBAgECAQIjIyELCwkDDQkhFx0gAQITGBMUDQgJBRAMFQEECgIQEQMNAgcKGA4DAQIDCQEQAQwMAQkPAQoHFgEIAREBBAgOCRMJCwEHBwwEHw4NEwkLBREBCBMFBAkDCAkFCAESAg0CEA0GDgEMARYBEgIPAhkCEgQKBwIFBgIJBQEGBgIIBwIJBwwLBwwBBhwEAQIBAQwBBAEBDAkJAQoKCgEMFCMBEQ4BEwEEAwMBAgMCAQIBAwsTAQYcARQCEBwBAgIBAwEBAgEBAwEBAQwJCQEKCgEVIwERDgETAQMBAgMBAQIBCBAJCwECAwILBAoIDQ8TAQYcARQCEBYBAgIBAwEDCBwBAgECAwIBAwEBAQwJCQEKCgELDgYMIwERDgETAQMBAgMBAQIEFg4BExABEgECAwEPAQgQCQsBAgMCCwQKCA0PEwEDEBEMAQYWEAEUAhgBBBABAgEBAQEBAQEBAQECAgIBAQEBCgIJAQUJCAkICQEKCgEYIwERDgETAQMCBAECAwIBAgQWDgETERQCBQESAQIDAg8BCBMJDQEHCQsBAgwEBwYHCQkSBgEIAwo",
"IDRgBCAENAQoCAQgSAgQSEQkKCwoJEgQMCAQNCBILCg0JAQ0BBAkKAg4CBwoTChAKAgEEDwMECgIgAgEEBwIJAggCAQoBAQMHAwEHDgsBAQEECAECAQQEBwgBAgIhAQIMDAMBCwoBAQEBCwECAQQEBwgBAgIZAgoBDAIMDAQGAQwHAgEKARQJAQEFDAEJAQMBCwYBCAMBAgUCAQEBAQEJAQ0EBQINCwEMAgEBCgEBAQEJAQQBDQEBAQsNDgQMAgwNEA4BAQEBAQQMCgYZBRAEEwEJEAEBAQIFEA0NBA8DBgoBEgQBIAQDCQoDBQsBCgUIBgMKBQkBBgkBBAsCDgILCgkPAQkBAwEGDQUCBw0FAhEECwcBEgkPAgEBAQECBAoCAQEIAwQMDgoFBQMCAQEMAQsBBgEGBwQFBw8BBw4KAQgJBQIGDgQIAQEFAwUFAwoEBQIGCgQLCAgGCwoODxQBCQEOAQIOBgECCA0BBgMKAwYLAQIDAQMMBB0BCAEBCQoHAQUHBgMBCAEJAQMBDQMFBwYDBAoBAQYKBwEFCQEBAQQFDgEDAQMBDwUFAwMLBgIGAQcBAgskBAoBAgEKARIDCBIKHBAEDRsBAQEBCAEBAQIBAQEIAQoSAhQRIQIJDAEDCQMEAQQBEQEEBQIGAQoVAQEBAg8YBwgBBQMMDwIBBAQKIgwMAxkLAiANCwE",
"BAQgBCQEDAQoBAwsEBAIDDgoQBAUUDQ8CARENCwEBBQECAQoQAgwBCAMBAggKBBADBQ0HBQsUDQEFAQkBCBEMEAoSAgENBAoXBAEEBwEHAQkFDAECCgEBAQYLCgEFBwMDFwEJDQcBFAIBEgoVEQQBCwoRAQECAQkBAwEGDQUCBw0FAhEECwcJBxUHCAgCBQYTAQwCBQMCCAEFAg8JAwMHDQEEEAEIAQIBBwIBAgMKBAUKBwUECgUFAwECAwsGCQUBCwcBAgoJEwkTFRVtBgkMAQgMCgMIFA8GAwYKCwYKDAEIAgECAQEEAQMLARILARQBGBIBAQgBHRIHAQgSEhMBBQYIAQIFAQ4DCwIKBAUBDQQIFBYLAQMDCw4BCQEBDQEOBQsBBgIBBAQLAQEOAQEPAQYMBAgPBAIBAQoGAgoVDAYQBREBCgMKDAEHBwYBAgEEAQIBAwYQBAYEBgcBCAsYBgEIAgEDAwINBgECEhcCCAEBAgEELgIBDAEfCAIBCAkPAQQOARIBDAEIAQMBAgUTAg4BEwIBAgkbAyoLBAIECAoBCAEBAgEMCAECAQIBAgEGGQIBAQIVGwQBAQoEBwMPBwUHDxMBAwEEBA4ECAEJCA8KAQMBBAEBChIBEwkBAQQHAQEPAQYBAQsJBgwBExIBAQgBEQETAgEPAQYBARYEBgcLAQEBAQ0BCQkBDQQ",
"FCAULAQwEBQ4FEgMJBRAMERICAgkTChMCBwECAhQCBgICASoCAQMFAwUDAwEDAwQSAgEHCwEBBwQFBw4BBwcKAgEBBwEFAQUIAgEIAwEGAQgBAQEUBQIHCQEUBQIHCQEJAQgCBgIBBgMBAxkBCwsBCQ0NBQIMDQUCDgEGAQQBChEBAgICEAMHDwMOAwEBAgEECgUFCREDAQoFAgQECQESEwETBRgBFRACBgwBEwULCQ0gARMCAQUMCwcBAxoBAgEDBgEEAQwCAQQCAQEEBgUCAQIBBAECAQECCAQCEwILAgUNBBgBEwELBgENBgELAQUNARMDAQIHAQIBAgMKAwUMBAEBChALAQQEAgQGCQEKBAIEBgELAgQNAgECAwEEEgwQAgIEBgQBBAYCBwMLBAIYAQYBCgEJAQcJCwUJBQ0BBgcMEwQKAQEBFAUEAQoBBQkCBwYFBAsHBAMOBQYOBQYGBxYJGxEBCQEJDQIMCQcBDQUTCAESDRwJAgUCCQUPCwEIBAEKCAEIAhgKAQgTBwkKDxEQEAwEBQsBARQEAQEMAQELDgoSDgUJDgUHBhMQBAYPAwsTCAIBCgEBAQkGCAIBBAMCAgEKAQEFCAEBAQEJAgkPBAoNAQECAQ0DBwsCBQcPBAEJAQECAQgBAQcBDAgBAQECAQwBAQELBAYECwEBAgICCwcNAwcLAgEGCAE",
"BAQEBAQIJBQcQAgEEAgcBBwEJBAYCCAMLAQEBAQMBAQgCCQEIAwcBAQIDAQEBCQEJAQMBCQ4ECAEBBwEJDAkKCAgOBAMOBQYOBQkDEhIJAQEEBQIBAQECAQgZARADBAgBAQQBBgkJChMDBAQEAwQBAQ4FBg4FDg8JAg0HBBcGCAMNAgEQAQMFEAQIAQYBBgEDCAEBBAULFAQCAQcGAgYGCggJChABCwYVBwEJAQkBCg8CBgcJCAMRBwcQCQwBAwcSAgEGBAwBAQgBEgINEAEFBgIIAgcJAQsFBgUKIQkCBwEEFwEGBwECFRQCDAIICQECCQYBCAUaAQgCAQMBBg0IDwIHDAEJBQ4RAQYHDwcGEQEBAgIMDwIXEAUCCgYDDQcCBwcFBAQVGwQHCAEJBwsGBgkLEwkYAQYHERYICgEBBhsNBwEUAQoGBgEBBAEdCwUTCwkNBAsBAQkKDgQWBgcLAQgBEgEFAQEGAgMBCQEDAQ4KAQQFDgEJAwEKAQkBCgkMDQIBAgoNAg8aAQgBCgUJAQM8AQ4CFwYCEA0TAQgBDAEKAgESDgIQEAwCDgEHAQgcEgEDAQQQFAEFAQEBAQQBCQMEAQQBAQIBDQIdDgMMAwwBHwoBCQEDAQQOAQQCAg0OCgEDDAEXAQEBAQQMAwEBEQYIBhUCFQcWAwIBAQMBAw4HEwQTBAMXBQoBAQE",
"BCAEPBBoQBQ8PFhQECAEDCQEDAQcBEQEEBAIBBQENBQ0VGQQNEQEBAgENAh0OAwwDDAEfDgEDCQEDAQQNAQQOAgEFAQ0BARUQFAEFAQEBAQgBAwkDBAEEAREBBAQCAQUBDQEOAQsBDAMLGAMOEAEKDwIICw4BCQIRAQkCDwEBCQMGAgUUBQoKGgEKCAEIAhEMCQMBCQkCGAcHAhEBAwULAQkCCgEFAgwBAwECCgsKBQEEAQ0WHQUHCAUGEwoHBxWCWAEGFRAQAR4FAw5WAQEBCAEOAQcHCAcDGQgLCgoWAQoGAQwJAgICCg0CDxABEQETDgQBAgUUCQURBRABBgEJCh0NBAkBAgEBBRsDAQoBARABEgIBDCYNHQgBCgUFAwcNAQgBAwEKBQMGDgMZBAgBCg0CEQcJCgoCAQsBEREKDAIfDAEBAQICBR0MCAIBCgEKDQIWEwoJDhIBAQEIAREBBwIBAQkMAQoBAQEMIgQJDw0BAQEHBwkKAQUHCgMBAQsTAgEBAQoOBwsCCgkHDAcMAgYHCBIMCgcMCBASBwcMAhMCCAgHBiQHCwEHCRABAQsBAwEKAgEIAQcDAg0TAxAEAgwbDgQJAgoFDQoHCggNCg0EAQ4CERMECwcQDBIIBwoiFgcJDRAOEBEOCQQIGBEICQEBAQsXAQULAQkCCQMEAgsJCggKCAgGBwgHDwY",
"QCREMAwEGAwoTEQMBCgMIDAkPFg8MDQQUEBIBBAgHAwEBAQEDCAIDFQgDDw8JBwkIAw8qEAEOAwcJCwcHAwQIAw8YCwwKDgUIBQ0BCgcLBgEBAhACEAQQBgIIAw8XCgEBAQIBAQgCEwEOCQMLBAsTAQwDCggBCgkJAwgOCQoWAQMBBAYCCwoCEAoGAgcIDgECAQEBAQIDBgIFCiYOEAcOCRIKChYMCQEYFwERBAkFCQogDgUCHgcBBQEKCQEQEQ4HCAoXCQsREQcIChQLEA8HCAoYCxETBwcLCAsJDwkHDAgKIwYKIwkQEgcKDgIHBwkECgoSCg0BCAwLCwwOEBAUEA0HGwoYHRcSChMBBw0BBQ4OKxIHCAwSCQEBAQMKEAELAQ0NAgEBCAIRFQYKAQMTEAoHIwMJAQMIAwsNFQEIAQMBDAkCAg4KEQgPAQYCCgkJBA8MCggKAQgBCgQBCwIVAwwBAgwVCQEDAQgiBgsICQUWCQEXCgYQAhEMKRIVFBoJAQoBAwcREgwGGgEIAQMBBwwCEwMPCg4HAwwMCAoSDhIDDBYBCAEGDg0CDiABDwYKCQEPDQ4QCwwNCwYHDQUIAwwUAQgBAwEIAQgGAgYEFA4OBw0QARMBBAoKCQEPDQ4QCwwNCwYHBwMDDBQJAQcUAQwBDAwCDwECDA4CAQUYChAJARELCzoBBAkKAQM",
"BCwEBCgsDDgMCDw0OGAQDCQgLCQEPDQ4QDg8LDA0CCgcHBggCAxQBCwEHGQEMAQECEgEGEQECDAgKAQsBAwEDARUBCAELGQcOCwcMDQoKCQcGBxcJCAwEBAQDCBgGEhoBFQkBGAEgBxALERQQDxYJAREPCQ0JFgEUHhEKDRAKIi8MARMUCggJDRAOEBEMFhA5BwkNEAsNDBwKEB4UAQ0BDgICIhAaEBAPCwcMBxMBDQQVGAEdDgUSBwELDAcICAkRDRobBTYBCAERAQMBDgEGFgUCBRYBAQEBAQgDEQYBAQEBAQEBAhUBCwIBAgIGBSAFBAUJEwIKAggXBwkIBggBCAIDBwEECQoCBA8GBAQECQcCBwcJCgUMAQkCAQUDCAkHGiEBDgEPBQEZAQUDAgIVDgUCAQIcBQoIFgMEAQ4DBQUQARYBAgE1DAMGCAwWBAUOEgUJARITKgEJIBIQBhQNDwoUCRIEBgsBAQgBEQICDwUBDgkLBxIBAQEGCxMQAQEBAhQGDgoCCBcHCQgGEwEBAQgBAQEGAQUDEQkIEAcIDh4JDA4FKAEIDAMHCw0GBwcIBQESAQEIAg8HAQwIDh4JDBMBCAwDBwsNBgcIGAEBCAEDAQ0BBgIBAgcCAQYOAgENCQYLAwoCBQYKEgEIAwQHCwULBAYHAgsECgEEDQECCxUDBAkBDw0OEAwMDQY",
"FBQELAgoIEAcECQgSAwINAREQCBAMBgUFCAwECgoHCQIFFQMMEQECDAkCChMJAQgGAggBDg0IDgQBCQEKCAEGAhABAQYCFBAHCQ0QCgICCgYrBgoUGwwHEwYMBQEdCCwBAQEIAREFAgQTAgoCCBcHCQgGCAEPFQUECQcCBwoIFB4JDwEBCAEDARENBAsBBAESCQEPDQ4QDg8MCwwNBgYKAwwRCRQJAQMKAQ4MEgEGAxEaAQoBFAgKBQgNCwoKBwoEEgkBBxMBCwECDA4BCQEMCQEMGgEnAQEBCQ0EAQIMBAwBChcOCQUCAQoBEBACBgEHARgHDQcOAQEBAQgBCwUMDwEKDAQCBRMBAQUBDAEBAQgBCgUIAQEBAQgBCgkEBQ4JBg8JBwUHBQsBEAIBAQMKCgEBAQsBAQgBCgwJCg4KBwcHDwUBARIJASsLCgsbJgMPCQEMDAIJCAkBCQEBCwsCAgwBEgMHAwMKAQEQBAIJAQULAQkCAQMDBQYBBQEIAQUBCAEFCQEJCwcFGgUBGAUBDAELAgEOBhEGBgUFBAgBAQEBAQYKCQEGDwcFBQQBAwEBAQEBAgIBAQgBAQECAQMBAQEGCAEDEQERAQcNBgsKCwsBBgkBCRYBAQEGAQMCBgIGAwUEDAECAQECBy8RDAQCBQIICgcMAgUCCQQFDAEGBQwQBwEPCw0CBgUJAQM",
"WAQEFBwIFBQ0EAQIDBgMNCAEBAQEFCggIAQMIDgEDAQYGCwIRAQEFDQceCBQEBhkDAwEMAQEGCBMBBgcCCAEOBAIGBg0BAQgCAQEBAQEDAQECDg8GBwEFAQIBAQsBAQgBCQIBCQIBBQsDBQYBDQUCBQoBAQEBAQoBAQUBCAUBCAEBBQEIBQEIAQoKCQMCAQEBASMBAQECAQ4KAQIODRAODBQBAQEBCAEGAgYFBAUBAQcCAQULAQMBAgEBAQYQBAsGBAUGBwYFFQEBBgUUAQEGBgUBBQECCgEXAQQDAQYTAQcRCQoLCgsJDQEJAQkJBAUFBQUPAQEIAQwBBQsBBQsBEQECAQkBBgcNBQIBAQ4FCAMIAwoDCQMSAQMJAgEBBQkBAwEBAQQIBQkBAwEBAwcLCAECCQEDAQkJIggCAQwYGQECAQ4BAQEBAwMNAQMQBxQIDwEFBgMHAgcMAgYBBQYDBwIHDAIGDQsDAQsKAQUHBAEFBwkJEAEJAgEJAgEBAQIBAQECARABEgMIAQEBAgkDCQIDFAEBAQIJAwYBAwoJCggBEwEJARIJBxMRAQEBBgcGAgYDBQQMAQULAQULAQkCAQkGDQEEBQMJBgEJAhkRAQcCAQoCAQELAQMDBRcTAQ4EDAIBBREBBQsKAQEJAQcKDwMLAQYKAQ0HDgIBCgQKBRUFBwIBCAIBCgEFAhw",
"BBQIKCgcKAwkBAR0BAQENAQ0BCwESCQEIAQcOBRMBBgkBAQIBAQEKAQkBBwEBDQEBBgIBCQEBAQUCAQYHAQEBAQgEAgEBAQkBAQERAQEBAQ4FEAcmBQ0TAQECBw0HAgEBARcBAQUBBw0BAQEDAQEBDwEBBgIFBQYGCBMBCxUVAgwBHgsDAQEDAgEJAQIBAhsCAgEBBAgODwECAQEGCgYCAQoBFAkJCgESAgEBCAEPAgoHBAwBEAEBAgMHAQ0UAwUBAggWAQIHDAkSGwEBCAELAQ0BBgUBCAkFAQ8GAgoBHgEBDAQECQkLAQcECRAFFwUUAQMBBgkHCQEHBRQFAQECAQEBAgEBAQIBCQYBARYfAgsDAQoBDQIGAgoBBwEJAhIECRICAQ4BAQYCDgEXAgEBARMBAQEGCQEBAgEEAQEDARoBOAMBAw0NAQMBBAEhAQEIDAEBCxgBAQEFDQEJAQUCDAEDAQoBAQMBAg0QCQEDAQoCAxIJAQMBDQQBDggCDgQMAQgCEQQKAQcCCQMBAQ8BBQEDAQMBAQEECQYIDwUCDwEBAR0DCwkBAwMCHQcMCxgIBwoHBQESAg8HCAMYAQgBCAIJEAMTFgsBAQEBCwEJAQEODQgEBwICCwMIBQkNBhADDxACCAUTAgcJHQEBCAELBQMEEwENAQcGAgcFCQEGAgYFCQgIAgIGBQoMDwE",
"LAgcGBgsOAQIJDhYFCQIBAQQBAQIBAQgBBgIGBQQFAQEBAQIBDAwBBgUMAQcBAQEBAQELGA4BBwEBAQEHAwEBAQEHAw4BBQUGAhAIBgoHAgEDAQEEFwEBBQsZCQEDAQEBBQwDAw0ECAEBAQIEBAoDBgoBGAEDBAQEEAEBAQgVDwcBAgEBAwoTBgEHAwMBCwEDAwQDCAINAQgBAwgKIg8LBAkhAQIJAQMBAQMEBQQCBQkDDwEEAQEPBAsDBgURAQECAQMBAQEFAwsBBAQBGAoECwUYAQEFDBcBCAIKChABBQIJDwUCBQoEAwgBAgEBAwMMAQEBAQwECgYDEAEBAgEDAQEBBQMDCgERARAGBggCBggHBhAEBxAHBwUfCQoHBxkBAhACBwECDAIICgICBwUXBwECCgIOAgcKAgIQAQEBAQkMCwIGDgUbAwMRDgUDHAEBAQgMAwEBCgEBBQIKEQEGAwoKAwMBAgEMBQsJCgEMDgcBAhQTAQgEAQEKAQMJAQUBAQcBAQMBDwEGAgcHAwIECAIDDgQBCAkMAgYPAQYIBgkKIggCBwcXDgEBDAQBBgEKBgIGAiMODgIHFBIKBw4DDwgQCAoBCAEODhoLEhACCA0UEQIKDAcXBAECCAEEBwsBAQYBBA4ECAEFCwEBBgIGBQQFAQIMCAEFAQMMAQYOCgcBAwEBAQkKAQgBAgk",
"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",
"cAwooDggOAREDIwcJBx0HGgcZDwsMCQELDBYSBx8YDR8SFy4TARABCRoBAQEBAQkBAQUGAgcPBBIECA8SBAkLDwYPBhMCAQERAQkBAwEHDAkBAwwHBwoBFBUBDAkOAQwHAQoDBgwBAQEBAQEJEBQICQ4NFw8UCA0XFAwKAQgBExABDwEBCAYOAgcGAQEBAgEGAgcIAQgQCA8JAQEBAQIBCwcKAwgHEggMCgEBAQIBAQEBAQECAQIDDAIHBQkBAQEDAwcIDAMHCQEBBAIIDAMHCQEBAQMHBREBAQEFBxEIAQEBAQEJFQ4MEwgODwMZFwkFBwECBwQlBwYHGwEIARkQAQUCEQMFAQwBCgMKDAQGAQIBBAECARgHCRkKBAoTAQgBEgoIBRAEAREBCwYEBhgKBAYGFQIBBA0BAgcCAgQPBg4FAQISHggMFgEBAQgBBwsKCAYDAgcSCgcCBxcHAgQGBAcCAQoHBQgQCAcQAQEBCAQUChUTFgIWAQgBDAoWDwsBBwQVBgwIGQECCggWFhASLw8HCiUXBBwwCAomGAYLAyIvEBQKCikDGwEJAhoFCgUTCAonBAEBCAcECQEBAQcVEwEBEQ8ODQcQEQghAQEBBR0BAQkDCQwPDBsKNBIiAgMHEBcHAwEBBw4UChcJBhQEAQEIBwYBAQEDAQEXHAYLAgYCBw0PBQoPCgEFHgE",
"BCQwCEwISJQELAxQEBxAXHAwCGAEBBgwBBRUEDAkBCQIKAQYBBwcLBggUBwcECQwKAQEBAQgVFQoMBgEBAQEBAgICAQEFAwMVAQYCBgUEBQETAQcGDAoLEj4BBgUTBwgIAQEBCQoLAQkBAQEJCQgOBAQHCAcKAQEBBQEEAgEBAgIBAQEDCgkBAQgBBwUBAQkBAQECAQECCQcFFBYBAhABDAsCBwgBAQEKCgELCwEJAQEBCQkUBAQHCAcGAQUBAQIMAQEBBQEBBgMbAQEBAQwBAQECARELEQEBAQEMAQECBAoBCgEBAQEHCgEBAQIJAQEIAQcFAQEJAQEBAgEBAgkHBRQWAQIQAQwLAgcIAQEBCgoBCwsBCQEBAQkJCScKDBgMAw0EBwgHEAQBDAIJAQENCgEBAQoCBwUCAQcHBRsBBw0GCwoLCwEGCQEJAQEBAQcBAQUOAQkLAQQCCRkDBwMLAQUDBwEHBxEEAgEFCwEIAwoHCQIIAQgBAwsBAgsBCggHAQcNBgsKCwsBBgkBDAEBCAEFCwEFCw0JCwEEAgkZAwcDCwEFCgcJAQcHEQQKAQMLAQILAQcPAQEIAQEOAQcNBgsKCwsBBgkBDAEBAQgBBgISEQcGCwECAQcCBw0CBwYTIgEBAQIKAQEQCQEBAgEBCQEBCCIKDBMEBwgHCwwCCQEBBgcHDxAODAcBBBk",
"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",
"SAQEBCgEHDAEIEwEBCgQFAQECAQECFA4MAw0DAQcBChAHBAcJEQYHBgELAQYGCwEFASUbBxEBAR0bBxEMCw8SEw0TAQICCwMSAQoRAQwWAQIQBAEOAQgYAQQBAQIBAwEBDwYFAQEEEAECEhcBDQUBDgsBCgcBBQECDAUSAQIZAQ0KAQwBAQEBBwsOBwsBAwUDBQYHAQkBAwEGAQMBAwEGCwEBAQELAQIBBQIBAQEBAwEPCggBAwQBDgECAQoBAQEBAgMQCQEEAgsNBQwNCgoJBQsMBQMKEgMFBQECBwMMBREDDQEMCgMNAwwuAQcPDAQKAQMBBw0JCBMZCgwNDg4WFAwKCwcJDxEGCAwGEAoFBg0FAwECBwgGFQIJBQULDQIGBQoFEwEJAQMDBQwJAQcTAQcHAQ0BAQEDCwIGDxUBCAEGAggBAwEBAQsBAQ8LBA0EDwgBAhMDCAIQCAYFCwkBCgINCgsMFwgICgoCBwwGGwcHCgoMBwkLDQgLCQgGCQgMCAgJCwYGCwgJBggJBQgJCAUICAYGBQcJCAoUEg8FGwUGBRIhBQ8BAgMDAQIBAg8SAQEGAQkHAQECAgEKChIBCgEHAQIDAgUHAQQHAQcWCwILASAPAQYBGgEnCgwxBw4HGAMFBh4ODFcFHi4JAQYICAUVAQEJAwomBhUDGQYFAwwMBgkFCAMPCQEKCAI",
"EDhIYBRIFGAMDCggeBxQJCgkBCwEqBgsMCAcCGQIBDgEpDQcIBw0FCBQCEAoMAQoCDAUOBwQEDAEBAQgBAQICAQcIDwoBAwEEAQcBAQQBIAcBGwECAQkCAwMMGgQBBgUMBwYMBxMMDAwMFwEJEAIBAwkBAwIMBAkCAQEBJgYBDAkIAQQCCw0FDA0KChIKAwMMLgEBCAEBCAEBAgcIAQgHAQgQAQkKAQMCCgEMCAwDAQMKAQIBAQUBAwESBAEBAwcBAgELBhcGCgEBCAwDAgENAQQBAQIBAwEGCAcBAgEQAQMCFAEBAQMBBAgFAg8IEwEDAQECAQMBCAEBDAMBAQgIAQQJAQUJAQsCAREBCAEjBAQFEA0FFBAIDwQBCREJAQcLAQEMAw8BBgEMAQcEFAEFAgEBCgENCwsBCAkDDAEDCgQGAhMBCQkCCAEJAgUBBgICAQsCAQMBAQYBCAEEBwgKDAEDAQsDBQoBCAIPEgEBBAsKAQQMAQUDAQEFAQEHAQYDAQEGAQELAhQQAQIBAQEFBwcBAQcBBgEQDA8CAQEBAgwHBgEDAQUBCwEPAQYPAQEDCQEHAgELAgERAgEOCwsBBRYNAgECDAMQCQEOCAgMAQcBAQIBAQYFFwUBDRAPBAIGBAMJAgELBwgBAwEBCAEIARABBwILAQkMAQMCCgEJDAEDAhcMDAUBCAUEBwE",
"BBgEBEQcFAg8FAg0IBRIBAg0LBhUBAwEDAQEBAgEDDhIBEwgCCwEEBgoGDggLAQEGCAECEgMBCgYGAgsKDAwVEgkICgwFAgkLDggGCAUQDAIBBAcHCAoGBwUDBwgbBgMBQgYdCgcJCQgGBwcKBwwHCQsNCAsJCAgGCAgJBQYLBgsBCgEBAgkDDwEGDg4KDgUFGwUGBRIFDRgzOwECBgIKBQJXBQYWEUErCgIXBwgDBQwQBRMHFgcCBAccDwQHAgQFBiELA2kCARMUDwYDBhMJCggBCwEcAgELAQQKAQERCgEQAg0WCysBCAEBAgwZAQgBDQENDQEFAQQBAQEBCAoBAQ4BCQEGAQkDBQECAwEBCQcHAwUMAQEPFQEBAQcBBwYCIAkCCw0HDQIZARIGBgkZBxMKSwUXFgoCDwEFBwoXCBsTCQEGFQEGDQYIAQ8JCAUVGCcBAgEICRUGCxQJAQMFCQMNGQkCBA4SHBUFARwDDAEOCQILBwcMDQIIASEJBgEoCAcNBQUPBQ8BAgwFFwoLAQkGBAEDDQECCAsBCAEBBhABBxQYEAYKDwECAQgCBQUDAQIQBgEJAQ0KDhgBAgECDgQBCQECBAEDAQUBCwEJAwECAQIBKwECDgUFCgIBAwEDAQMMBAsGDQkBAwEfEQ0KCQcBAwEbBgQKBQQMEgEBCAENAgEJAgEFIhwMAQk",
"XCAkECQoHCQoHCAYKBgoMBggGCAgGCAYHCAcHCwYFBgYDARQCBwoBBBIQAgYDCQcJCQoXBQYFCQEECQIBBAoCLgIBAwoCBQUFBRAEDQ8CBTIIAQoBAQUTKQkMAQ4IDgwIAQoBCgIFCQUKDwIRKggODAsBCgEOFSARAQoBCgIFCQUJBgYNDAUKDAIQCAIGAQILAgkHDgEqAwMpCAgODAkBAwMHGw4BEAEBDAEBGAEUAxMDHQgaIwEfAQoBAggIAgEOAQwMDhANAQoBDgsWDwEKAQoCBQkFCg0PAhEyFgYIDwoKAQoBCQgXBhQLEQ4BCioIFwYNBQ4OAQoBCQgXBg0RDwEKAQkIFwYLDQsPAQolBzMQAQgVAQoBCgcBBwEKBQoBAgcSBQIZBggODAsDBwdpAgESFA8MAwYbBgoMAQICAgESAQEJCgkKCAESKQEJAQoBCQMBAQYLAwIJCwwBCQEQARIBDxcSCwEEBxIHBwQFEAEFDS8NAQEHAQEOBSMDBSQDJwMKEBcdSEqGFwEaBD0ePQEGVwIHBgETAQQZAQkBAQEbAgEBBp4lBAEJAQEJRwEIBwEDCxIrAQJSAQITNQMCAQcZAQEJAQUFCAEBAQgOAgEBBQESBgZRARUBBRwFGDkFFAEIBAEEAgEDBwMDBg8GDAITAgYDBAYEBxQIi0GBZIMXgh2BY6A2kloBAQE",
"CDhE2B4EdI0qGK4EjbQEBAQlBB4EJEoJihEldlUCBKgwBCwERCQgJCxwBAgEMARABBg4KAQ4DAQMBBQEYEAELCQ4ECgsKGgsXAQIHAQMEAgEBAQQEFxAFAQIICAIBAgEGCwYNKQwWGQ0BBgEZDgEGAQ0CBwYBEhkBBgEeAQEJCA0JARGLGZIWAQIGAgYDBgIGAwYCBgQDBAoUAgEHARUBEg0MDgcHCR4BAgQaAxEJCAoCAQoBARAKCg0EAQIDBAEcGgEJAQ0JAwMFCAEJAQEJAwUXDQgXAQM4DQETFwECBgoGFAEJDAkBAhAFBAgBAQ4FAwYTARMRAgUQKwgBBAMCAQsBDgdcBQYcEwEEAwQDCBUFBQwaAQwBAgUFAQgjAwkQBQEDAQIBCQEBCgMIEAUHCQEEAgEDHQMDAQQBAhkCAQEGAgEMAQEJCAMIBgsBBgIBEiIBBQMCAw0CAQMIAQgaAggBAQkIAQcKFgICAQoBBwsMCQ8BBgIGCgYGAwUGDQIBAx0PDg8BAgQXBAcBCQQBAgECAQIGAgYCEQQGAgYEEQQEAQ2yL4tcpQkCAQMIGgEDAQYgGgIBAQEKAQEGAQkEAwkGAQ4BDgUSAQoBAw0FAQYBCAgNAQoBCQEDAQMBAwEODAECAwEDAQMBHQUJAQEEAwQBAw0IDAEBBwMEAQMJB2cfAQEIAQ0BAwEBCQE",
"IBwIBCRUMAQIaAgIHFgMCAQoBAQIBAQECAQwBEhASCwEQARIMARQBCwwCBgQSAQYOAQsBBhULCwcBCgEJAQEJCw4CAQEWFQUHAQITCAECBhwQAw4HAgwKAgEDHQMDAQQBAhkCAQEGAQIOCQIMDgIMDQIkCw8NEQ0BDgEGAgkBAiUCFCABExUEDwoHDgEBAQgBEwYIBgoBBQELDgYCBwEGATcMAwYIDBEMBwwBDSECDgEBAQgBDQUBDQIGAgUFBQcODg4EBgQMAggBBgE3DAMGCAwRDAcIGQ0BAQgBBQEBBQYjGgEFAgoKAgMLBxMHEAoMDQ4PAwsQFgIQFwIDAgkUBAIBAwQECgIMARoNCwgGCQUQAQ4QBBUfDwEJDQEOAgEOAQEIAQUHDgQIAQYCDxICBhEKCBcBBAMFAwQEBgQHCA0IAwcBAwQMAgoJAQYVDAwBCQEBBQgOCQEnAg8BCQ0PBw4NEwQBAQIBAgEBAgEDAQICMS4BCwkBAwEBDwIBBQgCMwEcAgEDAwEBEAEBAQEBAQgBAQECDQUCChcDBRQBCg0QDQ8BBBUBAwEBBwEFAhQBBgIPAgMEBQIPBgMDBQMEBw0FDwMFBgQBBg4KCQUKBgQDCQkOBAgNCgkBDAgKDQUHBwgICAsMBwwIAwcBAwQMAgcTCQEFAhcCDAsFFREWCQMUCgcYBQkGCgsGCQ0",
"MFwMKAxoxGAEGEAEDCg0EBgYMAQMBCQEMDwEJDgIBAwMDIAEBFwcGBwIJExgBAwEXGBgTCxQrEB4kAQUIAQQBCAEDBhMBEQERARACAQ4dBg4MFRUIBgEOAwINAgEDFwYLAgkPBwYGCAIUBwsODAsMDAoNBg0LBwwLBgoNCw0ICgsKCgsMCAwMCwwPDQ0PDAkIBAYIAgoFCAIKAgEPBQsKBwYFBwgJCAcLDAcLFAoGCwkICQkNEQcPDg==\",\"fixed\":[\"performance\",\"pause\",\"Object\",\"Set\",\"Map\",\"Intl\",\"Date\",\"Math\",\"Number\",\"Boolean\",\"Array\",\"WeakSet\",\"document\",\"localStorage\",\"JSON\",\"String\",\"isNaN\",\"console\",\"Error\",\"CustomEvent\",\"parseInt\",\"location\",\"Promise\",\"indexedDB\",\"clearTimeout\",\"s\"],\"bindings\":[\"cs\",\"a\",\"Eo\",\"e\",\"helperValue\",\"Un\",\"S\",\"R\",\"de\",\"$\",\"te\",\"Z\",\"ft\",\"n\",\"jt\",\"q\",\"L\",\"se\",\"fe\",\"wt\",\"re\",\"ie\",\"kt\",\"B\",\"Qe\",\"oe\",\"Mt\",\"Ue\",\"qt\",\"ut\",\"P\",\"nt\",\"We\",\"zt\",\"X\",\"d\",\"Ft\",",
"\"la\",\"ye\",\"ht\",\"ze\",\"qe\",\"Gt\",\"St\",\"O\",\"Be\",\"rt\",\"ke\",\"he\",\"Jd\",\"xc\",\"Pc\",\"Ic\",\"Sc\",\"yc\",\"y\",\"wa\",\"I\",\"H\",\"Us\",\"ce\",\"qo\",\"Vr\",\"He\",\"Ke\",\"Qt\",\"yi\",\"sl\",\"dl\",\"Zl\",\"fc\",\"gc\",\"pc\",\"ea\",\"ka\",\"rn\",\"Nn\",\"Ms\",\"Xs\",\"lo\",\"So\",\"ur\",\"Sr\",\"Vo\",\"Dr\",\"_i\",\"helperState\",\"ts\",\"hr\",\"Di\",\"bo\",\"gt\",\"Nr\",\"ra\",\"Ui\",\"w\",\"Nt\",\"fi\",\"Lt\",\"ge\",\"$t\",\"At\",\"vn\",\"Ne\",\"Ce\",\"Fe\",\"Ze\",\"zo\",\"pe\",\"gi\",\"Ee\",\"st\",\"tt\",\"ne\",\"$e\",\"K\",\"ee\",\"J\",\"Re\",\"V\",\"b\",\"Y\",\"we\",\"Se\",\"Te\",\"le\",\"Fn\",\"Is\",\"Ua\",\"Os\",\"$s\",\"Ds\",\"Yi\",\"Le\",\"De\",\"be\",\"Me\",\"et\",\"Oe\",\"h\",\"D\",\"ae\",\"ue\",\"xe\",\"Je\",\"ot\",\"Ot\",\"Ve\",\"It\",\"Ct\",\"Tt\",\"Rt\",\"Jt\",\"at\",\"na\",\"Kt\",\"Fa\",\"sn\",\"vt\",\"ga\",\"ha\",\"ma\",\"gn\",\"mn\",\"ys\",\"Dn\",\"je\",\"Ia\",\"on\",\"Wn\",\"dn\",\"Pn\",\"On\",\"un\",\"qn\",\"ls\",\"hs\",\"ws",
"\",\"Pi\",\"ii\",\"Js\",\"vs\",\"Vs\",\"Xt\",\"Qa\",\"Ta\",\"Ja\",\"en\",\"is\",\"Yn\",\"Zn\",\"Ns\",\"Ps\",\"Ls\",\"Na\",\"Xa\",\"Gn\",\"ta\",\"Da\",\"yt\",\"_\",\"z\",\"Ie\",\"bt\",\"fa\",\"ba\",\"an\",\"Va\",\"ln\",\"as\",\"Sa\",\"cn\",\"$n\",\"Kn\",\"Qn\",\"ss\",\"_s\",\"us\",\"jn\",\"Hs\",\"qs\",\"no\",\"Qo\",\"Do\",\"xo\",\"js\",\"mo\",\"kr\",\"xr\",\"ar\",\"ct\",\"$o\",\"Hr\",\"ya\",\"Xe\",\"Ti\",\"Et\",\"_t\",\"Ht\",\"Zt\",\"Ra\",\"Ga\",\"li\",\"wn\",\"za\",\"In\",\"Xn\",\"fn\",\"fs\",\"Ye\",\"tn\",\"hn\",\"Rn\",\"Fr\",\"Cn\",\"Jn\",\"Vn\",\"Zs\",\"Ao\",\"Ws\",\"uo\",\"Dt\",\"va\",\"aa\",\"Ca\",\"zn\",\"xn\",\"yn\",\"Cs\",\"eo\",\"Es\",\"oo\",\"yr\",\"zs\",\"Go\",\"mr\",\"Zr\",\"ni\",\"si\",\"Yo\",\"ro\",\"Jr\",\"M\",\"Ut\",\"nr\",\"or\",\"Ar\",\"Fo\",\"fr\",\"Cr\",\"Ei\",\"Br\",\"pi\",\"qr\",\"xi\",\"Fi\",\"Ae\",\"Vt\",\"pa\",\"oa\",\"Wa\",\"bn\",\"Hn\",\"Ss\",\"Ts\",\"fo\",\"ao\",\"so\",\"Ro\",\"Ka\",\"gr\",\"Rr\",\"Po\",\"Jo\",\"E\",\"Mr\",\"Qr\",\"Lr\",\"b",
"s\",\"Gs\",\"ve\",\"lt\",\"mt\",\"yo\",\"jo\",\"ua\",\"Oa\",\"Ha\",\"_n\",\"ms\",\"En\",\"Ln\",\"Wo\",\"Oo\",\"Bo\",\"As\",\"Yr\",\"yl\",\"po\",\"Ko\",\"Mo\",\"rr\",\"Er\",\"zr\",\"ui\",\"ir\",\"Oi\",\"ji\",\"Si\",\"ul\",\"bi\",\"Ni\",\"j\",\"dt\",\"me\",\"Ma\",\"qa\",\"$a\",\"An\",\"es\",\"ds\",\"ja\",\"Qs\",\"Uo\",\"go\",\"pr\",\"Or\",\"$r\",\"Zo\",\"ps\",\"qi\",\"No\",\"wo\",\"Ur\",\"Xo\",\"Q\",\"Pe\",\"it\",\"xt\",\"da\",\"La\",\"ca\",\"Ba\",\"os\",\"ks\",\"io\",\"to\",\"Co\",\"br\",\"tr\",\"dr\",\"Za\",\"co\",\"_o\",\"Rs\",\"Ys\",\"er\",\"ei\",\"Ri\",\"ti\",\"Tr\",\"ki\",\"Ci\",\"tl\",\"ci\",\"sr\",\"rl\",\"Ll\",\"ll\",\"bl\",\"vl\",\"kl\",\"$l\",\"Kr\",\"Pr\",\"wr\",\"Ii\",\"Sl\",\"Nl\",\"Xi\",\"Ol\",\"Ir\",\"vr\",\"Gr\",\"wi\",\"fl\",\"Tl\",\"al\",\"Jl\",\"wl\",\"Bi\",\"Pl\",\"Il\",\"pl\",\"Hl\",\"ac\",\"Fl\",\"vi\",\"ai\",\"Zi\",\"_r\",\"hi\",\"Ai\",\"Xl\",\"nl\",\"jr\",\"Hi\",\"Vi\",\"Ki\",\"Fs\",\"Wr\",\"zl\",\"dc\",\"Ul\",\"nc\",\"ic\",\"_l\",\"lc\",\"el\"",
",\"cl\",\"Wl\",\"zi\",\"ql\",\"sc\",\"Dl\",\"Yl\",\"Cl\",\"uc\",\"oc\",\"rc\",\"Rl\",\"Bl\",\"Ql\",\"ec\",\"_e\",\"Pa\",\"Sn\",\"xs\",\"ho\",\"jl\",\"Lo\",\"lr\",\"cr\",\"ri\",\"mi\",\"hl\",\"il\",\"Vl\",\"Gl\",\"Gi\",\"oi\",\"Ji\",\"Ml\",\"Kl\",\"Pt\",\"xa\",\"Yt\",\"Wi\",\"Qi\",\"tc\",\"G\",\"pt\",\"sa\",\"x\",\"Aa\",\"Tn\",\"ns\",\"Ks\",\"vo\",\"Io\",\"Xr\",\"Li\",\"El\",\"Al\",\"m\",\"r\",\"o\",\"l\",\"u\",\"f\",\"p\",\"g\",\"k\",\"F\",\"C\",\"W\",\"Ge\",\"Bt\",\"ia\",\"_a\",\"pn\",\"Ya\",\"nn\",\"kn\",\"Ea\",\"Mn\",\"Bn\",\"rs\",\"Bs\",\"Ho\",\"ko\",\"gs\",\"A\",\"Wt\",\"t\",\"c\",\"i\",\"v\",\"N\",\"T\",\"U\"]}}"
].join(''));
async function verifiedRules(text,signature){
const rules=battleRules(text);
if(await battleHash(rules)===signature.hash)return rules;
const restored=restoreRules(rules,atob(signature.offsets),new Set(signature.fixed),signature.bindings);
return restored!==null && await battleHash(restored)===signature.hash ? restored:null;
}
function compileBattle(text){
const sliced=text.replace(/;([\w$]+)<400&&(![\w$]+);\1\+\+/,';$1<48&&$2;$1++');
const create=new Function('window','localStorage','location','document','pause',sliced);
return pause=>create(undefined,undefined,undefined,undefined,pause);
}
async function compareTeams(create,input,tell,signal){
if(signal.aborted)throw UG_CANCEL;
tell('手机分段试算中…');
const game=await create();
if(signal.aborted)throw UG_CANCEL;
return trialTeams(game,input,tell,true,signal);
}
async function undergroundReplay(src,currentUrl,check,root,dataRoot=root){
const fail=reason=>{check.reason=reason;return null};
if(!globalThis.crypto?.subtle)return fail('浏览器无法核对战斗模块');
const origin=new URL(location.href).origin;
const trusted=origin==='https://pokecatch-online.app' && currentUrl && new URL(currentUrl,location.href).origin===origin;
let parts;
try{parts=battleSources(src,root,dataRoot)}catch(err){return fail(err.message)}
check.hash=await battleHash(parts.code);
const legacy=['89f16de38e251c3537e22b8db27aa6d892a62014072c08394abed92b5684c23c','e21257cb0b45414d509eac12a15f1b3f507056a5c9603020104bb31c5ae0507d','5308f8b47c9f994a2b36ea9bb7b9d183bdd743d3458c157e4db74b9948181d72','c6ceb856f2697d50adbd8c97341679301cf8b9f2589c505c928e3a72fe339622','b7607819fb970306ac8e056dc66289017574a73dc77649b2aa825a97ed320eaa','8869f6870cded08a15dfb1e49d3e65e618069e1a62e0f796c9d7b1e2a61fc048','27d8579abcd7b1f13736d3fc4a9976081dc31d1d1052d5f53a76a14b9f72c517'].includes(check.hash);
if(!trusted && !legacy)return fail('无法确认当前游戏主文件来源');
let teamFactory,ugFactory;
if(trusted)check.practice=async()=>{
if(!teamFactory){
const box=parts.practice(legacy);
const approved=legacy && ['21fa085a177ad07216d9f8d8dad8ff18d70176982f8287d3ecfaebe8d45350c6','512ea3dc313208fe473932b36b677584e191526a0435e3a3b8e5e0cd58de7712','86dadd1cbdae7972cd87a442753b90b72a0ffe6551b82866c8cf75edcc04ddcd','febeb808b499b299f64cd3bc983ad24d0b4407d59faddac46b1138a52db35591','12994de56674aabc43aa36e13d48dca81f142a5b2d3b032c78d38e8285023aff','b7f7ffb5f3b24d0dbea5524ebd896ff46bc7ee3c8b4fe37d78d6d063a7a3742f'].includes(await battleHash(box));
const checked=approved?box:await verifiedRules(parts.forEngine(legacy?parts.practice():box),engineRules.practice);
if(!checked)throw Error('配队规则变化，请更新脚本 · '+(await battleHash(box)).slice(0,12));
teamFactory=compileBattle(checked);
}
return teamFactory(f=>f());
};
if(parts.invalidSend)return fail('发车序号、战斗或掉落规则变化');
let checked;
try{checked=legacy?parts.code:await verifiedRules(parts.forEngine(parts.code),engineRules.ug)}
catch(err){return fail(err.message)}
if(!checked)return fail('地下规则变化，请更新脚本 · '+check.hash.slice(0,12));
const poolSize=Math.min(4,Math.max(2,globalThis.navigator?.hardwareConcurrency||2));
let epoch=0,stamp=performance.now();
const makeSlots=run=>Array.from({length:poolSize},()=>({run,game:null,busy:false}));
let slots=makeSlots(epoch);
const queue=[];
async function yieldBattle(run){
if(performance.now()-stamp>=8){
await new Promise(resolve=>setTimeout(resolve,0));
stamp=performance.now();
}
if(run!==epoch)throw UG_CANCEL;
}
async function runSlot(slot,save,team,theme,start,seq){
const run=slot.run;
if(run!==epoch)throw UG_CANCEL;
if(!slot.game){
const step=resolve=>resolve(yieldBattle(run));
ugFactory ||= compileBattle(checked);
slot.game=ugFactory(step);
}
const arceusMons=team.some(m=>slot.game.Game.isArceus?.(m.id))
? structuredClone((save.mons||[]).filter(m=>slot.game.Game.isArceus(m.id)))
:[];
const snapshot={
trainer:{id:save.trainer.id,since:save.trainer.since},
mons:arceusMons,
adv:structuredClone({chapter:save.adv?.chapter,unlocked:save.adv?.unlocked,badges:save.adv?.badges,paidLeaders:save.adv?.paidLeaders}),
link:save.link ? structuredClone(save.link):save.link,
dex:save.dex ||{}
};
slot.game.setReplayState(snapshot);
const result=await simulateUgTeam(slot.game,structuredClone(team),theme,start,seq);
if(run!==epoch)throw UG_CANCEL;
if(!Number.isInteger(result?.floors)|| result.floors<start-1 ||
!Number.isFinite(result.end??result.steps)|| result.at?.length!==result.floors)
throw Error('地下战斗返回格式变化');
return result;
}
function dispatchSlot(slot,task){
slot.busy=true;
runSlot(slot,task.save,task.team,task.theme,task.start,task.seq).then(task.resolve,task.reject).finally(()=>{
slot.busy=false;
if(slot.run!==epoch){slot.game=null;return}
const next=queue.shift();
if(next)dispatchSlot(slot,next);
});
}
const replay=(save,team,theme,start,seq)=>new Promise((resolve,reject)=>{
const task={save,team,theme,start,seq,resolve,reject};
const free=slots.find(s=>!s.busy);
if(free)dispatchSlot(free,task);
else queue.push(task);
});
replay.stop=()=>{
epoch++;
for(const s of slots)s.game=null;
slots=makeSlots(epoch);
while(queue.length)queue.shift().reject(UG_CANCEL);
};
return replay;
}
function lossText(result){
if(!result?.lost || !Number.isInteger(result.floors))return '';
const f =result.floors+1;
return ' · 止于第 '+f+' 层'+(result.lost==='guard'?'守卫':'野战');
}
const UG_CANCEL =Symbol('取消地下计算');
const REPLAY_CACHE =new Map();
async function replayDispatch(meta,save,team,theme,start,plan){
if(!plan || !meta.replay || team?.length!==meta.ugCfg.TEAM)return null;
const ck =`${meta.replayCheck.hash}|${team.map(m=>monSig(m)+':'+(m.xp||0)+':'+m.reg).join(',')}|${JSON.stringify(save.link)}|${theme.key}|${start}|${plan.seq}|${meta.ugStateKey || ''}`;
if(REPLAY_CACHE.has(ck))return REPLAY_CACHE.get(ck);
try{
const res =await meta.replay(save,team,theme,start,plan.seq);
while(REPLAY_CACHE.size>=(ugDispatchState.busy?224:128))REPLAY_CACHE.delete(REPLAY_CACHE.keys().next().value);
const{floors,lost,end,steps}=res;
REPLAY_CACHE.set(ck,{floors,lost,end,steps});
return res;
}catch(err){
if(err===UG_CANCEL){
if(!meta.replay)return null;
throw err;
}
meta.replay?.stop();
meta.replay=null;
meta.replayCheck.reason=err.message || '战斗重放失败';
console.warn('[探险] 地下战斗重放失败，改用抽样',err);
return null;
}
}
function dispatchResult(result,plan,sim,rec,ug){
const prefix =plan ? '下一趟 #'+plan.seq+' · 假设本槽先发，按上图从左到右选人':'通用模拟';
if(!result)return prefix+'<br>抽样均值 <b>'+sim.exp+' 层</b> · P20–P80 '+sim.low+'–'+sim.high+' 层（非保底） · '+rec.note;
const mins =Math.ceil(((result.end ?? result.steps)+1)*ug.STEP_MS/60000);
const evStr =' · Mega ×'+rec.g4+' · 神奇糖果 ×'+rec.candy+' · 传说 ×'+rec.g3;
return prefix+'<br>战斗重放 · 预计通过 <b>'+result.floors+' 层</b>'+lossText(result)+evStr+
'<br>'+rec.floor+' 层起 · 约 '+mins+' 分 · 手动发车后请重算，一键连发按整波收益重排';
}
function underPlanDice({seed,seq}){
const x =[0,1,2,3].map(i=>Math.floor(fixedRoll(seed,'away','under|'+seq+'|plan',i)*4294967296)|0);
return()=>{
const n =(x[0]+x[1]|0)+x[3]|0;
x[3] =x[3]+1|0;
x[0] =x[1]^x[1]>>>9;
x[1] =x[2]+(x[2]<<3)|0;
x[2] =(x[2]<<21|x[2]>>>11)+n|0;
return(n>>>0)/4294967296;
};
}
const CRN_SCENARIO_CACHE_MAX =64;
function getCRNScenarios(themeKey,maxDex,runs,meta,plan=null){
const ck =`${themeKey}|${maxDex}|${runs}`;
const cacheKey =plan ? `${themeKey}|${maxDex}|plan|${plan.seed}|${plan.seq}|${plan.start ?? 1}`:ck;
if(meta.crnScenarioCache.has(cacheKey))return meta.crnScenarioCache.get(cacheKey);
const pools =getThemePools(themeKey,maxDex,meta),ug =meta.ugCfg;
const maxF =ug.FLOORS || 1000;
const ef =ug.EXTRA_FIGHTS;
const maxEx =ef?.MAX || 0;
const rng =plan ? underPlanDice(plan):mulberry32(hashStr(`CRN_V301|${ck}`));
const rollRk =ho =>(ho ?(ho.p >= 1 || ho.low === ho.high || rng()< ho.p ? ho.high:ho.low):0);
const scenarios =[];
for(let r =0;r <(plan ? 1:runs);r++){
const wildIds =new Int32Array(maxF + 1);
const wildRanks =new Uint8Array(maxF + 1);
const extraCount =new Uint8Array(maxF + 1);
const extraIds =maxEx ? new Int32Array((maxF + 1)* maxEx):null;
const extraRanks =maxEx ? new Uint8Array((maxF + 1)* maxEx):null;
const guardIds =new Int32Array(maxF + 1);
const guardRanks =new Uint8Array(maxF + 1);
const camps =new Uint8Array(maxF + 1);
const seeds =new Uint32Array(maxF + 1);
for(let f =plan?.start ?? 1;f <= maxF;f++){
const ho =foeRankRange(f,ug);
wildIds[f] =pools.wild[Math.floor(rng()* pools.wild.length)];
wildRanks[f] =rollRk(ho);
if(maxEx && ef && f > ef.FROM){
const ft =ef.MAX * Math.min(1,(f - ef.FROM)/ Math.max(1,ef.TO - ef.FROM));
const cnt =Math.min(maxEx,Math.floor(ft)+(ft % 1 && rng()< ft % 1 ? 1:0));
extraCount[f] =cnt;
for(let k =0;k < cnt;k++){
extraIds[f * maxEx + k] =pools.wild[Math.floor(rng()* pools.wild.length)];
extraRanks[f * maxEx + k] =rollRk(ho);
}
}
camps[f] =rng()< ug.CAMP ? 1:0;
if(ug.GUARD_EVERY && f % ug.GUARD_EVERY === 0){
guardIds[f] =pools.guard[Math.floor(rng()* pools.guard.length)];
guardRanks[f] =ho?.high || 0;
}
if(!plan)seeds[f] =(rng()* 4294967296)>>> 0;
}
scenarios.push({wildIds,wildRanks,extraCount,extraIds,extraRanks,maxEx,guardIds,guardRanks,camps,seeds});
}
while(meta.crnScenarioCache.size >= CRN_SCENARIO_CACHE_MAX){
meta.crnScenarioCache.delete(meta.crnScenarioCache.keys().next().value);
}
meta.crnScenarioCache.set(cacheKey,scenarios);
return scenarios;
}
function simBattleExact(team,foe,rng,autoSwitch,meta,clock){
clock.steps++;
const cfg =meta.rawCfg,chart =meta.typeChart;
const enemyMult =cfg.ENEMY_DAMAGE?.trainer ?? 0.9;
const critP =cfg.CRIT_CHANCE ??(1 / 24);
const lvGap =cfg.LEVEL_GAP ?? 1.06;
const stallMax =cfg.STALL_ROUNDS ?? 8,maxRounds =cfg.MAX_ROUNDS ?? 200;
const stMvP =cfg.STATUS_MOVE_CHANCE ?? 0.3;
const srStep =cfg.STATUS_RESIST?.STEP ?? 0.6,srFloor =cfg.STATUS_RESIST?.FLOOR ?? 0.25;
const odds25 =cfg.MULTI_HIT_ODDS || [.35,.35,.15,.15];
const ord =team.slice();
for(let i =ord.length - 1;i > 0;i--){const j =Math.floor(rng()*(i + 1));const t =ord[i];ord[i] =ord[j];ord[j] =t;}
for(let i =0;i < ord.length;i++){ord[i].confused =0;ord[i].missGuard =false;}
foe.missGuard =false;
const srMap ={};
const srMult =(tg,st)=>(st === 'sleep' || st === 'freeze' || st === 'paralysis')? Math.max(srFloor,srStep **(srMap[tg.uid] || 0)):1;
const inflict =(tg,st)=>{
if(st === 'confusion'){tg.confused =2 + Math.floor(rng()* 4);return;}
tg.status =st;tg.bit =0;
if(st === 'sleep')tg.sleep =1 + Math.floor(rng()* 3);
if(st === 'sleep' || st === 'freeze' || st === 'paralysis')srMap[tg.uid] =(srMap[tg.uid] || 0)+ 1;
};
const a2fLv =new Array(ord.length),f2aLv =new Array(ord.length);
const a2fBest =new Array(ord.length),f2aBest =new Array(ord.length);
const xtCache =new Array(ord.length);
const getLvMult =(idx,isAlly)=>{
if(isAlly){
let v =a2fLv[idx];
if(v === undefined)v =a2fLv[idx] =lvGap **(ord[idx].level - foe.level);
return v;
}
let v =f2aLv[idx];
if(v === undefined)v =f2aLv[idx] =lvGap **(foe.level - ord[idx].level);
return v;
};
const getBestMv =(att,def,idx,isAlly)=>{
const slots =isAlly ?(a2fBest[idx] ||(a2fBest[idx] =new Array(16))):(f2aBest[idx] ||(f2aBest[idx] =new Array(16)));
const k =(att.status === 'burn' ? 1:0)|(att.status === 'poison' ? 2:0)|(def.status === 'sleep' ? 4:0)|(def.status === 'freeze' ? 8:0);
let mv =slots[k];
if(mv === undefined)mv =slots[k] =pickBestMv(att,def,chart);
return mv;
};
let activeIdx =-1;
const pickActive =cur =>{
let best =null,bestIdx =-1,bestSc =-Infinity;
for(let i =0;i < ord.length;i++){
const m =ord[i];if(m.hp <= 0)continue;
if(!autoSwitch){
if(cur && cur.hp > 0)return cur;
activeIdx =i;
return m;
}
let xt =xtCache[i];
if(xt === undefined)xt =xtCache[i] =compiledXt(m,foe,lvGap,chart,getLvMult(i,true),getLvMult(i,false));
const sc =xt +(cur && cur.uid === m.uid ? 0.1:0);
if(sc > bestSc){bestSc =sc;best =m;bestIdx =i;}
}
activeIdx =bestIdx;
return best;
};
const doAct =(att,def,isAlly,allyIdx)=>{
if(att.status === 'sleep'){if(att.sleep > 0){att.sleep--;return false;}att.status =null;}
else if(att.status === 'freeze'){if(rng()>=(cfg.THAW_CHANCE ?? 0.2))return false;att.status =null;}
else if(att.status === 'paralysis'){att.bit++;if(rng()<(cfg.FULL_PARA_CHANCE ?? 0.25))return false;}
if(att.confused > 0 && --att.confused > 0 && rng()<(cfg.CONFUSION_SELF_HIT ?? 0.33)){
const selfD =Math.max(1,Math.floor(((2 * att.level)/ 5 + 2)* 40 * att.st.atk / att.st.def / 50 + 2));
att.hp =Math.max(0,att.hp - selfD);return true;
}
const lvm =getLvMult(allyIdx,isAlly);
const killMv =pickKillMv(att,def,isAlly,enemyMult,lvGap,chart,lvm);
const stMv =!killMv ? pickStatusMv(att,def,chart):null;
let bestMv =null;
const getBest =()=> bestMv ||(bestMv =getBestMv(att,def,allyIdx,isAlly));
if(stMv &&(rng()< stMvP || getBest().typeless)){
if(rng()* 100 < stMv.chance * srMult(def,stMv.status)){inflict(def,stMv.status);return true;}
return false;
}
const mv =killMv || getBest();
if(mv.power <= 0)return false;
if(att.missGuard)att.missGuard =false;
else if(rng()* 100 > mv.acc){att.missGuard =true;return false;}
const eff =mv.typeless ? 1:typeEff(mv.type,def.types,chart);
if(eff <= 0)return false;
let dmg =0;
if(!mv.typeless && mv.mh != null){
let hits;
if(Array.isArray(mv.mh))hits =mv.mh;
else if(mv.mh === '2-5'){
let cnt =2,r =rng();
for(let i =0;i < odds25.length &&(r -= odds25[i])> 0;i++)cnt =i + 3;
hits =Array(cnt).fill(mv.basePwr);
}else hits =Array(mv.mh).fill(mv.basePwr);
for(let i =0;i < hits.length;i++){
let d =calcHitDmg(att,def,mv,eff,rng()< critP,0.85 + rng()* 0.15,lvGap,hits[i],lvm);
if(!isAlly)d =Math.max(1,Math.round(d * enemyMult));
dmg += d;if(dmg >= def.hp)break;
}
}else{
dmg =calcHitDmg(att,def,mv,eff,rng()< critP,0.85 + rng()* 0.15,lvGap,null,lvm);
if(!isAlly)dmg =Math.max(1,Math.round(dmg * enemyMult));
}
def.hp =Math.max(0,def.hp - dmg);
if(dmg > 0 && def.hp > 0){
if(def.status === 'freeze' && mv.type === 'fire')def.status =null;
if(mv.stName){
const sn =mv.stName === 'tri' ? ['burn','paralysis','freeze'][Math.floor(rng()* 3)]:mv.stName;
if(rng()* 100 < mv.stChance * srMult(def,sn)&& canGetStatus(def,sn))inflict(def,sn);
}
}
return dmg > 0;
};
const postTurn =actor =>{
if(actor.hp <= 0)return false;
if(actor.status === 'paralysis'){if(actor.bit >=(cfg.STATUS_FX?.PARA_TURNS ?? 3)){actor.status =null;actor.bit =0;}return false;}
if(actor.status === 'burn' || actor.status === 'poison'){
actor.hp =Math.max(0,actor.hp - Math.max(1,Math.floor(actor.maxHp / 8)));
if(++actor.bit >=(cfg.STATUS_FX?.DOT_TURNS ?? 5)&& actor.hp > 0){actor.status =null;actor.bit =0;}
return true;
}
return false;
};
let active =pickActive(null),turn =0,calm =0;
while(foe.hp > 0 && active){
turn++;clock.steps++;
if(++calm > stallMax || turn > maxRounds){
let allyCur =0,allyMax =0;
for(let i =0;i < ord.length;i++){allyCur += ord[i].hp;allyMax += ord[i].maxHp;}
return(allyCur / Math.max(1,allyMax))>(foe.hp / Math.max(1,foe.maxHp));
}
const aSpe =active.st.spe *(active.status === 'paralysis' ? 0.25:1);
const fSpe =foe.st.spe *(foe.status === 'paralysis' ? 0.25:1);
const allyFirst =aSpe > fSpe ||(aSpe === fSpe && rng()< 0.5);
for(let step =0;step < 2;step++){
const isAlly =step === 0 ? allyFirst:!allyFirst;
if(foe.hp <= 0)return true;
if(!active || active.hp <= 0){
active =pickActive(null);
if(!active)return false;
if(isAlly)break;
}
const actor =isAlly ? active:foe,target =isAlly ? foe:active;
if(doAct(actor,target,isAlly,activeIdx))calm =0;
if(foe.hp <= 0)return true;
if(actor.hp > 0 && postTurn(actor))calm =0;
if(foe.hp <= 0)return true;
if(active.hp <= 0){
active =pickActive(null);
if(!active)return false;
if(!isAlly)break;
}
}
}
return foe.hp <= 0;
}
const FOE_COMPILE_CACHE =new Map();
function compileFoe(id,lv,rk,sm,meta){
const k =`${id}|${lv}|${rk}|${Math.round(sm * 1000)}`;
let base =FOE_COMPILE_CACHE.get(k);
if(!base){
const d =resolveDex(id,meta)||{types:['normal'],stats:{hp:50,atk:50,def:50,spa:50,spd:50,spe:50}};
const st =calcStats({id,level:lv,rank:rk,shiny:false,statMult:sm},d,meta);
const{dmgMoves,stMoves}=getCompiledMoves(id,lv,null,meta);
base ={id,level:lv,types:d.types,st,maxHp:st.hp,dmgMoves,stMoves};
FOE_COMPILE_CACHE.set(k,base);
}
return{uid:k,id:base.id,level:base.level,types:base.types,st:base.st,maxHp:base.maxHp,hp:base.maxHp,dmgMoves:base.dmgMoves,stMoves:base.stMoves,status:null,sleep:0,confused:0,bit:0,missGuard:false};
}
const SIM_CACHE =new Map();
const SIM_CACHE_MAX =2048;
const monSig =m =>{
const up =m.taste?.up ? Object.entries(m.taste.up).filter(([,v])=> v).sort((a,b)=> a[0].localeCompare(b[0])).map(([k,v])=> `${k}${v}`).join(''):'';
const ban =m.ban?.length ? [...m.ban].sort().join('.'):'';
return `${m.uid}:${m.id}:${m.level || 5}:${m.rank || 0}:${m.shiny ? 1:0}:${m.taste?.h || ''}:${up}:${ban}:${m.sb??''}`;
};
function simulateTeamCRN(...args){
const it=simulationRounds(...args);
let r=it.next();
while(!r.done)r=it.next();
return r.value;
}
async function simulateTeamCRNAsync(teamMons,themeKey,maxDex,startFloor,runs,autoSwitch,meta,plan=null,checkpoint=null,isStale=null){
const it=simulationRounds(teamMons,themeKey,maxDex,startFloor,runs,autoSwitch,meta,plan);
let r=it.next();
while(!r.done){
if(isStale && isStale())return null;
if(checkpoint)await checkpoint();
else await sleepMs(0);
if(isStale && isStale())return null;
r=it.next();
}
return r.value;
}
function* simulationRounds(teamMons,themeKey,maxDex,startFloor,runs,autoSwitch,meta,plan=null){
const ck =`${teamMons.map(monSig).join(',')}|${themeKey}|${maxDex}|${startFloor}|${runs}|${autoSwitch ? 1:0}${plan ? `|plan:${plan.seed}:${plan.seq}`:''}`;
if(SIM_CACHE.has(ck))return SIM_CACHE.get(ck);
const scenarios =getCRNScenarios(themeKey,maxDex,runs,meta,plan &&{...plan,start:startFloor}),ug =meta.ugCfg;
const baseTeam =teamMons.map(m => compileMon(m,meta));
const maxF =scenarios[0].wildIds.length - 1;
const floors =[];
let totalMs =0;
for(let r =0;r < runs;r++){
yield;
const sc =scenarios[plan ? 0:r];
const team =baseTeam.map(c =>({...c,hp:c.maxHp,status:null,sleep:0,confused:0,bit:0,missGuard:false}));
const healAll =()=>{for(let i =0;i < team.length;i++){team[i].hp =team[i].maxHp;team[i].status =null;team[i].sleep =0;team[i].confused =0;team[i].bit =0;}};
let cleared =startFloor - 1;
const clock ={steps:0};
let wall =0;
for(let f =startFloor;f <= maxF;f++){
const rng =mulberry32(plan ? hashStr('fight|'+r+'|'+f):sc.seeds[f]);
const slow =ug.WALL_SLOW[team.filter(m=>m.hp > 0).length];
const lv =floorLv(f,ug),sm =floorMult(f,ug);
const wf =compileFoe(sc.wildIds[f],lv,sc.wildRanks[f],sm,meta);
if(!simBattleExact(team,wf,rng,autoSwitch,meta,clock))break;
let alive =true;
const ec =sc.extraCount[f];
for(let k =0;k < ec;k++){
const idx =f * sc.maxEx + k;
const exf =compileFoe(sc.extraIds[idx],lv,sc.extraRanks[idx],sm,meta);
if(!simBattleExact(team,exf,rng,autoSwitch,meta,clock)){alive =false;break;}
}
if(!alive)break;
if(sc.camps[f]){clock.steps++;healAll();}
if(sc.guardIds[f]){
clock.steps++;healAll();
const gf =compileFoe(sc.guardIds[f],lv,sc.guardRanks[f],sm * ug.GUARD_MULT,meta);
if(!simBattleExact(team,gf,rng,autoSwitch,meta,clock))break;
}
cleared =f;
wall += ugWallMs(ug,startFloor,f)*slow + ug.FLOOR_EXTRA*ug.STEP_MS;
}
floors.push(cleared);
totalMs += wall +(clock.steps+1)*ug.STEP_MS;
}
floors.sort((a,b)=> a - b);
const avg =Math.round(floors.reduce((a,b)=> a + b,0)/ floors.length);
const low =floors[Math.floor(floors.length * 0.20)];
const high =floors[Math.min(floors.length - 1,Math.floor(floors.length * 0.80))];
const out ={exp:avg,low,high,mins:Math.max(1,Math.round(totalMs/runs/60000))};
while(SIM_CACHE.size >= SIM_CACHE_MAX){
SIM_CACHE.delete(SIM_CACHE.keys().next().value);
}
SIM_CACHE.set(ck,out);
return out;
}
const LOOT_EV_CACHE =new Map();
function undergroundItems(save,meta){
const loot =meta.ugCfg.LOOT,fossils =eligibleFossils(save,meta);
const rules =Object.values(meta.evoFull).flat();
const unlocked =key=>regionUnlocked(save,meta,key);
const allowed =key=>{
if(key.endsWith('-stone')&& !/^(fire|water|thunder|leaf|moon)-/.test(key))
return unlocked(key==='sun-stone' ? 'johto':'sinnoh');
const evolutions =rules.filter(x=>x.item===key);
return !evolutions.length || evolutions.some(x=>unlocked(dexRegion(meta.dex[x.to],meta)));
};
let plates =false;
if(regionDone(save,meta,meta.rawCfg.WORLDBOSS?.UNLOCK || 'sinnoh')){
const first =cachedJson('pc-wb-snap')?.first || save.wb?.fight?.first;
plates =!!(save.wb?.live || save.seen?.[493] || save.dex?.[493] || first && first<=Date.now());
}
return(loot.ITEMS || DEFAULT_LOOT_ITEMS).map(x=>({...x,of:x.kind==='fossil' ? fossils:
x.kind==='item' ?(x.of || [x.id]).filter(allowed):null})).filter(x=>
(!x.of || x.of.length)&&(x.kind!=='plate' || plates)&&(x.tier!==4 || meta.ugCfg.megaOpen));
}
function loanRate(save,meta,m){
const id=m?.lent?.from,f=loanFriends.get(id),cfg=meta.rawCfg.FRIENDS;
if(!f || !cfg?.LEVELS)return 0;
const points=a=>f.since && Array.isArray(a)&& a[1]===f.since ? +a[0]||0:0;
const total=(+f.pts||0)+points(save.fl?.fp?.[id])+points(f.fpIn);
const rate=cfg.LOOT?.[cfg.LEVELS.filter(x=>total>=x).length-1];
return rate>0 && rate<=0.5 ? rate:0;
}
const teamRate=team=>team.find(m=>m.lent)?.ugRate||0;
const ugItemNames={'rare-candy':'神奇糖果','exp-candy-s':'经验糖果 S','exp-candy-m':'经验糖果 M','exp-candy-xl':'经验糖果 XL','exp-candy-big':'大型经验糖果',
'fire-stone':'火之石','water-stone':'水之石','thunder-stone':'雷之石','leaf-stone':'叶之石','moon-stone':'月之石','sun-stone':'日之石','shiny-stone':'光之石','dusk-stone':'暗之石','dawn-stone':'觉醒之石','ice-stone':'冰之石',
'kings-rock':'王者之证','metal-coat':'金属膜','dragon-scale':'龙之鳞片','prism-scale':'美丽鳞片','deep-sea-tooth':'深海之牙','deep-sea-scale':'深海鳞片','oval-stone':'浑圆之石','protector':'护具','electirizer':'电力增幅器','magmarizer':'熔岩增幅器','reaper-cloth':'灵界之布','razor-claw':'锐利之爪','razor-fang':'锐利之牙',
'cheri-berry':'樱子果','pinap-berry':'凰梨果','lansat-berry':'兰萨果','starf-berry':'星桃果','golden-razz-berry':'金色蔓莓果','nanab-berry':'蕉香果','enigma-berry':'谜芝果','bluk-berry':'墨莓果'};
const ugItemName=it=>ugItemNames[it.id]||it.id;
function loanSummary(rate,rows,label){
if(!(rate>0 && rate<=0.5))return '';
const totals=new Map();
for(const row of rows)for(const it of row){
if(!['money','shards','item'].includes(it.k))continue;
const name=it.k==='money'?'金币':it.k==='shards'?'碎片':label(it);
totals.set(name,(totals.get(name)||0)+(it.k==='item'?1:it.n));
}
const lines=Array.from(totals,([name,n])=>{
const v=n*(1+rate),lo=Math.floor(v),hi=Math.ceil(v);
return esc(name)+' '+n+' → '+lo+(hi===lo?'':'–'+hi);
});
return '<details class="puh-det"><summary>好友借将 · 友情收益 +'+Math.round(rate*100)+'%</summary><div class="puh-note">预计完成整趟，领取时分种类随机取整。晶洞、石板、化石不加成。<br>'+lines.join('<br>')+'</div></details>';
}
function undergroundLoot(save,meta,theme,from,end,owned,seq=ugSeq(save),reserved=0){
const ug =meta.ugCfg,loot =ug.LOOT,seed =getSeedKey(save);
const taken =new Set(owned.map(m=>meta.dex[m.id]?.plate));
for(const slot of save.under?.slots || [])for(const items of slot.res?.loot || [])
for(const it of items || [])if(it.k==='plate')taken.add(it.type);
const plates =Object.keys(loot.PLATES ||{}).filter(t=>!taken.has(t)&& !save.under?.plates?.[t]);
if(reserved)plates.splice(0,reserved);
const mult =ug.LOOT_MULT*(ug.START_BONUS?.[from] || 1),result =[];
for(let floor=from;floor<=end;floor++){
let salt =0;
const roll =()=>fixedRoll(seed,'under',seq+':'+floor,salt++);
const band =loot.BANDS.reduce((b,f,i)=>floor>=f ? i:b,0);
const pick =(list,w)=>{
let n =roll()*list.reduce((sum,x)=>sum+w(x),0);
return list.find(x=>(n-=w(x))<0)|| list.at(-1);
};
const items =[];
const draw =guard=>{
const weight=x=>(guard&&x.g||x.w)[band];
const pool =ug.availableLoot.filter(x=>weight(x)>0 &&(!guard || x.guard));
const count =guard ? loot.GUARD_ROLLS:loot.WALL_ROLLS;
const fixed=(guard?loot.GUARD_SHARDS:loot.FIGHT)[band]*mult;
items.push({k:guard?'shards':'money',n:Math.floor(fixed)+(roll()<fixed%1?1:0)});
for(let i=0;i<count;i++)for(let j=0;j<(roll()<mult-1 ? 2:1);j++){
const x =pick(pool,weight);
if(x.kind==='money'||x.kind==='shards')items.push({k:x.kind,n:(x.kind==='money'?loot.MONEY:loot.SHARDS)[band]*(guard?loot.GUARD_MULT:1)});
else if(x.kind==='item')items.push({k:'item',id:x.of[Math.floor(roll()*x.of.length)]});
else if(x.kind==='geode')items.push({k:'geode',t:x.tier});
else if(x.kind==='fossil')items.push({k:'fossil',...x.of[Math.floor(roll()*x.of.length)]});
else if(x.kind==='plate' && plates.length){
const type =pick(plates,t=>theme.types.includes(t)? loot.PLATE_THEME:1);
plates.splice(plates.indexOf(type),1);
items.push({k:'plate',type,t:pick(pool.filter(v=>v.kind==='geode'),weight).tier});
}
}
};
draw(false);
if(ug.GUARD_EVERY && floor%ug.GUARD_EVERY===0)draw(true);
result.push({floor,items});
}
return result;
}
function lootPreview(save,meta,theme,from,end,owned,team){
if(!meta.rawCfg.SOLO || end<from)return '';
const rows =undergroundLoot(save,meta,theme,from,end,owned);
const label =x=>x.k==='geode' ? ['普通晶洞','少见晶洞','稀有晶洞','传说晶洞','Mega 晶洞'][x.t]:
x.k==='plate' ? TYPE_CN[x.type]+'石板':x.k==='fossil' ? getMonName(x.id,meta)+'化石':
ugItemName(x);
const rare =rows.flatMap(r=>r.items.filter(x=>x.k==='geode' && x.t>=3 || x.id==='rare-candy' || x.k==='plate' || x.k==='fossil')
.map(x=>r.floor+' 层 '+esc(label(x))));
const base=rows.map(r=>r.items.filter(x=>x.k!=='money'&&x.k!=='shards'));
return loanSummary(teamRate(team),rows.map(r=>r.items),label)+'<details class="puh-det"><summary>若下一趟先发此槽 · 查看 '+from+'–'+end+' 层掉落</summary>'+
'<div class="puh-note">按推荐起点计算，须实际通过对应楼层。发出任意一队后请重算。<br>'+
(rare.join('、')|| '范围内无目标晶洞、神奇糖果、石板、化石')+'</div>'+
'<details><summary>逐层基础物品（不含金币和碎片）</summary><div class="puh-note">'+
base.map((items,i)=>items.length?(from+i)+' 层 · '+items.map(x=>esc(label(x))).join('、'):'').filter(Boolean).join('<br>')+'</div></details></details>';
}
function calcRunLootEV(startF,endF,ug){
const loot=ug.LOOT,bands=loot.BANDS;
const items=(ug.availableLoot || loot.ITEMS).filter(it=>it.tier!==4 || ug.megaOpen);
const bonus=(ug.START_BONUS?.[startF] || 1)*(ug.LOOT_MULT || 1);
let g3=0,g4=0,candy=0;
for(let b=0;b<bands.length;b++){
const lo=Math.max(startF,bands[b]),hi=Math.min(Math.floor(endF),(bands[b+1]??Infinity)-1);
if(hi<lo)continue;
const guards=ug.GUARD_EVERY ? Math.floor(hi/ug.GUARD_EVERY)-Math.floor((lo-1)/ug.GUARD_EVERY):0;
for(const guard of [false,true]){
const rolls=guard ? guards*loot.GUARD_ROLLS:(hi-lo+1)*loot.WALL_ROLLS;
if(!rolls)continue;
let sum=0,w3=0,w4=0,wCandy=0;
for(const it of items){
if(guard && !it.guard)continue;
const w=(guard&&it.g||it.w)[b]||0;
sum+=w;
if(it.id==='rare-candy')wCandy+=w;
if(it.kind==='geode' && it.tier===3)w3+=w;
if(it.kind==='geode' && it.tier===4)w4+=w;
}
if(!sum)continue;
g3+=rolls*bonus*w3/sum;
g4+=rolls*bonus*w4/sum;
candy+=rolls*bonus*wCandy/sum;
}
}
return{ev:4500*g4+1100*candy+100*g3,g3,g4,candy};
}
function getBestLootEV(endF,bestFloor,ug){
const ef =Math.max(1,Math.round(endF || 0));
const ck =[ef,bestFloor,ug.LOOT_MULT,ug.megaOpen].join('|');
if(LOOT_EV_CACHE.has(ck))return LOOT_EV_CACHE.get(ck);
const unlocked =[1,...(ug.START_FLOORS || [25,50,75,100,150]).filter(f => bestFloor >= f)];
const feasible =unlocked.filter(sf => sf < Math.max(2,ef - 4));
if(!feasible.length){LOOT_EV_CACHE.set(ck,0);return 0;}
let best =0;
for(let i =0;i < feasible.length;i++){
const ev =calcRunLootEV(feasible[i],ef,ug).ev;
if(ev > best)best =ev;
}
LOOT_EV_CACHE.set(ck,best);
return best;
}
function evalActualLootScore(save,meta,theme,from,end,allMons,seq=ugSeq(save),reserved=0){
const rows =undergroundLoot(save,meta,theme,from,end,allMons,seq,reserved);
let g3=0,g4=0,candy=0,plates=0,fossils=0;
for(const row of rows)for(const it of row.items){
if(it.k==='geode' && it.t===3)g3++;
else if(it.k==='geode' && it.t===4)g4++;
else if(it.k==='item' && it.id==='rare-candy')candy++;
else if(it.k==='plate')plates++;
else if(it.k==='fossil')fossils++;
}
return{g3,g4,candy,plates,fossils};
}
async function recommendStartWithReplay(save,meta,pl,theme,bestFloor,minsLeft,batches,plan,allMons,autoSwitch,maxDex,isStale,maxRunMins =0){
const ug =meta.ugCfg;
if(!pl?.team?.length)return{floor:1,cls:'info',tag:'无排班',note:'',battle:null,compareHtml:''};
if(!plan || !meta.replay){
const rec =await recommendStartExact(pl.estFloor,bestFloor,minsLeft,batches,ug,
floor => simulateTeamCRNAsync(pl.team,theme.key,maxDex,floor,plan ? 48:24,autoSwitch,meta,plan,plan?.checkpoint || null,isStale),maxRunMins,isStale);
if(!rec)return null;
return{...rec,battle:null,compareHtml:''};
}
const unlocked =[1,...(ug.START_FLOORS || [25,50,75,100,150]).filter(f => bestFloor >= f)];
const feasible =unlocked;
const evals =[];
if(plan.checkpoint){
for(const sf of feasible){
if(isStale && isStale())return null;
const battle =await replayDispatch(meta,save,pl.team,theme,sf,plan);
await plan.checkpoint();
if(!battle)break;
const floors =battle.floors ?? 0;
const mins =Math.max(1,Math.ceil(((battle.end ?? battle.steps)+ 1)* ug.STEP_MS / 60000));
const loot=evalActualLootScore(save,meta,theme,sf,floors,allMons,plan.seq,plan.reserved);
evals.push({sf,battle,floors,mins,...loot,bonus:+(ug.START_BONUS?.[sf]||1)});
}
}else{
if(isStale && isStale())return null;
const battles =await Promise.all(feasible.map(sf => replayDispatch(meta,save,pl.team,theme,sf,plan)));
if(isStale && isStale())return null;
for(let i =0;i < feasible.length;i++){
const sf =feasible[i],battle =battles[i];
if(!battle)break;
const floors =battle.floors ?? 0;
const mins =Math.max(1,Math.ceil(((battle.end ?? battle.steps)+ 1)* ug.STEP_MS / 60000));
const loot=evalActualLootScore(save,meta,theme,sf,floors,allMons,plan.seq,plan.reserved);
evals.push({sf,battle,floors,mins,...loot,bonus:+(ug.START_BONUS?.[sf]||1)});
}
}
if(evals.length!==feasible.length){
if(plan.checkpoint)throw Error('前瞻重放未完成，已暂停发车');
const rec =await recommendStartExact(pl.estFloor,bestFloor,minsLeft,batches,ug,
floor => simulateTeamCRNAsync(pl.team,theme.key,maxDex,floor,48,autoSwitch,meta,plan,null,isStale),maxRunMins,isStale);
if(!rec)return null;
return{...rec,battle:null,compareHtml:''};
}
const maxBatchMins =batches > 0 ? minsLeft / batches:9999;
const userCap =maxRunMins > 0 ? maxRunMins:9999;
const effCap =Math.min(maxBatchMins,userCap);
const cleared=evals.filter(x=>x.floors>=x.sf);
const valid=cleared.length ? cleared:evals.slice(0,1);
const onTime =valid.filter(x => x.mins <= maxBatchMins);
const withinCap =valid.filter(x => x.mins <= effCap);
let pool;
if(withinCap.length)pool =withinCap;
else if(onTime.length)pool =[[...onTime].sort((a,b)=> a.mins - b.mins || compareUg(a,b))[0]];
else pool =[[...valid].sort((a,b)=> a.mins - b.mins || compareUg(a,b))[0]];
let best =pool[0];
for(const x of pool)if(compareUg(x,best)<0)best =x;
if(plan.checkpoint)return best.floors>=best.sf && best.mins<=userCap ? best:null;
const overallBest =valid.reduce((a,b)=> compareUg(b,a)<0 ? b:a);
const isRush =onTime.length > 0 && overallBest.mins > maxBatchMins && best.sf !== overallBest.sf;
const isCapped =!isRush && userCap < 9999 && overallBest.mins > userCap && best.sf !== overallBest.sf;
const capLabel =userCap < 9999 ?(userCap % 60 === 0 ? `${userCap / 60}h`:`${userCap}分`):'';
const tag =!cleared.length ? '首战失败':best.mins>userCap ? '超出时限':!onTime.length ? '本轮可能跨日':isRush ? '赶工清次数':isCapped ? `限时最优(≤${capLabel})`:'Mega / 糖果优先';
const cls =!cleared.length || best.mins>userCap || !onTime.length || isRush ? 'warn':(best.sf >= 50 ? 'good':'info');
const totalM =best.bonus * +(ug.LOOT_MULT || 1);
const note =`约 ${best.mins}分 · ×${totalM.toFixed(2)}掉落 · Mega ×${best.g4} · 神奇糖果 ×${best.candy} · 传说 ×${best.g3}`;
const hl =x =>{
const ps =[];
if(x.g4)ps.push(`Mega×${x.g4}`);
if(x.g3)ps.push(`传×${x.g3}`);
if(x.plates)ps.push(`板×${x.plates}`);
if(x.fossils)ps.push(`化×${x.fossils}`);
return ps.join(' ')|| '—';
};
const compareHtml =evals.length > 1
? `<details class="puh-det"><summary>📊 对比 ${evals.length} 个起始层真实重放（最优 ${best.sf} 层起 · ${best.floors}层 / 约${best.mins}分）</summary>
            <div style="margin-top:5px;font-size:11.5px;overflow-x:auto"><table style="width:100%;border-collapse:collapse;text-align:right">
              <thead><tr style="color:#9ca3af;border-bottom:1px solid #334155"><th style="text-align:left;padding:3px 4px">起点</th><th style="padding:3px 4px">通过</th><th style="padding:3px 4px">耗时</th><th style="padding:3px 4px">神奇糖果</th><th style="text-align:left;padding:3px 4px">稀有掉落</th></tr></thead>
              <tbody>${evals.map(x => `<tr style="${x.sf === best.sf ? 'color:#4ade80;font-weight:700;background:rgba(34,197,94,.08)':(x.mins > effCap ? 'color:#9ca3af':'color:#e5e7eb')};border-bottom:1px solid #1e293b">
                <td style="text-align:left;padding:3px 4px">${x.sf}层${x.sf === best.sf ? ' ★':''}</td>
                <td style="padding:3px 4px">${x.floors<x.sf?'首战败':x.floors+'层'}</td>
                <td style="padding:3px 4px">${x.mins}分${x.mins > maxBatchMins ? '⚠':(x.mins > userCap ? '⏱':'')}</td>
                <td style="padding:3px 4px">×${x.candy}</td>
                <td style="text-align:left;padding:3px 4px">${hl(x)}</td>
              </tr>`).join('')}</tbody>
            </table></div></details>`
:'';
return{floor:best.sf,tag,cls,note,mins:best.mins,g4:best.g4,candy:best.candy,g3:best.g3,battle:best.battle,compareHtml};
}
async function refineTeamWithReplay(save,meta,pl,theme,refFloor,benchMons,allMons,plan,isStale,checkpoint,ratings){
if(!plan || !meta.replay || !pl?.team?.length || !benchMons.length)return pl;
const baseBattle =await replayDispatch(meta,save,pl.team,theme,refFloor,plan);
if(!baseBattle)return pl;
const ug =meta.ugCfg,oneMega =!!meta.ugTeamRules?.oneMega;
const beingOf =m =>{
const d =resolveDex(m.id,meta);
return d?.mega ? 'mega':(d?.single ? `single:${d.num}`:`${m.shiny ? 'shiny:':'mon:'}${m.id}`);
};
const okTeam =arr =>{
for(let i =0;i < arr.length;i++)for(let j =i + 1;j < arr.length;j++){
const a =beingOf(arr[i]),b =beingOf(arr[j]);
if(ugApart(arr[i],arr[j],meta)|| a === b &&(a !== 'mega' || oneMega))return false;
}
return true;
};
const scoreBattle =(b,team)=>{
const floors=b.floors??0;
const loot=evalActualLootScore(save,meta,theme,refFloor,floors,allMons,plan.seq);
return{...loot,floors,mins:((b.end??b.steps)+1)*ug.STEP_MS/60000,rate:teamRate(team)};
};
let bestScore =scoreBattle(baseBattle,pl.team),bestTeam =pl.team,bestEvs =pl.evs;
const maxDex =getMaxClearedDex(save,meta);
const ranked=[],scores=ratings.get(theme.key);
const metaScope =ratingMetaScopeKey(maxDex,meta);
for(const m of benchMons){
if(!(ranked.length%16))await checkpoint();
const ev =scores?.get(m.uid)|| evalMonVsThemeCached(m,theme.key,maxDex,meta,metaScope);
ranked.push({m,ev});
}
ranked.sort((a,b)=>b.ev.score-a.ev.score);
const trials=[];
for(const cand of ranked){
if(isStale && isStale())return pl;
if(cand.ev.hasQuadThemeWeak)continue;
const trial=pl.team.slice();
let weakIdx=trial.length-1;
const conflict=trial.findIndex(m=>!okTeam([m,cand.m]));
if(conflict>=0)weakIdx=conflict;
trial[weakIdx]=cand.m;
if(!okTeam(trial))continue;
trials.push({cand,trial,weakIdx});
if(trials.length>=3)break;
}
const results =await Promise.all(trials.map(t => replayDispatch(meta,save,t.trial,theme,refFloor,plan)));
if(isStale && isStale())return pl;
for(let i =0;i < trials.length;i++){
const b =results[i];
if(!b)continue;
const{cand,trial,weakIdx}=trials[i];
const sc =scoreBattle(b,trial);
if(compareUg(sc,bestScore)<0){
bestScore =sc;
bestTeam =trial;
bestEvs =pl.evs.slice();
bestEvs[weakIdx] ={...cand.ev,isHome:false};
}
}
return bestTeam === pl.team ? pl:{...pl,team:bestTeam,evs:bestEvs};
}
async function recommendStartExact(estFloor,bestFloor,minsLeft,batches,ug,simulate,maxRunMins =0,isStale =null){
const unlocked =[1,...(ug.START_FLOORS || [25,50,75,100,150]).filter(f => bestFloor >= f)];
const feasible =unlocked.filter(sf => sf < Math.max(2,estFloor - 4));
if(!feasible.length)return{floor:1,tag:'1层起跑',cls:'info',note:'当前最高层未解锁更高起点'};
const evals =[];
for(const sf of feasible){
if(isStale && isStale())return null;
const sim =await simulate(sf);
if(!sim ||(isStale && isStale()))return null;
evals.push({sf,sim,floors:sim.exp,bonus:+(ug.START_BONUS?.[sf] || 1),mins:sim.mins,...calcRunLootEV(sf,sim.exp,ug)});
}
const maxBatchMins =batches > 0 ? minsLeft / batches:9999;
const userCap =maxRunMins > 0 ? maxRunMins:9999;
const effCap =Math.min(maxBatchMins,userCap);
const onTime =evals.filter(x => x.mins <= maxBatchMins);
const withinCap =evals.filter(x => x.mins <= effCap);
const pool =withinCap.length ? withinCap:(onTime.length ? [[...onTime].sort((a,b)=> a.mins - b.mins)[0]]:[[...evals].sort((a,b)=>a.mins-b.mins)[0]]);
const overallBest =evals.reduce((a,b)=> compareUg(b,a)<0 ? b:a,evals[0]);
let best =pool[0];
for(const x of pool)if(compareUg(x,best)<0)best =x;
const isRush =onTime.length > 0 && overallBest.mins > maxBatchMins && best.sf !== overallBest.sf;
const isCapped =!isRush && userCap < 9999 && overallBest.mins > userCap && best.sf !== overallBest.sf;
const f1 =evals[0];
const savedMins =Math.max(0,f1.mins - best.mins);
const totalM =best.bonus * +(ug.LOOT_MULT || 1);
const bonusStr =totalM > 1.001 ? `×${totalM.toFixed(2)}掉落`:'基础掉落';
const megaStr =best.g4 >= 0.05 ? ` · Mega晶洞~${best.g4.toFixed(2)}`:'';
const capLabel =userCap < 9999 ?(userCap % 60 === 0 ? `${userCap / 60}h`:`${userCap}分`):'';
const tag =best.mins>userCap ? '超出时限':!onTime.length ? '本轮可能跨日':isRush ? '赶工清次数':isCapped ? `限时最优(≤${capLabel})`:'预计收益较高';
const cls =best.mins>userCap || !onTime.length || isRush ? 'warn':(best.sf >= 50 ? 'good':'info');
const note =`约 ${best.mins}分 · ${bonusStr} · 预计神奇糖果~${best.candy.toFixed(2)} · 传说晶洞~${best.g3.toFixed(2)}${megaStr}${savedMins >= 10 ? `（比1层省${savedMins}分）`:''}`;
return{floor:best.sf,tag,cls,note,mins:best.mins,sim:best.sim};
}
const RATING_CACHE =new Map();
const RATING_CACHE_MAX =1024 * 12;
let ratingScope;
const RATING_OBJ_IDS =new WeakMap();
let ratingObjSeq =1;
function ratingObjId(obj){
if(!obj || typeof obj !== 'object')return 0;
let id =RATING_OBJ_IDS.get(obj);
if(!id)RATING_OBJ_IDS.set(obj,(id =ratingObjSeq++));
return id;
}
function ratingMonKey(m){
const up =m.taste?.up ? Object.entries(m.taste.up).filter(([,v])=> v).sort((a,b)=> a[0].localeCompare(b[0])).map(([k,v])=> `${k}${v}`).join(''):'';
const ban =m.ban?.length ? [...m.ban].sort().join('.'):'';
return `${m.uid ? 1:0}:${m.id}:${m.level || 5}:${Math.floor(m.rank || 0)}:${m.shiny ? 1:0}:${m.lent ? 1:0}:${m.foe ? 1:0}:${m.sb ?? ''}:${m.statMult || 1}:${m.hpMult || 1}:${m.taste?.h || ''}:${up}:${ban}`;
}
function ratingMetaScopeKey(maxDex,meta){
const cfg =meta.rawCfg ||{},ug =meta.ugCfg ||{};
return JSON.stringify([
ratingObjId(meta),ratingObjId(meta.dex),ratingObjId(meta.moves),ratingObjId(meta.typeChart),ratingObjId(cfg),ratingObjId(ug),
maxDex,meta.ugStateKey || '',meta.shinyByRegion || null,meta.shinyBonus ?? '',meta.arceusBonus || 0,
meta.rankMax ?? '',meta.rankStat ?? '',meta.tastesCfg || null,
cfg.LEVEL_GAP ?? '',cfg.ENEMY_DAMAGE?.trainer ?? '',cfg.HP_LEVEL_MAX ?? '',cfg.HP_LEVEL_SCALE ?? '',cfg.HP_BOOST ?? '',
cfg.MOVE_BLACKLIST || null,cfg.MULTI_HIT || null,cfg.ACC_CURVE || null,
ug.GUARD_POOL ?? '',ug.GUARD_MULT ?? '',ug.FOE_RANKS || null,meta.guardRule?.range || null
]);
}
function evalMonVsThemeCached(mon,themeKey,maxDex,meta,metaScope =ratingMetaScopeKey(maxDex,meta),getCtx =null){
if(ratingScope !== metaScope){RATING_CACHE.clear();ratingScope =metaScope;}
const ck =`${themeKey}|${ratingMonKey(mon)}`;
if(RATING_CACHE.has(ck)){
const hit =RATING_CACHE.get(ck);
RATING_CACHE.delete(ck);
RATING_CACHE.set(ck,hit);
return hit;
}
const ev =evalMonVsTheme(mon,themeKey,maxDex,meta,getCtx ? getCtx(mon):null);
while(RATING_CACHE.size >= RATING_CACHE_MAX){
RATING_CACHE.delete(RATING_CACHE.keys().next().value);
}
RATING_CACHE.set(ck,ev);
return ev;
}
function evalMonVsTheme(mon,themeKey,maxDex,meta,ctx =null){
const pools =getThemePools(themeKey,maxDex,meta),th =meta.themeMap[themeKey];
const d =ctx ? ctx.d:resolveDex(mon.id,meta);
if(!d || mon.id === 132)return{score:0,atkMult:1,defMult:1,weakFrac:0,hasQuadThemeWeak:false,wildXts:[],guardChunks:[],sustain:0};
const lvGap =meta.rawCfg.LEVEL_GAP ?? 1.06,chart =meta.typeChart;
const enemyMult =meta.rawCfg.ENEMY_DAMAGE?.trainer ?? 0.9;
const cMon =ctx ? ctx.cMon:compileMon(mon,meta);
const lvMultA2F =ctx ? ctx.lvMultA2F:(lvGap **(cMon.level - 100));
const lvMultF2A =ctx ? ctx.lvMultF2A:(lvGap **(100 - cMon.level));
const pairCache =ctx?.pairCache;
const matchup =foe =>{
let pair =pairCache?.get(foe.uid);
if(!pair){
const lva =foe.level === 100 ? lvMultA2F:null;
const lvf =foe.level === 100 ? lvMultF2A:null;
const a2f =matchupTurns(cMon,foe,1,lvGap,chart,lva),f2a =matchupTurns(foe,cMon,enemyMult,lvGap,chart,lvf);
const ratio =f2a.turns / a2f.turns;
pair ={ratio,xt:Math.log2(ratio),aEff:a2f.eff,fEff:f2a.eff};
if(pairCache)pairCache.set(foe.uid,pair);
}
return pair;
};
const wildXts =[];let sA =0,sD =0,wc =0,wXtSum =0;
for(const wf of pools.sWild){
const pair =matchup(wf);
wildXts.push(pair.xt);wXtSum += pair.xt;sA += pair.aEff;sD += pair.fEff;
if(pair.fEff >= 2)wc++;
}
const guardChunks =[];let gXtSum =0;
for(const gf of pools.sGuard){
const pair =matchup(gf);
guardChunks.push(Math.min(6.0,pair.ratio));
gXtSum += pair.xt;
}
const thDef =th.types.reduce((s,t)=> s + typeEff(t,d.types,chart),0)/ Math.max(1,th.types.length);
const hasQuadThemeWeak =th.types.some(t => typeEff(t,d.types,chart)>= 4);
const immBonus =(themeKey === 'dark' &&(d.types.includes('poison')|| d.types.includes('steel')))? 0.16
:(themeKey === 'volcanic' && d.types.includes('fire'))? 0.08
:(themeKey === 'crystal' && d.types.includes('ice'))? 0.06:0;
const sustain =(1 - Math.min(1.8,Math.max(0.45,thDef)))* 0.45 + immBonus;
const nW =Math.max(1,wildXts.length),nG =Math.max(1,guardChunks.length);
const score =(wXtSum / nW)* 0.48 +(gXtSum / nG)* 0.52 + sustain;
return{score,atkMult:sA / nW,defMult:sD / nW,weakFrac:wc / nW,hasQuadThemeWeak,wildXts,guardChunks,sustain};
}
function ugWallMs(ug,start,floor){
return floor>=ug.WALL_DEEP?.FROM ? ug.WALL_DEEP.MS:(ug.WALL_FROM?.[start] ?? ug.WALL_MS);
}
function ugOutlook(save,meta,day){
const u=save.under ||{};
const pending=(u.slots || []).map((s,i)=>({bay:s.bay??i,end:s.recalled??s.end??0}))
.sort((a,b)=>a.end-b.end || a.bay-b.bay);
const known=[];
for(const{bay}of pending){
const key=u.next?.[bay];
if(!meta.themeMap[key] || known.some(x=>x.key===key)|| u.slots.some(s=>s.theme===key))continue;
known.push({bay,key});
}
return{past:observedThemes(save,day),known};
}
function ugApart(a,b,meta){
if(a.lent && b.lent)return true;
return(meta.rawCfg.TEAM_APART||[]).some(([x,others])=>
a.id===x && others.includes(b.id)|| b.id===x && others.includes(a.id));
}
function ugRegionOK(m,save){
return !save.link ||(save.link.to==='sinnoh')===((m.reg||'kanto')===save.link.to);
}
function ugLoans(save,meta,day){
if(!state.useLoans || !regionDone(save,meta,'sinnoh'))return [];
const used=save.fl?.day===day ? save.fl.used||{}:{};
const taken=new Set(Object.values(save.eventTeams||{}).flat().concat(save.road||[]));
const counts=new Map();
const out=[];
for(const m of offeredCards.values()){
const d=meta.dex[m.id],from=m.lent.from;
if(!d || d.legendary || d.mythical || d.baby || m.id===132 || !ugRegionOK(m,save)||
used[m.uid] || taken.has(m.uid)|| !regionDone(save,meta,dexRegion(d,meta)))continue;
const count=counts.get(from)??Object.keys(used).filter(k=>k.startsWith('f:'+from+':')).length;
if(count>=3)continue;
const copy={...m,level:Math.max(1,Math.min(meta.rawCfg.MAX_LEVEL,m.level|0)),rank:m.rank>=1&&m.rank<=5?m.rank|0:0};
if(m.sb>=0)copy.sb=Math.min(m.sb|0,Math.round((meta.rawCfg.SHINY_DEX?.MAX||0)*100));
copy.ugRate=loanRate(save,meta,copy);
copy.ugLimit=3-count;
out.push(copy);counts.set(from,count);
}
return out;
}
function loanFits(mon,assigned,drop){
if(!mon.lent)return true;
let left=mon.ugLimit;
for(const m of assigned)if(m!==drop && m.lent?.from===mon.lent.from && --left<=0)return false;
return left>0;
}
function ugAvailable(save,meta,day,protectedBays){
const busy=new Set([...(save.team||[]),...(save.road||[])]);
const locked=new Set((save.candy?.run?.mons||save.candyRun?.mons||[]).map(x=>x?.src));
for(const b of protectedBays)for(const uid of ugTeam(save,b))locked.add(uid);
const used=save.under?.day===day?save.under.used||{}:{};
const own=(save.mons||[]).filter(m=>{
const d=resolveDex(m.id,meta);
return d && m.id!==132 && !d.baby && ugRegionOK(m,save)&& !locked.has(m.uid)&&
!used[m.uid] &&(!state.exclTeam || !busy.has(m.uid));
}).map(m=>({...m,_loc:busy.has(m.uid)?'队':''}));
return own.concat(ugLoans(save,meta,day));
}
async function bestUgOrder(count,option){
const memo=new Map();
async function visit(mask,depth,reserved){
if(depth===count)return{order:[],g4:0,candy:0,g3:0,floors:0,mins:0};
const key=mask+'|'+reserved;
if(memo.has(key))return memo.get(key);
let best=null;
for(let i=0;i<count;i++){
if(mask &(1<<i))continue;
const pick=await option(i,depth,reserved);
if(!pick)continue;
const tail=await visit(mask|(1<<i),depth+1,reserved+pick.plates);
const row={order:[{i,pick},...tail.order],g4:pick.g4+tail.g4,candy:pick.candy+tail.candy,
g3:pick.g3+tail.g3,floors:pick.floors+tail.floors,mins:pick.mins+tail.mins};
if(!best || row.order.length>best.order.length || row.order.length===best.order.length &&
(compareUg(row,best)||compareUg(pick,best.order[0].pick))<0)best=row;
}
best ||={order:[],g4:0,candy:0,g3:0,floors:0,mins:0};
memo.set(key,best);
return best;
}
return visit(0,0,0);
}
async function replanUg(jobs,meta,say,ratings,initial){
const s=readSave(meta.saveKey),u=s.under||{},day=getParisTime().day,ug=meta.ugCfg;
for(const j of jobs){
if(day!==j.day || j.seed!==getSeedKey(s)|| u.next?.[j.bay]!==j.theme || hasLoan(s,j.bay)||
u.slots?.some(x=>x.bay===j.bay))throw Error('待发槽位或账号已变化，请重算');
}
const quota=ug.PER_DAY+ug.PER_BOUGHT.slice(0,u.extra||0).reduce((a,b)=>a+b,0)-(u.day===day?u.sent||0:0);
if(quota<jobs.length)throw Error('剩余次数已变化，请重算');
const other=Object.keys(s.eventTeams||{}).filter(k=>/^under:\d+$/.test(k)).map(k=>+k.slice(6))
.filter(b=>!jobs.some(j=>j.bay===b));
const mons=ugAvailable(s,meta,day,other),dex=getMaxClearedDex(s,meta),best=ugTop(u);
updateUgMeta(s,meta,dex);
const outlook=ugOutlook(s,meta,day),seq=ugSeq(s);
say('按序号 #'+seq+' 重排剩余 '+jobs.length+' 队，已知下轮 '+outlook.known.length+' 个主题');
let last=performance.now();
const checkpoint=async()=>{
if(performance.now()-last>=8){await sleepMs(0);last=performance.now()}
ugGuard();
};
const byUid=new Map(mons.map(mon=>[mon.uid,mon]));
const previous=jobs.map(j=>({team:j.team.map(m=>byUid.get(m.uid)).filter(Boolean)}));
const proposed=initial ? previous:await solveGlobal(mons,jobs.map(j=>j.theme),state.useReserve?quota:jobs.length,
dex,true,best,meta,false,state.highMode,outlook,checkpoint,ratings);
const viable=group=>{
if(!jobs.every((_,i)=>group[i]?.team.length===ug.TEAM))return false;
const taken=group.slice(0,jobs.length).flatMap(p=>p.team);
return taken.every(m=>loanFits(m,taken,m));
};
if(!viable(previous)&& !viable(proposed))throw Error('可用队员不足，已停止重排');
const owned=[...s.mons,...(u.slots||[]).flatMap(x=>x.mons||[]),...(s.pension?.mons||[]).map(x=>x.mon).filter(Boolean)];
const paris=getParisTime(),batches=Math.ceil(quota/(ug.SLOTS+Math.min(u.extra||0,ug.PER_BOUGHT.length)));
const cache=new Map(),seed=getSeedKey(s);
const stale=()=>{ugGuard();return false};
let progress=0;
const evaluate=group=>bestUgOrder(jobs.length,async(i,depth,reserved)=>{
const key=[i,depth,reserved,...group[i].team.map(x=>x.uid)].join('|');
if(cache.has(key))return cache.get(key);
await checkpoint();
if(!meta.replay || !meta.rawCfg.SOLO)throw Error('无法核实前瞻结果');
if(performance.now()-progress>400 || !cache.size){
say('前瞻 #'+(seq+depth)+' · 槽位 '+(jobs[i].bay+1)+' · 比较全部已解锁起点');
progress=performance.now();
}
const pick=await recommendStartWithReplay(s,meta,group[i],meta.themeMap[jobs[i].theme],
best,paris.minsLeft,batches,{seed,seq:seq+depth,reserved,checkpoint},owned,true,dex,stale,state.maxRunMins);
cache.set(key,pick);
return pick;
});
let plans=viable(previous)?previous:proposed;
let wave=await evaluate(plans);
if(plans!==proposed && viable(proposed)){
const otherWave=await evaluate(proposed);
if((otherWave.order.length-wave.order.length || compareUg(wave,otherWave))>=0){
wave=otherWave;
plans=proposed;
}
}
if(!wave.order.length)throw Error('本趟没有能通过首战且满足时长上限的队伍');
const{i,pick}=wave.order[0];
const assigned=new Set(plans.flatMap(p=>p.team.map(m=>m.uid)));
const picked=plans.flatMap(p=>p.team);
const bench=mons.filter(m=>m.level>=25&&!assigned.has(m.uid)&&loanFits(m,picked));
if(plans[i].evs && bench.length){
plans[i]=await refineTeamWithReplay(s,meta,plans[i],meta.themeMap[jobs[i].theme],pick.sf,bench,owned,
{seed,seq},stale,checkpoint,ratings);
}
ugGuard();
if(ugSeq(readSave(meta.saveKey))!==seq)throw Error('发车序号已变化，请重算');
const order=wave.order.map(x=>x.i);
say('预计顺序 '+order.map(k=>jobs[k].bay+1).join(' → ')+' · Mega ×'+wave.g4+' · 神奇糖果 ×'+wave.candy);
for(let k=0;k<jobs.length;k++)if(!order.includes(k))order.push(k);
return order.map(k=>({...jobs[k],team:plans[k].team,expectedSeq:k===i?seq:undefined}));
}
function buildStrictSlotSpecs(openThemes,totalRuns,cands,themes,priorThemes =[]){
const specs =openThemes.map(tk =>({themeKey:tk,weight:1.0,isOpen:true}));
const fut =Math.max(0,totalRuns - openThemes.length);
if(!fut)return specs;
const totalCounts =Object.fromEntries(themes.map(t => [t.key,0]));
for(const tk of priorThemes.past || priorThemes)if(tk && tk in totalCounts)totalCounts[tk] += 1;
for(const tk of openThemes)totalCounts[tk] =(totalCounts[tk] || 0)+ 1;
for(const{bay,key}of priorThemes.known||[]){
if(specs.length>=totalRuns)break;
specs.push({themeKey:key,weight:1,isOpen:false,nextBay:bay});
totalCounts[key]++;
}
const demand =Object.fromEntries(themes.map(t => [t.key,0]));
for(const c of cands)demand[c.bestThemeKey] =(demand[c.bestThemeKey] || 0)+ Math.max(0,c.bestScore + 1);
while(specs.length < totalRuns){
const minC =Math.min(...themes.map(t => totalCounts[t.key] || 0));
const pool =themes.map(t => t.key).filter(k =>(totalCounts[k] || 0)=== minC);
const pick =pool.sort((a,b)=> demand[b] - demand[a])[0];
specs.push({themeKey:pick,weight:0.45,isOpen:false});
totalCounts[pick] =(totalCounts[pick] || 0)+ 1;
}
return specs;
}
function crnTeamValue(sim,highMode,bestFloor,ug){
if(highMode){
const evExp =getBestLootEV(sim.exp,bestFloor,ug);
const evLow =getBestLootEV(sim.low,bestFloor,ug);
return(evExp * 0.85 + evLow * 0.15)/ 25;
}
return sim.exp * 0.8 + sim.low * 0.2;
}
async function solveGlobal(poolMons,openThemes,totalRuns,maxDex,autoSwitch,bestFloor,meta,polishOpen =true,highMode =true,priorThemes =[],checkpoint=async()=>{},ratings=new Map()){
if(!totalRuns || !poolMons.length)return [];
const sample=async(...args)=>{
const it=simulationRounds(...args);
let r=it.next();
while(!r.done){await checkpoint();r=it.next();}
return r.value;
};
const themes =meta.themes,ug =meta.ugCfg;
const eligible =poolMons.filter(m =>{const d =resolveDex(m.id,meta);return d && m.id !== 132 && !d.baby &&(m.level || 1)>= 25;});
if(!eligible.length)return [];
const evalMap =new Map(),topUidSet =new Set();
const metaScope =ratingMetaScopeKey(maxDex,meta);
const lvGap =meta.rawCfg.LEVEL_GAP ?? 1.06;
for(const th of themes)if(!ratings.has(th.key))ratings.set(th.key,new Map());
let checked =0;
for(const m of eligible){
let ctx;
const getCtx =()=>{
if(!ctx){
const cMon =compileMon(m,meta);
ctx ={d:resolveDex(m.id,meta),cMon,pairCache:new Map(),
lvMultA2F:lvGap **(cMon.level - 100),lvMultF2A:lvGap **(100 - cMon.level)};
}
return ctx;
};
const byT ={};
for(const th of themes){
if(!(checked++ % 32))await checkpoint();
const byUid =ratings.get(th.key);
let ev =byUid.get(m.uid);
if(!ev){ev =evalMonVsThemeCached(m,th.key,maxDex,meta,metaScope,getCtx);byUid.set(m.uid,ev);}
byT[th.key] =ev;
}
evalMap.set(m.uid,byT);
}
for(const th of themes){
const arr =eligible.map(m =>({uid:m.uid,sc:evalMap.get(m.uid)[th.key].score,loan:!!m.lent}));
arr.sort((a,b)=> b.sc - a.sc);
for(const x of arr.filter(x=>!x.loan).slice(0,Math.max(22,totalRuns * 3)))topUidSet.add(x.uid);
for(const x of arr.filter(x=>x.loan).slice(0,totalRuns))topUidSet.add(x.uid);
}
const cands =eligible.filter(m => topUidSet.has(m.uid)).map(m =>{
const byTheme =evalMap.get(m.uid);
let bestScore =-99,bestThemeKey =themes[0].key;
for(const th of themes){
if(byTheme[th.key].score > bestScore){bestScore =byTheme[th.key].score;bestThemeKey =th.key;}
}
const d =resolveDex(m.id,meta);
const isMega =!!d?.mega;
const beingKey =isMega ? 'mega':(d?.single ? `single:${d.num}`:`${m.shiny ? 'shiny:':'mon:'}${m.id}`);
return{mon:m,isMega,beingKey,byTheme,bestScore,bestThemeKey};
}).sort((a,b)=> b.bestScore - a.bestScore);
const oneMega =!!meta.ugTeamRules?.oneMega;
const teamOk =idxArr =>{
for(let i =0;i < idxArr.length;i++){
const ci =cands[idxArr[i]];
for(let j =i + 1;j < idxArr.length;j++){
const cj =cands[idxArr[j]];
if(ugApart(ci.mon,cj.mon,meta))return false;
if(ci.beingKey === cj.beingKey &&(ci.beingKey !== 'mega' || oneMega))return false;
}
}
return true;
};
const maxPossibleRuns =Math.min(totalRuns,Math.max(openThemes.length,Math.min(Math.floor(cands.length / 3),Math.floor(cands.filter(x=>!x.mon.lent).length/2))|| 1));
const specs =buildStrictSlotSpecs(openThemes,maxPossibleRuns,cands,themes,priorThemes);
const nS =specs.length;
const extraOwn=Math.max(0,cands.filter(c=>!c.mon.lent).length-2*openThemes.length);
const squadObj =(idxArr,sp)=>{
if(!idxArr.length || !teamOk(idxArr))return -999;
const tk =sp.themeKey;
const evs =idxArr.map(i => cands[i].byTheme[tk]);
const nW =evs[0].wildXts.length,nG =evs[0].guardChunks.length;
let wildSc =0;
for(let j =0;j < nW;j++){
let mx =-99,sm =0;
for(let k =0;k < evs.length;k++){const v =evs[k].wildXts[j];if(v > mx)mx =v;sm += v;}
wildSc += mx * 0.68 +(sm / evs.length)* 0.32;
}
wildSc /= Math.max(1,nW);
let gSum =0,gMin =99;
for(let j =0;j < nG;j++){
let chunk =0;
for(let k =0;k < evs.length;k++)chunk += evs[k].guardChunks[j];
const logC =Math.log2(Math.max(0.15,chunk));
gSum += logC;
if(logC < gMin)gMin =logC;
}
const guardSc =(gSum / Math.max(1,nG))* 0.72 + gMin * 0.28;
const avgSustain =evs.reduce((a,e)=> a + e.sustain,0)/ evs.length;
let pen =0;
for(const i of idxArr){
const c =cands[i],ev =c.byTheme[tk];
const drop =Math.max(0,c.bestScore - ev.score);
if(ev.hasQuadThemeWeak)pen += 2.4;
if(ev.weakFrac >= 0.65 && drop > 0.15)pen +=(ev.weakFrac - 0.45)* 1.35;
if(ev.defMult >= 1.75 && drop > 0.15)pen +=(ev.defMult - 1.50)* 1.10;
if(drop > 0.30)pen +=(drop - 0.30)* 0.25;
}
const base =wildSc * 0.48 + guardSc * 0.52 + avgSustain * 0.32 - pen;
const total =highMode ?(base + 0.42 * Math.max(0,base - 0.4)):base;
return total * sp.weight;
};
const unlockedStarts =[1,...(ug.START_FLOORS || []).filter(f => bestFloor >= f)];
const refStart =unlockedStarts.includes(50)? 50:unlockedStarts[unlockedStarts.length - 1] || 1;
const simRuns =12,polishRuns =8;
const teams =Array.from({length:nS},()=> []),used =new Set();
const canUse=(i,drop)=>!cands[i].mon.lent || loanFits(cands[i].mon,Array.from(used,k=>cands[k].mon),cands[drop]?.mon);
let aceSlot =-1;
if(highMode && cands.length >= 3){
const uniqThemes =[...new Set(specs.filter(s=>s.isOpen || s.nextBay!=null).map(s => s.themeKey))];
let bestAce =null;
for(const tk of uniqThemes){
const ownBudget=extraOwn+(specs.some(sp=>sp.isOpen && sp.themeKey===tk)?2:0);
if(ownBudget<2)continue;
const allIdx =cands.map((_,i)=> i);
const safeIdx =allIdx.filter(i => !cands[i].byTheme[tk].hasQuadThemeWeak && cands[i].byTheme[tk].weakFrac < 0.85);
const baseIdx =safeIdx.length>=3 && safeIdx.filter(i=>!cands[i].mon.lent).length>=2 ? safeIdx:allIdx;
const own=baseIdx.filter(i=>!cands[i].mon.lent);
const loans=baseIdx.filter(i=>cands[i].mon.lent);
const strength=i=>cands[i].byTheme[tk].score;
const sustain=i=>strength(i)+cands[i].byTheme[tk].sustain*1.2;
const topScore=own.sort((a,b)=>strength(b)-strength(a)).slice(0,5);
const topSustain=own.sort((a,b)=>sustain(b)-sustain(a)).slice(0,4);
const topLoans=loans.sort((a,b)=>strength(b)-strength(a)).slice(0,3);
const poolIdx=[...new Set([...topScore,...topSustain])].slice(0,7).concat(topLoans);
if(poolIdx.length < 3)continue;
const combos =[];
const dummySp ={themeKey:tk,weight:1.0};
for(let a =0;a < poolIdx.length;a++){
for(let b =a + 1;b < poolIdx.length;b++){
for(let c =b + 1;c < poolIdx.length;c++){
const tri =[poolIdx[a],poolIdx[b],poolIdx[c]];
if(!teamOk(tri)|| ownBudget<3 && !tri.some(i=>cands[i].mon.lent))continue;
combos.push({tri,proxy:squadObj(tri,dummySp)});
}
}
}
combos.sort((a,b)=> b.proxy - a.proxy);
const picked =combos.slice(0,nS === 1 ? 6:4).map(x => x.tri);
const pureTop3 =topScore.slice(0,3);
const kOf =arr => [...arr].sort((x,y)=> x - y).join(',');
if(ownBudget>=3 && pureTop3.length === 3 && teamOk(pureTop3)&& !picked.some(t => kOf(t)=== kOf(pureTop3)))picked.push(pureTop3);
for(const tri of picked){
const sim =await sample(tri.map(i => cands[i].mon),tk,maxDex,refStart,simRuns,autoSwitch,meta);
const val =crnTeamValue(sim,true,bestFloor,ug);
if(!bestAce || val > bestAce.val + 0.5 ||(Math.abs(val - bestAce.val)<= 0.5 && sim.exp > bestAce.sim.exp)){
bestAce ={themeKey:tk,idxs:tri,sim,val};
}
}
}
if(bestAce &&(nS === 1 || bestAce.sim.exp >= 200)){
let target =specs.findIndex(sp => sp.isOpen && sp.themeKey === bestAce.themeKey);
if(target < 0)target =specs.findIndex(sp => sp.themeKey === bestAce.themeKey);
if(target >= 0){
aceSlot =target;
teams[aceSlot] =bestAce.idxs.slice();
for(const i of bestAce.idxs)used.add(i);
}
}
}
let spare=extraOwn;
if(aceSlot>=0)spare-=teams[aceSlot].filter(i=>!cands[i].mon.lent).length-(specs[aceSlot].isOpen?2:0);
for(let s =0;s < nS;s++){
if(s === aceSlot)continue;
for(let p =0;p < 3;p++){
let bestI =-1,bestGain =-Infinity;
const baseV =teams[s].length ? squadObj(teams[s],specs[s]):-50;
const needLoan=p===2 && specs[s].isOpen && spare<=0 && !teams[s].some(k=>cands[k].mon.lent)&&
cands.some((c,k)=>c.mon.lent && !used.has(k)&& canUse(k)&& teamOk([...teams[s],k]));
for(let i =0;i < cands.length;i++){
if(used.has(i)|| !canUse(i)|| needLoan && !cands[i].mon.lent)continue;
const trial =[...teams[s],i];
if(!teamOk(trial))continue;
const g =squadObj(trial,specs[s])- baseV;
if(g > bestGain){bestGain =g;bestI =i;}
}
if(bestI >= 0){teams[s].push(bestI);used.add(bestI);}
}
if(specs[s].isOpen && !teams[s].some(i=>cands[i].mon.lent))spare--;
}
const objs =teams.map((t,s)=> squadObj(t,specs[s]));
for(let it =0;it < 24;it++){
await checkpoint();
let imp =false;
for(let a =0;a < nS;a++){
if(a === aceSlot)continue;
for(let b =a + 1;b < nS;b++){
if(b === aceSlot)continue;
for(let ia =0;ia < teams[a].length;ia++)for(let ib =0;ib < teams[b].length;ib++){
const ma =teams[a][ia],mb =teams[b][ib];
teams[a][ia] =mb;teams[b][ib] =ma;
if(teamOk(teams[a])&& teamOk(teams[b])){
const na =squadObj(teams[a],specs[a]),nb =squadObj(teams[b],specs[b]);
if(na + nb > objs[a] + objs[b] + 0.004){objs[a] =na;objs[b] =nb;imp =true;continue;}
}
teams[a][ia] =ma;teams[b][ib] =mb;
}
}
}
const bench =[];for(let i =0;i < cands.length;i++)if(!used.has(i))bench.push(i);
for(let a =0;a < nS && bench.length;a++){
if(a === aceSlot)continue;
for(let ia =0;ia < teams[a].length;ia++){
const ma =teams[a][ia];let bg =0.004,bb =-1,bpBest =-1;
for(let bp =0;bp < bench.length;bp++){
if(!canUse(bench[bp],ma))continue;
teams[a][ia] =bench[bp];
if(!teamOk(teams[a]))continue;
const na =squadObj(teams[a],specs[a]);
if(na - objs[a] > bg){bg =na - objs[a];bb =bench[bp];bpBest =bp;}
}
teams[a][ia] =ma;
if(bb >= 0){teams[a][ia] =bb;objs[a] += bg;used.delete(ma);used.add(bb);bench[bpBest] =ma;imp =true;}
}
}
if(!imp)break;
}
if(polishOpen){
const openIdxs =specs.map((sp,i)=>(sp.isOpen ? i:-1)).filter(i => i >= 0);
const futIdxs =specs.map((sp,i)=>(!sp.isOpen ? i:-1)).filter(i => i >= 0);
for(let pass =0;pass < 2;pass++){
let changed =false;
for(const s of openIdxs){
if(s === aceSlot || teams[s].length < 3)continue;
const tk =specs[s].themeKey;
let curV =crnTeamValue(await sample(teams[s].map(i => cands[i].mon),tk,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
const benchTop =[];
for(let i =0;i < cands.length;i++)if(!used.has(i))benchTop.push(i);
benchTop.sort((a,b)=> cands[b].byTheme[tk].score - cands[a].byTheme[tk].score);
for(const bi of benchTop.slice(0,5)){
let bestPos =-1,bestV =curV;
for(let p =0;p < teams[s].length;p++){
if(!canUse(bi,teams[s][p]))continue;
const trial =teams[s].slice();trial[p] =bi;
if(!teamOk(trial))continue;
const v =crnTeamValue(await sample(trial.map(i => cands[i].mon),tk,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
if(v > bestV + 0.8){bestV =v;bestPos =p;}
}
if(bestPos >= 0){used.delete(teams[s][bestPos]);teams[s][bestPos] =bi;used.add(bi);curV =bestV;changed =true;}
}
}
const strongBench =[];
for(let i =0;i < cands.length;i++){
if(!used.has(i)&&((cands[i].mon.rank || 0)>= 2 || cands[i].mon.shiny || cands[i].isMega))strongBench.push(i);
}
strongBench.sort((a,b)=> cands[b].bestScore - cands[a].bestScore);
for(const bi of strongBench.slice(0,4)){
let bestSlot =-1,bestPos =-1,bestGain =0.8;
for(const s of futIdxs){
if(s === aceSlot || teams[s].length < 3)continue;
const tk =specs[s].themeKey;
const baseV =crnTeamValue(await sample(teams[s].map(i => cands[i].mon),tk,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
for(let p =0;p < teams[s].length;p++){
if(!canUse(bi,teams[s][p]))continue;
const trial =teams[s].slice();trial[p] =bi;
if(!teamOk(trial))continue;
const g =crnTeamValue(await sample(trial.map(i => cands[i].mon),tk,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug)- baseV;
if(g > bestGain){bestGain =g;bestSlot =s;bestPos =p;}
}
}
if(bestSlot >= 0){used.delete(teams[bestSlot][bestPos]);teams[bestSlot][bestPos] =bi;used.add(bi);changed =true;}
}
for(const a of openIdxs){
if(a === aceSlot)continue;
for(let b =0;b < nS;b++){
if(b === a || b === aceSlot ||(specs[b].isOpen && b < a))continue;
const tkA =specs[a].themeKey,tkB =specs[b].themeKey;
let vA =crnTeamValue(await sample(teams[a].map(i => cands[i].mon),tkA,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
let vB =crnTeamValue(await sample(teams[b].map(i => cands[i].mon),tkB,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
let oA =squadObj(teams[a],specs[a]),oB =squadObj(teams[b],specs[b]);
for(let ia =0;ia < teams[a].length;ia++)for(let ib =0;ib < teams[b].length;ib++){
const ma =teams[a][ia],mb =teams[b][ib];
teams[a][ia] =mb;teams[b][ib] =ma;
if(teamOk(teams[a])&& teamOk(teams[b])){
const noA =squadObj(teams[a],specs[a]),noB =squadObj(teams[b],specs[b]);
if(noA + noB >= oA + oB - 0.35){
const nA =crnTeamValue(await sample(teams[a].map(i => cands[i].mon),tkA,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
const nB =crnTeamValue(await sample(teams[b].map(i => cands[i].mon),tkB,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
if(nA + nB > vA + vB + 1.2){vA =nA;vB =nB;oA =noA;oB =noB;changed =true;continue;}
}
}
teams[a][ia] =ma;teams[b][ib] =mb;
}
}
}
for(const a of futIdxs){
if(a === aceSlot)continue;
const tkA =specs[a].themeKey;
const badPos =[];
for(let ia =0;ia < teams[a].length;ia++)if(cands[teams[a][ia]].byTheme[tkA].hasQuadThemeWeak)badPos.push(ia);
if(!badPos.length)continue;
let vA =crnTeamValue(await sample(teams[a].map(i => cands[i].mon),tkA,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
for(const b of futIdxs){
if(b === a || b === aceSlot)continue;
const tkB =specs[b].themeKey;
let vB =crnTeamValue(await sample(teams[b].map(i => cands[i].mon),tkB,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
for(const ia of badPos){
if(!cands[teams[a][ia]].byTheme[tkA].hasQuadThemeWeak)continue;
for(let ib =0;ib < teams[b].length;ib++){
const ma =teams[a][ia],mb =teams[b][ib];
if(cands[mb].byTheme[tkA].hasQuadThemeWeak || cands[ma].byTheme[tkB].hasQuadThemeWeak)continue;
teams[a][ia] =mb;teams[b][ib] =ma;
if(teamOk(teams[a])&& teamOk(teams[b])){
const nA =crnTeamValue(await sample(teams[a].map(i => cands[i].mon),tkA,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
const nB =crnTeamValue(await sample(teams[b].map(i => cands[i].mon),tkB,maxDex,refStart,polishRuns,autoSwitch,meta),highMode,bestFloor,ug);
if(nA + nB >= vA + vB - 0.3){vA =nA;vB =nB;changed =true;break;}
}
teams[a][ia] =ma;teams[b][ib] =mb;
}
}
}
}
if(!changed)break;
}
}
const res =[];
for(const [s,t] of teams.entries()){
await checkpoint();
const sp =specs[s],tk =sp.themeKey;
const sorted =[...t].sort((a,b)=> cands[b].byTheme[tk].score - cands[a].byTheme[tk].score);
const teamMons =sorted.map(i => cands[i].mon);
const sim =teamMons.length ? await sample(teamMons,tk,maxDex,refStart,sp.isOpen ? 24:simRuns,autoSwitch,meta):{exp:0,low:0,high:0};
res.push({
...sp,
isAce:s === aceSlot,
team:teamMons,
evs:sorted.map(i =>({...cands[i].byTheme[tk],isHome:cands[i].bestThemeKey === tk})),
estFloor:sim.exp,lowFloor:sim.low,highFloor:sim.high
});
}
const buckets ={};res.forEach((r,idx)=>(buckets[r.themeKey] ||= []).push({idx,r}));
for(const bk of Object.values(buckets))if(bk.length > 1){
const sr =bk.map(x => x.r).sort((a,b)=> b.estFloor - a.estFloor);
bk.forEach((item,k)=>{
res[item.idx] ={...res[item.idx],isAce:sr[k].isAce,team:sr[k].team,evs:sr[k].evs,estFloor:sr[k].estFloor,lowFloor:sr[k].lowFloor,highFloor:sr[k].highFloor};
});
}
return res;
}
function countWildsToRoute(advObj,routeName){
const nodes =advObj?.nodes || [],cur =advObj?.node || 0;
let seen =0,first =-1,last =-1;
const valid =[];
for(let i =cur;i < nodes.length;i++){
const nd =nodes[i];
if(!nd || nd.type !== 'wild' || nd.roamer ||(i === cur && Number.isInteger(advObj.battle?.wk)))continue;
if(nd.name === routeName && !nd.phenom && !nd.special){valid.push(seen);if(first < 0)first =seen;last =seen;}
seen++;
}
return{first,last,valid,totalLeft:seen};
}
let waveLock =null;
function observedThemes(save,day){
const under =save.under;
if(!under || under.day !== day || !under.sent)return [];
const key ='puh-ug-history:' + getSeedKey(save);
let history;
try{history =JSON.parse(localStorage.getItem(key));}catch{history =null;}
const entries =new Map();
for(const sl of [...(history?.day === day ? history.entries:[]),...(under.slots || [])]){
if(!sl.id || !sl.theme || !sl.team?.length || !sl.team.every(uid=>under.used?.[uid]))continue;
entries.set(sl.id,{id:sl.id,theme:sl.theme,team:sl.team});
}
const rows =[...entries.values()].slice(-under.sent);
if(JSON.stringify(rows)!== JSON.stringify(history?.entries)){
try{localStorage.setItem(key,JSON.stringify({day,entries:rows}));}
catch{return rows.map(r=>r.theme);}
}
return rows.map(r=>r.theme);
}
async function selectBays(bays,remaining,mons,maxDex,autoSwitch,bestFloor,meta,highMode,priorThemes,checkpoint,ratings){
if(remaining <= 0)return [];
if(bays.length <= remaining)return bays;
const combos =[];
const pick =(start,cur)=>{
if(cur.length === remaining){combos.push(cur.slice());return;}
for(let i =start;i <= bays.length -(remaining - cur.length);i++){
cur.push(bays[i]);pick(i + 1,cur);cur.pop();
}
};
pick(0,[]);
let bestCombo =combos[0],bestVal =-Infinity;
const ug =meta.ugCfg;
for(const combo of combos){
const solved =await solveGlobal(mons,combo.map(x => x.themeKey),remaining,maxDex,autoSwitch,bestFloor,meta,false,highMode,priorThemes,checkpoint,ratings);
let val =0;
for(const sq of solved){
val += highMode ? getBestLootEV(sq.estFloor,bestFloor,ug):sq.estFloor;
}
if(val > bestVal){bestVal =val;bestCombo =combo;}
}
return bestCombo;
}
let shinyWatchCache ={key:'',forecast:null,alertedN:new Set(),dismissedN:new Set()};
const autoState ={
busy:false,
armedTargetN:null,
activeJob:null,
lastStatus:'待命'
};
const megaAutoState ={
busy:false,
activeKey:null,
returnCh:null,
lastSwitchAt:0,
lastStatus:'待命'
};
const sleepMs =ms => new Promise(r => setTimeout(r,ms));
const rndBetween =(lo,hi)=> lo + Math.random()*(hi - lo);
async function waitDom(fn,timeout =3500){
const end =Date.now()+ timeout;
while(Date.now()< end){
const v =fn();
if(v)return v;
await sleepMs(100);
}
return null;
}
async function humanClick(target,beforeClick){
const find =typeof target === 'function' ? target:null;
let el =find ? find():target;
if(!el?.isConnected && find)el =await waitDom(find,1800);
if(!el?.isConnected)throw new Error('按钮未找到');
try{el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});}catch{}
await sleepMs(rndBetween(220,480));
if(find)el =find()|| el;
if(!el?.isConnected)throw new Error('按钮已消失');
const r =el.getBoundingClientRect();
const x =r.left + Math.max(1,r.width)* rndBetween(0.3,0.7),y =r.top + Math.max(1,r.height)* rndBetween(0.32,0.68);
try{
const pOpt ={bubbles:true,cancelable:true,composed:true,pointerId:1,pointerType:'touch',isPrimary:true,button:0,clientX:x,clientY:y};
const mOpt ={bubbles:true,cancelable:true,composed:true,button:0,clientX:x,clientY:y,detail:1};
if(typeof PointerEvent === 'function')el.dispatchEvent(new PointerEvent('pointerover',{...pOpt,buttons:0}));
el.dispatchEvent(new MouseEvent('mouseover',{...mOpt,buttons:0}));
if(typeof PointerEvent === 'function')el.dispatchEvent(new PointerEvent('pointerdown',{...pOpt,buttons:1}));
el.dispatchEvent(new MouseEvent('mousedown',{...mOpt,buttons:1}));
await sleepMs(rndBetween(45,110));
if(typeof PointerEvent === 'function')el.dispatchEvent(new PointerEvent('pointerup',{...pOpt,buttons:0}));
el.dispatchEvent(new MouseEvent('mouseup',{...mOpt,buttons:0}));
}catch{}
if(beforeClick)beforeClick();
el.click();
}
async function wakeSleepMode(){
const sf =document.querySelector('.sleep-fx');
if(!sf && !document.documentElement.classList.contains('sleeping'))return false;
if(sf){
try{
if(typeof PointerEvent === 'function'){
sf.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,composed:true,pointerId:1,pointerType:'touch',isPrimary:true,button:0,buttons:1}));
}else{
sf.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));
}
sf.click();
}catch{}
}
await waitDom(()=> !document.querySelector('.sleep-fx')&& !document.documentElement.classList.contains('sleeping'),2000);
await sleepMs(260);
return true;
}
const MODAL_DANGER_RE =/重置|删除|覆盖|放生|清除|退出|登出|放弃|消耗|购买|reset|delete|overwrite|release|logout|abandon|buy|spend|effacer|supprimer|réinitialiser|relâcher|acheter/i;
const tradePickerOpen=()=>!!document.querySelector('#modal-root .ot-pickdlg');
let tradeNotice;
function warnTradeBlock(n,name,left){
if(!tradeNotice){
tradeNotice=document.createElement('div');
tradeNotice.id='puh-trade-warning';
tradeNotice.setAttribute('role','status');
document.body.appendChild(tradeNotice);
}
const msg='交易选人窗挡住切图 · '+name+' 剩 '+left+' 场。请手动关闭，窗口内会重试。';
if(tradeNotice.textContent!==msg)tradeNotice.textContent=msg;
tradeNotice.hidden=false;
autoState.lastStatus=msg;
markSwitch(n,'交易选人窗阻挡切图，等待手动关闭');
setFabLabel('⚠ 交易中 剩'+left,true);
}
function describeOpenModal(){
const root =document.querySelector('#modal-root');
if(!root || !root.children.length)return '';
const el =root.querySelector('.modal h2, .modal h3, .modal .dc-head, .modal-body')|| root;
const txt =(el.textContent || '').replace(/\s+/g,' ').trim();
const cls =root.querySelector('.modal')?.className?.replace(/\bmodal\b/g,'').trim()|| '';
const head =txt ? txt.slice(0,28):(cls || '未知弹窗');
return head;
}
async function tryDismissBenignModal(allowAuto =true){
const root =document.querySelector('#modal-root');
if(!root || !root.children.length)return true;
const title =describeOpenModal();
if(tradePickerOpen())throw new Error('交易选人窗待手动关闭');
if(!allowAuto)throw new Error('存在弹窗：' + title);
const modal =root.querySelector('.modal');
if(!modal || modal.querySelector('input, textarea, select, [contenteditable]')){
throw new Error('存在弹窗：' + title);
}
const actionBtns =[...modal.querySelectorAll('.modal-actions button:not([disabled])')];
const closeX =modal.querySelector('.dc-x:not([disabled])');
let clickTarget =null;
if(modal.classList.contains('up-modal')&& actionBtns.length === 1){
clickTarget =actionBtns[0];
}else if(actionBtns.length <= 1){
const combinedText =`${title} ${actionBtns[0]?.textContent || ''}`;
if(!MODAL_DANGER_RE.test(combinedText)){
clickTarget =closeX || actionBtns[0] || null;
}
}
if(!clickTarget)throw new Error('存在弹窗：' + title);
clickTarget.click();
const cleared =await waitDom(()=> !document.querySelector('#modal-root')?.children.length,1500);
if(!cleared)throw new Error('存在弹窗（未能关闭）：' + describeOpenModal());
await sleepMs(180);
return true;
}
function useCatchBerry(key,cell){
if(!cell?.isConnected || document.querySelector('#modal-root')?.children.length)throw new Error('请核对背包或弹窗' +(describeOpenModal()? '：' + describeOpenModal():''));
cell.click();
shinyWatchCache.key ='';
}
function checkLiveCatch(save,meta,cfg){
const a =save.adv,b =a?.battle;
if(!cfg.autoSwitch || !cfg.autoRazz || document.hidden || b?.kind!=='wild' || !Number.isInteger(b.wk)||
(!shinyTracker.predByWk.has(b.wk)&& !(cfg.autoMissing && cfg.catchFallback))||
a.zone || a.event || a.league || a.tower || b.roam || b.rate!=null)return;
const foe =b.enemies?.find(m=>m.wk===b.wk && m.shiny && !m.nocatch && !m.veiled && m.hp>0);
const rec =shinyTracker.pending.get(b.wk);
if(!foe || !rec || rec.liveBerry)return;
const capture =catchContext(save,meta,cfg);
const option =catchOption({id:foe.id},catchRoll(getSeedKey(save),b.wk),capture,meta);
if(!rec.liveChecked){
rec.liveChecked =true;
rec.diag += ' · 实战捕获率 '+pct(option.current)+(option.passNow?' 通过':' 未通过');
}
if(!option.berry || capture.blocked || !document.querySelector('#screen-adventure.active'))return;
const cell =document.querySelector(`button.bag-cell.berry[data-k="${option.berry}"]`);
if(!cell?.isConnected || document.querySelector('#modal-root')?.children.length)return;
useCatchBerry(option.berry,cell);
rec.liveBerry =option.berry;
const updated =readSave(meta.saveKey);
const ok =updated.buffs?.capture?.key===option.berry && activeBerry(updated,meta,'capture');
rec.diag += ' · 实战补用'+catchBerries[option.berry]+(ok?' 已生效':' 未确认');
}
async function prepareCatchBerry(hit,meta){
if(!hit.berry)return;
await tryDismissBenignModal(loadShinyCfg().autoCloseModal);
await wakeSleepMode();
if(!document.querySelector('#screen-adventure.active')){
await humanClick(document.querySelector('button[data-screen="adventure"]'));
if(!await waitDom(()=>document.querySelector('#screen-adventure.active')))throw new Error('未进入冒险页');
}
const key =hit.berry;
const cell =await waitDom(()=>document.querySelector(`button.bag-cell.berry[data-k="${key}"]`),1500);
if(!cell){
if(catchRoll(getSeedKey(readSave(meta.saveKey)),hit.n)< Math.pow(hit.current,.25))return;
throw new Error('找不到'+catchBerries[key]);
}
const save =readSave(meta.saveKey),cfg =loadShinyCfg(),adv =save.adv;
if(!cfg.autoSwitch || !cfg.autoRazz || document.hidden || adv.event || adv.zone || adv.league || adv.tower ||
adv.pending || adv.battle?.enemies?.some(e=>e.shiny)|| getWildN(save)>hit.n)throw new Error('暂停使用捕获果');
const fc =computeShinyForecast(save,meta,cfg,hit.n,switchWildN(save)),live =fc.hits[0];
if(fc.capture.blocked || !live || live.id!==hit.id || live.route.chIdx!==hit.route.chIdx ||
live.route.routeName!==hit.route.routeName)throw new Error('目标已改变，未吃捕获果');
if(!live.berry)return;
if(live.berry!==key)throw new Error('重新核对背包');
const before =save.buffs?.capture;
useCatchBerry(key,cell);
if(!await waitDom(()=>{
const s =readSave(meta.saveKey);
return s.buffs?.capture?.key===key && activeBerry(s,meta,'capture')&&
(before?.key!==key || s.buffs.capture.until>before.until);
},2200))throw new Error('未确认'+catchBerries[key]+'生效');
}
async function humanEatOneStarfBerry(saveKey){
const s0 =readSave(saveKey);
if(!((s0.items?.['starf-berry'] || 0)> 0))return false;
const prevUntil =s0.buffs?.shiny?.until || 0;
if(prevUntil > Date.now()+ 180000)return true;
try{await tryDismissBenignModal(loadShinyCfg().autoCloseModal);}catch{return false;}
await wakeSleepMode();
const advNav =document.querySelector('button[data-screen="adventure"]');
if(!document.querySelector('#screen-adventure.active')){
if(!advNav)return false;
await humanClick(advNav);
if(!await waitDom(()=> document.querySelector('#screen-adventure.active'),3500))return false;
}
await sleepMs(rndBetween(180,360));
const getCell =()=> document.querySelector('button.bag-cell.berry[data-k="starf-berry"]');
const cell =await waitDom(getCell,2500);
if(!cell)return false;
await humanClick(getCell);
const ok =await waitDom(()=>{
const b =readSave(saveKey).buffs?.shiny;
return b && b.until > Math.max(Date.now(),prevUntil);
},4000);
return !!ok;
}
function mapTab(targetCh,tab){
if(!document.querySelector(`#map-root .mp-row.sel[data-ch="${targetCh}"]`))return null;
return document.querySelector(`#map-root .ch-det [data-ch-tab="${tab}"]:not(.on)`);
}
async function showMapAction(targetCh,tab,getButton,getRow){
if(getButton())return;
if(!mapTab(targetCh,tab)&& getRow())await humanClick(getRow);
await waitDom(()=>getButton()|| mapTab(targetCh,tab),2200);
const toggle =mapTab(targetCh,tab);
if(toggle)toggle.click();
if(!getButton()&&(!toggle || !await waitDom(getButton,2200))){
throw new Error(tab==='raid' ? '目标突袭入口不可用':'未找到普通章节按钮');
}
}
async function prePositionChapterBtn(targetCh,saveKey,allowRestart =false,allowLeaveMegaZone =false){
const s0 =readSave(saveKey);
const adv0 =s0.adv ||{};
const blockedZone =adv0.zone && !(allowLeaveMegaZone && adv0.zone.mch);
if(adv0.event || blockedZone || adv0.league || adv0.tower)throw new Error('处于特殊模式');
await tryDismissBenignModal(loadShinyCfg().autoCloseModal);
await wakeSleepMode();
const mapNav =document.querySelector('button[data-screen="map"]');
if(!document.querySelector('#screen-map.active')){
if(!mapNav)throw new Error('未找到地图导航按钮');
await humanClick(mapNav);
if(!await waitDom(()=> document.querySelector('#screen-map.active')&& document.querySelector('#map-root .mp-row'),4000)){
throw new Error('地图界面打开超时');
}
}
await sleepMs(rndBetween(150,300));
const sameCh =adv0.chapter === targetCh;
const getRow =()=> document.querySelector(`#map-root .mp-row[data-ch="${targetCh}"]`);
const getBtn =()=> sameCh && allowRestart
? document.querySelector(`#map-root .mp-restart[data-restart="${targetCh}"]:not([disabled])`)
:document.querySelector(`#map-root .mp-go[data-go="${targetCh}"]:not([disabled])`);
if(!getRow()&& !getBtn()){
const rgTabs =[...document.querySelectorAll('#map-root .pg-regions .rg.open[data-rg], #map-root .pg-regions button[data-rg]')];
const region =META?.chRegionMap[targetCh]?.key;
const direct =rgTabs.find(t=>t.dataset.rg===region);
for(const tab of direct ? [direct]:rgTabs){
if(tab.classList.contains('active'))continue;
await humanClick(()=> document.querySelector(`#map-root .pg-regions [data-rg="${tab.dataset.rg}"]`));
if(await waitDom(getRow,1800))break;
}
}
await showMapAction(targetCh,'chapter',getBtn,getRow);
const btn =getBtn();
if(!btn)throw new Error('未找到章节切换按钮');
try{btn.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});}catch{}
return getBtn;
}
async function firePrePositionedSwitch(targetCh,saveKey,allowRestart =false,checkClick =null,allowLeaveMegaZone =false){
const sameCh =(readSave(saveKey).adv?.chapter ?? -1)=== targetCh;
const getBtn =()=> sameCh && allowRestart
? document.querySelector(`#map-root .mp-restart[data-restart="${targetCh}"]:not([disabled])`)
:document.querySelector(`#map-root .mp-go[data-go="${targetCh}"]:not([disabled])`);
if(!getBtn()&& document.querySelector('#screen-map.active'))mapTab(targetCh,'chapter')?.click();
let btn =getBtn();
if(!btn){
await prePositionChapterBtn(targetCh,saveKey,allowRestart,allowLeaveMegaZone);
btn =getBtn();
}
if(!btn)throw new Error('切换按钮已失效');
const latest =readSave(saveKey),before =latest.adv;
if(checkClick)checkClick(latest);
const restarting =sameCh && allowRestart;
btn.click();
const confirmed =await waitDom(()=>{
const a =readSave(saveKey).adv;
return a?.chapter === targetCh && !a.zone &&(!restarting ||(a.node ?? 0)<(before.node ?? 0)||
JSON.stringify(a.nodes)!== JSON.stringify(before.nodes)||(!a.battle && before.battle));
},4500);
if(!confirmed)throw new Error('存档尚未确认章节切换或重开');
await sleepMs(rndBetween(220,420));
await returnToAdventure();
}
async function returnToAdventure(){
const advNav =document.querySelector('button[data-screen="adventure"]');
if(advNav && !document.querySelector('#screen-adventure.active')&& !document.querySelector('.modal')){
await humanClick(advNav).catch(()=>{});
}
}
async function humanSwitchChapter(targetCh,saveKey,allowRestart =false,allowLeaveMegaZone =false){
await prePositionChapterBtn(targetCh,saveKey,allowRestart,allowLeaveMegaZone);
await firePrePositionedSwitch(targetCh,saveKey,allowRestart,null,allowLeaveMegaZone);
}
const ugDispatchState ={busy:false,ui:false,priority:false,cancel:false,picker:false};
const UG_YIELD =Symbol('路闪优先');
const sameUids =(a,b)=>Array.isArray(a)&& a.length===b.length && b.every((id,i)=>a[i]===id);
const ugTop =u=>Math.max(+u.top || 0,+u.best || 0);
const ugSeq =s=>Number.isInteger(s.under?.n)&& s.under.n>=0 ? s.under.n:0;
const ugTeam =(s,b)=>s.eventTeams?.['under:'+b] || [];
const hasLoan =(s,b)=>ugTeam(s,b).some(id=>String(id).startsWith('f:'));
const liveShiny =s=>s.adv?.battle?.enemies?.some(m=>m.shiny && !m.nocatch);
function ugGuard(){
if(ugDispatchState.cancel)throw new Error('已取消后续发车');
if(!RISK_REPORT.safe)throw new Error('游戏检查未通过，暂停自动发车');
if(document.hidden || ugDispatchState.priority || autoState.activeJob || autoState.armedTargetN!=null ||
autoState.busy || megaAutoState.busy)throw UG_YIELD;
}
function checkBay(save,job,meta){
const u=save.under ||{},day=getParisTime().day;
if(getSeedKey(save)!==job.seed || job.day!==day)throw new Error('账号或日期变化，请重算');
if(u.slots?.some(sl=>sl.bay===job.bay))throw new Error('该槽已在探索中');
const loan=job.team.find(m=>m.lent);
if(hasLoan(save,job.bay)&& !ugTeam(save,job.bay).includes(loan?.uid))throw Error('槽位已有手选好友借将，请重新排班');
if(loan &&(!state.useLoans || job.team.filter(m=>m.lent).length!==1))throw Error('借将设置已变化，请重算');
const extra=Math.min(u.extra || 0,meta.ugCfg.PER_BOUGHT.length);
const quota=meta.ugCfg.PER_DAY+meta.ugCfg.PER_BOUGHT.slice(0,extra).reduce((a,b)=>a+b,0);
if(u.day===day && u.sent>=quota)throw new Error('今日已无发车次数');
if(job.team.length!==meta.ugCfg.TEAM || new Set(job.team.map(m=>m.uid)).size!==meta.ugCfg.TEAM)throw new Error('队伍人数不足或重复');
return job.team.map(m=>{
if(m.lent){
const selected=ugTeam(save,job.bay).includes(m.uid);
const cur=selected?save.fl?.copies?.[m.uid]:ugLoans(save,meta,day).find(x=>x.uid===m.uid);
if(!cur?.lent || monSig(cur)!==monSig(m)||(save.fl?.day===day && save.fl.used?.[m.uid])||
(u.day===day && u.used?.[m.uid]))throw Error('借将已用、不可用或属性变化，请重新排班');
return{...cur,ugRate:loanRate(save,meta,cur)};
}
const now=save.mons.find(x=>x.uid===m.uid);
if(!now || now.id!==m.id || now.shiny!==m.shiny || now.lent || u.day===day && u.used?.[m.uid] ||
state.exclTeam && [...save.team || [],...save.road || []].includes(m.uid))
throw new Error(getMonName(m.id,meta)+' 已出发、在队或状态变化，请重算');
return now;
});
}
async function openBayPicker(bay){
ugGuard();
await humanClick(()=>document.querySelector('button[data-ug-slot="'+bay+'.0"]'),ugGuard);
ugDispatchState.picker=true;
if(!await waitDom(()=>document.querySelector('#evt-pick.open'),3000))throw new Error('选人弹窗打开超时');
ugGuard();
}
async function closeBayPicker(){
if(!ugDispatchState.picker)return;
try{
const picker=document.querySelector('#evt-pick.open');
if(!picker)return;
picker.querySelector('[data-evt-close]')?.click();
if(picker===document.querySelector('#evt-pick.open'))picker.click();
if(!await waitDom(()=>!document.querySelector('#evt-pick.open'),2000))
throw new Error('请先关闭选人弹窗');
}finally{
ugDispatchState.picker=false;
}
}
async function freeBayMembers(job,remaining,meta){
const wanted =new Set(job.team.map(m=>m.uid));
const save=readSave(meta.saveKey);
for(const [key,ids] of Object.entries(save.eventTeams ||{})){
if(!/^under:\d+$/.test(key)|| !Array.isArray(ids))continue;
const b=+key.slice(6);
if(b===job.bay || save.under?.slots?.some(x=>x.bay===b)|| !ids.some(u=>wanted.has(u)))continue;
if(!remaining.some(j=>j.bay===b)|| hasLoan(save,b))throw new Error('队员已在槽位 '+(b+1)+' 预选，请先移出');
await openBayPicker(b);
for(const id of ids.filter(u=>wanted.has(u))){
ugGuard();
const el=[...document.querySelectorAll('#evt-team .slot.filled')].find(x=>x.dataset.uid===id);
if(el)pointerTap(el);
if(!await waitDom(()=>!ugTeam(readSave(meta.saveKey),b).includes(id),1600))throw new Error('预选队员未释放');
}
await closeBayPicker();
}
}
function ownedArceus(save,meta){
return [...(save.mons||[]),...(save.pension?.mons||[]).map(x=>x.mon),...(save.under?.slots||[]).flatMap(x=>x.mons||[])]
.filter(m=>m&&baseOfId(m.id,meta.dex)===493);
}
function updateUgMeta(save,meta,maxDex){
const ug=meta.ugCfg;
meta.shinyByRegion =shinyBonuses(save,meta);
const forms=new Set(ownedArceus(save,meta).filter(m=>m.rank>=5).map(m=>m.id));
meta.arceusBonus=forms.size && forms.size>=Object.values(meta.dex).filter(d=>baseOfId(d.id,meta.dex)===493).length
? meta.rawCfg.ARCEUS_ALL_STAT||0:forms.size*(meta.rawCfg.ARCEUS_FORM_STAT||0);
ug.availableLoot =undergroundItems(save,meta);
const key =JSON.stringify([getSeedKey(save),meta.shinyByRegion,meta.arceusBonus,maxDex,ug.availableLoot.map(it=>it.id)]);
if(meta.ugStateKey!==key){
SIM_CACHE.clear();LOOT_EV_CACHE.clear();REPLAY_CACHE.clear();RATING_CACHE.clear();waveLock =null;
meta.ugStateKey =key;
}
}
async function freshDeparture(job,meta,say){
const save=readSave(meta.saveKey),u=save.under ||{},ug=meta.ugCfg;
const team=checkBay(save,job,meta),theme=meta.themeMap[u.next?.[job.bay]];
if(!theme || job.theme && theme.key!==job.theme)throw new Error('槽位主题已变化或尚未写入，请重算');
if(!meta.replay || !meta.rawCfg.SOLO)throw new Error('无法核实本版战斗结果，请手动发车');
const plan={seed:getSeedKey(save),seq:ugSeq(save)},paris=getParisTime();
if(job.expectedSeq!=null && job.expectedSeq!==plan.seq)throw Error('前瞻序号已变化，请重算');
say('按最新发车序号 #'+plan.seq+' 重算 '+theme.name+' 的起始层…');
const owned=[...save.mons,...(u.slots || []).flatMap(x=>x.mons || []),...(save.pension?.mons || []).map(x=>x.mon).filter(Boolean)];
const extra=Math.min(u.extra || 0,ug.PER_BOUGHT.length);
const remaining=ug.PER_DAY+ug.PER_BOUGHT.slice(0,extra).reduce((a,b)=>a+b,0)-(u.day===paris.day?u.sent || 0:0);
const batches=Math.ceil(remaining/(ug.SLOTS+extra));
updateUgMeta(save,meta,getMaxClearedDex(save,meta));
const rec=await recommendStartWithReplay(save,meta,{team},theme,ugTop(u),paris.minsLeft,batches,plan,owned,true,
getMaxClearedDex(save,meta),()=>{ugGuard();return false;},state.maxRunMins);
if(!rec?.battle)throw new Error('起始层重放未完成，已停止自动发车');
if(rec.battle.floors<rec.floor)throw Error('各起点均未通过首战，已停止发车');
if(state.maxRunMins && rec.mins>state.maxRunMins)throw new Error('最快约 '+rec.mins+' 分钟，超过单趟上限');
return{team,theme,seq:plan.seq,floor:rec.floor,battle:rec.battle,rec};
}
function pointerTap(el){
const r =el.getBoundingClientRect ? el.getBoundingClientRect():{left:10,top:10,width:20,height:20};
const base ={
bubbles:true,cancelable:true,button:0,pointerId:1,pointerType:'mouse',isPrimary:true,
clientX:r.left + r.width / 2,clientY:r.top + r.height / 2
};
const Ev =typeof PointerEvent === 'function' ? PointerEvent:MouseEvent;
el.dispatchEvent(new Ev('pointerdown',{...base,buttons:1}));
document.dispatchEvent(new Ev('pointerup',{...base,buttons:0}));
}
function setSearchInput(inp,val){
if(!inp)return;
inp.value =val;
inp.dispatchEvent(new Event('input',{bubbles:true}));
}
async function findPcCellByUid(uid,mon,meta,guard=ugGuard){
const findNow =()=> document.querySelector(`#evt-pc .pc-cell[data-uid="${uid}"]`);
let cell =findNow();
if(cell)return cell;
const inp =document.querySelector('#evt-search');
const baseId =baseOfId(mon.id,meta.dex);
const rawName =(meta.dex[mon.id]?.name || meta.dex[baseId]?.name || '').replace(/\s*\([^)]*\)\s*$/,'').trim();
const cnName =(getMonName(mon.id,meta)|| '').replace(/·.*$/,'').trim();
const cnBase =(getMonName(baseId,meta)|| '').replace(/·.*$/,'').trim();
const terms =[...new Set([cnName,cnBase,rawName,String(baseId)].filter(Boolean))];
for(const term of terms){
guard();setSearchInput(inp,term);
cell =await waitDom(findNow,450);
if(cell)return cell;
}
setSearchInput(inp,'');
await sleepMs(120);
cell =findNow();
if(cell)return cell;
const pc =document.querySelector('#evt-pc');
if(pc && pc.scrollHeight > pc.clientHeight){
const step =Math.max(120,Math.floor((pc.clientHeight || 300)* 0.7));
for(let y =0;y <= pc.scrollHeight;y += step){
guard();pc.scrollTop =y;
pc.dispatchEvent(new Event('scroll',{bubbles:false}));
await sleepMs(60);
cell =findNow();
if(cell)return cell;
}
}
return null;
}
async function humanDispatchUndergroundBay(job,meta,onProgress =null,remaining=[job]){
const{bay,team}=job;
const saveKey =meta.saveKey;
const teamUids =team.map(m => m.uid);
const say =msg =>{if(onProgress)onProgress(msg);};
checkBay(readSave(saveKey),job,meta);
await wakeSleepMode();
ugGuard();
if(document.querySelector('#evt-pick.open')|| document.querySelector('#modal-root .modal'))throw new Error('已有弹窗，请先处理');
if(!document.querySelector('#screen-underground.active')){
say(`槽位 ${bay + 1}：打开地下城…`);
const ugNav =document.querySelector('button[data-screen="underground"]');
if(!ugNav)throw new Error('未找到地下城导航按钮');
await humanClick(ugNav,ugGuard);
if(!await waitDom(()=> document.querySelector('#screen-underground.active'),4000)){
throw new Error('地下城页面打开超时');
}
}
const expTab =document.querySelector('#screen-underground [data-ug-tab="exp"]:not(.on)');
if(expTab){
await humanClick(expTab,ugGuard);
await sleepMs(180);
}
if(!await waitDom(()=> document.querySelector(`.ug-bay[data-bay="${bay}"]`),3000)){
throw new Error(`未找到槽位 ${bay + 1}`);
}
ugGuard();
await freeBayMembers(job,remaining,meta);
const curTeam =readSave(saveKey).eventTeams?.['under:' + bay] || [];
const exactSame =curTeam.length === teamUids.length && teamUids.every((u,i)=> curTeam[i] === u);
if(!exactSame){
say(`槽位 ${bay + 1}：配置 3 只推荐精灵…`);
await openBayPicker(bay);
const pcTab =document.querySelector('#evt-seg [data-tab="pc"]:not(.on)');
if(pcTab && !pcTab.closest('[hidden]')){pcTab.click();await sleepMs(100);}
clearPickerFilters(document.querySelector('#evt-pick.open'));
const shBtn =document.querySelector('#evt-shiny.on');
if(shBtn){shBtn.click();await sleepMs(80);}
setSearchInput(document.querySelector('#evt-search'),'');
await sleepMs(80);
const picker=document.querySelector('#evt-pick.open'),loan=team.find(m=>m.lent);
if(loan && !curTeam.includes(loan.uid)){
loanTab(picker,'lend');
if(!await waitDom(()=>loanCell(picker,loan.uid),1600))throw Error('好友借将未开放、已锁定或不在名单中，请重算');
loanTab(picker,'pc');
}
for(let guard =0;guard < 6;guard++){
const filled =document.querySelector('#evt-team .slot.filled');
if(!filled)break;
const prevCnt =document.querySelectorAll('#evt-team .slot.filled').length;
ugGuard();pointerTap(filled);
if(!await waitDom(()=> document.querySelectorAll('#evt-team .slot.filled').length < prevCnt,1000))
throw new Error('原队员未移出');
await sleepMs(60);
}
for(let i =0;i < team.length;i++){
const mon =team[i];
const mName =getMonName(mon.id,meta);
say(`槽位 ${bay + 1}：选入 ${mName} (${i + 1}/${team.length})…`);
if(loan)loanTab(picker,mon.lent?'lend':'pc');
const cell =mon.lent ? await waitDom(()=>loanCell(picker,mon.uid),1500):await findPcCellByUid(mon.uid,mon,meta);
if(!cell)throw new Error(`选人列表中找不到 ${mName}`);
if(cell.classList.contains('evt-lock'))throw new Error(`${mName} 当前被游戏锁定不可出战`);
ugGuard();pointerTap(cell);
const added =await waitDom(()=>{
const tNow =readSave(saveKey).eventTeams?.['under:' + bay] || [];
return tNow.includes(mon.uid)|| !!document.querySelector(`#evt-team .slot.filled[data-uid="${mon.uid}"]`);
},1500);
if(!added)throw new Error(`未能将 ${mName} 加入队伍`);
await sleepMs(90);
}
if(loan)loanTab(picker,'pc');
setSearchInput(document.querySelector('#evt-search'),'');
if(loan && !await waitDom(()=>{
const s=readSave(saveKey);
return sameUids(ugTeam(s,bay),teamUids)&& s.fl?.copies?.[loan.uid]?.lent;
},3000))throw Error('未确认借将写入队伍，请重算');
await closeBayPicker();
}
const fresh=await freshDeparture(job,meta,say);
const{floor,theme,seq}=fresh;
const from=()=>document.querySelector('select[data-ug-from="'+bay+'"]');
const sel=from();
if(sel && sel.value!==String(floor)){
if(![...sel.options].some(o=>+o.value===floor))throw new Error('起始层尚未解锁');
sel.value=String(floor);
sel.dispatchEvent(new Event('change',{bubbles:true}));
await sleepMs(160);
}
const go=()=>document.querySelector('button[data-ug-go="'+bay+'"]:not([disabled])');
if(!await waitDom(go,2000))throw new Error('发车按钮不可用，请查看游戏提示');
const beforeClick=()=>{
ugGuard();
const s=readSave(saveKey),u=s.under ||{},members=checkBay(s,job,meta);
if(liveShiny(s))throw UG_YIELD;
const conflict=u.slots?.some(x=>x.theme===theme.key)||
Array.from({length:bay},(_,b)=>b).some(b=>!u.slots?.some(x=>x.bay===b)&& u.next?.[b]===theme.key);
if(conflict || ugSeq(s)!==seq || u.next?.[bay]!==theme.key || !sameUids(ugTeam(s,bay),teamUids)||
members.some((m,i)=>monSig(m)!==monSig(fresh.team[i])))throw new Error('队伍、主题或发车序号已变化，请重算');
if(!document.querySelector('#screen-underground.active')|| !go()|| document.querySelector('#evt-pick.open')||
document.querySelector('#modal-root .modal')||(from()? +from().value!==floor:floor!==1 || ugTop(u)>=meta.ugCfg.START_FLOORS[0]))
throw new Error('界面或起始层核对失败，未发车');
if(s.road?.some(id=>teamUids.includes(id)))say('队员正在冒险，请在游戏弹窗中确认是否离队');
};
say('槽位 '+(bay+1)+' · '+theme.name+' · '+floor+' 层起 · Mega ×'+fresh.rec.g4+' · 糖果 ×'+fresh.rec.candy+'，等待确认');
if(!watcherRunning)await pollShinyWatcher();
ugGuard();
await humanClick(go,beforeClick);
ugDispatchState.ui=false;
const until=Date.now()+20000;
let modalSeen=false,deadline=until;
while(Date.now()<deadline){
const s=readSave(saveKey),u=s.under ||{};
const slot=u.slots?.find(x=>x.bay===bay);
if(slot){
if(ugSeq(s)!==seq+1 || slot.from!==floor || slot.theme!==theme.key || !sameUids(slot.team,teamUids))
throw new Error('本槽已发出，但实际阵容、序号、主题或起点不符，已停后续发车');
return{slot,fresh};
}
if(ugSeq(s)!==seq)throw new Error('其他槽位先发，未确认本槽，请重新核对');
const modal=document.querySelector('#modal-root .modal');
if(modal && !modalSeen){
modalSeen=true;deadline=Date.now()+90000;
say('请在游戏内确认或取消冒险队员离队，脚本不会代点');
}else if(!modal && modalSeen){
modalSeen=false;deadline=Date.now()+12000;
}
await sleepMs(250);
}
throw new Error('尚未确认本槽发出，请先核实游戏状态，未自动重试');
}
async function runUgQueue(jobs,meta,notify){
const d=ugDispatchState;
if(d.busy || !jobs.length)return;
renderSeq++;meta.replay?.stop();
d.busy=true;d.cancel=false;
mask.classList.remove('open');
let done=0,prepared=jobs.length>1?-1:0,message='';
const ratings=new Map();
try{
if(!meta.replay || !RISK_REPORT.safe)throw new Error('当前版本无法核实重放，暂停自动发车');
const initial=readSave(meta.saveKey);
const ids=jobs.flatMap(j=>checkBay(initial,j,meta).map(m=>m.uid));
if(ids.length!==new Set(ids).size)throw new Error('排班存在重复队员，请重算');
while(done<jobs.length){
const say=text=>notify('地下发车 '+(done+1)+'/'+jobs.length,text);
if(!RISK_REPORT.safe)throw new Error('游戏检查未通过，暂停自动发车');
if(d.cancel)throw new Error('已取消后续发车');
if(!watcherRunning && !autoState.busy && !megaAutoState.busy)await pollShinyWatcher();
if(watcherRunning || autoState.busy || megaAutoState.busy || autoState.activeJob || autoState.armedTargetN!=null ||
d.priority || document.hidden || liveShiny(readSave(meta.saveKey))){
if(!autoState.activeJob && !autoState.busy && !d.priority)say('等待路闪或当前操作完成后自动继续');
await sleepMs(450);continue;
}
d.ui=true;
try{
ugGuard();
if(done!==prepared){
const pending=await replanUg(jobs.slice(done),meta,say,ratings,done===0);
jobs=jobs.slice(0,done).concat(pending);
prepared=done;
}
const result=await humanDispatchUndergroundBay(jobs[done],meta,say,jobs.slice(done));
done++;
waveLock=null;
if(result.slot.res?.floors!=null && result.slot.res.floors!==result.fresh.battle.floors)
throw new Error('本趟预计 '+result.fresh.battle.floors+' 层，实际 '+result.slot.res.floors+' 层，已暂停核查');
}catch(err){
if(err!==UG_YIELD)throw err;
}finally{
try{await closeBayPicker();}finally{d.ui=false;}
}
await sleepMs(300);
}
}catch(err){
message=err.message || String(err);
}finally{
d.busy=false;d.ui=false;d.cancel=false;
meta.replay?.stop();
d.result='已确认 '+done+'/'+jobs.length+' 槽 '+message;
if(!d.priority && !autoState.activeJob){
notify(message?'发车已暂停':'发车完成',d.result);
setFabLabel('⛏️ 助手',false);
mask.classList.add('open');
renderAll(false);
}
}
}
async function humanEnterMegaZone(target,meta){
const{key,chIdx:targetCh,zoneId,teamCap}=target,saveKey =meta.saveKey;
function checkTarget(){
const save =readSave(saveKey),cfg =loadMegaCfg(),adv =save.adv ||{};
if(document.hidden || !cfg.autoFarm || !cfg.includeRaids || adv.event || adv.league || adv.tower ||
adv.pending || adv.zone && !adv.zone.mch || adv.battle?.enemies?.some(e=>e.shiny))throw new Error('当前不能进入突袭');
const live =computeMegaPlanner(save,meta,cfg).farmCandidates[0];
if(live?.key!==key || live.zoneId!==zoneId)throw new Error('突袭目标已完成或已变化，重新选图');
return cfg;
}
const picker =()=>document.querySelector('#evt-pick.open');
if(picker())throw new Error('存在弹窗：事件选队框');
await tryDismissBenignModal(loadShinyCfg().autoCloseModal);
checkTarget();
await wakeSleepMode();
const mapNav =document.querySelector('button[data-screen="map"]');
if(!document.querySelector('#screen-map.active')){
if(!mapNav)throw new Error('未找到地图按钮');
await humanClick(mapNav);
if(!await waitDom(()=> document.querySelector('#screen-map.active')&& document.querySelector('#map-root .mp-row'),4000)){
throw new Error('地图打开超时');
}
}
await sleepMs(rndBetween(180,350));
const getRow =()=> document.querySelector(`#map-root .mp-row[data-ch="${targetCh}"]`);
const getZoneBtn =()=> document.querySelector(`#map-root button.mp-go[data-zone="${zoneId}"]:not([disabled])`);
if(!getRow()&& !getZoneBtn()){
const rgTabs =[...document.querySelectorAll('#map-root .pg-regions .rg.open[data-rg], #map-root .pg-regions button[data-rg]')];
const direct=rgTabs.find(t=>t.dataset.rg===meta.chRegionMap[targetCh]?.key);
for(const tab of direct?[direct]:rgTabs){
if(tab.classList.contains('active'))continue;
await humanClick(()=> document.querySelector(`#map-root .pg-regions [data-rg="${tab.dataset.rg}"]`));
if(await waitDom(getRow,1800))break;
}
}
await showMapAction(targetCh,'raid',getZoneBtn,getRow);
const full =()=> zoneTeamSize(readSave(saveKey),zoneId)>= teamCap;
if(!full()){
const team =()=> document.querySelector('#map-root [data-lz-team="'+zoneId+'"]');
if(!await waitDom(team,1500))throw new Error('未找到专属队入口');
await humanClick(team,()=>{
if(picker()|| !checkTarget().autoOptTeam)throw new Error('暂停自动配队');
});
if(!await waitDom(picker,1500))throw new Error('选队面板未打开');
try{
const opt =()=> picker()?.querySelector('#evt-opt:not([disabled])');
if(!await waitDom(opt,2500))throw new Error('推荐配队不可用');
await humanClick(opt,()=>{
if(!checkTarget().autoOptTeam)throw new Error('自动配队已关闭');
});
if(!await waitDom(full,2500))throw new Error('推荐配队后人数不足');
}finally{
const close =()=> picker()?.querySelector('[data-evt-close]');
if(close())await humanClick(close);
if(!await waitDom(()=>!picker(),1500))throw new Error('选队面板未关闭');
}
}
await showMapAction(targetCh,'raid',getZoneBtn,getRow);
await humanClick(getZoneBtn,()=>{
checkTarget();
if(picker()|| !full())throw new Error('未确认专属队已满或面板未关闭');
});
if(!await waitDom(()=>readSave(saveKey).adv?.zone?.id === zoneId,5000))throw new Error('未确认进入突袭');
const advNav =document.querySelector('button[data-screen="adventure"]');
if(advNav && !document.querySelector('#screen-adventure.active')&& !document.querySelector('.modal')){
await humanClick(advNav).catch(()=>{});
}
return true;
}
function playChime(){
try{
const AC =window.AudioContext || window.webkitAudioContext;
if(!AC)return;
const ctx =new AC();
const now =ctx.currentTime;
for(const [freq,start,dur] of [[880,0,0.12],[1174.66,0.14,0.22]]){
const osc =ctx.createOscillator(),gain =ctx.createGain();
osc.type ='sine';osc.frequency.setValueAtTime(freq,now + start);
gain.gain.setValueAtTime(0.001,now + start);
gain.gain.exponentialRampToValueAtTime(0.14,now + start + 0.02);
gain.gain.exponentialRampToValueAtTime(0.001,now + start + dur);
osc.connect(gain);gain.connect(ctx.destination);
osc.start(now + start);osc.stop(now + start + dur + 0.02);
}
setTimeout(()=> ctx.close().catch(()=>{}),600);
}catch{}
}
document.addEventListener('click',event=>{
const btn=event.target.closest?.('[data-mr-team],[data-lg-team],[data-lz-team],[data-cr-team],[data-bb-team],.bb-tiles');
if(!btn || btn.disabled || document.querySelector('#evt-pick.open'))return;
const d=btn.dataset;
const kind=d.lgTeam?'league':d.mrTeam||d.lzTeam?'zone':d.crTeam!=null?'candy':'bloc';
const id=d.lgTeam||Number(d.mrTeam||d.lzTeam||0);
const tier=kind==='league'?Number([...document.querySelectorAll('[data-league]')].find(b=>b.dataset.league===id)?.dataset.tier||0)
:d.lzChroma?6:Number(d.mrTier||d.lzTier||0);
const from=Number(document.querySelector('[data-cr-from].on')?.dataset.crFrom||1);
setTimeout(()=>{
const pick=document.querySelector('#evt-pick.open');
if(pick && !pick.querySelector('#puh-team-compare'))attachComparison(pick,{kind,id,tier,from,key:id?kind+':'+id:kind});
},0);
},true);
function clearPickerFilters(pick){
(pick.querySelector('#evt-active [data-clear="all"]')||pick.querySelector('#evt-active [data-clear]'))?.click();
}
function loanTab(pick,tab){
if(tab==='lend'){
const input=pick.querySelector('#evt-search');
if(input?.value)setSearchInput(input,'');
}
const b=pick.querySelector('[data-tab="'+tab+'"]');
if(b&&!b.closest('[hidden]')&&!b.classList.contains('on'))b.click();
}
function loanCell(pick,uid){
return [...pick.querySelectorAll('#evt-lend .pc-cell[data-uid]:not(.evt-lock)')].find(el=>el.dataset.uid===uid);
}
function eligibleLoans(pick,save){
const tab=pick.querySelector('[data-tab="lend"]');
if(!tab||tab.closest('[hidden]'))return{loans:[],note:'此场未开放借用'};
const wasLoan=tab.classList.contains('on'),inp=pick.querySelector('#evt-search'),term=inp?.value;
const shiny=!!pick.querySelector('#evt-shiny.on');
try{
if(shiny)pick.querySelector('#evt-shiny.on').click();
if(term)setSearchInput(inp,'');
clearPickerFilters(pick);
loanTab(pick,'lend');
const loans=[];
let missing=0;
for(const cell of pick.querySelectorAll('#evt-lend .pc-cell[data-uid]:not(.evt-lock)')){
const uid=cell.dataset.uid,card=offeredCards.get(uid)||save.fl?.copies?.[uid];
if(card?.lent && card.uid===uid)loans.push(card);else missing++;
}
for(const slot of pick.querySelectorAll('#evt-team .slot.filled.lent')){
const uid=slot.dataset.uid,card=save.fl?.copies?.[uid]||offeredCards.get(uid);
if(card?.lent && !(save.fl?.day===getParisTime().day && save.fl.used?.[uid])&&!loans.some(m=>m.uid===uid))loans.push(card);
}
return{loans,note:missing?'有 '+missing+' 只缺少借用数据，刷新游戏好友列表后可重算':''};
}finally{
if(!wasLoan)loanTab(pick,'pc');
if(term)setSearchInput(inp,term);
if(shiny)pick.querySelector('#evt-shiny:not(.on)')?.click();
}
}
function attachComparison(pick,ctx){
const head=pick.querySelector('#evt-pick-head');
if(!head)return;
const button=document.createElement('button');
button.id='puh-team-compare';button.type='button';button.textContent='对比配队';
button.style.cssText='background:#185794;color:white;border:1px solid #74baff;border-radius:8px;padding:7px 12px;font-size:14px;align-self:center;flex-shrink:0';
head.after(button);
let job,box;
function close(){
job?.abort();box?.remove();box=null;button.disabled=false;
}
const observer=new MutationObserver(()=>{
if(!pick.classList.contains('open')){observer.disconnect();close();button.remove()}
});
observer.observe(pick,{attributes:true,attributeFilter:['class']});
button.onclick=async()=>{
button.disabled=true;
job=new AbortController();
const{signal}=job;
const panel=box=document.createElement('div');
panel.style.cssText='position:fixed;z-index:2147483647;inset:0;background:#040a18ca;display:flex;align-items:center;justify-content:center;color:#edf3ff;font:14px/1.55 system-ui';
panel.innerHTML=`<section role="dialog" aria-label="配队比较" style="width:min(92vw,460px);box-sizing:border-box;border-radius:14px;background:#142137;padding:16px;max-height:85vh;overflow:auto;overscroll-behavior:contain"><button style="float:right;background:#33455e;color:white;border:none;padding:7px 12px;border-radius:8px">关闭</button><strong style="font-size:17px;color:#ffe586">配队比较</strong><div aria-live="polite" style="clear:both;padding-top:8px">正在读取阵容…</div><article></article></section>`;
const cancel=panel.querySelector('button'),status=panel.querySelector('[aria-live]'),list=panel.querySelector('article');
cancel.onclick=close;document.body.appendChild(panel);
const{kind,id,tier,from}=ctx;
const guard=()=>{
if(signal.aborted || !pick.matches('#evt-pick.open')|| !button.isConnected)throw UG_CANCEL;
if(!RISK_REPORT.safe)throw Error('游戏检查未通过，暂停配队');
if(document.hidden||ugDispatchState.busy||megaAutoState.busy||autoState.busy||autoState.activeJob||autoState.armedTargetN!=null)throw Error('请等待路闪或其他自动操作结束');
if(ctx.day && ctx.day.day!==getParisTime().day)throw Error('日期已变更，请重新打开选人窗');
};
try{
guard();
const meta=META||await loadMeta(false);
guard();
if(meta.blocked.practice)throw Error(meta.blocked.practice);
if(!meta.replayCheck.practice)throw Error(meta.replayCheck.reason||'未识别当前游戏版本');
const snapshot=readSave(meta.saveKey);
const{trainer,mons,dex,travel,autoSwitch,link,elite,seen,adv,candy,bloc}=snapshot;
const{loans,note}=id?eligibleLoans(pick,snapshot):{loans:[],note:''};
if(!id){
const file=cachedJson('pokecatch.dayfile');
if(file?.day!==getParisTime().day || !file[kind])throw Error('未读到今天的首领数据，请刷新游戏再试');
ctx.day={...file[kind],day:file.day};
}
const save={loans,arceus:ownedArceus(snapshot,meta),trainer:{id:trainer.id,since:trainer.since},mons,dex,travel,autoSwitch,link,elite,seen,
adv:{chapter:adv.chapter,unlocked:adv.unlocked,badges:adv.badges,paidLeaders:adv.paidLeaders},candy:{best:candy?.best},bloc:{best:bloc?.best}};
const byUid=new Map([...mons,...loans].map(m=>[String(m.uid),m]));
const name=m=>(m.lent?'【借】':'')+(m.shiny?'✨':'')+getMonName(m.id,meta)+' '+m.level+'级/'+(m.rank||0)+'阶';
const{owned,borrowed,borrowTeams,megaTeams,count,goal,rows,speedRows,size}=await compareTeams(meta.replayCheck.practice,{save,ctx},m=>status.textContent=m,signal);
guard();
const label=kind==='zone'?getMonName(id,meta)+' · '+(tier===7?'首次捕获':tier===6?'闪光捕获':tier?'精英 '+tier:'普通'):kind==='league'?id+' 联盟 · 精英 '+tier:kind==='bloc'?'方块首领 · '+getMonName(+ctx.day.boss,meta):'糖果工厂 · '+from+' 层起';
const metric=kind==='candy'?'通过 '+goal+' 层':kind==='bloc'?'到达第 '+(goal+1)+' 阶段':'胜率';
status.textContent=label+' · 自有 '+owned+' 只'+(id?'，可借 '+borrowed+' 只':'')+'。试算 '+count+' 组'+(borrowTeams?'（含借将 '+borrowTeams+' 组）':'')+'，入围队各 '+rows[0].n+' 局，含 Mega 的候选共 '+megaTeams+' 组。仅统计达标局常速耗时，全败按进度。只填队，不开战。'+note;
const modes=document.createElement('div');
list.before(modes);
for(const title of ['胜率优先','速度优先']){
const button=document.createElement('button');
button.textContent=title;
button.style.cssText='width:49%;padding:9px;border:none;border-radius:8px;color:white';
button.onclick=()=>renderRanking(button===modes.firstChild?rows:speedRows);
modes.appendChild(button);
}
function renderRanking(ranking){
list.replaceChildren();
for(const button of modes.children){
const active=(button===modes.firstChild)===(ranking===rows);
button.setAttribute('aria-pressed',String(active));
button.style.background=active?'#2064a3':'#354152';
}
for(const [idx,r] of ranking.entries()){
const team=r.ids.map(uid=>byUid.get(String(uid)));
const avg=kind==='candy'?' · 平均 '+r.avg.toFixed(1)+' 层':kind==='bloc'?' · 平均突破 '+r.avg.toFixed(2)+' 阶段':'';
const seconds=Math.round(r.secs);
const card=document.createElement('div');
card.style.cssText='border-top:1px solid #425470;margin-top:12px;padding-top:10px';
card.innerHTML=`<b style="color:#74e5bb">${idx+1}. ${metric} ${(100*r.rate).toFixed(1)}%${avg}</b><div>${r.wins?r.wins+' 局达标 · 平均 '+Math.floor(seconds/60)+'分'+seconds%60+'秒':'未达标 · 耗时 —'} · ${team.length}/${size} 只</div><div style="color:#c6d5ec;margin:5px 0">${team.map(m=>esc(name(m))).join(' · ')}</div><button style="background:#2064a3;color:white;padding:8px;border-radius:8px;border:none;width:100%">一键配队 ${idx+1}</button>`;
card.querySelector('button').onclick=async()=>{
modes.hidden=list.hidden=true;cancel.disabled=true;status.textContent='正在填写队伍…';
try{
guard();
const latest=readSave(meta.saveKey).mons;
if(team.some(m=>!m.lent&&!latest.some(x=>x.uid===m.uid&&x.id===m.id&&!x.lent)))throw Error('队员状态有变，请重新比较');
await fillComparison(pick,team,meta,guard);
close();
}catch(err){
if(err!==UG_CANCEL)status.textContent=err.message+'。已停止，请核对当前队伍。';
}finally{cancel.disabled=false}
};
list.appendChild(card);
}
}
renderRanking(rows);
}catch(err){if(err!==UG_CANCEL)status.textContent=err.message}
};
}
async function fillComparison(pick,team,meta,guard){
const slots=()=>[...pick.querySelectorAll('#evt-team .slot.filled')];
const ids=()=>slots().map(el=>el.dataset.uid).join(',');
if(pick.querySelectorAll('#evt-team .slot').length<team.length)throw Error('当前队伍容量变化');
clearPickerFilters(pick);
pick.querySelector('#evt-shiny.on')?.click();
const inp=pick.querySelector('#evt-search');
setSearchInput(inp,'');
const loan=team.find(m=>m.lent);
if(loan){
loanTab(pick,'lend');
const current=offeredCards.get(loan.uid);
if((!loanCell(pick,loan.uid)&&!slots().some(el=>el.dataset.uid===loan.uid))||
current && monSig(current)!==monSig(loan))throw Error('借将已变化，请重新比较');
}
loanTab(pick,'pc');
const original=slots();
let expected=ids();
for(let i=original.length-1;i>=0;i--){
guard();
if(ids()!==expected)throw Error('当前队员变化');
pointerTap(slots()[i]);
expected=original.slice(0,i).map(el=>el.dataset.uid).join(',');
if(!await waitDom(()=>ids()===expected,1200))throw Error('原队员未移出');
}
for(let i=0;i<team.length;i++){
const m=team[i];
guard();
loanTab(pick,m.lent?'lend':'pc');
const cell=m.lent?loanCell(pick,m.uid):await findPcCellByUid(m.uid,m,meta,guard);
guard();
if(ids()!==expected||!cell?.isConnected||cell.classList.contains('evt-lock'))throw Error(getMonName(m.id,meta)+' 当前不可选');
pointerTap(cell);
expected=team.slice(0,i+1).map(x=>x.uid).join(',');
if(!await waitDom(()=>ids()===expected,1200))throw Error('游戏未按顺序选入 '+getMonName(m.id,meta));
}
guard();loanTab(pick,'pc');setSearchInput(inp,'');
}
const styleEl =document.createElement('style');
styleEl.textContent =`
      #puh-fab{position:fixed;z-index:999990;display:inline-flex;align-items:center;gap:4px;padding:8px 12px;border-radius:999px;background:linear-gradient(135deg,#1f2937,#0f172a);color:#fde047;border:1.5px solid #f59e0b;font:700 13px/1 -apple-system,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.45);cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none;-webkit-tap-highlight-color:transparent;transition:border-color .2s,box-shadow .2s}
      #puh-fab.dragging{cursor:grabbing;opacity:.86;transform:scale(1.04)}
      #puh-fab.alert{border-color:#22c55e;box-shadow:0 0 0 3px rgba(34,197,94,.35),0 4px 16px rgba(0,0,0,.55);color:#86efac}
      #puh-fab.danger{border-color:#ef4444;box-shadow:0 0 0 3px rgba(239,68,68,.45),0 4px 16px rgba(0,0,0,.6);color:#fca5a5}
      #puh-trade-warning{position:fixed;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:2147483646;width:min(88vw,430px);padding:9px 12px;border-radius:10px;background:#332514;color:#fde68a;border:1px solid #eab308;font:600 13px/1.5 sans-serif;pointer-events:none}
      #puh-toast{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:999992;max-width:min(540px,94vw);background:linear-gradient(135deg,#0f172a,#1e293b);color:#f8fafc;border:1.5px solid #facc15;border-radius:12px;padding:9px 12px;box-shadow:0 8px 24px rgba(0,0,0,.55);font:12.5px/1.45 -apple-system,sans-serif;display:none;align-items:center;gap:10px}
      #puh-toast.show{display:flex}
      #puh-mask{position:fixed;inset:0;z-index:999995;background:rgba(6,10,20,.72);display:none;align-items:center;justify-content:center;padding:8px;backdrop-filter:blur(3px)}
      #puh-mask.open{display:flex}
      #puh-panel{width:min(700px,96vw);max-height:88vh;display:flex;flex-direction:column;background:#111827;color:#e5e7eb;border:1px solid #374151;border-radius:14px;overflow:hidden;font:13px -apple-system,sans-serif}
      .puh-head{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:10px 12px;background:#1f2937;border-bottom:1px solid #374151}
      .puh-title{font-weight:800;font-size:14px;color:#facc15;display:flex;align-items:center;gap:6px;white-space:nowrap}
      .puh-subpill{font-size:11px;padding:2px 7px;border-radius:999px;background:#374151;color:#d1d5db;font-weight:600}
      .puh-btn{background:#374151;color:#f3f4f6;border:1px solid #4b5563;border-radius:8px;padding:5px 9px;min-height:24px;min-width:24px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:3px;font-size:12px;font-weight:600;cursor:pointer}
      .puh-btn:hover{background:#4b5563}
      .puh-btn.sm{min-height:24px;min-width:24px;padding:3px 7px;font-size:11.5px;line-height:1.2;border-radius:6px}
      .puh-tabs{display:grid;grid-template-columns:repeat(7,1fr);background:#0f172a;border-bottom:1px solid #374151}
      @media(max-width:640px){.puh-tabs{grid-template-columns:repeat(4,1fr)}}
      .puh-tab{flex:1;padding:9px 2px;text-align:center;font-weight:700;font-size:12px;color:#9ca3af;background:0 0;border:none;border-bottom:2px solid transparent;cursor:pointer}
      .puh-tab.on{color:#facc15;border-bottom-color:#facc15;background:rgba(250,204,21,.06)}
      .puh-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;background:#161f30;border-bottom:1px solid #263145;font-size:12px}
      .puh-chk{display:inline-flex;align-items:center;gap:5px;min-height:24px;padding:2px 0;box-sizing:border-box;cursor:pointer;color:#d1d5db}
      .puh-body{padding:11px 12px;overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1}
      .puh-card{background:#1b2436;border:1px solid #2e3b52;border-radius:10px;padding:10px 11px;margin-bottom:10px}
      .puh-egg-focus{background:#111827;border-left:3px solid;padding:9px 10px;border-radius:6px;line-height:1.65}
      .puh-egg-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0 4px;margin-top:5px;border-top:1px solid #334155;font-size:12px;line-height:1.5}
      .puh-egg-row>div:last-child{text-align:right}
      .puh-egg-row small,.puh-egg-focus small{display:block;color:#a8b7cc;font-size:11px}
      .puh-card.hl{border-color:#f59e0b}
      .puh-card.hit{border-color:#22c55e;background:rgba(34,197,94,.07)}
      .puh-card-hd{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;flex-wrap:wrap}
      .puh-card-title{font-weight:800;font-size:13px;color:#f9fafb;display:flex;align-items:center;gap:5px;flex-wrap:wrap}
      .puh-badge{display:inline-block;padding:2px 7px;border-radius:6px;font-size:11px;font-weight:700;white-space:nowrap}
      .puh-badge.good{background:rgba(34,197,94,.18);color:#4ade80;border:1px solid rgba(34,197,94,.35)}
      .puh-badge.warn{background:rgba(245,158,11,.18);color:#fbbf24;border:1px solid rgba(245,158,11,.35)}
      .puh-badge.bad{background:rgba(239,68,68,.18);color:#f87171;border:1px solid rgba(239,68,68,.35)}
      .puh-badge.info{background:rgba(59,130,246,.18);color:#60a5fa;border:1px solid rgba(59,130,246,.35)}
      .puh-badge.gold{background:rgba(250,204,21,.2);color:#fde047;border:1px solid rgba(250,204,21,.45)}
      .puh-badge.mega{background:linear-gradient(135deg,rgba(236,72,153,.28),rgba(99,102,241,.28));color:#f9a8d4;border:1px solid rgba(236,72,153,.5)}
      .puh-mon-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
      @media(max-width:480px){.puh-mon-grid{grid-template-columns:1fr}}
      .puh-mon{background:#111827;border:1px solid #2d3748;border-radius:8px;padding:7px 8px;display:flex;flex-direction:column;gap:3px}
      .puh-mon-top{display:flex;align-items:center;justify-content:space-between;gap:4px;font-weight:700;color:#f3f4f6}
      .puh-mon-meta{font-size:11px;color:#9ca3af;display:flex;flex-wrap:wrap;gap:4px;align-items:center}
      .puh-type{font-size:10px;padding:1px 5px;border-radius:4px;color:#fff;font-weight:700}
      .puh-note{font-size:11.5px;color:#9ca3af;margin-top:6px;line-height:1.45}
      .puh-sec-hd{font-weight:800;font-size:13px;color:#fde047;margin:12px 0 8px;display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
      .puh-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;background:#111827;border:1px solid #273244;border-radius:8px;margin-bottom:6px}
      .puh-bar-wrap{height:7px;background:#0f172a;border-radius:99px;overflow:hidden;margin-top:4px}
      .puh-bar-fill{height:100%;background:linear-gradient(90deg,#3b82f6,#22c55e);border-radius:99px}
      .puh-sel,.puh-inp{background:#111827;color:#f3f4f6;border:1px solid #4b5563;border-radius:6px;padding:4px 7px;min-height:24px;box-sizing:border-box;font-size:12px}
      .puh-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;background:#111827;border:1px solid #374151;border-radius:999px;font-size:11.5px}
      .puh-sugs{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
      details.puh-det{margin-top:8px;font-size:11.5px;color:#9ca3af}
      details.puh-det summary{cursor:pointer;color:#60a5fa;font-weight:600;min-height:24px;line-height:24px;padding:1px 2px;border-radius:4px;box-sizing:border-box}
      #puh-fab:focus-visible,#puh-fab.alert:focus-visible,#puh-fab.danger:focus-visible,#puh-panel :is(button,input,select,summary,a,[tabindex]):focus-visible,#puh-toast button:focus-visible,#puh-team-compare:focus-visible,[aria-label="配队比较"] button:focus-visible{outline:2px solid #facc15;outline-offset:2px;box-shadow:0 0 0 2px #0f172a}
      #puh-panel .puh-tab:focus-visible{outline-offset:-2px;box-shadow:inset 0 0 0 3px #0f172a}
    `;
document.head.appendChild(styleEl);
const fab =document.createElement('button');
fab.id ='puh-fab';
let lastFabKey ='';
const setFabLabel =(txt,isAlert =false,isDanger =false)=>{
const alertOn =!!(isAlert && !isDanger),dangerOn =!!isDanger;
const key =`${txt}|${alertOn ? 1:0}|${dangerOn ? 1:0}`;
if(key === lastFabKey)return;
lastFabKey =key;
fab.innerHTML =`<span style="opacity:.55;font-size:10px;letter-spacing:-1px">⋮⋮</span>${txt}`;
fab.classList.toggle('alert',alertOn);
fab.classList.toggle('danger',dangerOn);
};
setFabLabel('⛏️ 助手',false);
document.body.appendChild(fab);
const toast =document.createElement('div');
toast.id ='puh-toast';
document.body.appendChild(toast);
(function enableDrag(el,onTap){
const clamp =(x,y)=>{
const r =el.getBoundingClientRect(),w =r.width || 88,h =r.height || 34;
return{x:Math.min(Math.max(6,window.innerWidth - w - 6),Math.max(6,Math.round(x))),y:Math.min(Math.max(6,window.innerHeight - h - 6),Math.max(6,Math.round(y)))};
};
const setPos =(x,y,save)=>{
const p =clamp(x,y);
el.style.left =p.x + 'px';el.style.top =p.y + 'px';el.style.right ='auto';el.style.bottom ='auto';
if(save){try{localStorage.setItem(FAB_POS_KEY,JSON.stringify(p));}catch{}}
};
let saved =null;try{saved =JSON.parse(localStorage.getItem(FAB_POS_KEY));}catch{}
if(saved && Number.isFinite(saved.x)&& Number.isFinite(saved.y))setPos(saved.x,saved.y,false);
else setPos(window.innerWidth - 102,Math.max(60,window.innerHeight - 130),false);
let dragging =false,moved =false,sx =0,sy =0,ox =0,oy =0;
const start =(cx,cy)=>{const r =el.getBoundingClientRect();dragging =true;moved =false;sx =cx;sy =cy;ox =r.left;oy =r.top;};
const move =(cx,cy,ev)=>{
if(!dragging)return;
const dx =cx - sx,dy =cy - sy;
if(!moved && Math.hypot(dx,dy)> 6){moved =true;el.classList.add('dragging');}
if(moved){if(ev?.cancelable)ev.preventDefault();setPos(ox + dx,oy + dy,false);}
};
const end =()=>{
if(!dragging)return;
dragging =false;el.classList.remove('dragging');
if(moved){const r =el.getBoundingClientRect();setPos(r.left,r.top,true);}
else onTap();
};
el.addEventListener('touchstart',e =>{if(e.touches.length === 1)start(e.touches[0].clientX,e.touches[0].clientY);},{passive:true});
window.addEventListener('touchmove',e =>{if(dragging && e.touches.length === 1)move(e.touches[0].clientX,e.touches[0].clientY,e);},{passive:false});
el.addEventListener('touchend',e =>{
if(dragging && e.cancelable)e.preventDefault();
end();
},{passive:false});
window.addEventListener('touchcancel',end,{passive:true});
el.addEventListener('mousedown',e =>{if(e.button === 0)start(e.clientX,e.clientY);});
window.addEventListener('mousemove',e => move(e.clientX,e.clientY,e));
window.addEventListener('mouseup',end);
window.addEventListener('resize',()=>{const r =el.getBoundingClientRect();setPos(r.left,r.top,false);});
})(fab,()=>{
if(ugDispatchState.busy){
if(!ugDispatchState.priority && !autoState.activeJob)toast.classList.add('show');
return;
}
mask.classList.add('open');renderAll(false);
});
const mask =document.createElement('div');
mask.id ='puh-mask';
mask.innerHTML =`<div id="puh-panel">
      <div class="puh-head">
        <div class="puh-title">⛏️ 地下助手 <span style="font-size:11px;color:#93c5fd">v3.16.9</span> <span id="puh-quota" class="puh-subpill">加载中</span></div>
        <div style="display:flex;gap:5px"><button class="puh-btn" id="puh-refresh">🔄 重算</button><button class="puh-btn" id="puh-close">✕</button></div>
      </div>
      <div class="puh-tabs">
        <button class="puh-tab on" data-tab="dispatch">🚀 发车</button>
        <button class="puh-tab" data-tab="raid">✨ 团战</button>
        <button class="puh-tab" data-tab="shiny">🎯 路闪</button>
        <button class="puh-tab" data-tab="egg">🥚 蛋闪</button>
        <button class="puh-tab" data-tab="mega">🔮 Mega</button>
        <button class="puh-tab" data-tab="fossil">🦴 化石</button>
        <button class="puh-tab" data-tab="slots">🎰 机台</button>
      </div>
      <div class="puh-bar" id="puh-ug-bar">
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <label class="puh-chk"><input type="checkbox" id="puh-excl-team"> 排除冒险队</label>
          <label class="puh-chk"><input type="checkbox" id="puh-loans"> 允许借将</label>
          <label class="puh-chk"><input type="checkbox" id="puh-reserve" checked> 全局留主力</label>
          <label class="puh-chk"><input type="checkbox" id="puh-highmode" checked> 冲高层红利</label>
          <label class="puh-chk">⏱ 单趟上限 <select id="puh-max-dur" class="puh-sel"><option value="120">2小时</option><option value="180">3小时</option><option value="240">4小时</option><option value="0">不限</option></select></label>
        </div>
        <span id="puh-clock" style="color:#9ca3af"></span>
      </div>
      <div class="puh-body" id="puh-body"></div>
    </div>`;
document.body.appendChild(mask);
const ugCfgInit =loadUgCfg();
let lastToastKey ='';
const renderToast =(key,html,bind)=>{
if(key !== lastToastKey){
lastToastKey =key;
toast.innerHTML =html;
if(typeof bind === 'function')bind();
}
if(!toast.classList.contains('show'))toast.classList.add('show');
};
const hideToast =()=>{
if(toast.classList.contains('show'))toast.classList.remove('show');
};
const state ={tab:'dispatch',useLoans:false,exclTeam:false,useReserve:true,highMode:true,maxRunMins:ugCfgInit.maxRunMins,customTheme:null};
const maxDurSel =document.getElementById('puh-max-dur');
if(maxDurSel)maxDurSel.value =String(state.maxRunMins);
const typePills =ts =>(ts || []).map(t => `<span class="puh-type" style="background:${TYPE_COLOR[t] || '#6b7280'}">${TYPE_CN[t] || t}</span>`).join('');
const matchupTags =ev =>{
if(!ev)return '';
const dc =ev.defMult <= 0.85 ? '#4ade80':(ev.defMult >= 1.45 ? '#f87171':'#9ca3af');
const q4 =ev.hasQuadThemeWeak ? '<span style="color:#ef4444;font-weight:700">⚠4×弱</span>':'';
const bd =ev.weakFrac === 0 ? '<span style="color:#4ade80;font-weight:700">🛡️零弱点</span>':(ev.weakFrac >= 0.4 ? `<span style="color:#f87171;font-weight:700">⚠弱${Math.round(ev.weakFrac * 100)}%</span>`:'');
const hm =ev.isHome ? '<span style="color:#fde047;font-weight:700">★本命</span>':'';
return `<span>攻${ev.atkMult.toFixed(1)}×</span> <span style="color:${dc}">防${ev.defMult.toFixed(1)}×</span> ${q4} ${bd} ${hm}`;
};
const monCard =(m,meta,extra ='',stTag ='')=>{
const d =resolveDex(m.id,meta)||{types:[]};
const upK =m.taste?.h ? Object.entries(m.taste.up ||{}).sort((a,b)=> b[1] - a[1])[0]?.[0]:null;
const taste =upK ? `<span style="color:#60a5fa">+${STAT_CN[upK]}</span>/<span style="color:#f87171">-${STAT_CN[m.taste.h]}</span>`:'';
const megaTag =d.mega ? '<span class="puh-badge mega" style="padding:0 4px;font-size:10px">M</span>':'';
return `<div class="puh-mon"><div class="puh-mon-top"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${m.shiny ? '✨':''}${esc(getMonName(m.id,meta))}</span><span style="font-size:11px;flex-shrink:0">Lv.${m.level || 1} <span style="color:#c084fc">R${toRoman(m.rank || 0)}</span></span></div><div class="puh-mon-meta">${m.lent?'<b style="color:#fcd34d">借将</b> ':''}${megaTag}${typePills(d.types)}${taste}${stTag}${extra}</div></div>`;
};
const fmtMin =ms => ms <= 0 ? '可立即收菜':(Math.ceil(ms / 60000)>= 60 ? `${Math.floor(Math.ceil(ms / 60000)/ 60)}h ${Math.ceil(ms / 60000)% 60}m`:`${Math.ceil(ms / 60000)} 分钟`);
function eligibleFossils(save,meta){
const loot =meta.rawCfg.UNDERGROUND.LOOT;
const owned =new Set(Object.keys(save.dex ||{}).filter(id=>save.dex[id]).map(id=>meta.rootOf(+id)));
const items =[];
for(const [reg,list] of Object.entries(loot.FOSSILS)){
if(!regionUnlocked(save,meta,reg))continue;
for(const [id,lv] of list){
if(!loot.FOSSIL_AFTER?.includes(reg)|| owned.has(meta.rootOf(id)))items.push({id,lv,reg});
}
}
return items;
}
function fossilBatches(save,meta,now){
const ug =meta.rawCfg.UNDERGROUND,eligible =eligibleFossils(save,meta);
return(save.under?.slots || []).map((sl,i)=>{
const res =sl.res ||{},from =sl.from || 1,at =res.at || [];
const minSlow =Math.min(...ug.WALL_SLOW);
const max =Math.min(res.floors || 0,ug.FLOORS,at.length,res.loot?.length || 0);
const items =[];
for(let f=from;f<=max;f++){
const minSteps=Math.floor(ug.FLOOR_EXTRA+ugWallMs(ug,from,f)*minSlow/ug.STEP_MS);
if(at[f-1]-(f>from ? at[f-2]:0)< minSteps)break;
if(sl.recalled != null && at[f-1] >(sl.recalled-sl.start)/ug.STEP_MS)break;
for(const item of res.loot[f-1] || []){
if(item?.k !== 'fossil' ||(item.guard && f%ug.GUARD_EVERY))continue;
if(!eligible.some(x=>x.reg===item.reg && x.id===item.id && x.lv===item.lv))continue;
items.push({...item,floor:f});
}
}
return{bay:(sl.bay ?? i)+1,ready:sl.recalled != null || sl.end<=now,end:sl.end,items};
}).filter(b=>b.items.length);
}
const FOSSIL_COUNTDOWN_CACHE_MAX =64;
const fossilCountdownCache =new Map();
function fossilCountdown(seed,start,rate,maxScan=50000){
const cacheKey =`${seed}|${start}|${rate}|${maxScan}`;
const cached =fossilCountdownCache.get(cacheKey);
if(cached){
fossilCountdownCache.delete(cacheKey);
fossilCountdownCache.set(cacheKey,cached);
return cached;
}
const doubledRate =2*rate;
let normal =null,doubled =null;
for(let i=0;i<maxScan;i++){
const roll =fixedRoll(seed,'fossil',start+i);
if(doubled===null && roll<doubledRate)doubled =i+1;
if(roll<rate){normal =i+1;break;}
}
const res ={normal,doubled};
if(fossilCountdownCache.size >= FOSSIL_COUNTDOWN_CACHE_MAX)fossilCountdownCache.delete(fossilCountdownCache.keys().next().value);
fossilCountdownCache.set(cacheKey,res);
return res;
}
function fossilForecast(save,meta,now=Date.now()){
const seed =getSeedKey(save),start =Number.isFinite(save.fossilN)? save.fossilN:0;
const rate =meta.rawCfg.SHINY_RATE,pool =meta.rawCfg.UNDERGROUND.LOOT.FOSSILS;
const done =Object.keys(pool).filter(k=>isRegionShinyDone(meta.regions.find(r=>r.key===k),save,meta));
const batches =fossilBatches(save,meta,now),orders =[];
const rolls =Array.from({length:batches.reduce((n,b)=>n+b.items.length,0)},(_,i)=>fixedRoll(seed,'fossil',start+i));
const seen =new Set(Object.keys(save.dex ||{}).filter(id=>save.dex[id] && !meta.dex[id]?.mega).map(id=>baseOfId(+id,meta.dex)));
const gaps ={};
for(const r of meta.regions)if(pool[r.key]){
gaps[r.key] =Object.values(meta.dex).filter(d=>d.id===d.num && d.id>=r.dex[0] && d.id<=r.dex[1] && !seen.has(d.id)).length;
}
function visit(order,rest){
if(rest.length){
for(const b of rest)visit([...order,b],rest.filter(x=>x!==b));
return;
}
if(!order.length)return;
const hits =[],missing =new Set(),added =new Set(),left ={...gaps};
let index =0;
for(const b of order)for(const item of b.items){
if(rolls[index++] < rate*(left[item.reg]===0?2:1)){
hits.push({...item,bay:b.bay,index});
if(!save.dex?.[item.id]?.shiny)missing.add(item.id);
}
if(!seen.has(item.id)&& !added.has(item.id)){
added.add(item.id);left[item.reg]--;
}
}
orders.push({order,hits,newCount:missing.size});
}
visit([],batches);
orders.sort((a,b)=>b.newCount-a.newCount || b.hits.length-a.hits.length ||
Number(b.order[0].ready)-Number(a.order[0].ready)|| a.order[0].end-b.order[0].end);
const{normal,doubled}=fossilCountdown(seed,start,rate,50000);
return{start,done,batches,orders,rate,normal,doubled};
}
function renderFossilTab(body,save,meta){
const fc =fossilForecast(save,meta),best =fc.orders[0];
const counter =n=>n == null ? '未来 5 万个内未命中':`第 ${n} 个 · 先领 ${n-1} 个`;
const path =o=>o.order.map(b=>`槽 ${b.bay}${b.ready?'':'（等结束）'}`).join(' → ');
const hits =o=>o.hits.map(x=>`第 ${x.index} 个 · 槽 ${x.bay} 第 ${x.floor} 层 ✨${esc(getMonName(x.id,meta))}`).join('<br>');
body.innerHTML =`<div class="puh-card">
        <div class="puh-card-hd"><div class="puh-card-title">🦴 化石闪光倒计时</div><button class="puh-btn sm" id="puh-f-update">更新存档</button></div>
        <div class="puh-note">已领取 ${fc.start} 个 · 下一枚算第 1 个 · 各地区共用计数</div>
        <div class="puh-row">普通地区（1/${Math.round(1/fc.rate)}）<b>${counter(fc.normal)}</b></div>
        <div class="puh-row">满图鉴地区（1/${Math.round(.5/fc.rate)}）<b>${counter(fc.doubled)}</b></div>
        <div class="puh-note">享受双倍的化石来源地区 · ${fc.done.map(k=>esc(REGION_CN[k]||k)).join('、')|| '暂无'}。星桃果不影响化石。</div>
        </div><div class="puh-card">
        <div class="puh-card-title">领取建议</div>
        ${!best ? '<div class="puh-note">当前队伍没有可预览的化石。</div>':
best.hits.length ? `<div class="puh-note"><b style="color:#4ade80">${path(best)}</b><br>${hits(best)}</div>`:
'<div class="puh-note">当前几队无论按哪种顺序领取都不出闪，可按完成时间领取。</div>'}
        ${fc.orders.length>1 && best.hits.length ? `<details class="puh-det"><summary>比较全部领取顺序</summary>${fc.orders.map(o=>`<div class="puh-note">${path(o)}<br>${hits(o)||'无闪光'}</div>`).join('')}</details>`:''}
        <div class="puh-note">优先补齐缺失闪光，其次比较闪光总数。按整队领取顺序逐枚更新图鉴和倍率，队内顺序固定。召回、图鉴集齐或领取后请更新。</div></div>
        ${fc.batches.map(b=>`<div class="puh-card"><div class="puh-card-title">槽 ${b.bay} · ${b.ready?'可领取':'还需 '+fmtMin(b.end-Date.now())} · ${b.items.length} 个化石</div>
          ${b.items.map(x=>`<div class="puh-note">第 ${x.floor} 层 · ${esc(getMonName(x.id,meta))} · ${esc(REGION_CN[x.reg]||x.reg)} 当前 ${fc.done.includes(x.reg)?'2×':'1×'}</div>`).join('')}</div>`).join('')}`;
body.querySelector('#puh-f-update').onclick =()=>renderFossilTab(body,readSave(meta.saveKey),meta);
}
function parseSlotsGame(text){
const start =text.indexOf('seven:{pay:');
if(start<0 || !text.includes('fixedRoll("slot"'))return null;
const src =text.slice(start,start+1600);
const reels =src.match(/\["seven [a-z ]+","[a-z ]+","[a-z ]+"\]/);
if(!reels)return null;
const strips =JSON.parse(reels[0]).map(s=>s.split(' '));
const pay =Object.fromEntries([...src.matchAll(/(\w+):\{pay:(\d+),/g)].map(m=>[m[1],+m[2]]));
const lines =[...src.matchAll(/rows:\[([012]),([012]),([012])\]/g)].map(m=>m.slice(1).map(Number));
const pair =src.match(/\}\},[\w$]+=(\d+),[\w$]+=(\d+),[\w$]+=\["seven /);
if(!pair || lines.length!==5 || strips.some(s=>s.length!==strips[0].length || s.some(k=>!pay[k])))return null;
return{strips,pay,lines,pairs:{berry:+pair[1],koki:+pair[2]}};
}
function slotSpin(game,seed,key,index,mult){
const s0 =game.strips[0],s1 =game.strips[1],s2 =game.strips[2];
const len =s0.length,maxStop =len - 1;
const rollKey =key + ':' + index;
let st0 =Math.floor(fixedRoll(seed,'slot',rollKey,0)*len);
let st1 =Math.floor(fixedRoll(seed,'slot',rollKey,1)*len);
let st2 =Math.floor(fixedRoll(seed,'slot',rollKey,2)*len);
if(st0 > maxStop)st0 =maxStop;
if(st1 > maxStop)st1 =maxStop;
if(st2 > maxStop)st2 =maxStop;
let total =0;
const wins =[];
const lines =game.lines,pay =game.pay,pairs =game.pairs;
for(let li =0;li < lines.length;li++){
const line =lines[li];
const x =s0[(st0 + line[0])% len];
const y =s1[(st1 + line[1])% len];
if(x !== y)continue;
const z =s2[(st2 + line[2])% len];
if(y === z){wins.push(x);total += pay[x];}
else if(pairs[x]){wins.push(x + '2');total += pairs[x];}
}
return{wins,pay:total*mult};
}
function slotForecast(game,save,mult){
const key =mult+'x3',seed =getSeedKey(save);
const start =Math.max(0,Math.floor(+save.casino?.n?.sq?.[key] || 0));
let cache =slotForecastCache.get(game);
if(!cache){
cache =new Map();
slotForecastCache.set(game,cache);
}
const cacheKey =`${mult}|${start}|${seed}`;
const cached =cache.get(cacheKey);
if(cached){
cache.delete(cacheKey);
cache.set(cacheKey,cached);
return cached;
}
const result ={mult,start,next:[]};
for(let i =0;i < 10;i++){
const spin =slotSpin(game,seed,key,start+i,mult);
result.next.push(spin);
if(!result.seven && spin.wins.includes('seven'))result.seven ={after:i+1,pay:spin.pay};
if(!result.bar && spin.wins.includes('bar'))result.bar ={after:i+1,pay:spin.pay};
}
if(!result.seven || !result.bar){
const s0 =game.strips[0],s1 =game.strips[1],s2 =game.strips[2];
const len =s0.length,maxStop =len - 1;
const lines =game.lines,pay =game.pay,pairs =game.pairs;
const lineCount =lines.length;
for(let i =10;i < 50000;i++){
const rollKey =key + ':' +(start + i);
let st0 =Math.floor(fixedRoll(seed,'slot',rollKey,0)*len);
let st1 =Math.floor(fixedRoll(seed,'slot',rollKey,1)*len);
let st2 =Math.floor(fixedRoll(seed,'slot',rollKey,2)*len);
if(st0 > maxStop)st0 =maxStop;
if(st1 > maxStop)st1 =maxStop;
if(st2 > maxStop)st2 =maxStop;
let hitSeven =false,hitBar =false;
for(let li =0;li < lineCount;li++){
const line =lines[li];
const x =s0[(st0 + line[0])% len];
if(x !== 'seven' && x !== 'bar')continue;
if(x === s1[(st1 + line[1])% len] && x === s2[(st2 + line[2])% len]){
if(x === 'seven')hitSeven =true;
else hitBar =true;
}
}
if((hitSeven && !result.seven)||(hitBar && !result.bar)){
let total =0;
for(let li =0;li < lineCount;li++){
const line =lines[li];
const x =s0[(st0 + line[0])% len];
const y =s1[(st1 + line[1])% len];
if(x !== y)continue;
const z =s2[(st2 + line[2])% len];
if(y === z)total += pay[x];
else if(pairs[x])total += pairs[x];
}
const spinPay =total * mult;
if(hitSeven && !result.seven)result.seven ={after:i+1,pay:spinPay};
if(hitBar && !result.bar)result.bar ={after:i+1,pay:spinPay};
if(result.seven && result.bar)break;
}
}
}
if(cache.size >= SLOT_FORECAST_CACHE_MAX)cache.delete(cache.keys().next().value);
cache.set(cacheKey,result);
return result;
}
const slotForecastCache =new WeakMap();
const SLOT_FORECAST_CACHE_MAX =64;
function renderSlotsTab(body,save,meta){
if(!meta.slotsGame){
body.innerHTML ='<div class="puh-card">未识别当前版本的老虎机转轴和赔率，无法预测。</div>';
return;
}
const list =[1,5,10,50,100,250].map(mult=>slotForecast(meta.slotsGame,save,mult));
const prize =x=>x ? `第 ${x.after} 次 · ${x.pay.toLocaleString()} 代币`:'5 万次内未出现';
const names ={seven:'777',bar:'BAR',berry:'树果',koki:'大舌贝',pika:'皮卡丘',magneti:'小磁怪',psy:'可达鸭',berry2:'双树果',koki2:'双大舌贝'};
body.innerHTML =`<div class="puh-card"><div class="puh-card-hd"><div class="puh-card-title">🎰 游戏厅 · 五线老虎机</div>
        <button class="puh-btn sm" id="puh-s-update">更新存档</button></div>
        <div class="puh-note">每档从下一次开始数，倍率间独立。奖励为当次所有中奖线合计。游戏存档有几秒延迟，请在停转并保存后更新。这里只预览，不操作机台。</div></div>
        ${list.map(v=>`<div class="puh-card"><div class="puh-card-hd"><div class="puh-card-title">×${v.mult} 倍</div><span class="puh-badge info">已转 ${v.start} 次</span></div>
          <div class="puh-row"><b style="color:#fde047">777</b>${prize(v.seven)}</div>
          <div class="puh-row"><b style="color:#93c5fd">BAR</b>${prize(v.bar)}</div>
          <details class="puh-det"><summary>未来 10 次奖励</summary>${v.next.map((x,i)=>`<div class="puh-row"><span>第 ${i+1} 次 · ${x.wins.map(k=>names[k]||esc(k)).join(' + ')||'未中奖'}</span><b>${x.pay} 代币</b></div>`).join('')}</details></div>`).join('')}`;
body.querySelector('#puh-s-update').onclick =()=>renderSlotsTab(body,readSave(meta.saveKey),meta);
}
function renderShinyTab(body,save,meta){
const cfg =loadShinyCfg();
const ctx =makeRouteCtx(save,meta);
const fc =computeShinyForecast(save,meta,cfg,null,cfg.autoSwitch ? switchWildN(save):getWildN(save),ctx);
shinyWatchCache.forecast =fc;
shinyWatchCache.key =shinyWatchCacheKey(save,meta,cfg,ctx,fc.capture);
const starfCount =save.items?.['starf-berry'] || 0;
const shinyBuffUntil =fc.capture.starf ? save.buffs.shiny.until:0;
const shinyBuffLeft =shinyBuffUntil > Date.now()? fmtMin(shinyBuffUntil - Date.now()):'未开启';
const curCh =meta.storyData.chapters[save.adv?.chapter ?? 0];
const berryNames ={'nanab-berry':'蕉香果','bluk-berry':'墨莓果','cheri-berry':'樱子果','pomeg-berry':'榴石果',
'razz-berry':'蔓莓果','golden-razz-berry':'金色蔓莓果','enigma-berry':'谜芝果'};
const now =Date.now();
const buffs =['rare','dex','capture','horde'].filter(k=>activeBerry(save,meta,k,now)).map(k=>{
const b =save.buffs[k],def =activeBerry(save,meta,k,now);
const effect =k === 'horde' ? '群战率':k === 'capture' ? '捕获率':k === 'dex' ? '未登记权重':
def.only ? '仅常见':def.tier === 'rare' ? '稀有权重':'少见权重';
return `<span class="puh-badge info">${esc(berryNames[b.key] || b.key)} · ${effect}${def.only ? '':'×'+def.mult} · ${fmtMin(b.until-Date.now())}</span>`;
}).join('');
const chipsHtml =cfg.targets.length
? cfg.targets.map((id,i)=> `<span class="puh-chip"><b>#${i + 1}</b> ${esc(getMonName(id,meta))}<small style="color:#9ca3af">#${id}</small>${i > 0 ? `<button class="puh-btn sm" data-sh-up="${i}">↑</button>`:''}${i < cfg.targets.length - 1 ? `<button class="puh-btn sm" data-sh-dn="${i}">↓</button>`:''}<button class="puh-btn sm" data-sh-del="${i}" style="color:#f87171">✕</button></span>`).join('')
:'<span style="font-size:12px;color:#9ca3af">未设置优先级目标（下方搜索添加后将自动筛出命中路线与切图窗口）</span>';
const tierBadge =(tier,needBerry,done)=>{
if(tier === 1)return '<span class="puh-badge good">1× 裸闪(免果必闪)</span>';
if(tier === 2)return done ? '<span class="puh-badge good">2× 满图鉴免果</span>':'<span class="puh-badge warn">2× 需吃闪光果</span>';
return needBerry === 1 ? '<span class="puh-badge warn">4× 满图鉴+闪光果</span>':'<span class="puh-badge bad">4× 需满图鉴+果</span>';
};
const renderHitCard =h =>{
const rt =h.route;
const winLo =Math.max(fc.curN,h.n - rt.kEnd);
const winHi =h.n - rt.kStart;
const toWin =Math.max(0,winLo - fc.curN);
const isFirst =rt.kStart === 0;
const inWarn =toWin <= cfg.warnBefore;
const winTxt =winLo === winHi ? `wildN = ${winLo}`:`wildN ${winLo} ~ ${winHi}（${rt.wildCount}步宽窗）`;
const priTag =h.mode === 'custom'
? `<span class="puh-badge gold">优先 #${h.pri}</span>`
:h.mode === 'trade' ? '<span class="puh-badge gold">可留交易闪</span>'
:h.mode === 'fallback' ? '<span class="puh-badge info">补抓其他闪光</span>'
:'<span class="puh-badge good">🆕 未拥有闪光</span>';
return `<div class="puh-card${inWarn ? ' hit':(h.pri === 1 ? ' hl':'')}">
          <div class="puh-card-hd">
            <div class="puh-card-title">
              ${priTag}
              <span>✨ ${esc(getMonName(h.id,meta))}${h.myth ? ' (幻兽)':''} · ${h.initial ? '初始形态':'进化形态'} · 阶段概率 ${(h.prob*100).toFixed(1)}%</span>
              ${isFirst ? '<span class="puh-badge good">★首草丛(稳)</span>':`<span class="puh-badge info">前置${rt.kStart}野怪</span>`}
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${tierBadge(h.tier,h.needBerry,h.done)}
              <span class="puh-badge ${inWarn ? 'good':'info'}">距闪光 ${h.dist} 场</span>
            </div>
          </div>
          <div style="font-size:12.5px;color:#e5e7eb">
            📍 <b>${esc(rt.regName)} · ${esc(rt.chName)}</b>（第${rt.chIdx + 1}章）→ <b>${esc(rt.routeName)}</b>
          </div>
          <div class="puh-note">按随机进化概率合计，可抓形态占 <b>${pct(h.success)}</b>${h.targetChance<h.success-1e-9?' · 其中本优先级占 '+pct(h.targetChance):''}</div>
          <div class="puh-note"><b style="color:${h.berry?'#fbbf24':'#4ade80'}">${h.berry?(h.rate===h.current?'计划续用 ':'计划吃 ')+catchBerries[h.berry]+' · '+pct(h.rate):'当前判定通过 · '+pct(h.rate)}</b> · 门槛约 ${pct(h.threshold)}
            ${h.needsBoost ? '<b style="color:#fbbf24"> · 捕获加成需持续到投球</b>':''}
            ${h.options.length > 1 ? '<br>按计划倍率投球 · '+h.options.filter(x=>x.p>0).map(x=>{
if(x.skip)return esc(getMonName(x.id,meta))+'（出现 '+pct(x.p)+'，'+esc(x.skip)+'）';
const rate =wildCatchRate(x.id,meta,h.berry ? meta.rawCfg.BUFF_BERRIES[h.berry].mult:fc.capture.boost);
return esc(getMonName(x.id,meta))+'（出现 '+pct(x.p)+'，捕获率 '+pct(rate)+'）'+(catchRoll(fc.seedKey,h.n)<Math.pow(rate,.25)?'✓':'✗');
}).join(' · '):''}
          </div>
          <div class="puh-note">
            🎯 目标 <code>wildN = ${h.n}</code> · 建议切图窗口：<b>${winTxt}</b>（${toWin === 0 ? '<span style="color:#4ade80;font-weight:700">已进窗口！</span>':`还差 <b>${toWin}</b> 场进窗`}）
            ${h.needBerry === 1 ? ' · <b style="color:#fbbf24">🍓 需开启星桃果(Baie Frista)</b>':' · <span style="color:#4ade80">无需闪光果</span>'}
          </div>
        </div>`;
};
const renderAllCard =pt =>{
const cp =pt.curPreview;
const tTag =pt.tier === 1 ? '<span class="puh-badge good">1× 裸闪</span>':(pt.tier === 2 ? '<span class="puh-badge info">2× 满图鉴/果</span>':'<span class="puh-badge warn">4× 满图鉴+果</span>');
return `<div class="puh-row">
          <div>
            <b>wildN = ${pt.n}</b> <span style="color:#9ca3af">(+${pt.dist}场)</span>
            <div class="puh-note">捕获门槛约 ${pct(pt.threshold)} ${pt.reason ? '<br>未入选 · '+esc(pt.reason):''}</div>
            ${cp ? `<div style="font-size:11.5px;color:#d1d5db">本章首路线 ${esc(cp.route.routeName)} · ${esc(getMonName(cp.id,meta))} · ${cp.needBerry<0?'本区达不到闪光倍率':cp.needBerry?'需星桃果':'无需星桃果'}${cp.uncatchable?'<br>当前形态不可捕获':cp.converted?'<br>重复转经验，不入库':'<br>当前捕获率 '+pct(cp.current)+' '+(cp.passNow?'✓ 当前通过':cp.possible?'✗ 需'+catchBerries[cp.possible]:'✗ 金色果也不通过')}</div>`:''}
          </div>
          ${tTag}
        </div>`;
};
const hasTargetMode =cfg.targets.length > 0 || !!cfg.autoMissing;
const first =fc.priority;
const priorityHtml =first ? `<div class="puh-card">
        <div class="puh-card-title">置顶 #1 · ${esc(getMonName(first.id,meta))} · 入选 ${first.selected} 次</div>
        <div class="puh-note">当前遇敌池下，${fc.allPoints.length} 个候选闪点中有 ${first.drawn} 个能遇到该种。按编号去重。</div>
        <div class="puh-note">闪光条件或设置不满足 ${first.unavailable} · 重复转经验 ${first.converted} · 金色果也不够 ${first.tooHigh} · 缺果或未开自动用果 ${first.noBerry} · 其他优先级 ${first.later}</div>
        <div class="puh-note">无果 / 蔓莓果 / 金色蔓莓果 · ${[1,...fc.capture.berries.map(x=>x.mult)].map(m=>pct(wildCatchRate(first.id,meta,m))).join(' / ')}</div>
        <div class="puh-note">指定目标仍优先，重复转经验的形态不作目标。天气、时段或树果变化会重新计算。</div></div>`:'';
const allHtml =`<div class="puh-note">全部候选闪点包含需地区满图鉴或星桃果才能触发的编号。以下只预览本章首路线最可能的形态。✓ / ✗ 表示该形态在当前加成下的四次投球判定，与其他路线无关。</div>`+fc.allPoints.map(renderAllCard).join('');
const riskBannerHtml =!RISK_REPORT.safe
? `<div class="puh-card" style="border-color:#ef4444;background:rgba(239,68,68,.12)">
            <div class="puh-card-title" style="color:#fca5a5">🚨 检测到游戏风控/算法变动（已自动熔断保护）</div>
            <ul style="margin:6px 0 6px 18px;padding:0;font-size:12px;color:#fecaca;line-height:1.5">${RISK_REPORT.issues.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
            <div class="puh-note" style="color:#fde047"><b>请导出最新版 <code>app.*.js</code> 源码给我更新脚本，在此之前请勿强行开启自动切图。</b></div>
          </div>`
:'';
body.innerHTML =`
        ${riskBannerHtml}
        <div class="puh-card${cfg.autoSwitch ? ' hit':''}">
          <div class="puh-card-hd">
            <div class="puh-card-title">🎯 路闪监控（${cfg.autoSwitch ? '⚡ 自动切图回图已开':'纯只读提醒模式'}）</div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              <span class="puh-badge ${RISK_REPORT.safe ? 'good':'bad'}">${RISK_REPORT.safe ? '🛡️ 风控哨兵正常':'🚨 风控有变动'}</span>
              <span class="puh-badge info">${PHASE_LABEL[fc.phaseIdx]}</span>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;font-size:12px;color:#d1d5db;margin-bottom:6px">
            <span>当前 <code>wildN = <b>${fc.curN}</b></code></span>
            <span>所在章节：<b>${esc(curCh?.name || `#${(save.adv?.chapter ?? 0)+ 1}`)}</b></span>
            <span>星桃果：<b>${starfCount}</b>（Buff：${shinyBuffLeft}）</span>
            ${buffs}
          </div>
          ${fc.capture.blocked ? `<div class="puh-note" style="color:#fca5a5">暂停自动选路 · ${esc(fc.capture.blocked)}</div>`:''}
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:6px 8px;background:#111827;border-radius:8px;border:1px solid #2d3748;font-size:12px">
            <label class="puh-chk" style="font-weight:700;color:${cfg.autoSwitch ? '#4ade80':'#facc15'}">
              <input type="checkbox" id="puh-sh-auto" ${cfg.autoSwitch ? 'checked':''}> ⚡ 开启自动切图（抓完回原图）
            </label>
            <label class="puh-chk" title="仅当目标闪光需要星桃果且当前Buff已断/不足3分钟时，自动补吃1颗">
              <input type="checkbox" id="puh-sh-eat" ${cfg.autoEatStarf ? 'checked':''}> 🍓 断Buff兜底吃1颗星桃果
            </label>
            <label class="puh-chk"><input type="checkbox" id="puh-sh-razz" ${cfg.autoRazz ? 'checked':''}> 优先用金色蔓莓果（${save.items?.['golden-razz-berry']||0}），用完再用蔓莓果（${save.items?.['razz-berry']||0}）</label>
            <label class="puh-chk" title="仅自动关闭版本更新弹窗与不含表单/高危词的单按钮纯通知弹窗，绝不触碰双按钮确认框"><input type="checkbox" id="puh-sh-modal" ${cfg.autoCloseModal ? 'checked':''}> 🪄 自动关闭无害提示弹窗</label>
            <span style="color:#9ca3af">触发 ≤</span>
            <input id="puh-sh-trig" class="puh-inp" type="number" min="10" max="120" value="${cfg.autoTrigger || 50}" style="width:52px">
            <span style="color:#9ca3af">场</span>
            <span style="margin-left:auto;color:#93c5fd">状态：<b>${esc(autoState.lastStatus)}</b></span>
            ${autoState.activeJob ? '<button class="puh-btn sm" id="puh-sh-cancel" style="color:#f87171">取消任务</button>':''}
          </div>
          <div class="puh-note">请保持游戏页面可见。自动切图开启后按勾选项用果。备战时优先使用金色果，覆盖普通果的剩余时间。加成不足 3 分钟时提前续用，不降级。</div>
        </div>

        <div class="puh-card">
          <div class="puh-card-hd">
            <div class="puh-card-title">⭐ 目标策略（未拥有亲代自动补缺 + 可选置顶清单）</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;font-size:11.5px">
              <label class="puh-chk"><input type="checkbox" id="puh-sh-miss" ${cfg.autoMissing ? 'checked':''}> <b>自动补缺</b></label>
              <label class="puh-chk"><input type="checkbox" id="puh-sh-fallback" ${cfg.catchFallback ? 'checked':''} ${cfg.autoMissing ? '':'disabled'}> 无新目标时补抓其他闪光，已有同种只选可留交易闪</label>
              <label class="puh-chk"><input type="checkbox" id="puh-sh-fam" ${cfg.matchFamily ? 'checked':''}> 按家族去重</label>
              <label class="puh-chk"><input type="checkbox" id="puh-sh-berry" ${cfg.allowBerry ? 'checked':''}> 计入星桃果2×/4×</label>
              <label class="puh-chk"><input type="checkbox" id="puh-sh-snd" ${cfg.sound ? 'checked':''}> 提示音</label>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${chipsHtml}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <input id="puh-sh-q" class="puh-inp" style="flex:1;min-width:150px" placeholder="可选置顶指定精灵（中文/英文/图鉴号，留空则纯按未拥有闪光自动选）...">
            <span style="font-size:11.5px;color:#9ca3af">提前</span>
            <input id="puh-sh-warn" class="puh-inp" type="number" min="5" max="200" value="${cfg.warnBefore}" style="width:58px">
            <span style="font-size:11.5px;color:#9ca3af">场提醒 · 扫</span>
            <select id="puh-sh-range" class="puh-sel">
              ${[3000,5000,10000,15000].map(v => `<option value="${v}" ${cfg.scanRange === v ? 'selected':''}>${v}场</option>`).join('')}
            </select>
          </div>
          <div id="puh-sh-sugs" class="puh-sugs"></div>
        </div>
        <div class="puh-note">${hasTargetMode?'已跳过 '+fc.allPoints.filter(p=>p.failed).length+' 个闪点。':''}先选置顶和补缺目标，再补抓可交易的初始形态，最后考虑可交易进化形态。仅适用于按计划遇敌、击败并正常投球的情况，重复闪光可能转糖。群战只计 1 场。</div>
        ${priorityHtml}
        ${(()=>{
const hist =buildBacktestShinyRecords(save,meta);
if(!hist.length)return `<div class="puh-card"><div class="puh-card-hd"><div class="puh-card-title">📜 最近 5 次路闪核对与排错（直接读取存档 m.wk）</div></div><div class="puh-note">存档中暂未找到带 <code>wk</code> 编号的路闪精灵（旧版抓的闪或蛋闪/团战闪不含 wk）。</div></div>`;
const rows =hist.map(h =>{
const tStr =h.at ? new Date(h.at).toLocaleString([],{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
return `<div class="puh-row" style="flex-direction:column;align-items:stretch;gap:4px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                <div><code>wk=${h.wk}</code> · ${h.mismatch?'计划目标':'算法预测'} <b>${esc(h.predName || '?')}</b> → 实际 <b>${h.actualId ? "✨":""}${esc(h.actualName || '?')}</b></div>
                <div style="display:flex;gap:4px">
                  <span class="puh-badge ${h.exactMatch && !h.replay && !h.mismatch ? 'good':'warn'}">${h.tradeBlocked?'交易窗阻挡切图':h.mismatch?'实际路线不同':h.exactMatch == null ? '无法核对':h.replay ?(h.exactMatch ? '回推一致':'回推有差异'):h.exactMatch ? '种类一致':h.unverified?'实际地点未知':h.family ? '同家族不同形态':'存在偏差'}</span>
                  <span class="puh-badge ${h.caught ? 'good':'warn'}">${h.duplicate ? '推断重复转经验':h.caught == null ? '捕获未知':h.caught ? '✅已捕获':'未捕获'}</span>
                </div>
              </div>
              <div style="font-size:11px;color:#9ca3af">📍 ${esc(h.chName || '')} · ${tStr}</div>
              ${!h.exactMatch && h.diag ? `<details class="puh-det" style="margin-top:2px"><summary>🔍 展开排错现场（天气/时段/roll/遇敌池）</summary><div style="margin-top:4px;word-break:break-all;color:#cbd5e1;font-size:11px">${esc(h.diag)}</div></details>`:''}
            </div>`;
}).join('');
return `<div class="puh-card"><div class="puh-card-hd"><div class="puh-card-title">📜 最近 5 次路闪核对与排错（区分实测与回推）</div><button class="puh-btn sm" id="puh-sh-copy">📋 复制排错日志</button></div>${rows}</div>`;
})()}

        <div class="puh-sec-hd">
          <span>${hasTargetMode ? `🔥 命中目标的闪光点（共 ${fc.hits.length} 个）`:`✨ 未来 ${cfg.scanRange} 场全部闪光点（共 ${fc.allPoints.length} 个）`}</span>
          ${hasTargetMode ? `<label class="puh-chk" style="font-size:11.5px"><input type="checkbox" id="puh-sh-all" ${cfg.showAll ? 'checked':''}> 同时显示全部闪光点</label>`:''}
        </div>
        ${hasTargetMode
?(fc.hits.length ? fc.hits.map(renderHitCard).join(''):`<div class="puh-card"><div class="puh-note">未来 ${cfg.scanRange} 场内暂未命中目标。${fc.allPoints.length?'下方可查看每个闪点的过滤原因。':'可扩大扫描范围。'}</div></div>`)
:allHtml
}
        ${hasTargetMode &&(cfg.showAll || !fc.hits.length && fc.allPoints.length)? `<div class="puh-sec-hd"><span>📋 全部候选闪点（${fc.allPoints.length} 个）</span></div>${allHtml}`:''}
      `;
const updateAndRerender =fn =>{const c =loadShinyCfg();fn(c);saveShinyCfg(c);shinyWatchCache.key ='';renderShinyTab(body,readSave(meta.saveKey),meta);pollShinyWatcher();};
body.querySelector('#puh-sh-auto').onchange =e => updateAndRerender(c =>{c.autoSwitch =e.target.checked;if(!c.autoSwitch){autoState.activeJob =null;autoState.lastStatus ='已关闭';}else autoState.lastStatus ='待命';});
body.querySelector('#puh-sh-eat').onchange =e => updateAndRerender(c =>{c.autoEatStarf =e.target.checked;});
body.querySelector('#puh-sh-razz').onchange =e => updateAndRerender(c =>{c.autoRazz =e.target.checked;});
body.querySelector('#puh-sh-modal').onchange =e => updateAndRerender(c =>{c.autoCloseModal =e.target.checked;});
body.querySelector('#puh-sh-trig').onchange =e => updateAndRerender(c =>{c.autoTrigger =Math.max(10,Math.min(120,+e.target.value || 50));});
const cancelBtn =body.querySelector('#puh-sh-cancel');
if(cancelBtn)cancelBtn.onclick =()=>{autoState.activeJob =null;autoState.lastStatus ='已手动取消';renderShinyTab(body,readSave(meta.saveKey),meta);};
body.querySelector('#puh-sh-miss').onchange =e => updateAndRerender(c =>{c.autoMissing =e.target.checked;});
body.querySelector('#puh-sh-fallback').onchange =e => updateAndRerender(c =>{c.catchFallback =e.target.checked;});
body.querySelector('#puh-sh-fam').onchange =e => updateAndRerender(c =>{c.matchFamily =e.target.checked;});
body.querySelector('#puh-sh-berry').onchange =e => updateAndRerender(c =>{c.allowBerry =e.target.checked;});
body.querySelector('#puh-sh-snd').onchange =e => updateAndRerender(c =>{c.sound =e.target.checked;});
body.querySelector('#puh-sh-warn').onchange =e => updateAndRerender(c =>{c.warnBefore =Math.max(5,Math.min(200,+e.target.value || 50));});
body.querySelector('#puh-sh-range').onchange =e => updateAndRerender(c =>{c.scanRange =+e.target.value || 5000;});
const allChk =body.querySelector('#puh-sh-all');
if(allChk)allChk.onchange =e => updateAndRerender(c =>{c.showAll =e.target.checked;});
const copyBtn =body.querySelector('#puh-sh-copy');
if(copyBtn)copyBtn.onclick =()=>{
const hist =buildBacktestShinyRecords(readSave(meta.saveKey),meta);
const txt =hist.map(h => `[${h.tradeBlocked?'TRADE_BLOCKED':h.mismatch?'ROUTE':h.exactMatch == null ? 'UNKNOWN':h.replay ? 'REPLAY':h.exactMatch ? 'OK':h.unverified?'UNVERIFIED':h.family ? 'FAMILY':'DIFF'}] pred=${h.predName || '?'}(#${h.predId ?? '?'}) actual=${h.actualName}(#${h.actualId ?? '?'}) caught=${h.caught ?? 'unknown'} | wk=${h.wk} | ${h.diag}`).join('\n');
navigator.clipboard?.writeText(txt).then(()=>{copyBtn.textContent ='✅ 已复制';setTimeout(()=>{copyBtn.textContent ='📋 复制排错日志';},1500);}).catch(()=>{prompt('复制下方排错日志：',txt);});
};
body.querySelectorAll('[data-sh-del]').forEach(b => b.onclick =()=> updateAndRerender(c =>{c.targets.splice(+b.dataset.shDel,1);}));
body.querySelectorAll('[data-sh-up]').forEach(b => b.onclick =()=> updateAndRerender(c =>{const i =+b.dataset.shUp;[c.targets[i - 1],c.targets[i]] =[c.targets[i],c.targets[i - 1]];}));
body.querySelectorAll('[data-sh-dn]').forEach(b => b.onclick =()=> updateAndRerender(c =>{const i =+b.dataset.shDn;[c.targets[i + 1],c.targets[i]] =[c.targets[i],c.targets[i + 1]];}));
const qInp =body.querySelector('#puh-sh-q'),sugs =body.querySelector('#puh-sh-sugs');
const baseDexList =Object.values(meta.dex).filter(d => d.id === d.num && !d.baby);
qInp.oninput =()=>{
const q =qInp.value.trim().toLowerCase();
if(!q){sugs.innerHTML ='';return;}
const matched =baseDexList.filter(d =>{
const nm =getMonName(d.id,meta).toLowerCase();
return String(d.id)=== q || nm.includes(q)||(d.name || '').toLowerCase().includes(q)||(d.key || '').toLowerCase().includes(q);
}).slice(0,10);
sugs.innerHTML =matched.map(d => `<button class="puh-btn sm" data-add-id="${d.id}">+ ${esc(getMonName(d.id,meta))} #${d.id}</button>`).join('')|| '<span style="font-size:11.5px;color:#9ca3af">无匹配精灵</span>';
sugs.querySelectorAll('[data-add-id]').forEach(b => b.onclick =()=>{
const id =+b.dataset.addId;
updateAndRerender(c =>{if(!c.targets.includes(id))c.targets.push(id);});
});
};
}
function renderMegaTab(body,save,meta){
const mCfg =loadMegaCfg();
const plan =computeMegaPlanner(save,meta,mCfg);
const riskBannerHtml =!RISK_REPORT.safe
? `<div class="puh-card" style="border-color:#ef4444;background:rgba(239,68,68,.12)"><div class="puh-card-title" style="color:#fca5a5">🚨 风控哨兵已熔断自动切图，请先提供最新 app.*.js 更新脚本</div></div>`
:'';
const fmtClock =ts => ts ? new Date(ts).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'';
const filterItems =filter => plan.items.filter(x =>{
if(filter === 'missing')return x.need;
if(filter === 'active')return x.need && x.activeNow;
if(filter === 'raid')return x.cat === 'raid';
if(filter === 'wild')return x.cat === 'wild';
if(filter === 'spot')return x.cat === 'spot';
return true;
});
const renderGemCard =x =>{
const monName =getMonName(x.megaId,meta);
const nTag =x.hasN ? '<span class="puh-badge good">普✓</span>':'<span class="puh-badge warn">缺普</span>';
const sTag =x.hasS ? '<span class="puh-badge gold">闪✓</span>':'<span class="puh-badge info">缺闪</span>';
const liveTag =x.activeNow && x.need
? '<span class="puh-badge good">🔥可刷</span>'
:(x.nextSlotAt ? `<span class="puh-badge info">下次 ${fmtClock(x.nextSlotAt)}</span>`:'');
return `<div class="puh-card${x.activeNow && x.need ? ' hit':''}">
          <div class="puh-card-hd">
            <div class="puh-card-title">
              <span class="puh-badge mega">${x.catLabel}</span>
              <span>${esc(monName)}</span>
              <small style="color:#9ca3af">${esc(x.key)}</small>
            </div>
            <div style="display:flex;gap:4px;flex-wrap:wrap">${liveTag}${nTag}${sTag}</div>
          </div>
          <div style="font-size:12px;color:#e5e7eb">📍 ${esc(x.place)} · 条件：<b>${esc(x.cond)}</b></div>
          <div class="puh-note">${x.cat==='ach' && !x.unlocked?'通关卡洛斯后发放 · ':''}${esc(x.detail)}</div>
        </div>`;
};
const nextAuto =plan.farmCandidates[0];
body.innerHTML =`
        ${riskBannerHtml}
        <div class="puh-card${mCfg.autoFarm ? ' hit':''}">
          <div class="puh-card-hd">
            <div class="puh-card-title">🔮 全 42 颗 Mega 石收集总览与自动切图</div>
            <span class="puh-badge ${plan.kalosDone ? 'good':'warn'}">${plan.kalosDone ? '卡洛斯已通关':'需先通关卡洛斯联盟'}</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:#d1d5db;margin-bottom:8px">
            <span>普通石：<b>${plan.gotN} / ${plan.total}</b></span>
            <span>闪光石：<b>${plan.gotS} / ${plan.total}</b></span>
            <span>当前可自动刷：<b>${plan.farmCandidates.length}</b> 颗</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:6px 8px;background:#111827;border-radius:8px;border:1px solid #2d3748;font-size:12px">
            <label class="puh-chk" style="font-weight:700;color:${mCfg.autoFarm ? '#4ade80':'#facc15'}">
              <input type="checkbox" id="puh-mg-auto" ${mCfg.autoFarm ? 'checked':''}> ⚡ 开启自动切图刷 Mega 石（路闪优先让路）
            </label>
            <label class="puh-chk"><input type="checkbox" id="puh-mg-shiny" ${mCfg.needShiny ? 'checked':''}> 普+闪全齐</label>
            <label class="puh-chk"><input type="checkbox" id="puh-mg-raids" ${mCfg.includeRaids ? 'checked':''}> 含天气突袭</label>
            <label class="puh-chk" title="进入 Mega 突袭前若未配队或少人，自动点游戏自带「推荐配队(#evt-opt)」补满"><input type="checkbox" id="puh-mg-opt" ${mCfg.autoOptTeam ? 'checked':''}> ⚡突袭缺队自动推荐配队</label>
            <label class="puh-chk"><input type="checkbox" id="puh-mg-wild" ${mCfg.includeWild ? 'checked':''}> 含野外掉落</label>
            <label class="puh-chk"><input type="checkbox" id="puh-mg-spot" ${mCfg.includeSpot ? 'checked':''}> 含已带队拾取</label>
            <label class="puh-chk"><input type="checkbox" id="puh-mg-restart" ${mCfg.restart !== false ? 'checked':''}> 目标点走完自动重开</label>
          </div>
          <div class="puh-note">
            当前状态：<b style="color:#93c5fd">${esc(megaAutoState.lastStatus)}</b>
            ${nextAuto ? ` · 下一个自动目标：<b>${esc(getMonName(nextAuto.megaId,meta))}</b>（${esc(nextAuto.catLabel)}，${esc(nextAuto.detail)}）`:' · 当前时段暂无可自动刷的未齐目标'}
          </div>
        </div>

        <div class="puh-sec-hd">
          <span id="puh-mg-count"></span>
          <select id="puh-mg-filter" class="puh-sel">
            <option value="missing" ${mCfg.filter === 'missing' ? 'selected':''}>只看未集齐</option>
            <option value="active" ${mCfg.filter === 'active' ? 'selected':''}>只看此刻可刷</option>
            <option value="raid" ${mCfg.filter === 'raid' ? 'selected':''}>天气突袭 (10)</option>
            <option value="wild" ${mCfg.filter === 'wild' ? 'selected':''}>野外掉落 (16)</option>
            <option value="spot" ${mCfg.filter === 'spot' ? 'selected':''}>带队拾取 (6)</option>
            <option value="all" ${mCfg.filter === 'all' ? 'selected':''}>全部 42 颗</option>
          </select>
        </div>
        <div id="puh-mg-list"></div>
      `;
const renderList =filter =>{
const filtered =filterItems(filter);
body.querySelector('#puh-mg-count').textContent =`📋 Mega 石列表（显示 ${filtered.length} / ${plan.total}）`;
body.querySelector('#puh-mg-list').innerHTML =filtered.length
? filtered.map(renderGemCard).join('')
:'<div class="puh-card"><div class="puh-note">当前筛选条件下没有需要刷的 Mega 石！</div></div>';
};
renderList(mCfg.filter);
const upd =fn =>{const c =loadMegaCfg();fn(c);saveMegaCfg(c);renderMegaTab(body,readSave(meta.saveKey),meta);};
body.querySelector('#puh-mg-auto').onchange =e => upd(c =>{c.autoFarm =e.target.checked;megaAutoState.lastStatus =c.autoFarm ? '已开启待命':'已关闭';});
body.querySelector('#puh-mg-shiny').onchange =e => upd(c =>{c.needShiny =e.target.checked;});
body.querySelector('#puh-mg-raids').onchange =e => upd(c =>{c.includeRaids =e.target.checked;});
body.querySelector('#puh-mg-opt').onchange =e => upd(c =>{c.autoOptTeam =e.target.checked;});
body.querySelector('#puh-mg-wild').onchange =e => upd(c =>{c.includeWild =e.target.checked;});
body.querySelector('#puh-mg-spot').onchange =e => upd(c =>{c.includeSpot =e.target.checked;});
body.querySelector('#puh-mg-restart').onchange =e => upd(c =>{c.restart =e.target.checked;});
body.querySelector('#puh-mg-filter').onchange =e =>{
const c =loadMegaCfg();
c.filter =e.target.value;
saveMegaCfg(c);
renderList(c.filter);
};
}
function shouldRestartMega(adv,target){
if(adv.chapter !== target.chIdx || adv.zone || adv.tower || adv.event || adv.league ||
adv.pending || adv.battle || !Array.isArray(adv.nodes)|| !adv.nodes.length)return false;
const remaining =adv.nodes.slice(adv.node || 0);
if(!remaining.length || remaining.some(n=>n.find?.gem))return false;
if(target.cat === 'spot')return !!(adv.node > 0 &&(target.waitingPick || target.cooldown === 0));
if(target.cat !== 'wild' || !target.routeNames?.length)return false;
const eligible =n=>n.type === 'wild' && !n.roamer && target.routeNames.includes(n.name);
return adv.nodes.some(eligible)&& !remaining.some(eligible);
}
async function runMegaAutoTick(save,meta){
if(meta.blocked?.mega)return;
if(document.querySelector('#evt-pick.open')|| ugDispatchState.busy || megaAutoState.busy || autoState.busy || autoState.activeJob || autoState.armedTargetN!=null || !RISK_REPORT.safe)return;
const mCfg =loadMegaCfg();
if(!mCfg.autoFarm){megaAutoState.lastStatus ='已关闭';return;}
const adv =save.adv ||{};
if(document.hidden || adv.event || adv.league || adv.tower || adv.zone && !adv.zone.mch || adv.pending || adv.battle){
megaAutoState.lastStatus ='页面隐藏或特殊模式中，等待';
return;
}
if(adv.nodes?.slice(adv.node || 0).some(n=>n.find?.gem)){
megaAutoState.lastStatus ='等待拾取本章已刷出的 Mega 石';return;
}
const plan =computeMegaPlanner(save,meta,mCfg);
if(!plan.kalosDone){megaAutoState.lastStatus ='需先通关卡洛斯联盟';return;}
const target =plan.farmCandidates[0];
const inMegaZone =!!adv.zone?.mch;
if(target && !inMegaZone && adv.chapter === target.chIdx && target.cat !== 'raid'){
if(mCfg.restart !== false && shouldRestartMega(adv,target)&& Date.now()-megaAutoState.lastSwitchAt >= 3000){
megaAutoState.busy =true;
try{
megaAutoState.lastStatus ='本章目标点已走完，准备重开';
await prePositionChapterBtn(target.chIdx,meta.saveKey,true);
await firePrePositionedSwitch(target.chIdx,meta.saveKey,true,latest=>{
const cfg =loadMegaCfg();
const active =computeMegaPlanner(latest,meta,cfg).farmCandidates[0];
if(!cfg.autoFarm || cfg.restart === false || document.hidden || active?.key !== target.key ||
!shouldRestartMega(latest.adv,active)|| autoState.activeJob)throw new Error('目标或节点已变化');
});
megaAutoState.lastStatus ='已重开 '+target.place;
}catch(e){megaAutoState.lastStatus ='重开等待：'+e.message;}
finally{megaAutoState.lastSwitchAt =Date.now();megaAutoState.busy =false;}
}else megaAutoState.lastStatus ='挂机刷 '+target.place;
return;
}
if(Date.now()-megaAutoState.lastSwitchAt < 15000)return;
if(inMegaZone &&(!target || target.cat !== 'raid' || target.zoneId !== adv.zone.id)){
const nextCh =(target && target.cat !== 'raid' && target.chIdx >= 0)? target.chIdx:(megaAutoState.returnCh ?? adv.chapter ?? 0);
megaAutoState.busy =true;
try{
if(target && target.cat === 'raid'){
megaAutoState.lastStatus =`原突袭已齐，切往新突袭：${getMonName(target.megaId,meta)}…`;
await humanEnterMegaZone(target,meta);
}else{
megaAutoState.lastStatus =`突袭已集齐，切出前往 ${target ? target.place:`原章节 #${nextCh + 1}`}…`;
await humanSwitchChapter(nextCh,meta.saveKey,false,true);
}
megaAutoState.lastSwitchAt =Date.now();
megaAutoState.activeKey =target?.key || null;
}catch(e){
megaAutoState.lastSwitchAt =Date.now();
megaAutoState.lastStatus =`切出突袭重试：${e.message || e}`;
}finally{megaAutoState.busy =false;}
return;
}
if(!target){
megaAutoState.lastStatus ='当前时段无待刷 Mega 目标';
return;
}
if(target.cat === 'raid'){
if(adv.zone?.id === target.zoneId){
megaAutoState.lastStatus =`🔥 正在刷突袭：${getMonName(target.megaId,meta)}（${target.detail}）`;
return;
}
megaAutoState.busy =true;
try{
if(!inMegaZone)megaAutoState.returnCh =adv.chapter ?? 0;
megaAutoState.lastStatus =`切进 Mega 突袭：${getMonName(target.megaId,meta)}…`;
await humanEnterMegaZone(target,meta);
megaAutoState.activeKey =target.key;
megaAutoState.lastSwitchAt =Date.now();
megaAutoState.lastStatus =`🔥 已进入突袭：${getMonName(target.megaId,meta)}`;
}catch(e){
megaAutoState.lastSwitchAt =Date.now();
megaAutoState.lastStatus =`突袭切换重试：${e.message || e}`;
}finally{megaAutoState.busy =false;}
return;
}
if(target.chIdx >= 0){
megaAutoState.busy =true;
try{
megaAutoState.lastStatus =`切往 ${target.place} 刷 ${getMonName(target.megaId,meta)}…`;
await humanSwitchChapter(target.chIdx,meta.saveKey,false,true);
megaAutoState.activeKey =target.key;
megaAutoState.lastSwitchAt =Date.now();
megaAutoState.lastStatus =`🌿 已切至目标图刷 ${getMonName(target.megaId,meta)}`;
}catch(e){
megaAutoState.lastStatus =`切图重试：${e.message || e}`;
}finally{megaAutoState.busy =false;}
}
}
function shinyPlanKey(save,meta,cfg){
return [getSeedKey(save),makeRouteCtx(save,meta).signature,catchContext(save,meta,cfg).signature,
save.adv?.unlocked,shinyPoolKey(save),JSON.stringify(cfg)].join('|');
}
function shinyWatchCacheKey(save,meta,cfg,ctx =makeRouteCtx(save,meta),capture =catchContext(save,meta,cfg)){
const adv =save.adv ||{};
const seedKey =getSeedKey(save);
const maxUnlocked =Math.min((adv.unlocked ?? 0),Math.max(0,meta.storyData.chapters.length - 1));
const ownedKey =shinyPoolKey(save);
const dexKey =Object.keys(save.dex ||{}).map(id => save.dex[id]?.shiny ? 's' + id:id).join(',');
return [seedKey,ctx.signature,capture.signature,JSON.stringify(cfg),maxUnlocked,adv.chapter,ownedKey,hashStr(dexKey)].join('|');
}
function checkShinyClick(latest,meta,hit){
const adv =latest.adv ||{},b =adv.battle,cfg =loadShinyCfg();
if(!cfg.autoSwitch || document.hidden || adv.event || adv.zone || adv.league || adv.tower || adv.pending ||
b?.enemies?.some(e=>e.shiny))throw new Error('当前不能切图');
const n =getWildN(latest);
const after =switchWildN(latest);
const left =hit.n-after;
if(left < hit.route.kStart || left > hit.route.kEnd || n > hit.n)throw new Error('等待有效切图窗口');
const fc =computeShinyForecast(latest,meta,cfg,hit.n,after);
const live =fc.hits[0];
if(fc.capture.blocked || !live || !(catchRoll(fc.seedKey,hit.n)<Math.pow(live.current,.25))||
live.id !== hit.id || live.route.chIdx !== hit.route.chIdx ||
live.route.routeName !== hit.route.routeName ||(live.needBerry && !fc.capture.starf)){
shinyWatchCache.key ='';
throw new Error('捕获条件或路线已改变，重新选路');
}
}
let watcherRunning =false;
async function pollShinyWatcher(){
if(watcherRunning || autoState.busy || megaAutoState.busy)return 250;
watcherRunning =true;
if(tradeNotice && !tradeNotice.hidden)tradeNotice.hidden=true;
try{
const cfg =loadShinyCfg();
const hasTargets =cfg.targets.length > 0 || !!cfg.autoMissing;
if(!hasTargets && !META && !loadMegaCfg().autoFarm)return;
const meta =META || await loadMeta(false);
if(meta.mapError){setFabLabel('地图数据缺失',false,true);return 3000;}
if(!RISK_REPORT.safe){
setFabLabel('🚨 风控变动',false,true);
if(!shinyWatchCache.dismissedN.has('RISK')){
const riskMsg =RISK_REPORT.issues[0] || '';
renderToast(
`risk|${riskMsg}`,
`
              <div style="flex:1">
                <div><b style="color:#fca5a5">🚨 游戏风控/算法变动告警（已自动熔断）</b></div>
                <div style="color:#fecaca;font-size:11.5px">${esc(riskMsg)} —— 请提供最新 <code>app.*.js</code> 源码更新脚本！</div>
              </div>
              <button class="puh-btn sm" id="puh-toast-open">查看</button>
              <button class="puh-btn sm" id="puh-toast-close">✕</button>
            `,
()=>{
const ob =toast.querySelector('#puh-toast-open'),cb =toast.querySelector('#puh-toast-close');
if(ob)ob.onclick =()=>{
state.tab ='shiny';
mask.querySelectorAll('.puh-tab').forEach(x => x.classList.toggle('on',x.dataset.tab === 'shiny'));
mask.classList.add('open');renderAll(false);
};
if(cb)cb.onclick =()=>{shinyWatchCache.dismissedN.add('RISK');hideToast();};
}
);
}
return 10000;
}
const save =readSave(meta.saveKey);
if(!meta.blocked.egg && state.tab==='egg' && !eggView.detail && mask.classList.contains('open')&&
!document.hidden){
const body =document.getElementById('puh-body');
if(body.querySelector('#puh-e-toggle'))updateEggTabOnTick(body,save,meta);
}
if(meta.blocked.shiny){await runMegaAutoTick(save,meta);return 3000;}
const curN =getWildN(save),switchN =switchWildN(save);
if(save.under?.slots?.length)observedThemes(save,getParisTime().day);
const adv =save.adv ||{};
observeWildShinyBattle(save,meta);
if(!tradePickerOpen())checkLiveCatch(save,meta,cfg);
const capture =catchContext(save,meta,cfg);
let replacement =null;
const active =autoState.activeJob;
if(active && cfg.autoSwitch && curN <= active.targetN && !adv.battle?.enemies?.some(e=>e.shiny)&&
active.planKey !== shinyPlanKey(save,meta,cfg)){
const hit =!capture.blocked && computeShinyForecast(save,meta,cfg,active.targetN,switchWildN(save)).hits[0];
active.cancelled =!hit;
if(!hit){
active.planKey =shinyPlanKey(save,meta,cfg);
shinyTracker.predByWk.delete(active.targetN);
}else if(!hit.berry && hit.id === active.targetId && hit.route.chIdx === active.targetCh &&
hit.route.routeName === active.routeName &&(!hit.needBerry ||(capture.starf && !capture.renewStarf))){
active.doneAt =0;
active.planKey =shinyPlanKey(save,meta,cfg);
}else{
replacement =hit;
}
}
if(autoState.activeJob && !replacement){
const job =autoState.activeJob;
if(!cfg.autoSwitch){autoState.activeJob =null;autoState.lastStatus ='已关闭';return 3000;}
if(job.cancelled || curN > job.targetN){
if(adv.battle || adv.pending)return adv.battle?.wk===job.targetN ? 160:350;
if(!job.doneAt){job.doneAt =Date.now();autoState.lastStatus =job.cancelled ? '条件已变化，无可捕获目标，准备回图':`已结算(${job.targetName})，准备切回原图…`;return 800;}
if(Date.now()- job.doneAt < 2500)return 800;
if(document.hidden || adv.event || adv.zone || adv.league || adv.tower)return 2000;
autoState.busy =true;
try{
if(job.returnCh != null && adv.chapter !== job.returnCh){
if(tradePickerOpen()){autoState.lastStatus='交易选人中，等待手动关闭后回图';return 800;}
autoState.lastStatus =`正在切回原章节 #${job.returnCh + 1}…`;
await humanSwitchChapter(job.returnCh,meta.saveKey,false);
}
autoState.lastStatus =job.cancelled ? '目标已取消，已回图':'闪点已过，已返回原图';
autoState.activeJob =null;
if(loadMegaCfg().autoFarm)megaAutoState.lastSwitchAt =0;
shinyWatchCache.key ='';
}catch(e){
autoState.lastStatus =`切回等待：${e.message || e}`;
}finally{autoState.busy =false;}
return autoState.activeJob ? 2500:200;
}
const left =Math.max(0,job.targetN - curN);
const pos =countWildsToRoute(adv,job.routeName);
const aligned =adv.chapter===job.targetCh && pos.valid.includes(left);
markSwitch(job.targetN,aligned ? '已核对章节与剩余节点':'节点未对齐');
if(!aligned && tradePickerOpen()){
warnTradeBlock(job.targetN,job.targetName,left);
return 350;
}
if(!aligned && !job.restarted && !adv.battle?.enemies?.some(e=>e.shiny)&& !adv.pending && !adv.zone && !adv.event &&
!adv.league && !adv.tower && switchN >=(job.targetN - job.kEnd)&& switchN <=(job.targetN - job.kStart)&& !document.hidden){
autoState.busy =true;
try{
autoState.lastStatus =`检测到步数偏差，重开本章对齐 ${job.targetName}…`;
await firePrePositionedSwitch(job.targetCh,meta.saveKey,adv.chapter===job.targetCh,latest=>{
if(autoState.activeJob !== job)throw new Error('任务已取消');
checkShinyClick(latest,meta,{n:job.targetN,id:job.targetId,route:{chIdx:job.targetCh,...job}});
});
job.restarted =true;
}catch(err){autoState.lastStatus ='重开等待：'+err.message;}finally{autoState.busy =false;}
return 800;
}
autoState.lastStatus =`${aligned ? '✅已对齐':'⏳行进中'} · 距 ${job.targetName} 剩 ${left} 场`;
setFabLabel(`⚡ 捕获中 剩${left}`,true);
return left<=2 ? 160:800;
}
const ctx =makeRouteCtx(save,meta);
const cacheKey =shinyWatchCacheKey(save,meta,cfg,ctx,capture);
const cached =shinyWatchCache.forecast;
if(!cached || shinyWatchCache.key !== cacheKey || switchN < cached.curN || curN >= cached.curN+120 ||
cached.hits.some(h=>h.n >= curN && h.n-h.route.kStart < switchN)){
shinyWatchCache.forecast =computeShinyForecast(save,meta,cfg,null,switchN,ctx,capture);
shinyWatchCache.key =cacheKey;
}
const fc =shinyWatchCache.forecast;
const nextHit =replacement ||(hasTargets && !(cfg.autoSwitch && capture.blocked)?
fc.hits.find(h => h.n >= curN &&(h.n - h.route.kStart)>= switchN):null);
const trig =Math.max(10,Math.min(120,+cfg.autoTrigger || 50));
const inPrep =!!(cfg.autoSwitch && nextHit &&(nextHit.n-curN<=trig || nextHit.n-nextHit.route.kEnd-switchN<=15));
ugDispatchState.priority =inPrep || !!liveShiny(save);
if(!inPrep && tradePickerOpen())return 900;
if(ugDispatchState.ui || ugDispatchState.busy && !ugDispatchState.priority && autoState.armedTargetN==null)return 200;
if(autoState.armedTargetN != null &&(!cfg.autoSwitch || nextHit?.n !== autoState.armedTargetN)){
autoState.armedTargetN =null;
if(!tradePickerOpen()&& document.querySelector('#screen-map.active')&& !document.hidden){
autoState.busy =true;
try{await returnToAdventure();}finally{autoState.busy =false;}
return 250;
}
}
if(!nextHit){
autoState.lastStatus =capture.blocked || '待命（无可捕获目标）';
setFabLabel('⛏️ 助手',false);
hideToast();
await runMegaAutoTick(save,meta);
return loadMegaCfg().autoFarm ? 800:3000;
}
const winLo =Math.max(switchN,nextHit.n - nextHit.route.kEnd);
const winHi =nextHit.n - nextHit.route.kStart;
const toWin =Math.max(0,winLo - switchN);
const dist =nextHit.n - curN;
const monName =getMonName(nextHit.id,meta);
const rt =nextHit.route;
if(toWin <= 30){
const prior =shinyTracker.predByWk.get(nextHit.n);
let changeNote =prior?.changeNote || '';
if(prior && prior.predId && prior.predId !== nextHit.id){
const prevLabel =prior.predName || getMonName(prior.predId,meta);
const step =`原计划 ${prevLabel} → 改追 ${monName}`;
changeNote =changeNote ?(changeNote.endsWith(step)? changeNote:`${changeNote}；${step}`):step;
}
const switchState =!cfg.autoSwitch ? '仅提醒':document.hidden ? '页面隐藏':
adv.zone || adv.event || adv.tower || adv.league || adv.pending ? '特殊模式或待选择':
prior?.chIdx===rt.chIdx && prior?.planRoute===rt.routeName ? prior.switchState:'等待切图';
shinyTracker.predByWk.set(nextHit.n,{predId:nextHit.id,predName:monName,chIdx:rt.chIdx,planRoute:rt.routeName,routeName:rt.routeName,switchState,
tier:nextHit.tier,done:nextHit.done,changeNote,
diag:[changeNote,'事前预测 · 形态概率 '+pct(nextHit.prob)+' · 计划捕获率 '+pct(nextHit.rate)+' · 门槛 '+pct(nextHit.threshold)+
' · '+[PHASE_KEYS[ctx.phaseIdx],rt.weather || 'clear',ctx.seasonKey,save.buffs?.rare?.until>Date.now()&& save.buffs.rare.key,nextHit.berry ||(capture.boost>1 && save.buffs.capture.key)].filter(Boolean).join('/')].filter(Boolean).join(' · ')});
}
if(inPrep && tradePickerOpen()){
hideToast();
warnTradeBlock(nextHit.n,monName,dist);
return 350;
}
if(inPrep && loadMegaCfg().autoFarm)megaAutoState.lastStatus ='路闪优先，暂停刷石';
if(inPrep && adv.zone?.mch && loadMegaCfg().autoFarm){
if(document.hidden || adv.battle || adv.pending)return 200;
autoState.busy =true;
try{
await humanSwitchChapter(adv.zone.back ?? megaAutoState.returnCh ?? adv.chapter,meta.saveKey,false,true);
megaAutoState.lastSwitchAt =Date.now();
}finally{autoState.busy =false;}
return 300;
}
const needPreArm =toWin <= 15 && toWin > 0;
const alreadyAligned =replacement && adv.chapter === rt.chIdx && countWildsToRoute(adv,rt.routeName).valid.includes(dist);
const inWindow =alreadyAligned ||(switchN >=(nextHit.n - rt.kEnd)&& switchN <= winHi);
if(cfg.autoSwitch && inPrep &&(needPreArm || inWindow)){
const shinyBuffOn =capture.starf && !capture.renewStarf;
const canFallbackEat =nextHit.needBerry === 1 && cfg.autoEatStarf &&(save.items?.['starf-berry'] || 0)> 0;
const berryOk =nextHit.needBerry === 0 || shinyBuffOn || canFallbackEat;
if(!berryOk){
autoState.lastStatus =`等待星桃果 Buff（背包无果或未开兜底，跳过 ${monName}）`;
}else if(document.hidden || adv.event || adv.zone || adv.league || adv.tower || adv.pending || adv.battle?.enemies?.some(m=>m.shiny)){
autoState.lastStatus ='页面隐藏或特殊模式中，等待切图';
}else if(inWindow){
autoState.busy =true;
try{
const planKey =shinyPlanKey(save,meta,cfg);
await prepareCatchBerry(nextHit,meta);
if(!shinyBuffOn && nextHit.needBerry && cfg.autoEatStarf && !await humanEatOneStarfBerry(meta.saveKey))throw new Error('未确认星桃果生效');
const returnCh =active?.returnCh ?? adv.chapter ?? 0;
const check =latest=>checkShinyClick(latest,meta,nextHit);
autoState.lastStatus =`⚡ 进窗一击切往 ${rt.chName} 捕捉 ${monName}…`;
if(adv.chapter !== rt.chIdx){
await firePrePositionedSwitch(rt.chIdx,meta.saveKey,false,check);
}else{
const live =readSave(meta.saveKey);
const posNow =countWildsToRoute(live.adv,rt.routeName);
const leftNow =nextHit.n - getWildN(live);
if(live.adv.chapter!==rt.chIdx || !posNow.valid.includes(leftNow)){
await firePrePositionedSwitch(rt.chIdx,meta.saveKey,true,check);
}else if(autoState.armedTargetN === nextHit.n)await returnToAdventure();
}
autoState.armedTargetN =null;
autoState.activeJob ={
planKey,
targetN:nextHit.n,targetId:nextHit.id,targetCh:rt.chIdx,
routeName:rt.routeName,kStart:rt.kStart,kEnd:rt.kEnd,
targetName:monName,returnCh,switchedAt:Date.now(),doneAt:0,restarted:false
};
autoState.lastStatus =`✅ 已切至 ${rt.chName}，等待捕获 ${monName}`;
markSwitch(nextHit.n,'章节已确认');
hideToast();
if(cfg.sound && !shinyWatchCache.alertedN.has(nextHit.n)){
shinyWatchCache.alertedN.add(nextHit.n);
playChime();
}
}catch(e){
autoState.lastStatus =`切图重试中：${e.message || e}`;
markSwitch(nextHit.n,autoState.lastStatus);
}finally{autoState.busy =false;}
return 300;
}else if(needPreArm){
const needChBtn =(adv.chapter ?? 0)!== rt.chIdx;
const btnReady =needChBtn
? !!document.querySelector(`#map-root .mp-go[data-go="${rt.chIdx}"]:not([disabled])`)
:!!document.querySelector(`#map-root .mp-restart[data-restart="${rt.chIdx}"]:not([disabled])`);
if(autoState.armedTargetN !== nextHit.n || !btnReady || nextHit.berry ||(nextHit.needBerry && !shinyBuffOn)){
autoState.busy =true;
try{
await prepareCatchBerry(nextHit,meta);
if(nextHit.needBerry === 1 && cfg.autoEatStarf && !shinyBuffOn){
autoState.lastStatus ='预热阶段：检测到星桃果已断，提前补吃 1 颗…';
if(!await humanEatOneStarfBerry(meta.saveKey))throw new Error('星桃果尚未生效');
}
autoState.lastStatus =`预热阶段：提前展开 ${rt.chName} 按钮待命…`;
await prePositionChapterBtn(rt.chIdx,meta.saveKey,!needChBtn);
autoState.armedTargetN =nextHit.n;
}catch(e){
autoState.lastStatus ='预热重试：'+e.message;
markSwitch(nextHit.n,autoState.lastStatus);
return 800;
}finally{autoState.busy =false;}
}
autoState.lastStatus =`🎯 按钮已就位待命 · 剩 ${toWin} 场瞬间切往 ${rt.chName}`;
setFabLabel(`🎯 待命 剩${toWin}`,true);
return 250;
}
}else{
autoState.lastStatus =cfg.autoSwitch
?(inPrep ? `⚡备战中 · 距预热剩 ${Math.max(0,toWin - 15)} 场`:`待命 · 距 ${monName} 进窗剩 ${toWin} 场`)
:'仅提醒模式';
}
if(toWin <= cfg.warnBefore){
setFabLabel(toWin === 0 ? `✨ 切图! 剩${dist}`:`✨ 剩${toWin}进窗`,true);
if(!shinyWatchCache.dismissedN.has(nextHit.n)){
const winTxt =winLo === winHi ? `wildN=${winLo}`:`${winLo}~${winHi}`;
const tagTxt =nextHit.mode === 'custom' ? `优先#${nextHit.pri}`:nextHit.mode === 'trade' ? '可留交易闪':nextHit.mode === 'fallback' ? '补抓其他闪光':'未拥有闪光';
const hitN =nextHit.n;
const shinyHtml =`
              <div style="flex:1">
                <div><b style="color:#fde047">✨ 路闪临近：${esc(monName)}</b>（${tagTxt} · 当前 <code>${curN}</code> / 目标 <code>${hitN}</code>）</div>
                <div>${nextHit.berry?'计划使用'+catchBerries[nextHit.berry]:'该形态通过捕获判定'} · 捕获率 ${pct(nextHit.rate)} · 门槛约 ${pct(nextHit.threshold)}</div>
                <div style="color:#cbd5e1">📍 ${esc(rt.regName)}·${esc(rt.chName)} → <b>${esc(rt.routeName)}</b>（窗口 ${winTxt}）${nextHit.needBerry === 1 ? ' · <b style="color:#fbbf24">🍓 需星桃果</b>':''}</div>
              </div>
              <button class="puh-btn sm" id="puh-toast-open">详情</button>
              <button class="puh-btn sm" id="puh-toast-close">✕</button>
            `;
renderToast(`shiny|${hitN}|${shinyHtml}`,shinyHtml,()=>{
const ob =toast.querySelector('#puh-toast-open'),cb =toast.querySelector('#puh-toast-close');
if(ob)ob.onclick =()=>{
state.tab ='shiny';
mask.querySelectorAll('.puh-tab').forEach(x => x.classList.toggle('on',x.dataset.tab === 'shiny'));
mask.classList.add('open');renderAll(false);
};
if(cb)cb.onclick =()=>{shinyWatchCache.dismissedN.add(hitN);hideToast();};
});
}
if(cfg.sound && !shinyWatchCache.alertedN.has(nextHit.n)){
shinyWatchCache.alertedN.add(nextHit.n);
playChime();
}
}else{
setFabLabel('⛏️ 助手',false);
hideToast();
}
if(!inPrep && !autoState.activeJob){
await runMegaAutoTick(save,meta);
}else if(loadMegaCfg().autoFarm){
megaAutoState.lastStatus =`⏸ 路闪优先让路中（距路闪 ${dist} 场）`;
}
return inPrep || loadMegaCfg().autoFarm ? 800:3000;
}catch(e){console.warn('[探险] 轮询失败',e.message);return 3000;}
finally{watcherRunning =false;}
}
let renderSeq =0;
async function renderAll(force =false){
if(ugDispatchState.busy){mask.classList.remove('open');return;}
META?.replay?.stop();
const mySeq =++renderSeq;
const isStale =()=> mySeq !== renderSeq || !mask.classList.contains('open');
let lastSlice=performance.now();
const ratings =new Map();
const checkpoint =async()=>{
if(performance.now()-lastSlice>12){await sleepMs(0);lastSlice=performance.now();}
if(isStale())throw UG_CANCEL;
};
if(force){waveLock =null;SIM_CACHE.clear();FOE_COMPILE_CACHE.clear();LOOT_EV_CACHE.clear();REPLAY_CACHE.clear();RATING_CACHE.clear();shinyWatchCache.key ='';}
const body =document.getElementById('puh-body');
const ugBar =document.getElementById('puh-ug-bar');
if(ugBar)ugBar.style.display =['shiny','egg','mega','fossil','slots'].includes(state.tab)? 'none':'flex';
const message ={egg:'正在核对未来蛋序…',shiny:'正在扫描未来路闪与遇敌池…',mega:'正在解析 Mega 石与天气突袭…',fossil:'正在核对化石领取顺序…',slots:'正在计算机台奖励…'};
const quota=document.getElementById('puh-quota');
const showStage=text=>{
if(isStale())return;
body.innerHTML='<div style="padding:24px;text-align:center;color:#9ca3af">'+esc(text)+'</div>';
};
let loading=true;
quota.textContent='加载中';
showStage('正在准备游戏数据…');
await new Promise(r=>setTimeout(r,16));
try{
if(isStale())return;
const meta=await loadMeta(force,showStage);
if(isStale())return;
showStage('正在读取存档…');
await new Promise(r=>setTimeout(r,0));
if(isStale())return;
const save=readSave(meta.saveKey),paris=getParisTime();
const under =save.under ||{},ug =meta.ugCfg;
ug.megaOpen =!!meta.regions.find(r=>r.key === 'kalos' && !r.wip);
const nextPlan =meta.rawCfg.SOLO && save.trainer?.id!=null && save.trainer.since!=null ?
{seed:getSeedKey(save),seq:Number.isInteger(under.n)&& under.n>=0 ? under.n:0}:null;
const maxDex =getMaxClearedDex(save,meta),autoSwitch =true,bestFloor =ugTop(under);
const extra =Math.min(under.extra || 0,ug.PER_BOUGHT.length);
const maxSlots =Math.max(ug.SLOTS + extra,(under.slots || []).length);
const maxDaily =ug.PER_DAY + ug.PER_BOUGHT.slice(0,extra).reduce((a,b)=> a + b,0);
const isToday =under.day === paris.day,sentToday =isToday ?(under.sent || 0):0;
const remainRuns =Math.max(0,maxDaily - sentToday),remainBatches =Math.ceil(remainRuns / Math.max(1,maxSlots));
loading=false;
showStage(message[state.tab] ||(state.tab==='raid'?'正在读取团战…':'正在运行地下抽样模拟…'));
quota.textContent =`剩 ${remainRuns}/${maxDaily} · ${maxSlots}槽`;
document.getElementById('puh-clock').textContent =`距重置 ${paris.hLeft}h ${paris.mLeft}m`;
if(!state.customTheme || !meta.themeMap[state.customTheme])state.customTheme =meta.themes[0].key;
if(meta.blocked[state.tab]){
body.innerHTML='<div class="puh-card">当前功能已暂停 · '+esc(meta.blocked[state.tab])+'</div>';
return;
}
if(state.tab === 'egg')return renderEggTab(body,save,meta);
if(state.tab === 'fossil')return renderFossilTab(body,save,meta);
if(state.tab === 'slots')return renderSlotsTab(body,save,meta);
if(meta.mapError && state.tab!=='raid')throw new Error(meta.mapError);
if(state.tab === 'mega' && !Object.keys(meta.megaData.byKey).length)throw new Error('Mega 石配置解析失败');
if(state.tab === 'shiny'){
renderShinyTab(body,save,meta);
return;
}
if(state.tab === 'mega'){
renderMegaTab(body,save,meta);
return;
}
if(state.tab!=='raid'){
updateUgMeta(save,meta,maxDex);
}
const teamSet =new Set([...(save.team || []),...(save.road || [])]);
const runningSlots =Array.isArray(under.slots)? under.slots:[];
const allMap =new Map();
for(const m of [
...(save.mons || []).map(m =>({...m,_loc:teamSet.has(m.uid)? '队':''})),
...runningSlots.flatMap(sl =>(sl.mons || []).map(m =>({...m,_loc:'探索中'}))),
...(save.pension?.mons || []).map(x => x?.mon).filter(Boolean).map(m =>({...m,_loc:'培育屋'}))
])if(m?.uid && !allMap.has(m.uid))allMap.set(m.uid,m);
const allMons =[...allMap.values()];
const protectedBays=Array.from({length:maxSlots},(_,i)=>i).filter(b=>hasLoan(save,b));
const availMons=ugAvailable(save,meta,paris.day,protectedBays);
const availByUid =new Map(availMons.map(m => [m.uid,m]));
if(state.tab === 'dispatch'){
const now =Date.now(),bayRun =new Map(),openBays =[];
runningSlots.forEach((sl,idx)=> bayRun.set(sl.bay ?? idx,sl));
for(let b =0;b < maxSlots;b++)if(!bayRun.has(b)){
const nk =under.next?.[b],th =meta.themeMap[nk] || meta.themes[b % meta.themes.length];
openBays.push({bay:b,themeKey:th.key,isPrev:!nk});
}
const priorThemes =ugOutlook(save,meta,paris.day);
const outlookKey=JSON.stringify([priorThemes.known,ugSeq(save),bestFloor,availMons.filter(x=>x.lent).map(m=>[monSig(m),m.ugRate,m.ugLimit])]);
const selected =await selectBays(openBays.filter(x=>!hasLoan(save,x.bay)),remainRuns,availMons,maxDex,autoSwitch,bestFloor,meta,state.highMode,priorThemes,checkpoint,ratings);
const canReuseLock =waveLock && waveLock.outlookKey===outlookKey &&
waveLock.day === paris.day &&
waveLock.exclTeam === state.exclTeam &&
waveLock.useReserve === state.useReserve &&
waveLock.highMode === state.highMode &&
waveLock.remaining >= remainRuns &&
selected.length + waveLock.futPlans.length <= remainRuns && selected.length > 0 &&
selected.every(ob =>{
const p =waveLock.plansByBay.get(ob.bay);
return p && p.themeKey === ob.themeKey && p.team.every(m => availByUid.has(m.uid));
});
const planMap =new Map();let futPlans =[];
if(selected.length && availMons.length){
if(canReuseLock){
selected.forEach(ob =>{
const lp =waveLock.plansByBay.get(ob.bay);
planMap.set(ob.bay,{...lp,team:lp.team.map(m => availByUid.get(m.uid)|| m)});
});
futPlans =waveLock.futPlans.map(fp =>({...fp,team:fp.team.map(m => availByUid.get(m.uid)|| m)}));
}else{
const solved =await solveGlobal(availMons,selected.map(x=>x.themeKey),state.useReserve ? remainRuns:selected.length,
maxDex,autoSwitch,bestFloor,meta,true,state.highMode,priorThemes,checkpoint,ratings);
selected.forEach((ob,i)=>{if(solved[i])planMap.set(ob.bay,solved[i]);});
futPlans =solved.slice(selected.length);
waveLock ={outlookKey,remaining:remainRuns,day:paris.day,exclTeam:state.exclTeam,useReserve:state.useReserve,highMode:state.highMode,plansByBay:new Map(planMap),futPlans};
}
}else if(openBays.length === 0){
waveLock =null;
}
const assignedUids =new Set([...planMap.values(),...futPlans].flatMap(x =>(x.team || []).map(m => m.uid)));
const picked=availMons.filter(m=>assignedUids.has(m.uid));
const benchMons =availMons.filter(m => m.level>=25 && !assignedUids.has(m.uid)&& loanFits(m,picked));
const dispatchJobs =[];
let html ='';
if(state.useLoans){
const n=availMons.filter(m=>m.lent && m.level>=25).length;
const tip=!regionDone(save,meta,'sinnoh')?'通关神奥后可借用':n?'可选借将 '+n+' 只 · 每队最多 1 只，发车即消耗当日资格':'暂无可用借将，可打开游戏好友列表后重算';
html+='<div class="puh-note">'+tip+'。手选借将槽保留手动发车，同种精灵可分队使用，友情仅用于重放结果打平时择优。</div>';
}
for(let b =0;b < maxSlots;b++){
if(isStale())return;
const act =bayRun.get(b);
if(act){
const th =meta.themeMap[act.theme] || meta.themes[0],done =now >=(act.end || 0)|| act.recalled != null;
html += `<div class="puh-card"><div class="puh-card-hd"><div class="puh-card-title">槽位 ${b + 1} · ${th.icon} ${esc(th.name)} (${th.types.map(t => TYPE_CN[t]).join('/')})</div><span class="puh-badge ${done ? 'good':'info'}">${done ? '✅ 可收菜':`⏳ 剩 ${fmtMin((act.end || 0)- now)}`}</span></div><div class="puh-mon-grid">${(act.mons || []).map(m => monCard(m,meta)).join('')}</div><div class="puh-note">起跑：<b>${act.from || 1} 层</b> · 下轮 ${esc(meta.themeMap[under.next?.[b]]?.name||'待定')} · 实际结算：<b>第 ${act.res?.floors ?? '?'} 层</b>${lossText(act.res)}</div>${loanSummary(act.fb,act.res?.loot||[],ugItemName)}</div>`;
}else{
const ob =openBays.find(x => x.bay === b),th =meta.themeMap[ob.themeKey] || meta.themes[0];
if(hasLoan(save,b)){
html += '<div class="puh-card">槽位 '+(b+1)+' · '+esc(th.name)+' · 已预选好友精灵，保留手动发车。</div>';
continue;
}
let pl =planMap.get(b);
if(!pl?.team?.length){
html += '<div class="puh-card">槽位 '+(b+1)+' · '+esc(th.name)+' · '+(!remainRuns ? '今日次数已满':!selected.includes(ob)? '剩余次数已优先分配给其他槽位':'无可用队伍')+'</div>';
continue;
}
const conflict =runningSlots.some(x=>x.theme===th.key)||
openBays.some(x=>x.bay<b && !x.isPrev && x.themeKey===th.key);
const plan =ob.isPrev || conflict ? null:nextPlan;
const unlockedSf =[1,...(ug.START_FLOORS || [25,50,75,100,150]).filter(f => bestFloor >= f)];
const refSf =unlockedSf.filter(sf => sf < Math.max(2,pl.estFloor - 20)).at(-1)|| 1;
if(plan && meta.replay && benchMons.length){
const initialTeam =pl.team;
pl =await refineTeamWithReplay(save,meta,pl,th,refSf,benchMons,allMons,plan,isStale,checkpoint,ratings);
if(isStale())return;
if(pl.team!==initialTeam){
for(const mon of pl.team){
const idx=benchMons.findIndex(x=>x.uid===mon.uid);
if(idx>=0)benchMons.splice(idx,1);
}
for(const m of pl.team)if(m.lent && !picked.includes(m)){
picked.push(m);
for(let j=benchMons.length-1;j>=0;j--)if(!loanFits(benchMons[j],picked))benchMons.splice(j,1);
}
waveLock.plansByBay.set(b,pl);
}
}
const rec =await recommendStartWithReplay(save,meta,pl,th,bestFloor,paris.minsLeft,remainBatches,plan,allMons,autoSwitch,maxDex,isStale,state.maxRunMins);
if(!rec || isStale())return;
const battle =rec.battle;
const simAtRec =battle ? null:(rec.sim || await simulateTeamCRNAsync(pl.team,th.key,maxDex,rec.floor,24,autoSwitch,meta,plan,checkpoint,isStale));
if(!battle &&(!simAtRec || isStale()))return;
const expF =battle?.floors ?? simAtRec.exp;
const aceTag =pl?.isAce && expF >= 200 ? '<span class="puh-badge gold">👑王牌冲层</span>':'';
const reason =!plan ? '请在游戏内确认主题后重算':!battle ? '战斗重放不可用':battle.floors<rec.floor ? '各起点均未通过首战':
state.maxRunMins && rec.mins>state.maxRunMins ? '所有起点均超时':'';
if(plan && battle && pl.team.length===ug.TEAM)dispatchJobs.push({bay:b,team:pl.team,theme:th.key,day:paris.day,seed:plan.seed});
const goBtnHtml =reason ? `<span class="puh-note">${reason}</span>`:`<button class="puh-btn sm puh-ug-go-one" data-bay="${b}" style="background:#15803d;border-color:#22c55e;color:#fff" ${ugDispatchState.busy ? 'disabled':''}>🚀 一键发车</button>`;
html += `<div class="puh-card${pl?.isAce && expF >= 200 ? ' hl':''}"><div class="puh-card-hd"><div class="puh-card-title">槽位 ${b + 1} · ${th.icon} ${esc(th.name)} (${th.types.map(t => TYPE_CN[t]).join('/')}) ${aceTag}</div><div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap"><span class="puh-badge ${rec.cls}">推荐 ${rec.floor} 层起 · ${rec.tag}</span>${goBtnHtml}</div></div>${pl?.team?.length ? `<div class="puh-mon-grid">${pl.team.map((m,i)=> monCard(m,meta,matchupTags(pl.evs[i]),m._loc === '队' ? '<span class="puh-badge info" style="padding:0 4px;font-size:10px">队</span>':'')).join('')}</div><div class="puh-note">${dispatchResult(battle,plan,simAtRec,rec,ug)}</div>${rec.compareHtml || ''}${plan ? lootPreview(save,meta,th,rec.floor,battle?.floors ?? simAtRec.high,allMons,pl.team):''}`:'<div class="puh-note">当前无可用精灵或今日次数已满。</div>'}</div>`;
}
}
if(!meta.replay){
dispatchJobs.length=0;
html='<div class="puh-card">仅供抽样参考 · 已暂停一键发车 · '+esc(meta.replayCheck.reason)+'</div>'+html;
}
if(ugDispatchState.result)html='<div class="puh-note">上次发车 · '+esc(ugDispatchState.result)+'</div>'+html;
if(dispatchJobs.length >= 2){
html =`<div class="puh-card" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 10px"><span style="font-size:12px;color:#cbd5e1">前瞻本波可发顺序，依次比较 Mega 晶洞、基础神奇糖果、传说晶洞、层数及耗时。各槽预览假设本槽先发，每发一队重算剩余人员、顺序和起点。路闪优先，冒险离队需手动确认。</span><button class="puh-btn sm" id="puh-ug-go-all" style="background:#15803d;border-color:#22c55e;color:#fff;font-weight:700" ${ugDispatchState.busy ? 'disabled':''}>🚀 前瞻发车（${dispatchJobs.length}槽）</button></div>` + html;
}
if(futPlans.length){
html += `<details class="puh-det" style="margin-bottom:10px"><summary>🔒 查看为后续 ${futPlans.length} 趟预留的主力去向</summary><div class="puh-card" style="margin-top:6px">${[...futPlans].sort((a,b)=> b.estFloor - a.estFloor).map(fp =>{const th =meta.themeMap[fp.themeKey];return `<div style="margin-bottom:4px"><b>${th.icon} ${esc(th.name)}</b> · ${fp.nextBay!=null?'槽位 '+(fp.nextBay+1)+' 下轮':'推测'}${fp.isAce && fp.estFloor >= 200 ? ' 👑':''} (${fp.lowFloor}–${fp.estFloor}层)：${esc(fp.team.map(m => `${m.lent?'【借】':''}${m.shiny ? '✨':''}${getMonName(m.id,meta)}(R${toRoman(m.rank || 0)})`).join('、'))}</div>`;}).join('')}</div></details>`;
}
let cTh =meta.themeMap[state.customTheme] || meta.themes[0];
const customQuery =async()=>{
const pv =(await solveGlobal(availMons,[cTh.key],1,maxDex,autoSwitch,bestFloor,meta,true,state.highMode,[],checkpoint,ratings))[0];
const pvRec =await recommendStartWithReplay(save,meta,pv,cTh,bestFloor,paris.minsLeft,1,nextPlan,allMons,autoSwitch,maxDex,isStale,state.maxRunMins);
if(!pvRec || isStale())return;
const pvBattle =pvRec.battle;
const pvSim =pvBattle ? null:(pvRec.sim ||(pv?.team?.length ? await simulateTeamCRNAsync(pv.team,cTh.key,maxDex,pvRec.floor,24,autoSwitch,meta,nextPlan,checkpoint,isStale):null));
if(!pvBattle && pv?.team?.length &&(!pvSim || isStale()))return;
return `<div class="puh-card"><div class="puh-mon-grid">${(pv?.team || []).map((m,i)=> monCard(m,meta,matchupTags(pv.evs[i]))).join('')}</div><div class="puh-note">${(pvBattle || pvSim)? dispatchResult(pvBattle,nextPlan,pvSim,pvRec,ug):'无可用队伍'}</div>${pvRec.compareHtml || ''}</div>`;
};
html += `<div class="puh-sec-hd"><span>🔍 单主题不留手查询</span><select id="puh-theme-sel" class="puh-sel">${meta.themes.map(t => `<option value="${t.key}" ${t.key === cTh.key ? 'selected':''}>${t.icon} ${esc(t.name)}</option>`).join('')}</select></div><button class="puh-btn sm" id="puh-query">查询本主题</button><div id="puh-single"></div>`;
body.innerHTML =html;
const sel =document.getElementById('puh-theme-sel'),query=document.getElementById('puh-query');
const runQuery=async()=>{
if(isStale()|| query.disabled)return;
state.customTheme=sel.value;
cTh=meta.themeMap[sel.value];
const out=document.getElementById('puh-single');
query.disabled=sel.disabled=true;
out.textContent='计算中…';
try{
const result=await customQuery();
if(!isStale())out.innerHTML=result;
}catch(err){
if(!isStale()&& err!==UG_CANCEL)out.textContent='计算失败：'+err.message;
}finally{
if(!isStale())meta.replay?.stop();
query.disabled=sel.disabled=false;
}
};
sel.onchange=query.onclick=runQuery;
const showUgToast =(title,msg)=>{
const busy =!!ugDispatchState.busy;
renderToast(
`ug|${title}|${msg}|${busy ? 1:0}`,
`<div style="flex:1"><b>${esc(title)}</b><div style="font-size:11.5px;color:#cbd5e1;margin-top:2px">${esc(msg)}</div></div><button class="puh-btn sm" id="puh-ug-toast-x">${busy ? '停止':'关闭'}</button>`,
()=>{
const x =document.getElementById('puh-ug-toast-x');
if(x)x.onclick =()=>{if(ugDispatchState.busy)ugDispatchState.cancel =true;hideToast();};
}
);
};
const runDispatchJobs =jobs=>runUgQueue(jobs,meta,showUgToast);
body.querySelectorAll('.puh-ug-go-one').forEach(btn =>{
btn.onclick =()=>{
const bIdx =+btn.dataset.bay;
const job =dispatchJobs.find(x => x.bay === bIdx);
if(job)runDispatchJobs([job]);
};
});
const goAllBtn =body.querySelector('#puh-ug-go-all');
if(goAllBtn)goAllBtn.onclick =()=> runDispatchJobs(dispatchJobs);
}else{
const tk =paris.day,{map,draw,preview,note,next}=dailyRaid(save,meta,tk);
if(!map){
body.innerHTML ='<div class="puh-card">今日团战（'+tk+'）<div class="puh-note">'+
esc(meta.rawCfg.DAY_FILE?.ON ? note:'请先进入游戏团战页读取今日名单。')+'</div></div>';
return;
}
const shIds =new Set(),shRoots =new Set();
for(const m of allMons)if(m.shiny){const b =baseOfId(m.id,meta.dex);shIds.add(m.id);shIds.add(b);shRoots.add(meta.rootOf(b));}
for(const [id,entry] of Object.entries(save.dex ||{}))if(entry?.shiny){
const b =baseOfId(+id,meta.dex);shIds.add(b);shRoots.add(meta.rootOf(b));
}
const rs =save.raids ||{};
const keys =[...meta.regions.map(r => r.key).filter(k => map[k] != null),...Object.keys(map).filter(k => !meta.regions.some(r => r.key === k))];
const regionName =key=>esc(REGION_CN[key] || key);
const summary =next ? '预计重抽到 '+regionName(next)+(map[next] ? ' · ✨'+esc(getMonName(+map[next],meta)):''):esc(note || '');
body.innerHTML =`<div class="puh-card"><div class="puh-card-title">✨ 今日闪光团战（${tk}）${draw ? ' · '+(preview?'预计首抽':'抽中')+' '+regionName(draw):''}</div><div class="puh-note">${summary}</div></div>` + keys.map(rk =>{
const id =+map[rk],d =resolveDex(id,meta),b =baseOfId(id,meta.dex);
const tag =shIds.has(id)|| shIds.has(b)? '<span class="puh-badge info">已有同种闪</span>':(shRoots.has(meta.rootOf(b))? '<span class="puh-badge warn">已有家族闪</span>':'<span class="puh-badge good">🔥 未有此闪</span>');
const key =rk+'|'+tk;
const done =rs.done?.[key] &&(rs.doneBoss?.[key] == null || rs.doneBoss[key] === id)? '<span class="puh-badge good">✅ 已捕获</span>':'';
const tagDraw =draw===rk ?(preview?'预计首抽':'★抽中'):next===rk ? '预计重抽':'';
return `<div class="puh-card${draw === rk ? ' hl':''}"><div class="puh-card-hd"><div class="puh-card-title">${regionName(rk)} ${tagDraw ? '<span class="puh-badge gold">'+tagDraw+'</span>':''} ${done}</div>${tag}</div><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:15px;color:#fef08a">✨ ${esc(getMonName(id,meta))} <small style="color:#9ca3af">#${id}</small></b><div>${d ? typePills(d.types):''}</div></div></div>`;
}).join('');
}
}catch(err){
if(err===UG_CANCEL || isStale())return;
if(loading)quota.textContent='加载失败';
body.innerHTML ='<div class="puh-card"><b style="color:#f87171">读取失败：</b>'+esc(err.message||err)+
(loading?'<div><button class="puh-btn" id="puh-load-retry">重新加载</button></div>':'')+'</div>';
if(loading)body.querySelector('#puh-load-retry').onclick=()=>renderAll(false);
}finally{if(mySeq===renderSeq && !ugDispatchState.busy)META?.replay?.stop();}
}
onRaidDataUpdated =()=>{if(mask.classList.contains('open')&& state.tab === 'raid')renderAll(false);};
const closePanel=()=>{renderSeq++;if(!ugDispatchState.busy)META?.replay?.stop();mask.classList.remove('open');};
document.getElementById('puh-close').onclick =closePanel;
mask.onclick =e =>{if(e.target === mask)closePanel();};
document.getElementById('puh-refresh').onclick =()=> renderAll(true);
document.getElementById('puh-excl-team').onchange =e =>{state.exclTeam =e.target.checked;waveLock =null;renderAll(false);};
document.getElementById('puh-loans').onchange =e =>{state.useLoans=e.target.checked;waveLock=null;renderAll(false);};
document.getElementById('puh-reserve').onchange =e =>{state.useReserve =e.target.checked;waveLock =null;renderAll(false);};
document.getElementById('puh-highmode').onchange =e =>{state.highMode =e.target.checked;waveLock =null;renderAll(false);};
if(maxDurSel)maxDurSel.onchange =e =>{state.maxRunMins =Math.max(0,+e.target.value || 0);saveUgCfg({maxRunMins:state.maxRunMins});renderAll(false);};
mask.querySelectorAll('.puh-tab').forEach(b => b.onclick =()=>{
mask.querySelectorAll('.puh-tab').forEach(x => x.classList.remove('on'));
b.classList.add('on');state.tab =b.dataset.tab;
if(state.tab==='egg')eggView.detail=false;
renderAll(false);
});
(function startWatcher(){
let timerId =null;
let tickInFlight =false;
let rerunRequested =false;
const HIDDEN_MIN_DELAY =5000;
const schedule =delay =>{
if(timerId != null){clearTimeout(timerId);timerId =null;}
const ms =document.hidden ? Math.max(delay,HIDDEN_MIN_DELAY):delay;
timerId =setTimeout(tick,ms);
};
const tick =async()=>{
timerId =null;
if(tickInFlight){rerunRequested =true;return;}
tickInFlight =true;
let nextDelay =3000;
try{
nextDelay =(await pollShinyWatcher())|| 3000;
}finally{
tickInFlight =false;
}
if(rerunRequested && !document.hidden){
rerunRequested =false;
schedule(0);
}else{
rerunRequested =false;
schedule(nextDelay);
}
};
document.addEventListener('visibilitychange',()=>{
if(!document.hidden){
if(tickInFlight){rerunRequested =true;return;}
schedule(0);
}
});
schedule(2500);
})();
}
})();
