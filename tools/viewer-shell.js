// Keep the same navigation and credits on Pages and in the offline viewers.
const fs = require("node:fs");
const path = require("node:path");
const source = name => fs.readFileSync(path.join(__dirname,"..",name),"utf8").trimEnd();
module.exports = function shell(html, current) {
  const {qualifyingOrders} = require("../lib/qualifying");
  const {racePage, showRace} = require("./race-demo");
  const nav = source("_includes/project-nav.html").replace('data-page="'+current+'"','data-page="'+current+'" aria-current="page"');
  return html.replace("<!-- local links -->", `<script>
  if (location.protocol === "file:") {
    for (const link of document.querySelectorAll('a[href^="../spec/"]'))
      link.href = "https://robertgentel.github.io/open-race-record/" + link.getAttribute("href").slice(3);
  }
</script>`).replace("<!-- project navigation -->", () => nav)
    .replace("<!-- project footer -->", () => source("_includes/project-footer.html"))
    .replace("/* race code */", () => [qualifyingOrders,racePage,showRace].join("\n").replace(/<\/script/gi, "<\\/script"))
    .replace("/* race styles */", () => source("tools/race-demo.css"))
    .replace("/* project styles */", () => source("assets/project.css"));
};
