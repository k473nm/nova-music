const audio=document.querySelector("#audio");
const fileInput=document.querySelector("#file-input");
const folderInput=document.querySelector("#folder-input");
const trackList=document.querySelector("#track-list");
const libraryList=document.querySelector("#library-list");
const searchInput=document.querySelector("#search");
const dbName="nova-music-library";
let db;
let tracks=[];
let queue=[];
let currentIndex=-1;
let shuffle=false;
let repeat=false;
let toastTimer;
let audioContext;
let analyser;
let sourceNode;
let animationFrame;
let folderHandle=null;
let androidScanPromise=null;
let androidChangeTimer=null;
let favorites=new Set();
const $=id=>document.getElementById(id);
const faNumber=value=>new Intl.NumberFormat("fa-IR").format(value);
const formatTime=value=>{if(!Number.isFinite(value))return "۰:۰۰";const m=Math.floor(value/60),s=Math.floor(value%60);return faNumber(m)+":"+faNumber(String(s).padStart(2,"0"));};
function notify(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2600);}
function openDatabase(){return new Promise((resolve,reject)=>{const request=indexedDB.open(dbName,1);request.onupgradeneeded=()=>{const database=request.result;if(!database.objectStoreNames.contains("tracks"))database.createObjectStore("tracks",{keyPath:"id"});if(!database.objectStoreNames.contains("settings"))database.createObjectStore("settings",{keyPath:"key"});};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
function storeRecord(store,mode,operation){return new Promise((resolve,reject)=>{const tx=db.transaction(store,mode);let result;let request;try{request=operation(tx.objectStore(store));}catch(error){reject(error);return;}if(request){request.onsuccess=()=>{result=request.result;};request.onerror=()=>reject(request.error);}tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error||new Error("IndexedDB transaction failed"));tx.onabort=()=>reject(tx.error||new Error("IndexedDB transaction aborted"));});}
async function saveTrack(track){await storeRecord("tracks","readwrite",store=>store.put({id:track.id,sourceId:track.sourceId||null,name:track.name,fileName:track.fileName,blob:track.blob,duration:track.duration,lyrics:track.lyrics||""}));}
async function loadLibrary(){try{db=await openDatabase();db.onversionchange=()=>{db.close();notify("پایگاه داده در تب دیگری به‌روزرسانی شد؛ صفحه را دوباره بارگذاری کن.");};const records=await storeRecord("tracks","readonly",store=>store.getAll());tracks=records.map(record=>({...record,fileName:record.fileName||record.name,url:URL.createObjectURL(record.blob)}));const settings=await storeRecord("settings","readonly",store=>store.getAll());const favoriteSetting=settings.find(item=>item.key==="favorites");favorites=new Set(favoriteSetting?.value||[]);const queueSetting=settings.find(item=>item.key==="queue");queue=Array.isArray(queueSetting?.value)?queueSetting.value.filter(id=>tracks.some(track=>track.id===id)):tracks.map(track=>track.id);render();const saved=await storeRecord("settings","readonly",store=>store.get("music-folder"));if(saved?.handle){folderHandle=saved.handle;const permission=await folderHandle.queryPermission({mode:"read"});if(permission==="granted")await syncMusicFolder();}}catch(error){notify("ذخیره‌سازی دائمی در این مرورگر در دسترس نیست.");}}
function trackName(name){return name.replace(/\.[^.]+$/,"").replace(/[_-]+/g," ").trim();}
async function addFiles(files,autoPlay=true){const candidates=[...files].filter(file=>file.type.startsWith("audio/")||/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name));if(!candidates.length){notify("فایل صوتی معتبری انتخاب نشد.");return;}let added=0;for(const file of candidates){if(file.novaSourceId?tracks.some(track=>track.sourceId===file.novaSourceId):tracks.some(track=>track.fileName===file.name&&track.blob.size===file.size))continue;const track={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),sourceId:file.novaSourceId||null,name:trackName(file.name),fileName:file.novaRelativePath||file.webkitRelativePath||file.name,blob:file,duration:0,url:URL.createObjectURL(file)};tracks.push(track);const probe=new Audio();probe.preload="metadata";probe.src=track.url;probe.addEventListener("loadedmetadata",async()=>{track.duration=probe.duration;await saveTrack(track).catch(()=>{});render();},{once:true});await saveTrack(track);added++;}for(const track of tracks){if(!queue.includes(track.id))queue.push(track.id);}await saveSettings();render();if(autoPlay&&currentIndex<0&&tracks.length)playTrack(0);notify(added?faNumber(added)+" آهنگ به کتابخانه اضافه شد.":"این فایل‌ها قبلاً در کتابخانه هستند.");}
function playIcon(paused){return paused?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z"/></svg>';}
function updatePlaybackButtons(){const paused=audio.paused;["play-button","expanded-play"].forEach(id=>{const button=$(id);button.innerHTML=playIcon(paused);button.setAttribute("aria-label",paused?"پخش":"مکث");});}
async function saveSettings(){if(!db)return;await storeRecord("settings","readwrite",store=>{store.put({key:"favorites",value:[...favorites]});store.put({key:"queue",value:queue});});}
function addToQueue(id){if(!queue.includes(id)){queue.push(id);saveSettings();render();notify("به صف پخش اضافه شد.");}else notify("این آهنگ از قبل در صف است.");}
async function removeTrack(id){const index=tracks.findIndex(track=>track.id===id);if(index<0)return;const wasCurrent=tracks[index].id===tracks[currentIndex]?.id;await storeRecord("tracks","readwrite",store=>store.delete(id));if(wasCurrent){audio.pause();audio.removeAttribute("src");audio.load();currentIndex=-1;$("now-title").textContent="هنوز چیزی پخش نمی‌شود";$("now-artist").textContent="یک آهنگ از کتابخانه انتخاب کن";}tracks.splice(index,1);queue=queue.filter(item=>item!==id);favorites.delete(id);if(currentIndex>index)currentIndex--;await saveSettings();render();updatePlaybackButtons();notify("آهنگ از کتابخانه حذف شد.");}
function renderList(container,list){container.innerHTML="";list.forEach(track=>{const row=document.createElement("div");row.className="track-row-item"+(tracks[currentIndex]?.id===track.id?" playing":"");row.innerHTML='<div class="track-info"><div class="track-cover">♫</div><div class="track-text"><b></b><small></small></div></div><span class="track-duration"></span><div class="track-actions"><button class="row-add" type="button" aria-label="افزودن به صف" title="افزودن به صف">＋</button><button class="row-remove" type="button" aria-label="حذف از کتابخانه" title="حذف از کتابخانه">×</button></div>';row.querySelector(".track-text b").textContent=track.name;row.querySelector(".track-text small").textContent=track.fileName;row.querySelector(".track-duration").textContent=formatTime(track.duration);row.addEventListener("click",event=>{if(event.target.closest("button"))return;let index=queue.indexOf(track.id);if(index<0){queue.push(track.id);saveSettings();}playTrack(tracks.findIndex(item=>item.id===track.id));openNowPlaying();});row.querySelector(".row-add").addEventListener("click",()=>addToQueue(track.id));row.querySelector(".row-remove").addEventListener("click",()=>removeTrack(track.id));container.append(row);});}
function render(){const term=searchInput.value.trim().toLocaleLowerCase();const filtered=tracks.filter(track=>track.name.toLocaleLowerCase().includes(term));renderList(trackList,filtered);renderList(libraryList,filtered);$("track-count").textContent=faNumber(tracks.length)+" آهنگ";$("library-count").textContent=faNumber(filtered.length)+" آهنگ";$("empty-state").hidden=tracks.length>0;$("track-table-wrap").hidden=tracks.length===0;$("library-empty").hidden=filtered.length>0;$("queue-list").innerHTML="";const queued=queue.map(id=>tracks.find(track=>track.id===id)).filter(Boolean);queued.forEach(track=>{const row=document.createElement("div");row.className="queue-row";row.innerHTML='<div class="track-cover">♫</div><div><b></b><small></small></div><span></span>';row.querySelector("b").textContent=track.name;row.querySelector("small").textContent=track.fileName;row.querySelector("span").textContent=formatTime(track.duration);const remove=document.createElement("button");remove.className="queue-remove";remove.type="button";remove.textContent="×";remove.setAttribute("aria-label","حذف از صف");remove.addEventListener("click",event=>{event.stopPropagation();queue=queue.filter(id=>id!==track.id);saveSettings();render();});row.append(remove);row.addEventListener("click",()=>{playTrack(tracks.findIndex(item=>item.id===track.id));openNowPlaying();});$("queue-list").append(row);});$("queue-empty").hidden=queued.length>0;}
function playTrack(index){if(index<0||index>=tracks.length)return;currentIndex=index;const selectedId=tracks[index].id;if(!queue.includes(selectedId)){queue.push(selectedId);saveSettings();}const track=tracks[index];audio.src=track.url;audio.play().then(()=>{$("play-button").textContent="Ⅱ";$("expanded-play").textContent="Ⅱ";}).catch(()=>{ $("play-button").textContent="▶";$("expanded-play").textContent="▶";notify("برای شروع پخش، دوباره دکمهٔ پخش را بزن.");});$("now-title").textContent=track.name;$("now-artist").textContent=track.fileName;$("expanded-title").textContent=track.name;$("expanded-artist").textContent=track.fileName;renderLyrics();const favorite=favorites.has(track.id);["favorite-button","expanded-favorite"].forEach(id=>{$(id).classList.toggle("active",favorite);$(id).textContent=favorite?"♥":"♡";});render();setupVisualizer();}
function openLyrics(){
  const track=tracks[currentIndex];
  if(!track){notify("ابتدا یک آهنگ پخش کن.");return;}
  $("lyrics-track-name").textContent=track.name;
  $("lyrics-editor").value=track.lyrics||"";
  $("lyrics-google").href="https://www.google.com/search?q="+encodeURIComponent("متن آهنگ "+track.name);
  $("lyrics-dialog").classList.add("open");
  $("lyrics-dialog").setAttribute("aria-hidden","false");
  $("lyrics-editor").focus();
}
function closeLyrics(){
  $("lyrics-dialog").classList.remove("open");
  $("lyrics-dialog").setAttribute("aria-hidden","true");
}
async function saveLyrics(){
  const track=tracks[currentIndex];
  if(!track)return;
  track.lyrics=$("lyrics-editor").value.trim();
  try{
    await saveTrack(track);
    renderLyrics();
    closeLyrics();
    notify(track.lyrics?"متن ترانه برای این آهنگ ذخیره شد.":"متن ترانه حذف شد.");
  }catch(error){notify("ذخیرهٔ متن ترانه انجام نشد.");}
}
function renderLyrics(){
  const track=tracks[currentIndex];
  const panel=$("playing-lyrics");
  if(!panel)return;
  panel.textContent=track?.lyrics||"برای این آهنگ هنوز متنی ذخیره نشده است.";
  panel.classList.toggle("has-lyrics",Boolean(track?.lyrics));
}
function nextTrack(){if(!queue.length)return;const currentId=tracks[currentIndex]?.id;const position=queue.indexOf(currentId);let nextId;if(shuffle&&queue.length>1){const choices=queue.filter(id=>id!==currentId);nextId=choices[Math.floor(Math.random()*choices.length)];}else if(position<queue.length-1)nextId=queue[position+1];else if(repeat)nextId=queue[0];else{audio.pause();return;}const index=tracks.findIndex(track=>track.id===nextId);if(index>=0)playTrack(index);}
function previousTrack(){if(audio.currentTime>3){audio.currentTime=0;return;}const position=queue.indexOf(tracks[currentIndex]?.id);const id=queue[Math.max(0,position-1)];const index=tracks.findIndex(track=>track.id===id);if(index>=0)playTrack(index);}

async function importDesktopLibrary(){
  if(!window.NOVA_DESKTOP?.supported)return;
  try{
    const result=await window.NOVA_DESKTOP.scan();
    const files=[];
    for(const item of result.tracks||[]){
      try{
        const response=await fetch(item.url);
        if(!response.ok)continue;
        const blob=await response.blob();
        const file = new File([blob], item.name, {
          type: item.mimeType || blob.type || "application/octet-stream",
          lastModified: item.modified || Date.now()
        });
        Object.defineProperty(file, "novaSourceId", { value: String(item.id) });
        Object.defineProperty(file, "novaRelativePath", { value: item.relativePath || item.name });
        files.push(file);
      }catch(error){
        // Keep scanning if one local file is unavailable.
      }
    }
    if(files.length)await addFiles(files,false);
    else if(!tracks.length&&result.folders?.length)notify("در پوشه‌های انتخاب‌شده فایل صوتی پشتیبانی‌شده‌ای پیدا نشد.");
  }catch(error){
    notify("خواندن پوشه‌های موسیقی ویندوز انجام نشد.");
  }
}

async function chooseDesktopMusicFolder(){
  try{
    const result=await window.NOVA_DESKTOP.chooseFolder();
    if(!result.canceled){
      await importDesktopLibrary();
      notify("پوشه‌ها اسکن شدند و موسیقی‌های تازه اضافه شدند.");
    }
  }catch(error){
    notify("انتخاب پوشهٔ موسیقی انجام نشد.");
  }
}

function isAndroidRuntime(){
  return window.Capacitor?.getPlatform?.()==="android";
}

async function legacyImportAndroidLibrary(){
  if(!isAndroidRuntime())return;
  if(!window.NOVA_ANDROID_LIBRARY?.supported()||!window.NOVA_ANDROID_LIBRARY.copy){
    notify("اتصال کتابخانهٔ اندروید کامل نیست؛ نسخهٔ جدید برنامه را نصب کن.");
    return;
  }
  if(androidScanPromise)return androidScanPromise;
  androidScanPromise=(async()=>{
    try{
      notify("در حال فهرست‌کردن موسیقی‌های گوشی…");
      const result=await window.NOVA_ANDROID_LIBRARY.scan();
      const items=result.tracks||[];
      let batch=[];
      let imported=0;
      let processed=0;
      for(const item of items){
        const sourceId=String(item.id);
        if(tracks.some(track=>track.sourceId===sourceId)){
          processed++;
          continue;
        }
        try{
          const cached=await window.NOVA_ANDROID_LIBRARY.copy(sourceId);
          const localUrl=window.Capacitor.convertFileSrc(cached.path);
          const response=await fetch(localUrl);
          if(!response.ok)throw new Error("خواندن فایل صوتی انجام نشد.");
          const blob=await response.blob();
          const file=new File([blob],cached.name||item.name||("audio-"+sourceId),{
            type:item.mimeType||blob.type||"audio/mpeg",
            lastModified:(Number(item.modified)||Date.now()/1000)*1000
          });
          Object.defineProperty(file,"novaSourceId",{value:sourceId});
          batch.push(file);
          if(batch.length>=3){
            const before=tracks.length;
            await addFiles(batch,false);
            imported+=Math.max(0,tracks.length-before);
            batch=[];
          }
        }catch(error){
          // Continue importing the remaining files if one item is unavailable.
        }
        processed++;
        if(processed%10===0){
          notify("در حال افزودن موسیقی‌ها… "+faNumber(processed)+" از "+faNumber(items.length));
          await new Promise(resolve=>setTimeout(resolve,0));
        }
      }
      if(batch.length){
        const before=tracks.length;
        await addFiles(batch,false);
        imported+=Math.max(0,tracks.length-before);
      }
      if(items.length===0)notify("در کتابخانهٔ صوتی گوشی فایلی پیدا نشد.");
      else notify(imported?faNumber(imported)+" آهنگ تازه وارد کتابخانه شد.":"همهٔ آهنگ‌های گوشی از قبل در کتابخانه هستند.");
    }catch(error){
      notify(error?.message||"دسترسی به کتابخانهٔ صوتی انجام نشد.");
    }finally{
      androidScanPromise=null;
    }
  })();
  return androidScanPromise;
}

async function watchAndroidLibrary(){
  if(!window.NOVA_ANDROID_LIBRARY?.supported()||!window.NOVA_ANDROID_LIBRARY.watch)return;
  try{
    await window.NOVA_ANDROID_LIBRARY.watch(()=>{
      clearTimeout(androidChangeTimer);
      androidChangeTimer=setTimeout(()=>importAndroidLibrary(),1200);
    });
  }catch(error){
    // Resume scanning remains available if the media observer cannot start.
  }
}

function openNowPlaying(){if(currentIndex<0){notify("ابتدا یک آهنگ انتخاب کن.");return;}$("now-playing-screen").classList.add("open");$("now-playing-screen").setAttribute("aria-hidden","false");document.body.classList.add("player-expanded");setupVisualizer();}
function closeNowPlaying(){$("now-playing-screen").classList.remove("open");$("now-playing-screen").setAttribute("aria-hidden","true");document.body.classList.remove("player-expanded");}
function togglePlay(){if(!audio.src){if(tracks.length)playTrack(0);else notify("ابتدا فایل موسیقی اضافه کن.");return;}if(audio.paused)audio.play().catch(()=>{});else audio.pause();}
function toggleFavorite(){const track=tracks[currentIndex];if(!track)return;if(favorites.has(track.id))favorites.delete(track.id);else favorites.add(track.id);const active=favorites.has(track.id);["favorite-button","expanded-favorite"].forEach(id=>{$(id).classList.toggle("active",active);$(id).textContent=active?"♥":"♡";});saveSettings();}
function seek(value){if(Number.isFinite(audio.duration))audio.currentTime=Number(value)/1000*audio.duration;}
function setupVisualizer(){if(!audioContext){const AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass)return;audioContext=new AudioContextClass();analyser=audioContext.createAnalyser();analyser.fftSize=128;analyser.smoothingTimeConstant=.82;sourceNode=audioContext.createMediaElementSource(audio);sourceNode.connect(analyser);analyser.connect(audioContext.destination);}if(audioContext.state==="suspended")audioContext.resume();if(!animationFrame)drawVisualizer();}
function drawVisualizer(){const canvas=$("waveform"),ctx=canvas.getContext("2d");const width=canvas.clientWidth*devicePixelRatio,height=canvas.clientHeight*devicePixelRatio;if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}const bars=48,data=new Uint8Array(analyser?.frequencyBinCount||bars);const draw=()=>{animationFrame=requestAnimationFrame(draw);if(analyser)analyser.getByteFrequencyData(data);ctx.clearRect(0,0,width,height);const gap=5*devicePixelRatio,barWidth=(width-gap*(bars-1))/bars;for(let i=0;i<bars;i++){const value=analyser&& !audio.paused?data[Math.floor(i*data.length/bars)]/255:0.035;const barHeight=Math.max(3*devicePixelRatio,value*height*.9);const x=i*(barWidth+gap),y=(height-barHeight)/2;const gradient=ctx.createLinearGradient(0,y,0,y+barHeight);gradient.addColorStop(0,"#f0a4b5");gradient.addColorStop(1,"#a62f53");ctx.fillStyle=gradient;ctx.beginPath();ctx.roundRect(x,y,barWidth,barHeight,barWidth/2);ctx.fill();}};draw();}
async function chooseMusicFolder(){if(!("showDirectoryPicker"in window)){if("webkitdirectory" in folderInput)folderInput.click();else fileInput.click();notify("پوشه یا چند فایل موسیقی را از برنامهٔ فایل‌های دستگاه انتخاب کن.");return;}try{folderHandle=await window.showDirectoryPicker({mode:"read"});await storeRecord("settings","readwrite",store=>store.put({key:"music-folder",handle:folderHandle}));await syncMusicFolder();notify("پوشهٔ موسیقی به NOVA متصل شد.");}catch(error){if(error.name!=="AbortError")notify("دسترسی به پوشه داده نشد.");}}
async function syncMusicFolder(){if(!folderHandle)return;try{let permission=await folderHandle.queryPermission({mode:"read"});if(permission!=="granted")permission=await folderHandle.requestPermission({mode:"read"});if(permission!=="granted"){notify("برای همگام‌سازی پوشه باید دوباره اجازه بدهی.");return;}const files=[];for await(const entry of folderHandle.values()){if(entry.kind==="file"&&/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(entry.name))files.push(await entry.getFile());}await addFiles(files);}catch(error){notify("خواندن پوشهٔ موسیقی ممکن نشد.");}}
fileInput.addEventListener("change",()=>{addFiles(fileInput.files);fileInput.value="";});
folderInput.addEventListener("change",()=>{addFiles(folderInput.files);folderInput.value="";});
$("folder-button").addEventListener("click",()=>{
  if(window.NOVA_DESKTOP?.supported){
    chooseDesktopMusicFolder();
    return;
  }
  if(isAndroidRuntime()){
    importAndroidLibrary();
    return;
  }
  if(/Android/i.test(navigator.userAgent)){
    notify("برای اسکن خودکار همهٔ آهنگ‌ها باید نسخهٔ APK اندروید NOVA را نصب کنی؛ نسخهٔ وب اجازهٔ اسکن کامل حافظه را ندارد.");
    return;
  }
  if(folderHandle)syncMusicFolder();
  else chooseMusicFolder();
});
$("play-button").addEventListener("click",togglePlay);$("expanded-play").addEventListener("click",togglePlay);
$("next-button").addEventListener("click",nextTrack);$("expanded-next").addEventListener("click",nextTrack);
$("previous-button").addEventListener("click",previousTrack);$("expanded-previous").addEventListener("click",previousTrack);
function setShuffle(){shuffle=!shuffle;["shuffle-button","expanded-shuffle"].forEach(id=>$(id).classList.toggle("active",shuffle));}
function setRepeat(){repeat=!repeat;["repeat-button","expanded-repeat"].forEach(id=>$(id).classList.toggle("active",repeat));}
$("shuffle-button").addEventListener("click",setShuffle);$("expanded-shuffle").addEventListener("click",setShuffle);
$("repeat-button").addEventListener("click",setRepeat);$("expanded-repeat").addEventListener("click",setRepeat);
$("favorite-button").addEventListener("click",toggleFavorite);$("expanded-favorite").addEventListener("click",toggleFavorite);
$("seek").addEventListener("input",()=>seek($("seek").value));$("expanded-seek").addEventListener("input",()=>seek($("expanded-seek").value));
audio.addEventListener("timeupdate",()=>{const value=audio.duration?Math.round(audio.currentTime/audio.duration*1000):0;$("current-time").textContent=formatTime(audio.currentTime);$("duration").textContent=formatTime(audio.duration);$("expanded-current-time").textContent=formatTime(audio.currentTime);$("expanded-duration").textContent=formatTime(audio.duration);$("seek").value=value;$("expanded-seek").value=value;});
audio.addEventListener("ended",nextTrack);audio.addEventListener("play",()=>{updatePlaybackButtons();setupVisualizer();});audio.addEventListener("pause",updatePlaybackButtons);
function setVolume(value){audio.volume=Number(value);$("volume").value=value;$("expanded-volume").value=value;}
$("volume").addEventListener("input",()=>setVolume($("volume").value));$("expanded-volume").addEventListener("input",()=>setVolume($("expanded-volume").value));setVolume(.8);
searchInput.addEventListener("input",render);
document.querySelectorAll(".nav-item").forEach(button=>button.addEventListener("click",()=>{document.querySelectorAll(".nav-item").forEach(item=>item.classList.toggle("active",item===button));document.querySelectorAll(".view").forEach(view=>view.classList.toggle("active",view.id==="view-"+button.dataset.view));$("view-title").textContent=button.textContent.trim();$("sidebar").classList.remove("open");}));
$("clear-queue").addEventListener("click",()=>{queue=[];saveSettings();render();notify("صف پخش پاک شد.");});
$("mobile-menu").addEventListener("click",()=>$("sidebar").classList.toggle("open"));
$("theme-toggle").addEventListener("click",()=>{document.body.classList.toggle("light");localStorage.setItem("nova-theme",document.body.classList.contains("light")?"light":"dark");});
$("lyrics-open").addEventListener("click",openLyrics);
$("lyrics-open-inline").addEventListener("click",openLyrics);
$("lyrics-close").addEventListener("click",closeLyrics);
$("lyrics-save").addEventListener("click",saveLyrics);
$("lyrics-delete").addEventListener("click",()=>{$("lyrics-editor").value="";saveLyrics();});
$("lyrics-dialog").addEventListener("click",event=>{if(event.target===$("lyrics-dialog"))closeLyrics();});
$("open-now-playing").addEventListener("click",openNowPlaying);$("mini-cover").addEventListener("click",openNowPlaying);
$("close-now-playing").addEventListener("click",closeNowPlaying);
$("expanded-queue").addEventListener("click",()=>{closeNowPlaying();document.querySelector('[data-view="queue"]').click();});
document.addEventListener("keydown",event=>{if(event.key==="Escape"){closeLyrics();closeNowPlaying();}});
if(localStorage.getItem("nova-theme")==="light")document.body.classList.add("light");
if("serviceWorker"in navigator&&location.protocol!=="file:")window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
loadLibrary().then(async()=>{
  updatePlaybackButtons();
  if(isAndroidRuntime()){
    await watchAndroidLibrary();
    await importAndroidLibrary();
  }
  if(window.NOVA_DESKTOP?.supported){
    const library=await window.NOVA_DESKTOP.scan();
    if(library.folders?.length)await importDesktopLibrary();
  }
});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){
    if(isAndroidRuntime())importAndroidLibrary();
    importDesktopLibrary();
  }});
