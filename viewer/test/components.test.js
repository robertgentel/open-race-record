// Optional, offline browser checks for the public assets. The normal Node suite
// and the published viewer do not depend on Playwright.
"use strict";
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {test} = require("node:test");
const {chromium} = require("playwright");
const {renderComponent} = require("open-race-record/components");
const league = require("../../examples/league.leaderboard.orr.json");
const relay = require("../../examples/fpv-team-relay.orr.json");
const pilot = require("../../examples/riverside.profile.orr.json");
const asset = name => readFileSync(join(__dirname,"..",name),"utf8");

test("ORR runs in a host page with no network requests",async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_BIN || undefined});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:1200,height:850}});
  const errors = [];
  page.on("pageerror",e => errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.route("**/*",r => { errors.push(r.request().url()); return r.abort(); });
  const style = (locator,css) => locator.first().evaluate((el,k) => getComputedStyle(el).getPropertyValue(k),css);
  const table = renderComponent("orr-leaderboard",league,{type:"standings"});
  const script = asset("orr-components.js");
  const club = page.locator("#club");
  const host = '<!doctype html><style>:root{--orr-font-size:17px;--orr-accent:purple;--orr-heading-weight:600}' +
    '#club{--orr-text:navy;--orr-cell-padding:12px;--orr-background:beige;--orr-radius:14px;--orr-gold:red}' +
    '.orr-position{font-weight:400}main{width:310px}</style>';
  await page.setContent(host + '<style>' + asset("orr.css") + '</style><main id="club">' + table +
    '</main><aside data-orr-theme="dark" data-orr-density="compact">' + table + '</aside>');
  const pilotTable = club.locator(".orr-board").first();
  const first = pilotTable.locator("table").first();
  const cell = first.locator(".orr-position").first();
  const original = await first.elementHandle();

  await t.test("all rounds are readable before upgrade, and CSS overrides stay local",async () => {
    assert.equal(await pilotTable.locator("table:visible").count(),4);
    assert.equal(await pilotTable.getByRole("searchbox").count(),0);
    assert.equal(await style(cell,"color"),"rgb(0, 0, 128)");
    assert.equal(await style(cell,"font-weight"),"400");
    assert.equal(await style(cell,"padding-left"),"12px");
    assert.equal(await style(club.locator(".orr-tw"),"border-radius"),"14px");
    assert.match(await style(cell,"box-shadow"),/rgb\(255, 0, 0\)/);
    assert.equal(await style(club.locator(".orr"),"font-size"),"17px");
    assert.equal(await style(club.locator(".orr"),"background-color"),"rgb(245, 245, 220)");
    const dark = page.locator("aside .orr");
    assert.equal(await style(dark,"color-scheme"),"dark");
    assert.notEqual(await style(dark.locator("td"),"padding-left"),"12px");
    assert.notEqual(await style(dark,"background-color"),"rgb(245, 245, 220)");
    assert.equal(await style(club.locator(".orr-identity"),"position"),"sticky");
    assert.equal(await style(dark.locator(".orr-identity"),"position"),"static");
  });
  await page.addScriptTag({content:script});
  await t.test("enhancement preserves nodes, search state and dimensions",async () => {
    await pilotTable.getByRole("searchbox").fill("Zed Cruz");
    assert.equal(await pilotTable.locator("tbody tr:visible").count(),1);
    assert.equal(await original.evaluate(el=>el.isConnected),true);
    assert.equal(await pilotTable.locator("table:visible").count(),1);
    await page.evaluate(()=>document.body.append(document.querySelector("main")));
    assert.equal(await pilotTable.getByRole("searchbox").inputValue(),"Zed Cruz");
    assert.equal(await original.evaluate(el=>el.isConnected),true);
    assert.ok(await club.evaluate(el => el.scrollWidth <= el.clientWidth));
  });
  await t.test("a base-only profile has a usable plot, table and context picker",async () => {
    await page.setContent('<!doctype html><style>'+asset("orr-base.css")+'</style><main style="width:315px"><orr-profile></orr-profile></main>');
    await page.addScriptTag({content:script});
    await page.evaluate(data=>{ document.querySelector("orr-profile").record=data; },pilot);
    await page.getByRole("slider").waitFor();
    assert.equal(await style(page.locator(".orr-profile"),"background-color"),"rgba(0, 0, 0, 0)");
    const plot = page.locator(".orr-ph-line");
    assert.notEqual(await style(plot,"stroke"),"none");
    assert.equal(await style(plot,"fill"),"none");
    assert.ok(await page.locator("main").evaluate(el=>el.scrollWidth<=el.clientWidth));
    await page.getByRole("button",{name:"Slipstream Works"}).click();
    assert.equal(await page.getByRole("slider").count(),0);
    await page.getByRole("button",{name:"Overall"}).click();
    await page.addStyleTag({content:asset("orr-theme.css")});
    await page.locator("orr-profile").evaluate(el=>el.style.setProperty("--orr-chart-line","lime"));
    assert.equal(await style(plot,"stroke"),"rgb(0, 255, 0)");
  });
  await t.test("a narrow team column stays readable inside a wide page",async () => {
    await page.setContent('<!doctype html><style>'+asset("orr.css")+'</style><main style="width:298px">'+renderComponent("orr-results",relay)+'</main>');
    const racer = page.locator('td[data-orr-column="racer"]').first();
    assert.ok((await racer.boundingBox()).width>90);
    assert.ok(await page.locator("main").evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.deepEqual(errors,[]);
  });
});
