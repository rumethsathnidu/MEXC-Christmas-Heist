import { run } from "./route-helper.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
test("two-step X gate, editable post, demo and official entry separation", async () => {
  const source = readFileSync("Christmas-Heist.html", "utf8")
    .split('<script type="module">')[1]
    .split("</script>")[0];
  const nodes = new Map(),
    storage = new Map();
  const noop = () => {};
  const get = (id) => {
    if (!nodes.has(id))
      nodes.set(id, {
        getContext: () => new Proxy({}, { get: () => noop }),
        style: {},
        firstElementChild: { style: {} },
        isConnected: true,
        value: "",
        checked: false,
        focus: noop,
      });
    return nodes.get(id);
  };
  const env = {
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
    performance: { now: () => 100 },
    assert,
    run,
    AbortSignal,
    requests: [],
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
 assert.equal(loading.value,names.length)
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
 assert.equal($("postLink").href,"https://x.com/MEXC_SouthAsia/status/2132716036663484737")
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
 state="play"
 keydown({key:"d"});tick();assert.ok(s.x>0)
 keydown({key:"m"});assert.equal(state,"map")
 assert.equal(keys.size,0)
 $("resume").onclick();assert.equal(state,"play")
 s.x=houses[0].x+16.9;s.y=houses[0].zone[1];s.t=300-houses[0].phase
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
 let attempts=0,part=0
 fetch=async (path,options)=>{
  const body=JSON.parse(options.body)
  if(path==="/start"){
    assert.ok(body.follow&&body.repost)
    return {ok:true,json:async()=>({token:"test",seed:53671})}
  }
  assert.equal(path,"/finish")
  assert.equal(body.token,part?"test"+part:"test")
  assert.equal(JSON.stringify(body.log),JSON.stringify(chunks[part]))
  if(body.more)return {ok:true,json:async()=>({token:"test"+(++part)})}
  assert.equal(part,chunks.length-1)
  part=0
  if(!attempts++)throw Error("Offline")
  return {ok:true,json:async()=>({number:456789})}
 }
 await $("start").onclick()
 assert.equal(s.seed,53671)
 state="play"
 const route=run(s.seed),chunks=[...replayChunks(route)]
 for(const [key,n] of route)for(let i=0;i<n;i++){joy=key&15;action=!!(key&16);tick()}
 assert.equal(state,"won")
 await victory()
 assert.match(menu.innerHTML,/Entry pending/)
 await $("retry").onclick()
 assert.match(menu.innerHTML,/#456789/)
 assert.equal($("winner").textContent,"Winter · @winter")
 })()`,
    env,
  );
});
