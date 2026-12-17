import * as testWorld from "./public/world.mjs";
import { run } from "./route-helper.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
for (const format of ["standalone", "modules"])
for (const autoplayBlocked of [false, true])
test(`${format} (autoplay ${autoplayBlocked ? "blocked" : "allowed"}): campaign, responsive layouts, controls and submission`, async () => {
  const source = format === "standalone"
    ? readFileSync("Christmas-Heist.html", "utf8")
        .split('<script type="module">')[1].split("</script>")[0]
    : readFileSync("public/game.mjs", "utf8")
        .replace("import {", "const {")
        .replace('} from "./world.mjs";', "} = testWorld;");
  const nodes = new Map(),
    storage = new Map();
  const noop = () => {};
  const get = (id) => {
    if (!nodes.has(id))
      nodes.set(id, {
        getContext: () => new Proxy({}, { get: (_, key) => key === "createRadialGradient" ? () => ({ addColorStop: noop }) : noop }),
        style: {},
        firstElementChild: { style: {} },
        isConnected: true,
        value: "",
        checked: false,
        focus: noop,
        setAttribute: noop,
        captures: new Set(),
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 112, height: 112 }),
        setPointerCapture(id) { this.captures.add(id); },
        hasPointerCapture(id) { return this.captures.has(id); },
        releasePointerCapture(id) { this.captures.delete(id); },
      });
    return nodes.get(id);
  };
  let menuHTML = "";
  Object.defineProperty(get("menu"), "innerHTML", {
    get: () => menuHTML,
    set: value => {
      menuHTML = value;
      // Replacing a panel creates a new, enabled start button in the browser.
      if (value.includes('id="start"')) get("start").disabled = false;
    },
  });
  const env = {
    testWorld,
    URL,
    heistCampaign: JSON.parse(readFileSync("campaign.json", "utf8")),
    heistArt: Object.fromEntries(readdirSync("public/art")
      .filter(n => n.endsWith(".png"))
      .map(n => [n.slice(0, -4), "data:image/png;base64,test"])),
    document: { getElementById: get, querySelector: get, createElement: get },
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (k, v) => storage.set(k, v),
    },
    addEventListener: (name, fn) => {
      env[name] = fn;
    },
    innerWidth: 390,
    innerHeight: 844,
    requestAnimationFrame: noop,
    Image: class {
      async decode() {
        assert.match(this.src, /^data:image\/png;base64,/);
      }
    },
    clockTime: 100,
    performance: { now: () => env.clockTime },
    viewPadding: { paddingTop: "106px", paddingRight: "24px", paddingBottom: "212px", paddingLeft: "24px" },
    getComputedStyle: () => env.viewPadding,
    assert,
    run,
    AbortSignal,
    requests: [],
    audioNodes: [],
    navigator: { audioSession: { type: "auto" } },
    unlockSources: [],
    autoplayBlocked,
    intervalStarts: 0,
    AudioContext: class {
      currentTime = 0;
      sampleRate = 48000;
      state = "suspended";
      resumes = 0;
      blocked = autoplayBlocked;
      destination = {};
      resume() {
        this.resumes++;
        if (this.blocked) return Promise.reject(Error("Gesture required"));
        this.state = "running";
        return Promise.resolve();
      }
      suspend() { this.state = "suspended"; return Promise.resolve(); }
      createBuffer() { return {}; }
      createBufferSource() {
        const source = { connect: noop, disconnect: noop,
          start() { this.started = true; } };
        env.unlockSources.push(source);
        return source;
      }
      createGain() {
        const node = { gain: {
          value: 1,
          setValueAtTime(value) { this.value = value; },
          exponentialRampToValueAtTime: noop,
        }, connect(target) { this.output = target; return target; } };
        return node;
      }
      createOscillator() {
        const node = { frequency: {}, start: noop, stop: noop,
          connect(target) { this.output = target; return target; } };
        env.audioNodes.push(node);
        return node;
      }
    },
    setInterval: (callback) => { env.musicTick = callback; return ++env.intervalStarts; },
    clearInterval: noop,
    fetch: async (url) => {
      env.requests.push(url);
      throw Error("Unexpected request");
    },
  };
  await runInNewContext(
    "(async()=>{" +
      source.split("init().catch")[0] +
      `
 await init()
 assert.equal(state,"home")
 assert.equal(loadedImages,names.length)
 assert.equal(loading.hidden,true)
 assert.equal(loading.firstElementChild.style.width,"100%")
 assert.equal(muted,false,"music is enabled automatically on load")
 assert.equal(audio.resumes,1,"loading attempts playback without a sound-button tap")
 assert.equal(intervalStarts,1)
 assert.equal(navigator.audioSession.type,"playback","Safari uses the music playback session")
 if(autoplayBlocked){
  assert.equal(audio.state,"suspended")
  musicTick()
  assert.equal(note,0,"blocked autoplay does not skip through the melody")
  assert.equal(audioNodes.length,0)
  audio.blocked=false
  touchend({})
  assert.ok(unlockSources.at(-1).started,"native touch activation starts an audio source")
 }
 assert.equal(audio.state,"running")
 musicTick()
 assert.ok(audioNodes.length>0,"music plays once autoplay is allowed or a tap unlocks it")
 pointerup({})
 assert.equal(intervalStarts,1,"taps do not create duplicate music loops")
 tone(440,.3,3)
 sound.onclick()
 assert.equal(muted,true)
 assert.equal(navigator.audioSession.type,"auto","muting releases the playback session")
 for(const oscillator of audioNodes){
  let node=oscillator, silent=false
  while(node){if(node.gain?.value===0)silent=true;node=node.output}
  assert.ok(silent,"muting also silences tones already scheduled")
 }
 sound.onclick()
 audio.state="interrupted"
 const beforeInterrupt=audioNodes.length
 tone(440)
 assert.equal(audioNodes.length,beforeInterrupt,"interrupted audio must not queue tones")
 audio.blocked=true
 resumeAudio()
 await Promise.resolve()
 assert.equal(audio.state,"interrupted")
 audio.blocked=false
 pointerup({})
 assert.equal(audio.state,"running","a fresh mobile tap recovers interrupted music")
 audio.state="interrupted"
 sound.onclick()
 assert.equal(audio.state,"running")
 assert.equal(muted,false,"the sound button retries blocked playback")
 const normalResume=audio.resume.bind(audio)
 let finishResume
 audio.state="suspended"
 audio.resume=()=>new Promise(resolve=>{finishResume=()=>{audio.state="running";resolve()}})
 const beforeAsync=audioNodes.length
 touchend({})
 assert.equal(audio.state,"suspended","mobile resume can resolve asynchronously")
 assert.ok(unlockSources.at(-1).started,"unlock source starts before resume resolves")
 musicTick()
 assert.equal(audioNodes.length,beforeAsync,"music waits for the audio device")
 finishResume()
 await Promise.resolve()
 musicTick()
 assert.ok(audioNodes.length>beforeAsync,"music starts after asynchronous unlock")
 audio.resume=normalResume
 sound.onclick()
 const beforeMuted=audio.resumes
 pointerup({})
 assert.equal(audio.resumes,beforeMuted,"game taps respect explicit mute")
 $("accept").onclick()
 assert.doesNotMatch(menu.innerHTML,/Demo game|No prize entry|Campaign details|id="edit"/)
 $("back").onclick()
 keydown({key:"E",shiftKey:true})
 assert.equal(state,"editor")
 $("field-prize").value="Updated demo"
 $("field-post").value="https://example.org"
 $("settings").onsubmit({preventDefault(){}})
 assert.equal(localStorage.getItem(storageKey),undefined)
 $("field-post").value=config.details.post
 $("settings").onsubmit({preventDefault(){}})
 previewDetails()
 assert.equal(details.prize,"Updated demo")
 assert.ok(menu.innerHTML.includes('href="https://x.com/MEXC_SouthAsia"'))
 assert.equal($("postLink").href,campaignPost(heistCampaign.post))
 assert.ok(!menu.innerHTML.includes('id="practice"'))
 assert.equal($("next").disabled,true)
 $("follow").checked=true
 $("gate").onchange()
 assert.equal($("next").disabled,true)
 $("gate").onsubmit({preventDefault(){}})
 assert.equal(state,"campaign")
 $("repost").checked=true
 $("gate").onchange()
 assert.equal($("next").disabled,false)
 $("gate").onsubmit({preventDefault(){}})
 assert.equal(state,"guide")
 assert.equal(profile,null)
 $("back").onclick()
 assert.equal($("next").disabled,false)
 $("gate").onsubmit({preventDefault(){}})
 await $("start").onclick()
 assert.equal(state,"count")
 clockTime=1100
 document.hidden=true
 visibilitychange()
 assert.equal(state,"map","hiding the tab pauses the countdown")
 const pausedTime=s.t
 frame(10100)
 assert.equal(s.t,pausedTime,"a hidden countdown cannot advance the simulation")
 clockTime=10100
 document.hidden=false
 visibilitychange()
 assert.equal(state,"map","returning to the tab requires an explicit resume")
 $("resume").onclick()
 assert.equal(state,"count")
 assert.equal(clockTime-clock,1000,"resume preserves the remaining countdown")
 clockTime=100
 clock=100
 const spawnX=s.x
 for(const [width,height,insets] of [
  [390,740,[106,24,212,24]],
  [844,390,[72,147,77,163]],
  [320,568,[106,24,212,24]],
 ]){
  canvas.clientWidth=width;canvas.clientHeight=height
  const [top,right,bottom,left]=insets
  viewPadding={paddingTop:top+"px",paddingRight:right+"px",paddingBottom:bottom+"px",paddingLeft:left+"px"}
  resize()
  frame(200)
  const screenX=x=>(W/2+x-camX)*width/W
  const screenY=y=>(H/2+y-camY)*height/H
  assert.ok(screenX(village.islandBounds.left)>=left-1)
  assert.ok(screenX(village.islandBounds.right)<=width-right+1)
  assert.ok(screenY(village.islandBounds.top)>=top-1)
  assert.ok(screenY(village.islandBounds.bottom)<=height-bottom+1)
  const camera=[camX,camY]
  s.x=village.houses[0].x;frame(220)
  assert.deepEqual([camX,camY],camera,"moving Santa never pans away from the island")
 }
 s.x=spawnX
 state="play"
 pad.onpointerdown({pointerId:1,clientX:100,clientY:56,preventDefault(){}})
 assert.equal(joy,1)
 pad.onpointerdown({pointerId:2,clientX:0,clientY:56,preventDefault(){}})
 assert.equal(joy,1)
 mapView()
 assert.equal(pad.hasPointerCapture(1),false)
 pad.onpointermove({pointerId:1,clientX:100,clientY:56,preventDefault(){}})
 assert.equal(joy,0)
 acc=19
 mapView()
 assert.equal(acc,0)
 assert.equal(joy,0)
 let prevented=0
 const touch=(id,x,y)=>({pointerId:id,pointerType:"touch",clientX:x,clientY:y,preventDefault(){prevented++}})
 const originalBounds=pad.getBoundingClientRect
 for(const size of [88,112]){
  pad.getBoundingClientRect=()=>({left:0,top:0,width:size,height:size})
  for(const [x,y,key] of [[1,0,1],[-1,0,2],[0,1,4],[0,-1,8],[1,1,5],[-1,1,6],[1,-1,9],[-1,-1,10]]){
   pad.onpointerdown(touch(3,size*(.5+x*.35),size*(.5+y*.35)))
   assert.equal(joy,key)
   pad.onpointerup(touch(3,0,0))
   assert.equal(joy,0)
   assert.equal(pad.hasPointerCapture(3),false)
  }
  pad.onpointerdown(touch(3,size*.52,size*.52))
  assert.equal(joy,0,"center dead zone")
  pad.onpointermove(touch(3,size,size/2))
  assert.equal(joy,1)
  give.onpointerdown(touch(4,0,0))
  assert.equal(action,true,"gift fires while movement touch is held")
  assert.equal(joy,1)
  action=false
  give.onclick({detail:1})
  assert.equal(action,false,"release click must not deliver twice")
  give.onclick({detail:0})
  assert.equal(action,true,"keyboard activation remains available")
  action=false
  pad.onpointercancel(touch(4,0,0))
  assert.equal(joy,1,"unrelated touch cancellation leaves movement intact")
  pad.onpointercancel(touch(3,0,0))
  assert.equal(joy,0)
  pad.onpointermove(touch(3,size,0))
  assert.equal(joy,0,"cancelled touch cannot resume movement")
 }
 pad.getBoundingClientRect=originalBounds
 hud.oncontextmenu({preventDefault(){prevented++}})
 hud.onselectstart({preventDefault(){prevented++}})
 assert.ok(prevented>=24)
 keydown({key:"d"});tick();assert.ok(s.x>0)
 keydown({key:"m"});assert.equal(state,"map")
 assert.equal(keys.size,0)
 $("resume").onclick();assert.equal(state,"play")
 s.x=village.houses[0].x+16.9;s.y=village.houses[0].zone[1];s.t=300-village.houses[0].phase
 keydown({key:"d"});keydown({key:"e"});tick()
 assert.equal(state,"caught")
 fail();assert.match(menu.innerHTML,/house 1/)
 await $("start").onclick()
 assert.equal(s.done.length,0);assert.equal(s.x,0)
 state="play"
 for(const [key,n] of run(0)){
  for(let i=0;i<n;i++){joy=key&15;action=!!(key&16);tick()}
 }
 assert.equal(state,"won")
 await victory()
 assert.match(number,/^DEMO-[0-9]{6}$/)
 assert.equal(requests.length,0)
 config.active=true;config.post=config.details.post;home()
 previewDetails();campaign()
 assert.equal(details.prize,config.details.prize)
 assert.ok(!menu.innerHTML.includes('id="edit"'))
 assert.equal($("next").disabled,true)
 $("follow").checked=$("repost").checked=true
 $("gate").onsubmit({preventDefault(){}})
 assert.equal(state,"register")
 assert.equal($("next").disabled,true)
 $("name").value="Winter"
 $("handle").value="@Winter"
 $("entry").onsubmit({preventDefault(){}})
 assert.equal(state,"guide")
 assert.equal(profile.handle,"winter")
 let attempts=0,part=0,startRequests=0
 fetch=async (path,options)=>{
  const body=JSON.parse(options.body)
  if(path==="/start"){
    startRequests++
    assert.equal(body.version,worldVersion)
    assert.ok(body.follow&&body.repost)
    return {ok:true,json:async()=>({token:"test",seed:53671})}
  }
  assert.equal(path,"/finish")
  assert.equal(body.token,part?"test"+part:"test")
  assert.equal(JSON.stringify(body.log),JSON.stringify(chunks[part]))
  if(body.more)return {ok:true,json:async()=>({token:"test"+(++part)})}
  assert.equal(part,chunks.length-1)
  if(!attempts++)throw Error("Offline")
  return {ok:true,json:async()=>({number:456789})}
 }
 await Promise.all([$("start").onclick(),$("start").onclick()])
 assert.equal(startRequests,1,"double clicks start only one signed mission")
 assert.equal(s.seed,53671)
 state="play"
 const route=run(s.seed),chunks=[...replayChunks(route)]
 for(const [key,n] of route)for(let i=0;i<n;i++){joy=key&15;action=!!(key&16);tick()}
 assert.equal(state,"won")
 await victory()
 assert.match(menu.innerHTML,/Entry pending/)
 assert.equal(submission.index,chunks.length-1)
 await Promise.all([$("retry").onclick(),$("retry").onclick()])
 assert.equal(attempts,2)
 assert.match(menu.innerHTML,/#456789/)
 assert.ok(!menu.innerHTML.includes('id="save"'))
 assert.ok(!menu.innerHTML.includes('id="back"'))
 assert.ok(menu.innerHTML.includes('id="winning-screen"'))
 // A new desktop mission selects the horizontal simulation and matching artwork.
 config.active=false
 canvas.clientWidth=1440;canvas.clientHeight=900
 viewPadding={paddingTop:"72px",paddingRight:"48px",paddingBottom:"80px",paddingLeft:"48px"}
 guide()
 await begin()
 assert.equal(s.layout,"horizontal")
 assert.equal(village.layout,"horizontal")
 frame(250)
 const desktopBounds=village.islandBounds
 assert.ok(desktopBounds.right-desktopBounds.left>desktopBounds.bottom-desktopBounds.top)
 state="play";mapView();assert.equal(state,"map")
 const desktopState=JSON.stringify(s)
 canvas.clientWidth=390;canvas.clientHeight=740;resize();frame(260)
 assert.equal(JSON.stringify(s),desktopState,"resizing preserves the mission and replay layout")
 mapView()
 for(const [key,n] of run(s.seed,s.layout))for(let i=0;i<n;i++){joy=key&15;action=!!(key&16);tick()}
 assert.equal(state,"won")
 guide()
 await begin()
 assert.equal(s.layout,"vertical")
 assert.equal(village.layout,"vertical")
 assert.equal(s.done.length,0)
 document.hidden=true
 guide()
 await begin()
 assert.equal(state,"map","a mission started in a hidden tab waits for resume")
 document.hidden=false
 visibilitychange()
 $("resume").onclick()
 assert.equal(state,"count")
 })()`,
    env,
  );
});
