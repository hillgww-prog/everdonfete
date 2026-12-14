#!/usr/bin/env node
/**
 * Converts a GitHub Issue created with `.github/ISSUE_TEMPLATE/news-story.yml`
 * into a Markdown news file inside `content/news/` and optionally downloads
 * any attached images into `assets/images/news/`.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const issueBody = process.env.ISSUE_BODY || "";
const issueTitle = process.env.ISSUE_TITLE || "";
const issueNumber = process.env.ISSUE_NUMBER || "0";

function parseFormSections(markdown) {
	const sections = {};
	const regex = /^###\s+(.+?)\r?\n+([\s\S]*?)(?=^###\s+|\Z)/gm;
	const parts = markdown.split(/^###\s+/m).slice(1);
	for (const part of parts) {
		const nl = part.indexOf("\n");
		if (nl === -1) continue;
		const key = part.slice(0, nl).trim().toLowerCase();
		const val = part.slice(nl + 1).trim();
		sections[key] = val === "_No response_" ? "" : val;
	}
	return sections;
}

function slugify(str) {
	return String(str)
		.toLowerCase()
		.replace(/[’']/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 80) || `news-${issueNumber}`;
}

function getTodayIsoUK() {
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone: "Europe/London",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date());
	const map = {};
	for (const p of parts) {
		if (p.type !== "literal") map[p.type] = p.value;
	}
	return `${map.year}-${map.month}-${map.day}`;
}

function sanitizeYamlString(str) {
	return String(str).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ").trim();
}

const sections = parseFormSections(issueBody);
const headline =
	sections["story headline"] ||
	issueTitle.replace(/^\[News\]\s*/i, "").trim() ||
	`News Update #${issueNumber}`;
const author = sections["author name"] || "Everdon Fete Committee";
const rawDate = sections["publish date (optional)"] || "";
const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getTodayIsoUK();
let story = sections["story content"] || issueBody.trim();

const slug = slugify(headline);
const fileName = `${date}-${slug}.md`;
const filePath = path.join(ROOT, "content", "news", fileName);

// Convert HTML <img> tags that GitHub sometimes inserts on drag-and-drop into clean Markdown images
story = story.replace(/<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"[^>]*\/?>/gi, "![$2]($1)");
story = story.replace(/<img[^>]*alt="([^"]*)"[^>]*src="([^"]+)"[^>]*\/?>/gi, "![$1]($2)");
story = story.replace(/<img[^>]*src="([^"]+)"[^>]*\/?>/gi, "![News photo]($1)");

// Download any remote image URLs referenced in Markdown into assets/images/news/ so the site stays self-hosted
const imgDir = path.join(ROOT, "assets", "images", "news");
fs.mkdirSync(imgDir, { recursive: true });

const imgMatches = [...story.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g)];
let imgCount = 0;

for (const match of imgMatches) {
	const [fullMatch, alt, remoteUrl] = match;
	try {
		const res = await fetch(remoteUrl);
		if (!res.ok) continue;
		const contentType = res.headers.get("content-type") || "";
		let ext = ".jpg";
		if (contentType.includes("png")) ext = ".png";
		else if (contentType.includes("webp")) ext = ".webp";
		else if (contentType.includes("gif")) ext = ".gif";
		imgCount += 1;
		const localName = `${date}-${slug}-${imgCount}${ext}`;
		const buf = Buffer.from(await res.arrayBuffer());
		fs.writeFileSync(path.join(imgDir, localName), buf);
		story = story.replace(fullMatch, `![${alt || headline}](/assets/images/news/${localName})`);
	} catch {
		// If download fails, keep original image URL
	}
}

const frontmatter = [
	"---",
	`title: "${sanitizeYamlString(headline)}"`,
	`date: "${date}"`,
	`author: "${sanitizeYamlString(author)}"`,
	`slug: "${slug}"`,
	"---",
	"",
	story,
	"",
].join("\n");

fs.mkdirSync(path.dirname(filePath), { recursive: true });
fs.writeFileSync(filePath, frontmatter, "utf-8");

// Export outputs for GitHub Actions step summary / issue comment
if (process.env.GITHUB_OUTPUT) {
	fs.appendFileSync(process.env.GITHUB_OUTPUT, `file=content/news/${fileName}\n`);
	fs.appendFileSync(process.env.GITHUB_OUTPUT, `slug=${slug}\n`);
	fs.appendFileSync(process.env.GITHUB_OUTPUT, `title=${headline.replace(/\r?\n/g, " ")}\n`);
}

console.log(`Created content/news/${fileName} (slug: ${slug})`);
