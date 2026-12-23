// Run after build.mjs with the same output directory.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const {chromium}=createRequire(import.meta.url)("playwright-core");
const url=pathToFileURL(join(process.argv[2],"index.html")).href;
const browser=await chromium.launch({channel:"chrome"});
try {
  const page=await browser.newPage({viewport:{width:1260,height:858}});
  const errors=[], network=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{ if(/^https?:/.test(r.url())) network.push(r.url()); });
  await page.goto(url+"#boot");
  const opening=page.locator(".dshsg-entrance [data-xi=ready] canvas");
  await opening.waitFor({state:"attached",timeout:5000});
  const head=await opening.elementHandle();
  await page.locator(".dshsg-entrance").waitFor({state:"detached",timeout:9000});
  assert.ok(await head.evaluate(c=>c.closest(".dshsg-xi") && c.getContext("webgl2").getContextAttributes().stencil));
  const select=page.locator("#scene");
  const keys=await select.locator("option").evaluateAll(items=>items.map(item=>item.value));
  assert.equal(keys.length,15);
  for(const key of keys) {
    await select.selectOption(key);
    await page.waitForTimeout(340);
  }
  await select.selectOption("normal");
  for(const [event,key] of [
    ["start","confident"],["think","puzzled"],["focus","buffering"],["read","normal"],
    ["failed","surprised"],["failed","pouting"],["failed","intense_disgust"],
    ["ok","greedy"],["ok","confident"],["rest","sleepy"],["answer","normal"]
  ]) {
    await page.click('[data-task="'+event+'"]');
    await page.waitForTimeout(660);
    assert.equal(await select.inputValue(),key);
    assert.ok((await page.locator("#taskState").innerText()).includes("第 "+(keys.indexOf(key)+1)+" 档"));
    assert.ok(await head.evaluate(c=>c.isConnected));
    if (process.env.SCREENSHOTS) await page.screenshot({path:join(process.env.SCREENSHOTS,key+".png")});
  }
  await page.click('[data-task="failed"]');
  await select.selectOption("shy");
  await page.click('[data-task="ok"]');
  assert.equal(await select.inputValue(),"confident","manual choice resets previous failures");
  await select.selectOption("normal");
  console.log("Offline task expressions, recovery and manual reset passed");
  for(const action of await page.locator("#acting button").all()) {
    await action.click();
    await page.waitForTimeout(310);
  }
  await page.waitForTimeout(2100);
  const box=await head.boundingBox();
  await page.mouse.click(box.x+box.width*800/1724,box.y+box.height*545/962);
  assert.match(await page.locator("#feedback").innerText(),/戳左脸/);
  await page.click("#again");
  await page.waitForTimeout(350);
  await page.click("#again");
  for(const key of "AIUEO") {
    await page.getByRole("button",{name:key,exact:true}).click();
    await page.waitForTimeout(205);
  }
  await page.click("#full");
  await page.waitForTimeout(700);
  const body=await page.locator("#base").boundingBox();
  const point=(x,y)=>[body.x+x*body.width/1724,body.y+y*body.height/3105];
  await page.mouse.move(...point(1604,1700));
  await page.mouse.down();
  await page.mouse.move(...point(1470,1715),{steps:10});
  await page.mouse.up();
  assert.match(await page.locator("#feedback").innerText(),/向左拉尾鳍/);
  assert.ok(await head.evaluate(c=>c.isConnected));
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.reload();
  await opening.waitFor({state:"attached",timeout:5000});
  await page.keyboard.press("Escape");
  await page.locator(".dshsg-xi canvas").waitFor();
  assert.equal(await page.locator(".dshsg-entrance").count(),0);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.reload();
  await page.locator(".dshsg-xi canvas").waitFor();
  assert.equal(await page.locator(".dshsg-entrance").count(),0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(network,[]);
  console.log(browser.version(),"offline handoff, 15 expressions, vowels, drag, skip and mobile layout passed");
} finally {
  await browser.close();
}
