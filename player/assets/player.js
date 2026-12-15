const audio=document.querySelector("#audio");
const fileInput=document.querySelector("#file-input");
const trackList=document.querySelector("#track-list");
const libraryList=document.querySelector("#library-list");
const queueList=document.querySelector("#queue-list");
const searchInput=document.querySelector("#search");
const tracks=[];
let queue=[];
let currentIndex=-1;
let shuffle=false;
let repeat=false;
let toastTimer;
const $=id=>document.getElementById(id);
const faNumber=value=>new Intl.NumberFormat("fa-IR").format(value);
const formatTime=value=>{if(!Number.isFinite(value))return "۰:۰۰";const m=Math.floor(value/60),s=Math.floor(value%60);return faNumber(m)+":"+faNumber(String(s).padStart(2,"0"));};
function notify(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2400);}
function trackName(file){return file.name.replace(/\.[^.]+$/,"").replace(/[_-]+/g," ").trim();}
function addFiles(files){const added=[...files].filter(file=>file.type.startsWith("audio/")||/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name));if(!added.length){notify("فایل صوتی معتبری انتخاب نشد.");return;}added.forEach(file=>{const track={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),file,name:trackName(file),url:URL.createObjectURL(file),duration:0};tracks.push(track);const probe=new Audio();probe.preload="metadata";probe.src=track.url;probe.addEventListener("loadedmetadata",()=>{track.duration=probe.duration;render();},{once:true});});queue=tracks.map(t=>t.id);render();if(currentIndex<0)playTrack(0);notify(added.length+" فایل به کتابخانه اضافه شد.");}
function renderList(container,list,showQueue=false){container.innerHTML="";list.forEach((track,index)=>{const row=document.createElement("div");row.className="track-row-item"+(tracks[currentIndex]?.id===track.id?" playing":"");row.innerHTML='<div class="track-info"><div class="track-cover">♫</div><div class="track-text"><b></b><small></small></div></div><span class="track-duration"></span><button class="row-add" aria-label="پخش آهنگ">▶</button>';row.querySelector(".track-text b").textContent=track.name;row.querySelector(".track-text small").textContent=track.file.name;row.querySelector(".track-duration").textContent=formatTime(track.duration);row.addEventListener("click",()=>playTrack(tracks.findIndex(t=>t.id===track.id)));row.querySelector("button").addEventListener("click",event=>{event.stopPropagation();playTrack(tracks.findIndex(t=>t.id===track.id));});container.append(row);});}
function render(){const term=searchInput.value.trim().toLocaleLowerCase();const filtered=tracks.filter(t=>t.name.toLocaleLowerCase().includes(term));renderList(trackList,filtered);renderList(libraryList,filtered);$("track-count").textContent=faNumber(tracks.length)+" آهنگ";$("library-count").textContent=faNumber(filtered.length)+" آهنگ";$("empty-state").hidden=tracks.length>0;$("track-table-wrap").hidden=tracks.length===0;$("library-empty").hidden=filtered.length>0;$("queue-list").innerHTML="";const queued=queue.map(id=>tracks.find(t=>t.id===id)).filter(Boolean);queued.forEach((t,i)=>{const row=document.createElement("div");row.className="queue-row";row.innerHTML='<div class="track-cover">♫</div><div><b></b><small></small></div><span></span>';row.querySelector("b").textContent=t.name;row.querySelector("small").textContent=t.file.name;row.querySelector("span").textContent=formatTime(t.duration);row.addEventListener("click",()=>playTrack(tracks.findIndex(x=>x.id===t.id)));$("queue-list").append(row);});$("queue-empty").hidden=queued.length>0;}
function playTrack(index){if(index<0||index>=tracks.length)return;currentIndex=index;const track=tracks[index];audio.src=track.url;audio.play().then(()=>{$("play-button").textContent="Ⅱ";}).catch(()=>{$("play-button").textContent="▶";notify("پخش این فایل در مرورگر پشتیبانی نشد.");});$("now-title").textContent=track.name;$("now-artist").textContent=track.file.name;$("favorite-button").classList.remove("active");$("favorite-button").textContent="♡";render();}
function nextTrack(){if(!queue.length){audio.pause();$("play-button").textContent="▶";return;}const currentId=tracks[currentIndex]?.id;const position=queue.indexOf(currentId);let nextId;if(shuffle&&queue.length>1){const choices=queue.filter(id=>id!==currentId);nextId=choices[Math.floor(Math.random()*choices.length)];}else if(position<queue.length-1){nextId=queue[position+1];}else if(repeat){nextId=queue[0];}else{audio.pause();$("play-button").textContent="▶";return;}const nextIndex=tracks.findIndex(track=>track.id===nextId);if(nextIndex>=0)playTrack(nextIndex);}
function previousTrack(){if(audio.currentTime>3){audio.currentTime=0;return;}if(!queue.length)return;const position=queue.indexOf(tracks[currentIndex]?.id);const previousId=queue[Math.max(0,position-1)];const previousIndex=tracks.findIndex(track=>track.id===previousId);if(previousIndex>=0)playTrack(previousIndex);}
fileInput.addEventListener("change",()=>{addFiles(fileInput.files);fileInput.value="";});
$("play-button").addEventListener("click",()=>{if(!audio.src){if(tracks.length)playTrack(0);else notify("ابتدا فایل موسیقی اضافه کن.");return;}if(audio.paused)audio.play().then(()=>$("play-button").textContent="Ⅱ");else{audio.pause();$("play-button").textContent="▶";}});
$("next-button").addEventListener("click",nextTrack);$("previous-button").addEventListener("click",previousTrack);
$("shuffle-button").addEventListener("click",()=>{shuffle=!shuffle;$("shuffle-button").classList.toggle("active",shuffle);notify(shuffle?"پخش تصادفی روشن شد.":"پخش تصادفی خاموش شد.");});
$("repeat-button").addEventListener("click",()=>{repeat=!repeat;$("repeat-button").classList.toggle("active",repeat);notify(repeat?"تکرار صف روشن شد.":"تکرار صف خاموش شد.");});
$("favorite-button").addEventListener("click",()=>{if(currentIndex<0)return;const active=$("favorite-button").classList.toggle("active");$("favorite-button").textContent=active?"♥":"♡";notify(active?"به علاقه‌مندی‌ها افزوده شد.":"از علاقه‌مندی‌ها برداشته شد.");});
$("seek").addEventListener("input",()=>{if(Number.isFinite(audio.duration))audio.currentTime=(Number($("seek").value)/1000)*audio.duration;});
audio.addEventListener("timeupdate",()=>{$("current-time").textContent=formatTime(audio.currentTime);$("duration").textContent=formatTime(audio.duration);$("seek").value=audio.duration?Math.round(audio.currentTime/audio.duration*1000):0;});
audio.addEventListener("ended",nextTrack);audio.addEventListener("play",()=>$("play-button").textContent="Ⅱ");audio.addEventListener("pause",()=>$("play-button").textContent="▶");
$("volume").addEventListener("input",()=>audio.volume=Number($("volume").value));audio.volume=.8;
searchInput.addEventListener("input",render);
document.querySelectorAll(".nav-item").forEach(button=>button.addEventListener("click",()=>{document.querySelectorAll(".nav-item").forEach(item=>item.classList.toggle("active",item===button));document.querySelectorAll(".view").forEach(view=>view.classList.toggle("active",view.id==="view-"+button.dataset.view));$("view-title").textContent=button.textContent.trim();$("sidebar").classList.remove("open");}));
$("clear-queue").addEventListener("click",()=>{queue=[];render();notify("صف پخش پاک شد.");});
$("mobile-menu").addEventListener("click",()=>$("sidebar").classList.toggle("open"));
$("theme-toggle").addEventListener("click",()=>{document.body.classList.toggle("light");localStorage.setItem("nova-theme",document.body.classList.contains("light")?"light":"dark");});
if(localStorage.getItem("nova-theme")==="light")document.body.classList.add("light");
if("serviceWorker"in navigator&&location.protocol!=="file:")window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
