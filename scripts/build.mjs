#!/usr/bin/env node
/**
 * Zero-dependency static site generator for Everdon Fete.
 *
 * Reads:
 *   - content/site.json        (site settings, sponsors, stalls, gallery)
 *   - content/news/*.md        (news stories in Markdown with YAML frontmatter)
 *   - assets/                  (images, CSS, JS, theme ornaments, PDFs)
 *
 * Writes a complete, self-contained static website into:
 *   - dist/
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const CONTENT_DIR = path.join(ROOT, "content");
const NEWS_DIR = path.join(CONTENT_DIR, "news");
const ASSETS_DIR = path.join(ROOT, "assets");

const RAW_BASE = (process.env.BASE_PATH || "").trim().replace(/\/+$/, "");
const BASE = RAW_BASE === "/" ? "" : RAW_BASE;
const POSTS_PER_PAGE = 10;

function urlPath(p) {
	if (!p) return BASE + "/";
	if (/^(https?:|mailto:|tel:|#)/i.test(p)) return p;
	const clean = p.startsWith("/") ? p : "/" + p;
	return BASE + clean;
}

function escapeHtml(str) {
	return String(str)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

// --- UK August Bank Holiday Monday calculator (mirrors assets/js/fete-date.js) ---

function getOrdinal(day) {
	const mod100 = day % 100;
	if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
	switch (day % 10) {
		case 1: return `${day}st`;
		case 2: return `${day}nd`;
		case 3: return `${day}rd`;
		default: return `${day}th`;
	}
}

function getLastMondayOfAugust(year) {
	const aug31 = new Date(Date.UTC(year, 7, 31));
	const dow = aug31.getUTCDay();
	const offset = (dow + 6) % 7;
	return { year, month: 8, day: 31 - offset };
}

function getTodayInUK() {
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone: "Europe/London",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date());
	const map = {};
	for (const part of parts) {
		if (part.type !== "literal") map[part.type] = parseInt(part.value, 10);
	}
	return { year: map.year, month: map.month, day: map.day };
}

function getNextFeteDate() {
	const today = getTodayInUK();
	const thisYear = getLastMondayOfAugust(today.year);
	const cmp =
		today.year !== thisYear.year
			? today.year - thisYear.year
			: today.month !== thisYear.month
				? today.month - thisYear.month
				: today.day - thisYear.day;
	return cmp <= 0 ? thisYear : getLastMondayOfAugust(today.year + 1);
}

const MONTHS = [
	"January", "February", "March", "April", "May", "June",
	"July", "August", "September", "October", "November", "December",
];

function formatBritishDate(isoDate) {
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
	if (!m) return isoDate;
	const year = parseInt(m[1], 10);
	const month = parseInt(m[2], 10);
	const day = parseInt(m[3], 10);
	return `${getOrdinal(day)} ${MONTHS[month - 1]} ${year}`;
}

function slugify(str) {
	return String(str)
		.toLowerCase()
		.replace(/[’']/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 90);
}

// --- Lightweight Frontmatter & Markdown parser ---

function stripYamlQuotes(str) {
	const v = String(str).trim();
	if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
		return v.slice(1, -1);
	}
	return v;
}

function parseFrontmatter(raw) {
	const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
	if (!match) return { data: {}, body: raw.trim() };
	const data = {};
	const lines = match[1].split(/\r?\n/);
	let currentListKey = null;

	for (const rawLine of lines) {
		// Multi-line YAML list item: "  - value"
		const listItemMatch = /^\s+-\s+(.*)$/.exec(rawLine);
		if (listItemMatch && currentListKey) {
			const itemVal = stripYamlQuotes(listItemMatch[1]);
			if (itemVal) data[currentListKey].push(itemVal);
			continue;
		}

		currentListKey = null;
		const m = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/.exec(rawLine.trim());
		if (!m) continue;
		const key = m[1];
		const rawVal = m[2].trim();

		if (rawVal === "" || rawVal === "[]") {
			// Could be followed by indented "- item" lines, or an empty list
			data[key] = [];
			currentListKey = rawVal === "" ? key : null;
			continue;
		}

		// Inline YAML array: [a, b, c]
		if (rawVal.startsWith("[") && rawVal.endsWith("]")) {
			const inner = rawVal.slice(1, -1).trim();
			data[key] = inner
				? inner.split(",").map((s) => stripYamlQuotes(s)).filter(Boolean)
				: [];
			continue;
		}

		data[key] = stripYamlQuotes(rawVal);
	}
	return { data, body: match[2].trim() };
}

function renderInline(text, lightboxGroup) {
	let out = text;

	// Linked image: [![alt](imgSrc)](href)
	out = out.replace(
		/\[!\[([^\]]*)\]\(([^)]+)\)\]\(([^)]+)\)/g,
		(_, alt, src, href) => {
			const isImageHref = /\.(png|jpe?g|gif|webp)$/i.test(href);
			const lbAttr = isImageHref ? ` data-lightbox="${escapeHtml(lightboxGroup)}"` : "";
			const targetAttr = /\.pdf$/i.test(href) ? ' target="_blank" rel="noopener"' : "";
			return `<a href="${escapeHtml(urlPath(href))}"${lbAttr}${targetAttr}><img src="${escapeHtml(urlPath(src))}" alt="${escapeHtml(alt)}" loading="lazy"></a>`;
		}
	);

	// Standalone image: ![alt](src)
	out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => {
		const resolved = urlPath(src);
		return `<a href="${escapeHtml(resolved)}" data-lightbox="${escapeHtml(lightboxGroup)}"><img src="${escapeHtml(resolved)}" alt="${escapeHtml(alt)}" loading="lazy"></a>`;
	});

	// Standard link: [label](href)
	out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
		const isExternal = /^https?:\/\//i.test(href) || /\.pdf$/i.test(href);
		const targetAttr = isExternal ? ' target="_blank" rel="noopener"' : "";
		return `<a href="${escapeHtml(urlPath(href))}"${targetAttr}>${label}</a>`;
	});

	// Bold & Italic
	out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
	out = out.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");

	return out;
}

function markdownToHtml(md, lightboxGroup = "post") {
	if (!md) return "";
	const blocks = md.split(/\r?\n\s*\r?\n/);
	const htmlParts = [];

	for (const rawBlock of blocks) {
		const block = rawBlock.trim();
		if (!block) continue;

		// Preserve raw HTML blocks (e.g. <div class="post-gallery">...</div>)
		if (/^<(div|figure|table|section|iframe|hr)\b/i.test(block)) {
			// Rewrite root-relative /assets/ URLs if BASE is non-empty
			const rewritten = BASE
				? block.replace(/(src|href)="(\/[^"]+)"/g, (_, attr, p) => `${attr}="${urlPath(p)}"`)
				: block;
			htmlParts.push(rewritten);
			continue;
		}

		// Headings
		const headingMatch = /^(#{2,6})\s+(.+)$/.exec(block);
		if (headingMatch) {
			const level = headingMatch[1].length;
			htmlParts.push(`<h${level}>${renderInline(headingMatch[2].trim(), lightboxGroup)}</h${level}>`);
			continue;
		}

		// Blockquote
		if (block.startsWith(">")) {
			const quoteText = block
				.split(/\r?\n/)
				.map((l) => l.replace(/^>\s?/, ""))
				.join(" ");
			htmlParts.push(`<blockquote><p>${renderInline(quoteText, lightboxGroup)}</p></blockquote>`);
			continue;
		}

		// Unordered list
		if (/^[-*]\s+/.test(block)) {
			const items = block
				.split(/\r?\n/)
				.filter((l) => /^[-*]\s+/.test(l.trim()))
				.map((l) => `<li>${renderInline(l.trim().replace(/^[-*]\s+/, ""), lightboxGroup)}</li>`)
				.join("\n");
			htmlParts.push(`<ul>\n${items}\n</ul>`);
			continue;
		}

		// Ordered list
		if (/^\d+\.\s+/.test(block)) {
			const items = block
				.split(/\r?\n/)
				.filter((l) => /^\d+\.\s+/.test(l.trim()))
				.map((l) => `<li>${renderInline(l.trim().replace(/^\d+\.\s+/, ""), lightboxGroup)}</li>`)
				.join("\n");
			htmlParts.push(`<ol>\n${items}\n</ol>`);
			continue;
		}

		// Standalone linked or unlinked image paragraph -> wrap in centered figure
		if (
			/^\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)$/.test(block) ||
			/^!\[[^\]]*\]\([^)]+\)$/.test(block)
		) {
			htmlParts.push(`<figure class="aligncenter">${renderInline(block, lightboxGroup)}</figure>`);
			continue;
		}

		// Standard paragraph (preserve line breaks inside a paragraph if any)
		const lines = block.split(/\r?\n/).map((l) => renderInline(l.trim(), lightboxGroup));
		htmlParts.push(`<p>${lines.join("<br>")}</p>`);
	}

	return htmlParts.join("\n\n");
}

// --- Load content ---

const site = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, "site.json"), "utf-8"));
const nextFete = getNextFeteDate();
const nextFeteFull = `Monday August ${getOrdinal(nextFete.day)} ${nextFete.year}`;
const nextFeteShort = `${getOrdinal(nextFete.day)} August ${nextFete.year}`;

function renderPostImagesHtml(images, title, lightboxGroup) {
	const list = Array.isArray(images)
		? images.filter(Boolean)
		: typeof images === "string" && images.trim()
			? [images.trim()]
			: [];
	if (!list.length) return "";

	if (list.length === 1) {
		const resolved = escapeHtml(urlPath(list[0]));
		return `\n\n<figure class="aligncenter"><a href="${resolved}" data-lightbox="${escapeHtml(lightboxGroup)}"><img src="${resolved}" alt="${escapeHtml(title)}" loading="lazy"></a></figure>`;
	}

	const items = list
		.map((src, i) => {
			const resolved = escapeHtml(urlPath(src));
			return `  <a href="${resolved}" data-lightbox="${escapeHtml(lightboxGroup)}"><img src="${resolved}" alt="${escapeHtml(title)} photo ${i + 1}" loading="lazy"></a>`;
		})
		.join("\n");
	return `\n\n<div class="post-gallery">\n${items}\n</div>`;
}

function loadNewsPosts() {
	if (!fs.existsSync(NEWS_DIR)) return [];
	const files = fs.readdirSync(NEWS_DIR).filter((f) => f.endsWith(".md"));
	const posts = [];

	for (const file of files) {
		const raw = fs.readFileSync(path.join(NEWS_DIR, file), "utf-8");
		const { data, body } = parseFrontmatter(raw);
		const fileDateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(file);
		const date = (typeof data.date === "string" && data.date) || (fileDateMatch ? fileDateMatch[1] : "2026-01-01");
		const title = (typeof data.title === "string" && data.title) || file.replace(/\.md$/, "");
		const author = (typeof data.author === "string" && data.author) || "Everdon Fete Committee";
		const slug = (typeof data.slug === "string" && data.slug) || slugify(title);
		const lightboxGroup = `post-${slug}`;
		const bodyHtml = markdownToHtml(body, lightboxGroup);
		const imagesHtml = renderPostImagesHtml(data.images || data.image, title, lightboxGroup);
		const html = bodyHtml + imagesHtml;

		posts.push({
			file,
			title,
			date,
			dateFormatted: formatBritishDate(date),
			author,
			slug,
			url: urlPath(`/${slug}/`),
			body,
			html,
		});
	}

	// Sort newest first; stable tie-break by filename descending
	posts.sort((a, b) => {
		if (a.date !== b.date) return b.date.localeCompare(a.date);
		return b.file.localeCompare(a.file);
	});

	return posts;
}

const allPosts = loadNewsPosts();
const recentPosts = allPosts.slice(0, 5);

// --- Shared Layout (faithful Book Lite DOM structure) ---

const NAV_ITEMS = [
	{ key: "home", label: "Home", href: "/" },
	{ key: "about", label: "About the Fete", href: "/about-everdon-fete/" },
	{ key: "stalls", label: "Stalls & Activities", href: "/the-stalls/" },
	{ key: "sponsors", label: "Sponsors", href: "/sponsors/" },
	{ key: "gallery", label: "Gallery", href: "/gallery/" },
	{ key: "news", label: "News", href: "/news/" },
];

function renderLayout({ title, description, activeNav, bodyClass, mainHtml }) {
	const pageTitle = title ? `${title} | ${site.siteTitle}` : `${site.siteTitle} | ${site.siteTaglinePrefix}`;
	const metaDesc =
		description ||
		"Everdon Grand Fete — the premier village fete in south Northamptonshire, held every year at 2pm on August Bank Holiday Monday.";

	const navLinks = NAV_ITEMS.map((item) => {
		const cls = item.key === activeNav ? ' class="menu-item current-menu-item"' : ' class="menu-item"';
		return `<li${cls}><a href="${escapeHtml(urlPath(item.href))}">${escapeHtml(item.label)}</a></li>`;
	}).join("\n\t\t\t\t\t");

	const latestNewsHtml = recentPosts
		.map((p) => `<li><a href="${escapeHtml(p.url)}">${escapeHtml(p.title)}</a></li>`)
		.join("\n\t\t\t\t\t");

	return `<!DOCTYPE html>
<html lang="en-GB">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>${escapeHtml(pageTitle)}</title>
	<meta name="description" content="${escapeHtml(metaDesc)}">
	<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%232e4a2b'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='%23fff' font-family='Georgia,serif' font-size='20' font-weight='bold'%3EE%3C/text%3E%3C/svg%3E">
	<link rel="alternate" type="application/rss+xml" title="${escapeHtml(site.siteTitle)} News Feed" href="${escapeHtml(urlPath("/feed.xml"))}">
	<link rel="stylesheet" href="${escapeHtml(urlPath("/assets/css/style.css"))}">
</head>
<body class="${escapeHtml(bodyClass)}">
<div id="page" class="hfeed site">
	<header id="masthead" class="site-header" role="banner">
		<nav id="site-navigation" role="navigation" class="site-navigation main-navigation" aria-label="Main navigation">
			<div id="main-menu">
				<button type="button" id="menu-toggle" class="menu-toggle" aria-expanded="false" aria-controls="menu-menu-1">Menu</button>
				<div class="assistive-text skip-link"><a href="#content" title="Skip to content">Skip to content</a></div>
				<div class="menu-menu-1-container">
					<ul id="menu-menu-1" class="menu">
						${navLinks}
					</ul>
				</div>
			</div>
		</nav>
		<hgroup>
			<h1 class="site-title"><a href="${escapeHtml(urlPath("/"))}" title="${escapeHtml(site.siteTitle)}" rel="home">${escapeHtml(site.siteTitle)}</a></h1>
			<h2 class="site-description">${escapeHtml(site.siteTaglinePrefix)}, <span data-fete-date="day-month-year">${escapeHtml(nextFeteShort)}</span></h2>
		</hgroup>
	</header>

	<div id="main" class="site-main">
		<div id="primary" class="content-area">
			<div id="content" class="site-content" role="main">
${mainHtml}
			</div>
		</div>
	</div>

	<footer id="colophon" class="site-footer" role="contentinfo">
		<div id="supplementary">
			<div id="first" class="widget-area" role="complementary">
				<aside id="recent-posts" class="widget widget_recent_entries">
					<h1 class="widget-title">Latest News</h1>
					<ul>
						${latestNewsHtml}
					</ul>
				</aside>
			</div>

			<div id="second" class="widget-area" role="complementary">
				<aside id="contact-us" class="widget widget_text">
					<h1 class="widget-title">Contact us:</h1>
					<div class="textwidget">
						<p>You can get in touch with the Fete committee by emailing <a href="mailto:${escapeHtml(site.contactEmail)}?Subject=Everdon%20Fete">${escapeHtml(site.contactEmail)}</a></p>
						<p><strong>Useful links:</strong></p>
						<p><a href="${escapeHtml(urlPath(site.constitutionPdf))}" target="_blank" rel="noopener">Everdon Fete Constitution</a></p>
					</div>
				</aside>
			</div>

			<div id="third" class="widget-area" role="complementary">
				<aside id="where-is-everdon" class="widget widget_text">
					<h1 class="widget-title">Where is Everdon?</h1>
					<div class="textwidget">
						<iframe class="map-embed" title="Map of Everdon, Northamptonshire" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${escapeHtml(site.mapEmbedUrl)}" allowfullscreen></iframe>
					</div>
				</aside>
			</div>
		</div>

		<div class="site-info">
			<span>Everdon Grand Fete &mdash; <span class="italic">Everdon, Northamptonshire</span></span>
		</div>
	</footer>
</div>

<script src="${escapeHtml(urlPath("/assets/js/fete-date.js"))}"></script>
<script src="${escapeHtml(urlPath("/assets/js/site.js"))}"></script>
</body>
</html>
`;
}

// --- Page Builders ---

function writeFile(relPath, content) {
	const fullPath = path.join(DIST, relPath);
	fs.mkdirSync(path.dirname(fullPath), { recursive: true });
	fs.writeFileSync(fullPath, content, "utf-8");
}

function loadPageMarkdown(slug) {
	const filePath = path.join(CONTENT_DIR, "pages", `${slug}.md`);
	const raw = fs.readFileSync(filePath, "utf-8");
	const { data, body } = parseFrontmatter(raw);
	let html = markdownToHtml(body, `page-${slug}`);
	if (BASE) {
		html = html.replace(/(src|href)="(\/[^"]+)"/g, (_, attr, p) => `${attr}="${urlPath(p)}"`);
	}
	return { data, body, html };
}

function buildHomePage() {
	const home = loadPageMarkdown("home");
	const headingPrefix = home.data.headingPrefix || "Welcome to the Everdon Grand Fete";

	const mainHtml = `
				<article class="page hentry">
					<header class="entry-header">
						<h1 class="entry-title">${escapeHtml(headingPrefix)} <span data-fete-date="full">${escapeHtml(nextFeteFull)}</span></h1>
					</header>

					<div class="entry-content">
						${home.html}

						<div class="one_third">
							<h3><a title="About Everdon Fete" href="${escapeHtml(urlPath("/about-everdon-fete/"))}">About the Fete</a></h3>
							<p><a title="About Everdon Fete" href="${escapeHtml(urlPath("/about-everdon-fete/"))}"><img class="aligncenter" src="${escapeHtml(urlPath("/assets/images/welcome-300x200.jpg"))}" alt="Everdon village welcome sign" width="300" height="200"></a></p>
							<p>Find out more about the fete&hellip;</p>
						</div>

						<div class="one_third">
							<h3><a title="News" href="${escapeHtml(urlPath("/news/"))}">News</a></h3>
							<p><a title="News" href="${escapeHtml(urlPath("/news/"))}"><img class="aligncenter" src="${escapeHtml(urlPath("/assets/images/everdon-fete-news-300x200.jpg"))}" alt="Dog carrying a newspaper for Everdon Fete news" width="300" height="200"></a></p>
							<p>Get all the latest news and Fete related gossip&hellip;</p>
						</div>

						<div class="one_third_last">
							<h3><a title="Donate to Everdon Fete" href="${escapeHtml(urlPath("/donate-to-everdon-fete/"))}">Donate</a></h3>
							<p><a title="Donate to Everdon Fete" href="${escapeHtml(urlPath("/donate-to-everdon-fete/"))}"><img class="aligncenter" src="${escapeHtml(urlPath("/assets/images/everdon-fete-the-church-300x200.jpg"))}" alt="St Mary's Church in Everdon" width="300" height="200"></a></p>
							<p>Help raise funds to make the Fete great&hellip;</p>
						</div>

						<div class="clear"></div>

						<div class="one_third">
							<h3><a title="Stalls &amp; Activities" href="${escapeHtml(urlPath("/the-stalls/"))}">Stalls &amp; activities</a></h3>
							<p><a title="Stalls &amp; Activities" href="${escapeHtml(urlPath("/the-stalls/"))}"><img class="aligncenter" src="${escapeHtml(urlPath("/assets/images/everdon-fete-stalls1-300x200.jpg"))}" alt="Homemade cakes at Everdon Fete" width="300" height="200"></a></p>
							<p>Have a look at some of the stalls and activities that are waiting for you&hellip;</p>
						</div>

						<div class="one_third">
							<h3><a title="The Dog Show" href="${escapeHtml(urlPath("/the-dog-show/"))}">The fun dog show</a></h3>
							<p><a title="The Dog Show" href="${escapeHtml(urlPath("/the-dog-show/"))}"><img class="aligncenter" src="${escapeHtml(urlPath("/assets/images/everdon-dog-show-300x200.jpg"))}" alt="Dog jumping for a ball at the fun dog show" width="300" height="200"></a></p>
							<p>Does your dog have what it takes to compete in the fun dog show?</p>
						</div>

						<div class="one_third_last">
							<h3><a title="Sponsors" href="${escapeHtml(urlPath("/sponsors/"))}">Our partners and sponsors</a></h3>
							<p><a title="Sponsors" href="${escapeHtml(urlPath("/sponsors/"))}"><img class="aligncenter" style="margin-top: 12px;" src="${escapeHtml(urlPath("/assets/images/everdon-fete-sponsors-300x200.jpg"))}" alt="Morris dancers bells at Everdon Fete" width="300" height="200"></a></p>
							<p>View details about our sponsors and partners&hellip;</p>
						</div>

						<div class="clear"></div>
					</div>
				</article>`;

	writeFile(
		"index.html",
		renderLayout({
			title: "",
			activeNav: "home",
			bodyClass: "home page custom-background",
			mainHtml,
		})
	);
}

function buildAboutPage() {
	const page = loadPageMarkdown("about-everdon-fete");
	const mainHtml = `
				<article class="page hentry">
					<header class="entry-header">
						<h1 class="entry-title">${escapeHtml(page.data.title || "About Everdon Fete")}</h1>
					</header>

					<div class="entry-content">
						${page.html}
					</div>
				</article>`;

	writeFile(
		"about-everdon-fete/index.html",
		renderLayout({
			title: page.data.title || "About Everdon Fete",
			description: page.data.description,
			activeNav: "about",
			bodyClass: "page custom-background",
			mainHtml,
		})
	);
}

function buildStallsPage() {
	const leftItems = site.stallsLeft.map((s) => `<li>${escapeHtml(s)}</li>`).join("\n\t\t\t\t\t\t\t\t");
	const rightItems = site.stallsRight.map((s) => `<li>${escapeHtml(s)}</li>`).join("\n\t\t\t\t\t\t\t\t");

	const mainHtml = `
				<article class="page hentry">
					<header class="entry-header">
						<h1 class="entry-title">Stalls &amp; Activities</h1>
					</header>

					<div class="entry-content">
						<p>${escapeHtml(site.stallsIntro)}</p>

						<div class="one_half">
							<ul>
								${leftItems}
							</ul>
						</div>

						<div class="one_half_last">
							<ul>
								${rightItems}
							</ul>
						</div>

						<div class="clear"></div>

						<p><img class="aligncenter" src="${escapeHtml(urlPath("/assets/images/evedon-fete-stalls.jpg"))}" alt="Everdon Fete stalls" width="480" height="344"></p>
					</div>
				</article>`;

	writeFile(
		"the-stalls/index.html",
		renderLayout({
			title: "Stalls & Activities",
			description: "Browse the stalls, music, entertainment, and activities at Everdon Grand Fete.",
			activeNav: "stalls",
			bodyClass: "page custom-background",
			mainHtml,
		})
	);
}

function buildSponsorsPage() {
	const sponsorPs = site.sponsors.map((s) => `<p>${escapeHtml(s)}</p>`).join("\n\t\t\t\t\t\t");

	const mainHtml = `
				<article class="page hentry">
					<header class="entry-header">
						<h1 class="entry-title">Sponsors</h1>
					</header>

					<div class="entry-content">
						<p>${escapeHtml(site.sponsorsIntro)}</p>
						${sponsorPs}
					</div>
				</article>`;

	writeFile(
		"sponsors/index.html",
		renderLayout({
			title: "Sponsors",
			description: "Our generous sponsors and partners supporting the Everdon Grand Fete.",
			activeNav: "sponsors",
			bodyClass: "page custom-background",
			mainHtml,
		})
	);
}

function buildGalleryPage() {
	const items = site.gallery
		.map((item) => {
			const fullSrc = item.full || item.thumb;
			const thumbSrc = item.thumb || item.full;
			const alt = item.alt || "Everdon Fete photo";
			return `
							<figure class="gallery-item">
								<div class="gallery-icon">
									<a href="${escapeHtml(urlPath(fullSrc))}" data-lightbox="everdon-gallery" title="${escapeHtml(alt)}">
										<img src="${escapeHtml(urlPath(thumbSrc))}" alt="${escapeHtml(alt)}" width="150" height="150" loading="lazy">
									</a>
								</div>
							</figure>`;
		})
		.join("");

	const mainHtml = `
				<article class="page hentry">
					<header class="entry-header">
						<h1 class="entry-title">Gallery</h1>
					</header>

					<div class="entry-content">
						<div id="gallery-1" class="gallery gallery-columns-4">
							${items}
						</div>
						<div class="clear"></div>
					</div>
				</article>`;

	writeFile(
		"gallery/index.html",
		renderLayout({
			title: "Gallery",
			description: "Photos from Everdon Grand Fete over the years.",
			activeNav: "gallery",
			bodyClass: "page custom-background",
			mainHtml,
		})
	);
}

function buildDonatePage() {
	const page = loadPageMarkdown("donate-to-everdon-fete");
	const mainHtml = `
				<article class="page hentry">
					<header class="entry-header">
						<h1 class="entry-title">${escapeHtml(page.data.title || "Donate to Everdon Fete")}</h1>
					</header>

					<div class="entry-content">
						${page.html}
					</div>
				</article>`;

	writeFile(
		"donate-to-everdon-fete/index.html",
		renderLayout({
			title: page.data.title || "Donate to Everdon Fete",
			description: page.data.description,
			activeNav: "",
			bodyClass: "page custom-background",
			mainHtml,
		})
	);
}

function buildDogShowPage() {
	const page = loadPageMarkdown("the-dog-show");
	const mainHtml = `
				<article class="page hentry">
					<header class="entry-header">
						<h1 class="entry-title">${escapeHtml(page.data.title || "The Dog Show")}</h1>
					</header>

					<div class="entry-content">
						${page.html}
					</div>
				</article>`;

	writeFile(
		"the-dog-show/index.html",
		renderLayout({
			title: page.data.title || "The Dog Show",
			description: page.data.description,
			activeNav: "",
			bodyClass: "page custom-background",
			mainHtml,
		})
	);
}

function renderNewsArticle(post, isList) {
	const headingHtml = isList
		? `<h1 class="entry-title"><a href="${escapeHtml(post.url)}" rel="bookmark">${escapeHtml(post.title)}</a></h1>`
		: `<h1 class="entry-title">${escapeHtml(post.title)}</h1>`;

	return `
				<article class="post format-standard hentry">
					<header class="entry-header">
						${headingHtml}
						<div class="entry-meta">
							Posted on <a href="${escapeHtml(post.url)}" rel="bookmark"><time datetime="${escapeHtml(post.date)}">${escapeHtml(post.dateFormatted)}</time></a>
							<span class="byline"> by <span class="author vcard">${escapeHtml(post.author)}</span></span>
						</div>
					</header>

					<div class="entry-content">
						${post.html}
					</div>
				</article>`;
}

function buildNewsPages() {
	const totalPages = Math.max(1, Math.ceil(allPosts.length / POSTS_PER_PAGE));

	for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
		const start = (pageNum - 1) * POSTS_PER_PAGE;
		const slice = allPosts.slice(start, start + POSTS_PER_PAGE);
		const articlesHtml = slice.map((p) => renderNewsArticle(p, true)).join("\n");

		let navHtml = "";
		if (totalPages > 1) {
			const olderLink =
				pageNum < totalPages
					? `<div class="nav-previous"><a href="${escapeHtml(urlPath(`/news/page/${pageNum + 1}/`))}"><span class="meta-nav">&larr;</span> Older posts</a></div>`
					: `<div class="nav-previous"></div>`;
			const newerLink =
				pageNum > 1
					? `<div class="nav-next"><a href="${escapeHtml(urlPath(pageNum === 2 ? "/news/" : `/news/page/${pageNum - 1}/`))}">Newer posts <span class="meta-nav">&rarr;</span></a></div>`
					: `<div class="nav-next"></div>`;
			navHtml = `
				<nav role="navigation" id="nav-below" class="site-navigation paging-navigation">
					<h1 class="assistive-text">Post navigation</h1>
					${olderLink}
					${newerLink}
				</nav>`;
		}

		const relPath = pageNum === 1 ? "news/index.html" : `news/page/${pageNum}/index.html`;
		writeFile(
			relPath,
			renderLayout({
				title: pageNum === 1 ? "News" : `News — Page ${pageNum}`,
				description: "Latest news, timetables, and announcements from Everdon Grand Fete.",
				activeNav: "news",
				bodyClass: "blog custom-background",
				mainHtml: articlesHtml + navHtml,
			})
		);
	}

	// Individual post permalink pages (matching original WordPress root-level slugs)
	for (let i = 0; i < allPosts.length; i++) {
		const post = allPosts[i];
		const newerPost = i > 0 ? allPosts[i - 1] : null;
		const olderPost = i < allPosts.length - 1 ? allPosts[i + 1] : null;

		const prevHtml = olderPost
			? `<div class="nav-previous"><a href="${escapeHtml(olderPost.url)}" rel="prev"><span class="meta-nav">&larr;</span> ${escapeHtml(olderPost.title)}</a></div>`
			: `<div class="nav-previous"></div>`;
		const nextHtml = newerPost
			? `<div class="nav-next"><a href="${escapeHtml(newerPost.url)}" rel="next">${escapeHtml(newerPost.title)} <span class="meta-nav">&rarr;</span></a></div>`
			: `<div class="nav-next"></div>`;

		const mainHtml =
			renderNewsArticle(post, false) +
			`
				<nav role="navigation" id="nav-below" class="site-navigation post-navigation">
					<h1 class="assistive-text">Post navigation</h1>
					${prevHtml}
					${nextHtml}
				</nav>`;

		writeFile(
			`${post.slug}/index.html`,
			renderLayout({
				title: post.title,
				description: `${post.title} — Everdon Fete News`,
				activeNav: "news",
				bodyClass: "single single-post custom-background",
				mainHtml,
			})
		);
	}
}

function buildRssFeed() {
	const siteOrigin = "https://everdonfete.org";
	const items = allPosts
		.slice(0, 20)
		.map((p) => {
			const pubDate = new Date(`${p.date}T12:00:00Z`).toUTCString();
			return `    <item>
      <title>${escapeHtml(p.title)}</title>
      <link>${siteOrigin}/${escapeHtml(p.slug)}/</link>
      <guid>${siteOrigin}/${escapeHtml(p.slug)}/</guid>
      <pubDate>${pubDate}</pubDate>
      <description><![CDATA[${p.html}]]></description>
    </item>`;
		})
		.join("\n");

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeHtml(site.siteTitle)} News</title>
    <link>${siteOrigin}/news/</link>
    <description>${escapeHtml(site.siteTaglinePrefix)}</description>
    <language>en-gb</language>
${items}
  </channel>
</rss>
`;
	writeFile("feed.xml", xml);
}

function build404Page() {
	const mainHtml = `
				<article class="page hentry">
					<header class="entry-header">
						<h1 class="entry-title">Page Not Found</h1>
					</header>
					<div class="entry-content">
						<p>Sorry, the page you were looking for could not be found. Please return to the <a href="${escapeHtml(urlPath("/"))}">Everdon Fete home page</a> or check our <a href="${escapeHtml(urlPath("/news/"))}">latest news</a>.</p>
					</div>
				</article>`;

	writeFile(
		"404.html",
		renderLayout({
			title: "Page Not Found",
			activeNav: "",
			bodyClass: "error404 page custom-background",
			mainHtml,
		})
	);
}

function copyDir(src, dest) {
	fs.mkdirSync(dest, { recursive: true });
	for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
		const s = path.join(src, entry.name);
		const d = path.join(dest, entry.name);
		if (entry.isDirectory()) copyDir(s, d);
		else fs.copyFileSync(s, d);
	}
}

// --- Execute Build ---

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

copyDir(ASSETS_DIR, path.join(DIST, "assets"));
writeFile(".nojekyll", "");

// Copy CNAME if configured at repo root
const cnamePath = path.join(ROOT, "CNAME");
if (fs.existsSync(cnamePath)) {
	fs.copyFileSync(cnamePath, path.join(DIST, "CNAME"));
}

buildHomePage();
buildAboutPage();
buildStallsPage();
buildSponsorsPage();
buildGalleryPage();
buildDonatePage();
buildDogShowPage();
buildNewsPages();
buildRssFeed();
build404Page();

console.log(
	`Built Everdon Fete static site -> dist/ (${allPosts.length} news posts, next Fete: ${nextFeteFull}${BASE ? `, base: ${BASE}` : ""})`
);
