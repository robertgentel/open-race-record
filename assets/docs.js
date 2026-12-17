// Use the IDs assigned by the Markdown renderer, including for duplicate headings.
const aside = document.querySelector("aside");
const contents = aside.querySelector("nav");
for (const heading of document.querySelectorAll("main h2[id], main h3[id]")) {
  const anchor = document.createElement("a");
  anchor.href = "#" + heading.id;
  anchor.textContent = heading.textContent;
  if (heading.tagName === "H3") anchor.className = "sub";
  contents.append(anchor);
}
if (contents.childElementCount) {
  aside.hidden = false;
  const details = aside.querySelector("details");
  const narrow = matchMedia("(max-width: 800px)");
  details.open = !narrow.matches;
  narrow.addEventListener("change", () => { details.open = !narrow.matches; });
  contents.addEventListener("click", event => {
    if (narrow.matches && event.target.closest("a")) details.open = false;
  });
  function markSection() {
    for (const link of contents.children) {
      if (link.hash === location.hash) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }
  markSection();
  addEventListener("hashchange", markSection);
}

document.querySelector('[data-page="docs"]')?.setAttribute("aria-current", "page");
for (const link of document.querySelectorAll(".manual nav a")) {
  if (link.pathname === location.pathname) link.setAttribute("aria-current", "page");
}

for (const block of document.querySelectorAll("main pre")) {
  block.tabIndex = 0;
  if (!navigator.clipboard) continue;
  const copy = document.createElement("button");
  const label = block.closest(".language-json") ? "Copy JSON" : "Copy code";
  copy.className = "copy";
  copy.textContent = label;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(block.textContent);
      copy.textContent = "Copied";
    } catch {
      getSelection().selectAllChildren(block);
      copy.textContent = "Selected for copying";
    }
    setTimeout(() => { copy.textContent = label; }, 1800);
  });
  block.before(copy);
}
