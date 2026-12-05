"use strict";
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {readFile, mkdir} = require("node:fs/promises");
const {join,dirname,resolve} = require("node:path");
const {DatabaseSync} = require("node:sqlite");
const {chromium, webkit} = require("playwright");
const {enterTabletTheme} = require("./tablet-theme.cjs");
const model = require("../sand-letters-model");

async function main() {
  const [, , fixture, out, engineName = "Chromium"] = process.argv;
  const {origin,email,token,pin,children} = JSON.parse(await readFile(fixture,"utf8"));
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  assert.match(email,/\.test$/);
  await mkdir(out,{recursive:true});
  const browser = await (engineName === "WebKit" ? webkit : chromium).launch();
  try {
    const tablet = await browser.newContext({viewport:{width:1024,height:700},hasTouch:true,reducedMotion:"reduce"});
    const second = await browser.newContext(), caregiver = await browser.newContext();
    const child = children[0], sibling = children[1], errors = [];
    async function req(ctx, path, data) {
      const res = data ? await ctx.request.post(origin+"/api/"+path,{headers:{Origin:origin},data}) : await ctx.request.get(origin+"/api/"+path);
      assert(res.ok(),path+" "+res.status());
      return res.json();
    }
    for (const ctx of [tablet,second,caregiver]) {
      await req(ctx,"auth/synthetic",{token,kind:ctx===caregiver ? "web" : "tablet"});
      if (ctx===caregiver) await req(ctx,"parent/unlock",{pin});
      if (ctx!==caregiver) await req(ctx,"player/select",{childId:child.id});
    }
    const page = await tablet.newPage();
    page.on("pageerror",err=>errors.push(err.message));
    await page.goto(origin+"/games");
    await enterTabletTheme(page);
    const screen = page.locator("#sand-letters-screen");
    const pick = () => page.locator('[data-game="sand-letters"]').click();
    const button = label => screen.getByRole("button",{name:label,exact:true});
    const headline = text => screen.getByRole("heading",{name:text,exact:true}).waitFor();
    async function draw(strokes) {
      const box = await screen.getByRole("img",{name:"Writing surface"}).boundingBox();
      assert(box && box.width>120 && box.height>120);
      for (const stroke of strokes) {
        const point = ([x,y])=>[box.x+box.width*x/100,box.y+box.height*y/100];
        await page.mouse.move(...point(stroke[0])); await page.mouse.down();
        for (const pos of stroke.slice(1)) await page.mouse.move(...point(pos),{steps:3});
        await page.mouse.up();
      }
    }
    await pick();
    await headline("Watch");
    await button("Trace it").click();
    await headline("Trace");
    assert(await button("Done").isDisabled());
    await draw(model.letters.L.paths);
    await button("Undo").click();
    assert(await button("Done").isDisabled());
    await draw(model.letters.L.paths);
    await button("Done").click();
    await screen.getByText("You made it!",{exact:true}).waitFor();
    assert(await button("Done").isDisabled());
    await button("Try it myself").click();
    await headline("Write from memory");
    assert.equal(await screen.locator(".sand-path").count(),0);
    assert.equal(await screen.locator(".sand-ink").count(),0);
    const posted = [];
    page.on("request",request=>{if (request.method()==="POST" && request.url().includes("/api/player")) posted.push(request.postData() || "");});
    await tablet.setOffline(true);
    await draw(model.letters.L.paths);
    await button("Done").click();
    await screen.getByText("You made it!",{exact:true}).waitFor();
    await page.screenshot({path:join(out,"sand-offline-recall.png")});
    await button("Next").click();
    await button("Games").click();
    await tablet.setOffline(false);
    await page.evaluate(()=>BeachPilot.flush());
    assert(!posted.some(payload=>/"strokes"|"points"|"pressure"|data:image/.test(payload)));
    let state = await req(tablet,"player/state");
    assert.equal(state.progress["sand-letters"].memoryCount,1);
    const letters = Object.keys(model.letters).filter(l=>l!=="L" && l!=="Z");
    const now = Date.now() - 100000;
    function recall(letter,n) {
      const id=randomUUID();
      return {id, runId:id, activity:"sand-letters",childId:child.id,contentId:letter,contentVersion:1,outcome:"completed",
        startedAt:now+n*100-80,endedAt:now+n*100,events:[{id:randomUUID(),action:"submit",revision:1,outcome:"match",
          confidence:"high",inputMode:"finger",feature:null}],evidence:{letter,stage:"recall",role:"regular",visitId:randomUUID(),...model.versions}};
    }
    const half=letters.map(recall), held=recall("Z",50), repeat=recall("L",51);
    const upload = async (ctx,records) => assert.deepEqual((await req(ctx,"player/sync",{attempts:records})).accepted,records.map(r=>r.id));
    const previous = recall("R",5);
    previous.startedAt -= 86400000; previous.endedAt -= 86400000;
    await upload(second,[previous]);
    await pick();
    await headline("Remember later");
    assert.equal(await screen.locator(".sand-path").count(),0);
    await draw(model.letters.R.paths); await button("Done").click();
    await screen.getByText("You made it!",{exact:true}).waitFor();
    await button("Next").click();
    await button("Continue to Write from memory").click();
    for (let i=0;i<2;i++) {
      await draw(model.letters.P.paths);
      await button("Done").click();
      await screen.getByText("Try again, or look at the example.",{exact:true}).waitFor();
      await button("Next").click();
      if (i===0) await button("Continue to Write from memory").click();
    }
    const practiceOffer = page.getByRole("complementary", {name:"Optional teaching example"});
    await practiceOffer.getByRole("button", {name:"Practice this part", exact:true}).click();
    await headline("Copy");
    assert.equal(await screen.getByRole("img",{name:"Letter example"}).count(),1);
    await draw(model.letters.R.paths); await button("Done").click();
    await screen.getByText("You made it!",{exact:true}).waitFor(); await button("Next").click();
    await headline("Write from memory"); assert.equal(await screen.locator(".sand-path").count(),0);
    await draw(model.letters.R.paths); await button("Done").click();
    await screen.getByText("You made it!",{exact:true}).waitFor();
    await button("Games").click(); await page.evaluate(()=>BeachPilot.flush());
    const reading=await req(tablet,"player/state");
    assert(reading.progress["sand-letters"].letters.R.later);
    await upload(second,half.slice(12)); await upload(tablet,half.slice(0,12)); await upload(second,[repeat]);
    assert.equal((await req(tablet,"player/state")).progress["sand-letters"].memoryCount,25);
    const reports = async ()=>(await req(caregiver,"parent/reports")).reports.filter(r=>r.activity==="sand-letters");
    assert.equal((await reports()).length,0);
    await upload(second,[held]); await upload(second,[held]); await upload(tablet,[recall("Z",53)]);
    for (const ctx of [tablet, second]) assert.equal((await req(ctx,"player/state")).progress["sand-letters"].memoryCount,26);
    const archives = await reports(); assert.equal(archives.length,1);
    const saved = await req(caregiver,"parent/reports/"+archives[0].id);
    assert.equal(saved.snapshot.activities[0].observations.length,26);
    const map = await req(caregiver,"parent/curriculum/"+child.id);
    const node = map.areas.flatMap(a=>a.activities).find(a=>a.id==="sand-letters");
    assert.equal(node.letters.length,26); assert.match(node.challenge,/26 of 26/);
    const siblingMap = await req(caregiver,"parent/curriculum/"+sibling.id);
    assert.equal(siblingMap.areas.flatMap(a=>a.activities).find(a=>a.id==="sand-letters").attempts,0);
    if (process.env.SNAPDLY_SYNTHETIC === "1" && resolve(process.env.SNAPDLY_DB) === join(dirname(resolve(fixture)),"pilot.sqlite")) {
      const db = new DatabaseSync(process.env.SNAPDLY_DB);
      try {
        // The running pilot can hold the write lock while it saves a report or delivery.
        db.exec("PRAGMA busy_timeout = 5000");
        db.prepare("INSERT OR REPLACE INTO pilot_access(child,plan,tutor) VALUES (?, 'free', 0)").run(sibling.id);
      } finally {
        db.close();
      }
      await req(tablet,"player/select",{childId:sibling.id});
      const activityUploads=[];
      page.on("request",r=>{if (/\/api\/player\/(sync|attempt|lesson-|recommendation)/.test(r.url())) activityUploads.push(r.url());});
      await page.goto(origin+"/games"); await page.locator("#exhibits").waitFor();
      await pick(); await headline("Watch"); await button("Trace it").click(); await headline("Trace");
      assert.equal(await button("Try it myself").count(),0);
      assert.equal(await button("Choose a letter").count(),0);
      await draw(model.letters.L.paths); await button("Done").click();
      await screen.getByText("You made it!",{exact:true}).waitFor(); await button("Next").click(); await headline("Copy");
      await draw(model.letters.L.paths); await button("Done").click();
      await screen.getByText("You made it!",{exact:true}).waitFor(); await button("Next").click(); await headline("Write from memory");
      await button("Games").click();
      // Simulate a lost local classifier while retaining the curriculum, worker and ordinary game controls.
      await tablet.route("**/sand-letters-model.js",route=>route.fulfill({status:404,body:"Missing fixture classifier"}));
      await pick(); await button("Trace it").click(); await draw(model.letters.L.paths); await button("Done").click();
      await screen.getByText("Want to try again or see mine?",{exact:true}).waitFor();
      assert.equal(await screen.locator(".sand-ink").count(),1);
      await button("Games").click();
      assert.deepEqual(activityUploads,[]);
    }
    assert.deepEqual(errors,[]);
    console.log(engineName+" passed offline writing, blank recall, undo, repeated Done, two-device 25/26/retry, one archived report, sibling isolation, later-day R, focused R practice, fixed free play and unavailable-model fallback.");
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
