// Optional browser checks for reading and updating a page. Run with check:components.
"use strict";
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {test} = require("node:test");
const {chromium} = require("playwright");
const example = name => JSON.parse(readFileSync(join(__dirname,"../../examples",name + ".orr.json"),"utf8"));
const asset = name => readFileSync(join(__dirname,"..",name),"utf8");

test("tables, scrolling and live updates work for every reader",async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_BIN || undefined});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:360,height:800}});
  page.setDefaultTimeout(6000);
  await page.setContent('<!doctype html><html lang="en"><style>' + asset("orr.css") + '</style><main></main>');
  await page.addScriptTag({content:asset("orr-components.js")});
  const show = (tag,record,options = {}) => page.evaluate(async ([tag,record,options]) => {
    const el = document.createElement(tag);
    el.options = options;
    const ready = new Promise(done => el.addEventListener("orr-ready",done,{once:true}));
    el.record = record;
    document.querySelector("main").replaceChildren(el);
    await ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  },[tag,record,options]);

  await t.test("each table is named after its headings",async () => {
    await show("orr-race",example("drone-qualifying-double-elim"));
    const labels = await page.locator(".orr-t").evaluateAll(tables => tables.map(el => el.getAttribute("aria-label")));
    assert.ok(labels.length > 10);
    assert.ok(labels.every(Boolean),JSON.stringify(labels));
    await show("orr-results",example("valley-open"),{ariaLabel:"Chosen by the site"});
    for (const label of await page.locator(".orr-t").evaluateAll(tables => tables.map(el => el.getAttribute("aria-label"))))
      assert.equal(label,"Chosen by the site");
  });

  await t.test("only a table that scrolls takes a tab stop, and the page never scrolls sideways",async () => {
    await show("orr-race",example("drone-qualifying-double-elim"));
    const state = () => page.locator(".orr-tw").evaluateAll(frames => frames.map(el =>
      [el.scrollWidth > el.clientWidth + 1,el.tabIndex === 0]).filter(([wide,stop]) => wide !== stop).length);
    assert.equal(await state(),0);
    assert.ok(await page.locator('.orr-tw[tabindex="0"]').count() > 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.setViewportSize({width:1600,height:800});
    await page.waitForFunction(() => Array.from(document.querySelectorAll(".orr-tw"))
      .every(el => (el.scrollWidth > el.clientWidth + 1) === (el.tabIndex === 0)));
    await page.setViewportSize({width:360,height:800});
  });

  await t.test("laps off to the side do not stretch the rows",async () => {
    const heights = await page.locator(".orr-heat .orr-laps").evaluateAll(logs => logs.map(el => el.getBoundingClientRect().height));
    assert.ok(heights.length > 10 && Math.max(...heights) < 60,"tallest log " + Math.max(...heights));
  });

  await t.test("a new record keeps the reader's search, focus and closed sections",async () => {
    const league = example("league.leaderboard");
    await show("orr-leaderboard",league);
    const search = page.getByRole("searchbox").first();
    await search.fill("zed");
    const next = structuredClone(league);
    next.name = "Riverside League, updated";
    await page.evaluate(async record => {
      const el = document.querySelector("orr-leaderboard");
      const ready = new Promise(done => el.addEventListener("orr-ready",done,{once:true}));
      el.record = record;
      await ready;
    },next);
    assert.equal(await page.getByRole("heading",{name:"Riverside League, updated"}).count(),1);
    assert.equal(await search.inputValue(),"zed");
    assert.equal(await search.evaluate(el => el === document.activeElement),true);
    assert.equal(await page.locator(".orr-board").first().locator("table:visible tbody tr:visible").count(),1);

    const race = example("drone-qualifying-double-elim");
    await show("orr-race",race);
    await page.locator("details").first().evaluate(el => { el.open = false; });
    await page.evaluate(async record => {
      const el = document.querySelector("orr-race");
      const ready = new Promise(done => el.addEventListener("orr-ready",done,{once:true}));
      el.record = record;
      await ready;
    },{...race,note:"Updated"});
    assert.equal(await page.locator("details").first().evaluate(el => el.open),false);
  });

  await t.test("sorting announces the new order",async () => {
    await show("orr-leaderboard",example("league.leaderboard"));
    const board = page.locator(".orr-board").first(), status = board.getByRole("status").last();
    assert.equal(await status.textContent(),"");
    const button = board.locator("thead button:visible").last(), name = await button.textContent();
    await button.click();
    const first = await status.textContent();
    assert.match(first,/^Sorted by .+, (as|des)cending$/);
    assert.ok(first.includes(name),first);
    await button.click();
    assert.notEqual(await status.textContent(),first);
    assert.ok(await status.evaluate(el => el.offsetWidth <= 1 && el.offsetHeight <= 1));
  });

  await t.test("row headers look and sort like the cells they replace",async () => {
    for (const [tag,name] of [["orr-race","drone-qualifying-double-elim"],["orr-leaderboard","league.leaderboard"],["orr-profile","riverside.profile"]]) {
      const looks = [];
      for (const rowHeaders of [false,true]) {
        await show(tag,example(name),{rowHeaders});
        assert.equal(await page.locator('tbody th[scope="row"]').count() > 0,rowHeaders,tag);
        const sort = page.locator("thead button:visible").first();
        if (await sort.count()) await sort.click();
        looks.push(await page.locator("tbody :is(th,td):visible").evaluateAll(cells => cells.map(el => {
          const style = getComputedStyle(el), box = el.getBoundingClientRect();
          return [el.textContent,box.width,box.height,...["fontSize","fontWeight","color","backgroundColor","textAlign",
            "whiteSpace","borderBottomWidth","position","padding"].map(key => style[key])].join("|");
        })));
      }
      assert.ok(looks[0].length);
      assert.deepEqual(looks[1],looks[0],tag);
    }
  });

  await t.test("controls are at least 24 pixels high",async () => {
    await show("orr-leaderboard",example("league.leaderboard"));
    const small = await page.locator(".orr button:visible, .orr select:visible, .orr input:visible").evaluateAll(els =>
      els.filter(el => el.getBoundingClientRect().height < 24).map(el => el.outerHTML.slice(0,80)));
    assert.deepEqual(small,[]);
  });
});
