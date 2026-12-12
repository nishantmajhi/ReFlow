"use strict";

// The published site: what search engines and link previews read, what the
// Pages workflow uploads, and the one page-wide style the web pass added.
//
// The site is a GitHub Pages project site, so its address is a path under
// the account's domain. Every absolute URL must agree on it, or a preview
// card or a sitemap points at a page that does not exist.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT } = require("./harness.js");

const SITE = "https://nishantmajhi.github.io/ReFlow/";

const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const html = read("index.html");
const head = html.slice(0, html.indexOf("</head>"));

const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// A whole tag, reading quoted values as a unit: the favicon's data: URL has an
// <svg> inside it, so the first `>` is not the end of the tag.
const tagsOf = (name) => [...head.matchAll(new RegExp(`<${name}\\b(?:[^>"]|"[^"]*")*>`, "g"))].map((m) => m[0]);

function meta(attr, name) {
  const tags = tagsOf("meta");
  const found = tags.filter((t) => new RegExp(`\\b${attr}="${name}"`).test(t));
  assert.strictEqual(found.length, 1, `expected one <meta ${attr}="${name}">, found ${found.length}`);
  return decode(found[0].match(/\bcontent="([^"]*)"/)[1]);
}

function link(rel) {
  const found = tagsOf("link").filter((t) => t.includes(`rel="${rel}"`));
  assert.strictEqual(found.length, 1, `expected one <link rel="${rel}">, found ${found.length}`);
  return found[0].match(/\bhref="([^"]*)"/)[1];
}

test("the page declares its language and a title that says what it is", () => {
  assert.match(html, /<html lang="en">/);
  const title = decode(head.match(/<title>([^<]*)<\/title>/)[1]);
  assert.match(title, /^Reflow\b/);
  assert.match(title, /SQL formatter/i);
  assert.ok(title.length <= 60, `title is ${title.length} characters`);
});

test("the description says what the tool does, at a length search results show", () => {
  const description = meta("name", "description");
  assert.ok(description.length >= 70 && description.length <= 160, `description is ${description.length} characters`);
  assert.match(description, /SQL/);
  assert.match(description, /browser/);
});

test("canonical, Open Graph and Twitter card all name the same page", () => {
  assert.strictEqual(link("canonical"), SITE);
  assert.strictEqual(meta("property", "og:url"), SITE);
  assert.strictEqual(meta("property", "og:type"), "website");
  assert.strictEqual(meta("property", "og:site_name"), "Reflow");
  assert.strictEqual(meta("property", "og:title"), meta("name", "twitter:title"));
  assert.strictEqual(meta("property", "og:description"), meta("name", "twitter:description"));
  assert.ok(meta("property", "og:description").length > 0);
  // No image exists to show, so the card is the small one. A large-image card
  // with no image renders as an empty box.
  assert.strictEqual(meta("name", "twitter:card"), "summary");
  assert.ok(!/og:image|twitter:image/.test(head), "a preview image is named but none exists");
});

test("the page is public: nothing tells crawlers to stay away", () => {
  assert.ok(!/<meta\b[^>]*name="robots"[^>]*noindex/i.test(head));
  const robots = read("robots.txt");
  assert.match(robots, /^User-agent: \*$/m);
  assert.ok(!/^Disallow: \/\s*$/m.test(robots), "robots.txt disallows everything");
  assert.match(robots, new RegExp(`^Sitemap: ${SITE}sitemap\\.xml$`, "m"));
});

test("the sitemap lists the one page, at its canonical address", () => {
  const sitemap = read("sitemap.xml");
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const locs = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.deepStrictEqual(locs, [SITE]);
});

test("the structured data describes the app and points at the same page", () => {
  const blocks = [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.strictEqual(blocks.length, 1);
  const data = JSON.parse(blocks[0][1]);
  assert.strictEqual(data["@context"], "https://schema.org");
  assert.strictEqual(data["@type"], "WebApplication");
  assert.strictEqual(data.name, "Reflow");
  assert.strictEqual(data.url, SITE);
  assert.strictEqual(data.description, meta("name", "description"));
  assert.strictEqual(data.isAccessibleForFree, true);
});

test("the emoji favicon is still the page's icon", () => {
  assert.ok(link("icon").startsWith("data:image/svg+xml,"));
  assert.ok(link("icon").includes("🪄"));
});

test("the page does not bounce when scrolled past its ends", () => {
  const css = read("css/style.css");
  const rule = css.match(/(^|\n)html,\s*body\s*\{([^}]*)\}/);
  assert.ok(rule, "no html, body rule");
  assert.match(rule[2], /overscroll-behavior:\s*none;/);
});

// The Pages workflow copies a fixed list of paths into _site. Read that list
// back out of the workflow and check it against what the page needs.
function staged() {
  const workflow = read(".github/workflows/pages.yml");
  const line = workflow.match(/^\s*cp -r (.+) _site\/\s*$/m);
  assert.ok(line, "pages.yml has no `cp -r ... _site/` line");
  return { workflow, paths: line[1].trim().split(/\s+/) };
}

test("Pages publishes the site and nothing else", () => {
  const { paths } = staged();
  assert.deepStrictEqual([...paths].sort(), ["css", "index.html", "js", "robots.txt", "sitemap.xml"]);
  for (const p of paths) assert.ok(fs.existsSync(path.join(ROOT, p)), `${p} does not exist`);
});

test("everything the page loads from the site is in what Pages publishes", () => {
  const { paths } = staged();
  const local = [...html.matchAll(/\b(?:src|href)="\.\/([^"]+)"/g)].map((m) => m[1]);
  assert.ok(local.length >= 3, "expected the stylesheet and both scripts");
  for (const file of local) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} is missing`);
    assert.ok(paths.some((p) => file === p || file.startsWith(p + "/")), `${file} is not published`);
  }
});

test("the Pages workflow tests first and deploys only main", () => {
  const { workflow } = staged();
  assert.match(workflow, /node --test tests\/\*\.test\.js/);
  assert.match(workflow, /needs: test/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /actions\/upload-pages-artifact@v\d+/);
  assert.match(workflow, /actions\/deploy-pages@v\d+/);
  assert.match(workflow, /path: _site/);
  assert.ok(workflow.includes(SITE), "the workflow does not say where it publishes");
});

test("the README gives the demo address", () => {
  assert.ok(read("README.md").includes(SITE));
});
