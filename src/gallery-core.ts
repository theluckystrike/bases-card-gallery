// Pure TypeScript gallery engine for Bases Card Gallery.
// Zero Obsidian API imports so every function is deterministic and unit-testable.

export type GalleryLayout = 'grid' | 'masonry' | 'cover-wall';
export type AspectRatio = '16:9' | '4:3' | '1:1' | '3:4' | 'auto';
export type ColumnDensity = 'compact' | 'comfortable' | 'spacious';
export type SortField = 'title' | 'mtime' | 'ctime' | 'property';
export type SortDirection = 'asc' | 'desc';

export type PillColorToken =
	| 'default'
	| 'green'
	| 'blue'
	| 'amber'
	| 'red'
	| 'purple'
	| 'pink'
	| 'teal'
	| 'gray';

export interface PillColorRule {
	/** Optional frontmatter key (e.g. "status"). Empty string matches any key or tag. */
	key: string;
	/** Value or tag to match (case-insensitive). Prefix "#" matches tags. */
	match: string;
	/** Semantic theme-aware color token. */
	color: PillColorToken;
}

export interface GalleryPill {
	key: string;
	value: string;
	label: string;
	color: PillColorToken;
}

export interface GalleryNoteInput {
	path: string;
	basename: string;
	mtime: number;
	ctime: number;
	frontmatter: Record<string, unknown>;
	tags?: readonly string[];
	body?: string;
}

export interface GalleryCard {
	path: string;
	basename: string;
	title: string;
	excerpt: string;
	coverRaw: string | null;
	coverPath: string | null;
	pills: GalleryPill[];
	tags: string[];
	mtime: number;
	ctime: number;
	frontmatter: Record<string, unknown>;
}

export type BaseFilterNode =
	| { kind: 'expr'; expr: string }
	| { kind: 'and'; children: BaseFilterNode[] }
	| { kind: 'or'; children: BaseFilterNode[] }
	| { kind: 'not'; children: BaseFilterNode[] };

export interface BaseViewDef {
	name: string;
	type: string;
	filters: BaseFilterNode | null;
	order: string[];
	limit: number | null;
}

export interface ParsedBaseFile {
	filters: BaseFilterNode | null;
	views: BaseViewDef[];
}

export interface BuildCardsOptions {
	coverKeys?: readonly string[];
	pillKeys?: readonly string[];
	maxPills?: number;
	excerptLength?: number;
	vaultImagePaths?: readonly string[];
	pillRules?: readonly PillColorRule[];
	enablePillColors?: boolean;
}

export interface GalleryQuery {
	search: string;
	sortField: SortField;
	sortProperty?: string;
	sortDirection: SortDirection;
}

export interface CoverUpsertResult {
	content: string;
	previousCover: string | null;
	hadCoverKey: boolean;
	changed: boolean;
	keyUsed?: string;
}

export interface HtmlExportOptions {
	title: string;
	layout: GalleryLayout;
	aspectRatio: AspectRatio;
	density: ColumnDensity;
	generatedAt?: string;
	/** Optional map from card.coverPath -> safe src (e.g. relative path or data URI). */
	coverSrcMap?: Readonly<Record<string, string>>;
}

export const DEFAULT_COVER_KEYS: readonly string[] = ['cover', 'image', 'banner'];
export const DEFAULT_PILL_KEYS: readonly string[] = ['status', 'category', 'rating'];

export const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
	'png',
	'jpg',
	'jpeg',
	'webp',
	'gif',
	'svg',
	'avif',
	'bmp',
]);

const VALID_PILL_COLORS: ReadonlySet<string> = new Set<PillColorToken>([
	'default',
	'green',
	'blue',
	'amber',
	'red',
	'purple',
	'pink',
	'teal',
	'gray',
]);

const SKIP_AUTO_PILL_KEYS: ReadonlySet<string> = new Set([
	'cover',
	'image',
	'banner',
	'title',
	'aliases',
	'cssclasses',
	'cssclass',
	'position',
	'publish',
]);

export function normalizeLayout(raw: unknown, fallback: GalleryLayout = 'grid'): GalleryLayout {
	if (raw === 'grid' || raw === 'masonry' || raw === 'cover-wall') return raw;
	return fallback;
}

export function normalizeAspectRatio(raw: unknown, fallback: AspectRatio = '16:9'): AspectRatio {
	if (raw === '16:9' || raw === '4:3' || raw === '1:1' || raw === '3:4' || raw === 'auto') {
		return raw;
	}
	return fallback;
}

export function normalizeDensity(raw: unknown, fallback: ColumnDensity = 'comfortable'): ColumnDensity {
	if (raw === 'compact' || raw === 'comfortable' || raw === 'spacious') return raw;
	return fallback;
}

export function normalizeSortField(raw: unknown, fallback: SortField = 'title'): SortField {
	if (raw === 'title' || raw === 'mtime' || raw === 'ctime' || raw === 'property') return raw;
	return fallback;
}

export function normalizeSortDirection(raw: unknown, fallback: SortDirection = 'asc'): SortDirection {
	if (raw === 'asc' || raw === 'desc') return raw;
	return fallback;
}

export function normalizeVaultPath(raw: string): string {
	return raw
		.trim()
		.replace(/\\/g, '/')
		.replace(/^\/+/, '')
		.replace(/\/+$/, '')
		.replace(/\/{2,}/g, '/');
}

export function getExtension(path: string): string {
	const clean = path.split('#')[0]?.split('?')[0] ?? '';
	const lastDot = clean.lastIndexOf('.');
	const lastSlash = clean.lastIndexOf('/');
	if (lastDot <= lastSlash + 1 || lastDot === -1) return '';
	return clean.slice(lastDot + 1).toLowerCase();
}

export function isLocalImagePath(raw: string): boolean {
	const trimmed = raw.trim();
	if (!trimmed) return false;
	if (/^(?:https?:|data:|javascript:|vbscript:|file:)/i.test(trimmed)) return false;
	const ext = getExtension(trimmed);
	return IMAGE_EXTENSIONS.has(ext);
}

/**
 * Unwraps wikilink (`[[img.png]]`, `![[img.png|300]]`), markdown image (`![alt](img.png)`),
 * or quoted string into a raw local target path. Returns null for external URLs or non-images.
 */
export function normalizeCoverTarget(raw: unknown): string | null {
	if (Array.isArray(raw)) {
		for (const item of raw as unknown[]) {
			const resolved = normalizeCoverTarget(item);
			if (resolved) return resolved;
		}
		return null;
	}
	if (typeof raw !== 'string') return null;
	let s = raw.trim();
	if (!s) return null;

	// Strip surrounding single or double quotes if present in raw YAML scalar
	if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
		s = s.slice(1, -1).trim();
	}

	// Wikilink or embed: ![[path|alias]] or [[path#sub|alias]]
	const wikiMatch = /^!?\[\[([^\]]+)\]\]$/.exec(s);
	if (wikiMatch) {
		const inner = wikiMatch[1] ?? '';
		const target = inner.split('|')[0]?.split('#')[0]?.trim() ?? '';
		return isLocalImagePath(target) ? target : null;
	}

	// Markdown image or link: ![alt](path "title") or ![alt](<path (1).png>) or [alt](path)
	const mdMatch = /^!?\[[^\]]*\]\((.+)\)$/.exec(s);
	if (mdMatch) {
		const inner = (mdMatch[1] ?? '').trim();
		const angleMatch = /^<([^>]+)>/.exec(inner);
		const cleaned = angleMatch ? (angleMatch[1] ?? '').trim() : (inner.split(/\s+/)[0] ?? '');
		const decoded = safeDecodeUri(cleaned);
		return isLocalImagePath(decoded) ? decoded : null;
	}

	const decoded = safeDecodeUri(s);
	return isLocalImagePath(decoded) ? decoded : null;
}

function safeDecodeUri(value: string): string {
	try {
		return value
			.split('/')
			.map((segment) => decodeURIComponent(segment))
			.join('/');
	} catch {
		try {
			return decodeURI(value);
		} catch {
			return value;
		}
	}
}

/**
 * Strips leading YAML frontmatter (`--- ... ---`) from markdown content.
 */
export function stripFrontmatter(markdown: string): string {
	const m = /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(markdown);
	return m ? markdown.slice(m[0].length) : markdown;
}

/**
 * Scans markdown body for the first local embedded image (`![[img.png]]` or `![alt](img.png)`),
 * skipping YAML frontmatter, fenced code blocks (``` or ~~~), and inline code spans (`...`).
 */
export function extractFirstEmbeddedImage(markdown: string): string | null {
	const body = stripFrontmatter(markdown);
	const lines = body.split(/\r?\n/);
	let inFence = false;
	let fenceChar = '';
	let fenceLen = 0;

	for (const line of lines) {
		const fenceMatch = /^[ \t]*(`{3,}|~{3,})/.exec(line);
		if (fenceMatch) {
			const marker = fenceMatch[1] ?? '';
			const ch = marker[0] ?? '';
			if (!inFence) {
				inFence = true;
				fenceChar = ch;
				fenceLen = marker.length;
				continue;
			}
			if (ch === fenceChar && marker.length >= fenceLen && /^[ \t]*(`{3,}|~{3,})[ \t]*$/.test(line)) {
				inFence = false;
				fenceChar = '';
				fenceLen = 0;
				continue;
			}
		}
		if (inFence) continue;

		// Remove inline code spans on this line before scanning for embeds
		const withoutInlineCode = stripInlineCodeSpans(line);

		// Find earliest valid local embed (either ![[...]] or ![...](...))
		const embedRe = /!\[\[([^\]]+)\]\]|!\[[^\]]*\]\(([^)]+)\)/g;
		let match: RegExpExecArray | null;
		while ((match = embedRe.exec(withoutInlineCode)) !== null) {
			if (match[1] !== undefined) {
				const target = match[1].split('|')[0]?.split('#')[0]?.trim() ?? '';
				if (isLocalImagePath(target)) return target;
			} else if (match[2] !== undefined) {
				const inner = match[2].trim();
				const angleMatch = /^<([^>]+)>/.exec(inner);
				const cleaned = angleMatch ? (angleMatch[1] ?? '').trim() : (inner.split(/\s+/)[0] ?? '');
				const decoded = safeDecodeUri(cleaned);
				if (isLocalImagePath(decoded)) return decoded;
			}
		}
	}

	return null;
}

function stripInlineCodeSpans(line: string): string {
	let out = '';
	let i = 0;
	while (i < line.length) {
		if (line[i] === '`') {
			let ticks = 0;
			while (i + ticks < line.length && line[i + ticks] === '`') ticks++;
			const delim = '`'.repeat(ticks);
			const end = line.indexOf(delim, i + ticks);
			if (end !== -1) {
				out += ' ';
				i = end + ticks;
				continue;
			}
		}
		out += line[i] ?? '';
		i++;
	}
	return out;
}

/**
 * Extracts cover image target from YAML frontmatter (`cover`, `image`, `banner`, or custom keys)
 * with fallback to the first local embedded image in the note body.
 */
export function extractCoverTarget(
	frontmatter: Record<string, unknown> | null | undefined,
	body = '',
	coverKeys: readonly string[] = DEFAULT_COVER_KEYS,
): string | null {
	if (frontmatter && typeof frontmatter === 'object') {
		for (const key of coverKeys) {
			const val = getFrontmatterCaseInsensitive(frontmatter, key);
			if (Array.isArray(val)) {
				const flat = val.flat(2);
				for (const item of flat) {
					const found = normalizeCoverTarget(item);
					if (found) return found;
				}
			} else {
				const found = normalizeCoverTarget(val);
				if (found) return found;
			}
		}
	}
	if (body) {
		return extractFirstEmbeddedImage(body);
	}
	return null;
}

function getFrontmatterCaseInsensitive(fm: Record<string, unknown>, key: string): unknown {
	if (Object.prototype.hasOwnProperty.call(fm, key)) return fm[key];
	const lower = key.toLowerCase();
	for (const k of Object.keys(fm)) {
		if (k.toLowerCase() === lower) return fm[k];
	}
	return undefined;
}

/**
 * Resolves a raw cover target (`img.png`, `assets/img.png`, `./img.png`) against the note path
 * and the list of local vault image paths.
 */
export function resolveVaultImagePath(
	rawTarget: string | null,
	sourceNotePath: string,
	vaultImagePaths: readonly string[],
): string | null {
	if (!rawTarget) return null;
	const cleanTarget = normalizeVaultPath(rawTarget);
	if (!cleanTarget) return null;

	const lowerMap = new Map<string, string>();
	for (const p of vaultImagePaths) {
		lowerMap.set(p.toLowerCase(), p);
	}

	// 1. Direct vault-relative path match
	const direct = lowerMap.get(cleanTarget.toLowerCase());
	if (direct) return direct;

	// 2. Relative to source note's parent folder
	const folder = parentFolder(sourceNotePath);
	const resolvedRel = resolveRelativePath(folder, rawTarget);
	if (resolvedRel) {
		const relMatch = lowerMap.get(resolvedRel.toLowerCase());
		if (relMatch) return relMatch;
	}

	// 3. Basename or suffix match (Obsidian shortest-path wikilink convention)
	const lowerTarget = cleanTarget.toLowerCase();
	const suffix = `/${lowerTarget}`;
	for (const p of vaultImagePaths) {
		const lp = p.toLowerCase();
		if (lp.endsWith(suffix) || lp === lowerTarget) {
			return p;
		}
	}

	return null;
}

function parentFolder(notePath: string): string {
	const norm = normalizeVaultPath(notePath);
	const idx = norm.lastIndexOf('/');
	return idx === -1 ? '' : norm.slice(0, idx);
}

function resolveRelativePath(baseFolder: string, rel: string): string {
	const parts = baseFolder ? baseFolder.split('/') : [];
	for (const seg of rel.replace(/\\/g, '/').split('/')) {
		if (!seg || seg === '.') continue;
		if (seg === '..') {
			parts.pop();
		} else {
			parts.push(seg);
		}
	}
	return parts.join('/');
}

/**
 * Extracts a clean plain-text excerpt from markdown content, stripping frontmatter,
 * fenced code blocks, image embeds, headings, callout headers, HTML tags, and markdown syntax.
 */
export function extractExcerpt(markdown: string, maxLength = 140): string {
	const body = stripFrontmatter(markdown);
	const lines = body.split(/\r?\n/);
	const kept: string[] = [];
	let inFence = false;
	let fenceChar = '';
	let fenceLen = 0;

	for (const rawLine of lines) {
		const fenceMatch = /^[ \t]*(`{3,}|~{3,})/.exec(rawLine);
		if (fenceMatch) {
			const marker = fenceMatch[1] ?? '';
			const ch = marker[0] ?? '';
			if (!inFence) {
				inFence = true;
				fenceChar = ch;
				fenceLen = marker.length;
				continue;
			}
			if (ch === fenceChar && marker.length >= fenceLen && /^[ \t]*(`{3,}|~{3,})[ \t]*$/.test(rawLine)) {
				inFence = false;
				fenceChar = '';
				fenceLen = 0;
				continue;
			}
		}
		if (inFence) continue;

		let line = rawLine.trim();
		if (!line) continue;
		// Skip horizontal rules, table divider rows, and callout header lines
		if (/^(?:[-*_]\s*){3,}$/.test(line)) continue;
		if (/^\|?[\s:-]+\|[\s|:-]*$/.test(line)) continue;
		if (/^>\s*\[![^\]]+\][+-]?/.test(line)) {
			line = line.replace(/^>\s*\[![^\]]+\][+-]?\s*/, '');
		}

		// Strip heading markers, blockquote markers, list/task prefixes
		line = line
			.replace(/^#{1,6}\s+/, '')
			.replace(/^>+\s*/, '')
			.replace(/^[-*+]\s+\[[ xX]\]\s+/, '')
			.replace(/^[-*+]\s+/, '')
			.replace(/^\d+\.\s+/, '');

		// Strip image embeds completely
		line = line.replace(/!\[\[[^\]]+\]\]/g, '').replace(/!\[[^\]]*\]\([^)]+\)/g, '');
		// Convert wikilinks [[target|alias]] -> alias, [[target]] -> target
		line = line.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
		// Convert markdown links [text](url) -> text
		line = line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
		// Strip HTML comments and tags
		line = line.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '');
		// Strip inline formatting markers
		line = line
			.replace(/`([^`]+)`/g, '$1')
			.replace(/\*\*([^*]+)\*\*/g, '$1')
			.replace(/__([^_]+)__/g, '$1')
			.replace(/~~([^~]+)~~/g, '$1')
			.replace(/==([^=]+)==/g, '$1')
			.replace(/\*([^*]+)\*/g, '$1')
			.replace(/(^|\s)_([^_]+)_(\s|$)/g, '$1$2$3');

		line = line.replace(/\s+/g, ' ').trim();
		if (line) kept.push(line);
	}

	const joined = kept.join(' ').replace(/\s+/g, ' ').trim();
	if (!joined || joined.length <= maxLength) return joined;

	const cut = joined.slice(0, Math.max(1, maxLength - 1));
	const lastSpace = cut.lastIndexOf(' ');
	const trimmed = lastSpace > maxLength * 0.5 ? cut.slice(0, lastSpace) : cut;
	return `${trimmed.replace(/[,;:\s]+$/, '')}\u2026`;
}

/**
 * Parses newline-separated Pro pill color rules:
 *   status=Done -> green
 *   status=In Progress -> blue
 *   #priority -> amber
 *   Blocked -> red
 */
export function parsePillRules(raw: string): PillColorRule[] {
	const rules: PillColorRule[] = [];
	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('//')) continue;
		const arrow = trimmed.indexOf('->');
		if (arrow === -1) continue;
		const lhs = trimmed.slice(0, arrow).trim();
		const colorRaw = trimmed.slice(arrow + 2).trim().toLowerCase();
		if (!lhs || !VALID_PILL_COLORS.has(colorRaw)) continue;
		const eq = lhs.indexOf('=');
		if (eq !== -1) {
			const key = lhs.slice(0, eq).trim().toLowerCase();
			const match = lhs.slice(eq + 1).trim();
			if (match) rules.push({ key, match, color: colorRaw as PillColorToken });
		} else {
			rules.push({ key: '', match: lhs, color: colorRaw as PillColorToken });
		}
	}
	return rules;
}

export function matchPillColor(
	key: string,
	value: string,
	rules: readonly PillColorRule[],
): PillColorToken {
	const keyLower = key.trim().toLowerCase();
	const tokens = value
		.split(',')
		.map((part) => part.trim().toLowerCase())
		.filter(Boolean);
	const fullLower = value.trim().toLowerCase();
	if (fullLower && !tokens.includes(fullLower)) tokens.unshift(fullLower);

	for (const rule of rules) {
		const ruleMatchLower = rule.match.toLowerCase();
		const ruleNoHash = ruleMatchLower.startsWith('#') ? ruleMatchLower.slice(1) : ruleMatchLower;
		for (const tok of tokens) {
			const tokNoHash = tok.startsWith('#') ? tok.slice(1) : tok;
			if (rule.key) {
				if (rule.key === keyLower && (tok === ruleMatchLower || tokNoHash === ruleNoHash)) {
					return rule.color;
				}
			} else if (ruleMatchLower.startsWith('#')) {
				if ((keyLower === 'tags' || keyLower === 'tag') && tokNoHash === ruleNoHash) {
					return rule.color;
				}
			} else if (tok === ruleMatchLower || tokNoHash === ruleNoHash) {
				return rule.color;
			}
		}
	}
	return 'default';
}

export function formatFrontmatterValue(val: unknown): string {
	if (val === null || val === undefined) return '';
	if (typeof val === 'string') return val.trim();
	if (typeof val === 'number' || typeof val === 'boolean') return String(val);
	if (Array.isArray(val)) {
		return val
			.map((item) => formatFrontmatterValue(item))
			.filter(Boolean)
			.slice(0, 3)
			.join(', ');
	}
	return '';
}

export function extractPropertyPills(
	frontmatter: Record<string, unknown>,
	pillKeys: readonly string[] = DEFAULT_PILL_KEYS,
	maxPills = 3,
	rules: readonly PillColorRule[] = [],
	enableColors = false,
	inlineTags?: readonly string[],
): GalleryPill[] {
	const limit = Math.max(0, Math.min(6, Math.round(maxPills)));
	if (limit === 0) return [];

	const pills: GalleryPill[] = [];
	const usedKeys = new Set<string>();
	const mergedTags = collectNoteTags(frontmatter, inlineTags);

	const pushPill = (key: string, rawVal: unknown): void => {
		if (pills.length >= limit) return;
		const keyLower = key.toLowerCase();
		if (usedKeys.has(keyLower)) return;
		const effectiveVal =
			(keyLower === 'tags' || keyLower === 'tag') && mergedTags.length > 0 ? mergedTags : rawVal;
		const formatted = formatFrontmatterValue(effectiveVal);
		if (!formatted) return;
		usedKeys.add(keyLower);
		const color = enableColors ? matchPillColor(key, formatted, rules) : 'default';
		pills.push({
			key,
			value: formatted,
			label: `${key}: ${formatted}`,
			color,
		});
	};

	for (const key of pillKeys) {
		const keyLower = key.toLowerCase();
		if ((keyLower === 'tags' || keyLower === 'tag') && mergedTags.length > 0) {
			pushPill(key, mergedTags);
			continue;
		}
		const val = getFrontmatterCaseInsensitive(frontmatter, key);
		if (val !== undefined) pushPill(key, val);
	}

	if (pills.length < limit) {
		for (const key of Object.keys(frontmatter)) {
			if (pills.length >= limit) break;
			if (SKIP_AUTO_PILL_KEYS.has(key.toLowerCase())) continue;
			pushPill(key, frontmatter[key]);
		}
	}

	if (pills.length < limit && mergedTags.length > 0 && !usedKeys.has('tags') && !usedKeys.has('tag')) {
		pushPill('tags', mergedTags);
	}

	return pills;
}

export function collectNoteTags(frontmatter: Record<string, unknown>, extraTags?: readonly string[]): string[] {
	const set = new Set<string>();
	const addTag = (raw: string): void => {
		const t = raw.trim().replace(/^#/, '');
		if (t) set.add(t);
	};

	const fmTags = getFrontmatterCaseInsensitive(frontmatter, 'tags') ?? getFrontmatterCaseInsensitive(frontmatter, 'tag');
	if (typeof fmTags === 'string') {
		for (const part of fmTags.split(/[,\s]+/)) addTag(part);
	} else if (Array.isArray(fmTags)) {
		for (const item of fmTags) {
			if (typeof item === 'string') addTag(item);
		}
	}
	if (extraTags) {
		for (const t of extraTags) addTag(t);
	}
	return [...set];
}

export function buildGalleryCards(
	notes: readonly GalleryNoteInput[],
	options: BuildCardsOptions = {},
): GalleryCard[] {
	const coverKeys = options.coverKeys && options.coverKeys.length > 0 ? options.coverKeys : DEFAULT_COVER_KEYS;
	const pillKeys = options.pillKeys ?? DEFAULT_PILL_KEYS;
	const maxPills = options.maxPills ?? 3;
	const excerptLength = options.excerptLength ?? 140;
	const vaultImagePaths = options.vaultImagePaths ?? [];
	const pillRules = options.pillRules ?? [];
	const enablePillColors = options.enablePillColors === true;

	return notes.map((note) => {
		const fm = note.frontmatter ?? {};
		const titleRaw = getFrontmatterCaseInsensitive(fm, 'title');
		const title = typeof titleRaw === 'string' && titleRaw.trim() ? titleRaw.trim() : note.basename;
		const coverRaw = extractCoverTarget(fm, note.body ?? '', coverKeys);
		const coverPath = resolveVaultImagePath(coverRaw, note.path, vaultImagePaths);
		const excerpt = extractExcerpt(note.body ?? '', excerptLength);
		const pills = extractPropertyPills(fm, pillKeys, maxPills, pillRules, enablePillColors, note.tags);
		const tags = collectNoteTags(fm, note.tags);
		return {
			path: note.path,
			basename: note.basename,
			title,
			excerpt,
			coverRaw,
			coverPath,
			pills,
			tags,
			mtime: note.mtime,
			ctime: note.ctime,
			frontmatter: fm,
		};
	});
}

export function filterAndSortCards(cards: readonly GalleryCard[], query: GalleryQuery): GalleryCard[] {
	const term = query.search.trim().toLowerCase();
	const filtered = term
		? cards.filter((c) => {
				if (c.title.toLowerCase().includes(term)) return true;
				if (c.path.toLowerCase().includes(term)) return true;
				if (c.excerpt.toLowerCase().includes(term)) return true;
				if (c.tags.some((t) => t.toLowerCase().includes(term))) return true;
				if (c.pills.some((p) => p.label.toLowerCase().includes(term))) return true;
				return false;
			})
		: [...cards];

	const dir = query.sortDirection === 'desc' ? -1 : 1;
	const propKey = (query.sortProperty ?? '').trim();

	filtered.sort((a, b) => {
		let cmp = 0;
		if (query.sortField === 'mtime') {
			cmp = a.mtime - b.mtime;
		} else if (query.sortField === 'ctime') {
			cmp = a.ctime - b.ctime;
		} else if (query.sortField === 'property' && propKey) {
			const av = getFrontmatterCaseInsensitive(a.frontmatter, propKey);
			const bv = getFrontmatterCaseInsensitive(b.frontmatter, propKey);
			cmp = comparePropertyValues(av, bv);
		} else {
			cmp = a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
		}
		if (cmp === 0) {
			return a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' });
		}
		return cmp * dir;
	});

	return filtered;
}

function comparePropertyValues(a: unknown, b: unknown): number {
	const aEmpty = a === null || a === undefined || a === '';
	const bEmpty = b === null || b === undefined || b === '';
	if (aEmpty && bEmpty) return 0;
	if (aEmpty) return 1;
	if (bEmpty) return -1;

	const aStr = formatFrontmatterValue(a);
	const bStr = formatFrontmatterValue(b);
	const aNum = typeof a === 'number' ? a : Number(aStr.replace(/[$,%\s]/g, ''));
	const bNum = typeof b === 'number' ? b : Number(bStr.replace(/[$,%\s]/g, ''));
	if (Number.isFinite(aNum) && Number.isFinite(bNum)) {
		return aNum - bNum;
	}
	return aStr.localeCompare(bStr, undefined, {
		numeric: true,
		sensitivity: 'base',
	});
}

// ============================================================================
// .base YAML parser & filter evaluator (supports and / or / not filter trees)
// ============================================================================

interface IndentedLine {
	indent: number;
	text: string;
}

function stripYamlComment(line: string): string {
	let inSingle = false;
	let inDouble = false;
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (ch === "'" && !inDouble) inSingle = !inSingle;
		else if (ch === '"' && !inSingle && line[i - 1] !== '\\') inDouble = !inDouble;
		else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1] ?? ''))) {
			return line.slice(0, i).trimEnd();
		}
	}
	return line.trimEnd();
}

function unquoteYamlScalar(raw: string): string {
	const s = raw.trim();
	if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
		return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
	}
	if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) {
		return s.slice(1, -1).replace(/''/g, "'");
	}
	return s;
}

function parseFilterBlock(lines: readonly IndentedLine[], startIdx: number, parentIndent: number): {
	node: BaseFilterNode | null;
	nextIdx: number;
} {
	if (startIdx >= lines.length) return { node: null, nextIdx: startIdx };
	const first = lines[startIdx]!;
	if (first.indent <= parentIndent) return { node: null, nextIdx: startIdx };

	// Combinator block: `and:`, `or:`, `not:`
	const combMatch = /^(and|or|not):\s*(.*)$/.exec(first.text);
	if (combMatch) {
		const op = combMatch[1] as 'and' | 'or' | 'not';
		const rest = (combMatch[2] ?? '').trim();
		const children: BaseFilterNode[] = [];
		let idx = startIdx + 1;

		if (rest) {
			children.push({ kind: 'expr', expr: unquoteYamlScalar(rest) });
		}

		while (idx < lines.length && lines[idx]!.indent > first.indent) {
			const cur = lines[idx]!;
			if (cur.text.startsWith('- ')) {
				const itemText = cur.text.slice(2).trim();
				const nestedComb = /^(and|or|not):\s*(.*)$/.exec(itemText);
				if (nestedComb) {
					const synthetic: IndentedLine[] = [
						{ indent: cur.indent, text: itemText },
						...lines.slice(idx + 1),
					];
					const parsed = parseFilterBlock(synthetic, 0, cur.indent - 1);
					if (parsed.node) children.push(parsed.node);
					idx = idx + parsed.nextIdx;
					continue;
				}
				if (itemText) {
					children.push({ kind: 'expr', expr: unquoteYamlScalar(itemText) });
				}
				idx++;
			} else {
				const sub = parseFilterBlock(lines, idx, first.indent);
				if (sub.node) children.push(sub.node);
				idx = sub.nextIdx > idx ? sub.nextIdx : idx + 1;
			}
		}

		return {
			node: children.length > 0 ? { kind: op, children } : null,
			nextIdx: idx,
		};
	}

	// Plain list of expressions under `filters:` (implicit AND)
	if (first.text.startsWith('- ')) {
		const children: BaseFilterNode[] = [];
		let idx = startIdx;
		while (idx < lines.length && lines[idx]!.indent >= first.indent) {
			const cur = lines[idx]!;
			if (cur.indent === first.indent && cur.text.startsWith('- ')) {
				const itemText = cur.text.slice(2).trim();
				if (itemText) children.push({ kind: 'expr', expr: unquoteYamlScalar(itemText) });
				idx++;
			} else {
				idx++;
			}
		}
		return {
			node: children.length === 1 ? children[0]! : children.length > 1 ? { kind: 'and', children } : null,
			nextIdx: idx,
		};
	}

	return {
		node: { kind: 'expr', expr: unquoteYamlScalar(first.text) },
		nextIdx: startIdx + 1,
	};
}

/**
 * Parses an Obsidian `.base` YAML file, extracting top-level `filters` and `views[]` definitions.
 */
export function parseBaseYaml(yamlText: string): ParsedBaseFile {
	const rawLines = yamlText.split(/\r?\n/);
	const lines: IndentedLine[] = [];
	for (const raw of rawLines) {
		const cleaned = stripYamlComment(raw);
		if (!cleaned.trim()) continue;
		const indent = cleaned.length - cleaned.trimStart().length;
		lines.push({ indent, text: cleaned.trim() });
	}

	let topFilters: BaseFilterNode | null = null;
	const views: BaseViewDef[] = [];

	let i = 0;
	while (i < lines.length) {
		const line = lines[i]!;
		if (line.indent === 0 && /^filters:\s*(.*)$/.test(line.text)) {
			const inline = line.text.replace(/^filters:\s*/, '').trim();
			if (inline) {
				topFilters = { kind: 'expr', expr: unquoteYamlScalar(inline) };
				i++;
			} else {
				const parsed = parseFilterBlock(lines, i + 1, line.indent);
				topFilters = parsed.node;
				i = parsed.nextIdx;
			}
			continue;
		}

		if (line.indent === 0 && line.text === 'views:') {
			i++;
			while (i < lines.length && lines[i]!.indent > 0) {
				const cur = lines[i]!;
				if (cur.text.startsWith('- ')) {
					const viewIndent = cur.indent;
					const view: BaseViewDef = {
						name: `View ${views.length + 1}`,
						type: 'cards',
						filters: null,
						order: [],
						limit: null,
					};
					const firstProp = cur.text.slice(2).trim();
					applyViewScalar(view, firstProp);
					i++;

					while (i < lines.length && lines[i]!.indent > viewIndent) {
						const propLine = lines[i]!;
						if (/^filters:\s*(.*)$/.test(propLine.text)) {
							const inline = propLine.text.replace(/^filters:\s*/, '').trim();
							if (inline) {
								view.filters = { kind: 'expr', expr: unquoteYamlScalar(inline) };
								i++;
							} else {
								const parsed = parseFilterBlock(lines, i + 1, propLine.indent);
								view.filters = parsed.node;
								i = parsed.nextIdx;
							}
							continue;
						}
						if (propLine.text === 'order:') {
							const orderIndent = propLine.indent;
							i++;
							while (i < lines.length && lines[i]!.indent > orderIndent) {
								if (lines[i]!.text.startsWith('- ')) {
									const col = unquoteYamlScalar(lines[i]!.text.slice(2).trim());
									if (col) view.order.push(col);
								}
								i++;
							}
							continue;
						}
						applyViewScalar(view, propLine.text);
						i++;
					}
					views.push(view);
				} else {
					i++;
				}
			}
			continue;
		}
		i++;
	}

	return { filters: topFilters, views };
}

function applyViewScalar(view: BaseViewDef, text: string): void {
	const m = /^([a-zA-Z0-9_-]+):\s*(.+)$/.exec(text);
	if (!m) return;
	const key = m[1] ?? '';
	const val = unquoteYamlScalar(m[2] ?? '');
	if (key === 'name' && val) view.name = val;
	else if (key === 'type' && val) view.type = val;
	else if (key === 'limit') {
		const n = Number(val);
		if (Number.isFinite(n) && n > 0) view.limit = Math.round(n);
	}
}

export function evaluateBaseFilter(node: BaseFilterNode | null, note: GalleryNoteInput): boolean {
	if (!node) return true;
	if (node.kind === 'and') return node.children.every((c) => evaluateBaseFilter(c, note));
	if (node.kind === 'or') return node.children.some((c) => evaluateBaseFilter(c, note));
	if (node.kind === 'not') return !node.children.some((c) => evaluateBaseFilter(c, note));
	return evaluateBaseExpression(node.expr, note);
}

function evaluateBaseExpression(rawExpr: string, note: GalleryNoteInput): boolean {
	const expr = rawExpr.trim();
	if (!expr) return true;

	// Leading negation: !expr
	if (expr.startsWith('!') && !expr.startsWith('!=')) {
		return !evaluateBaseExpression(expr.slice(1).trim(), note);
	}

	const normPath = normalizeVaultPath(note.path);
	const fm = note.frontmatter ?? {};
	const tags = collectNoteTags(fm, note.tags).map((t) => t.toLowerCase());

	// file.inFolder("Folder/Sub")
	const inFolder = /^file\.inFolder\(\s*(['"])(.*?)\1\s*\)$/.exec(expr);
	if (inFolder) {
		const folder = normalizeVaultPath(inFolder[2] ?? '');
		if (!folder) return true;
		return normPath.toLowerCase().startsWith(`${folder.toLowerCase()}/`);
	}

	// file.hasTag("book") or file.hasTag("#book")
	const hasTag = /^file\.hasTag\(\s*(['"])(.*?)\1\s*\)$/.exec(expr);
	if (hasTag) {
		const want = (hasTag[2] ?? '').trim().replace(/^#/, '').toLowerCase();
		if (!want) return false;
		return tags.some((t) => t === want || t.startsWith(`${want}/`));
	}

	// file.ext == "md" / !=
	const extCmp = /^file\.ext\s*(==|!=)\s*(['"])(.*?)\2$/.exec(expr);
	if (extCmp) {
		const actual = getExtension(normPath);
		const want = (extCmp[3] ?? '').toLowerCase();
		return extCmp[1] === '==' ? actual === want : actual !== want;
	}

	// file.name.contains("foo") or file.path.contains("foo")
	const fileContains = /^file\.(name|path)\.contains\(\s*(['"])(.*?)\2\s*\)$/.exec(expr);
	if (fileContains) {
		const target = fileContains[1] === 'name' ? note.basename.toLowerCase() : normPath.toLowerCase();
		const needle = (fileContains[3] ?? '').toLowerCase();
		return target.includes(needle);
	}

	// prop.isEmpty()
	const isEmpty = /^(?:note\.)?([a-zA-Z0-9_-]+)\.isEmpty\(\s*\)$/.exec(expr);
	if (isEmpty) {
		const val = getFrontmatterCaseInsensitive(fm, isEmpty[1] ?? '');
		return formatFrontmatterValue(val) === '';
	}

	// prop.contains("val")
	const propContains = /^(?:note\.)?([a-zA-Z0-9_-]+)\.contains\(\s*(['"])(.*?)\2\s*\)$/.exec(expr);
	if (propContains) {
		const val = getFrontmatterCaseInsensitive(fm, propContains[1] ?? '');
		const needle = (propContains[3] ?? '').toLowerCase();
		if (Array.isArray(val)) {
			return val.some((v) => formatFrontmatterValue(v).toLowerCase().includes(needle));
		}
		return formatFrontmatterValue(val).toLowerCase().includes(needle);
	}

	// prop == / != / >= / <= / > / < value
	const cmpMatch = /^(?:note\.)?([a-zA-Z0-9_-]+)\s*(==|!=|>=|<=|>|<)\s*(.+)$/.exec(expr);
	if (cmpMatch) {
		const key = cmpMatch[1] ?? '';
		const op = cmpMatch[2] ?? '==';
		const rhsRaw = unquoteYamlScalar(cmpMatch[3] ?? '');
		const lhsVal = getFrontmatterCaseInsensitive(fm, key);
		const lhsStr = formatFrontmatterValue(lhsVal);

		if (op === '==' || op === '!=') {
			const eq = lhsStr.toLowerCase() === rhsRaw.toLowerCase();
			return op === '==' ? eq : !eq;
		}
		const aNum = Number(lhsStr.replace(/[$,%\s]/g, ''));
		const bNum = Number(rhsRaw.replace(/[$,%\s]/g, ''));
		if (!Number.isFinite(aNum) || !Number.isFinite(bNum)) return false;
		if (op === '>') return aNum > bNum;
		if (op === '<') return aNum < bNum;
		if (op === '>=') return aNum >= bNum;
		return aNum <= bNum;
	}

	// Unknown expression: do not erroneously hide notes
	return true;
}

export function filterNotesByBase(
	notes: readonly GalleryNoteInput[],
	parsed: ParsedBaseFile,
	viewName?: string,
): GalleryNoteInput[] {
	const view = viewName ? parsed.views.find((v) => v.name === viewName) : parsed.views[0];
	const result = notes.filter((note) => {
		if (!evaluateBaseFilter(parsed.filters, note)) return false;
		if (view && !evaluateBaseFilter(view.filters, note)) return false;
		return true;
	});
	if (view?.limit && view.limit > 0) {
		return result.slice(0, view.limit);
	}
	return result;
}

// ============================================================================
// Atomic YAML `cover:` frontmatter upsert (preserves CRLF/LF, supports Undo)
// ============================================================================

function formatYamlScalar(value: string): string {
	const needsQuote =
		value === '' ||
		/^\s|\s$/.test(value) ||
		/[:#[\]{}&*!|>'"%@`,?]/.test(value) ||
		/^(?:true|false|null|yes|no|on|off|\d+(?:\.\d+)?)$/i.test(value);
	if (!needsQuote) return value;
	return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Atomically inserts, updates, or removes (`coverValue === null`) the cover key
 * in a Markdown note's YAML frontmatter while preserving CRLF or LF line endings.
 * Honors custom `coverKeys` (defaults to `cover`, `image`, `banner`): updates/removes
 * the first matching existing key, or inserts `coverKeys[0]` when none exists.
 */
export function upsertCoverFrontmatter(
	content: string,
	coverValue: string | null,
	coverKeys: readonly string[] = DEFAULT_COVER_KEYS,
): CoverUpsertResult {
	const keys = coverKeys.length > 0 ? coverKeys : DEFAULT_COVER_KEYS;
	const primaryKey = keys[0] ?? 'cover';
	const eol = content.includes('\r\n') ? '\r\n' : '\n';
	const fmMatch = /^---[ \t]*\r?\n([\s\S]*?)(\r?\n)?---[ \t]*(\r?\n|$)/.exec(content);

	if (!fmMatch) {
		if (coverValue === null) {
			return { content, previousCover: null, hadCoverKey: false, changed: false };
		}
		const newLine = `${primaryKey}: ${formatYamlScalar(coverValue)}`;
		const prefix = `---${eol}${newLine}${eol}---${eol}`;
		return {
			content: `${prefix}${content}`,
			previousCover: null,
			hadCoverKey: false,
			changed: true,
		};
	}

	const fullMatch = fmMatch[0];
	const innerRaw = fmMatch[1] ?? '';
	const trailingAfterClosing = fmMatch[3] ?? '';
	const restOfDoc = content.slice(fullMatch.length);
	const fmLines = innerRaw === '' ? [] : innerRaw.split(/\r?\n/);

	let coverIdx = -1;
	let matchedKey = primaryKey;
	for (const candidate of keys) {
		const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const re = new RegExp(`^(${escaped})[ \\t]*:`, 'i');
		const idx = fmLines.findIndex((l) => re.test(l));
		if (idx !== -1) {
			coverIdx = idx;
			const m = re.exec(fmLines[idx]!);
			matchedKey = m?.[1] ?? candidate;
			break;
		}
	}

	const hadCoverKey = coverIdx !== -1;
	let previousCover: string | null = null;

	if (hadCoverKey) {
		const colonIdx = fmLines[coverIdx]!.indexOf(':');
		const rawVal = colonIdx !== -1 ? fmLines[coverIdx]!.slice(colonIdx + 1).trim() : '';
		previousCover = rawVal ? unquoteYamlScalar(rawVal) : '';
	}

	if (coverValue === null) {
		if (!hadCoverKey) {
			return { content, previousCover: null, hadCoverKey: false, changed: false };
		}
		const updatedLines = fmLines.filter((_, idx) => idx !== coverIdx);
		const newFm =
			updatedLines.length > 0
				? `---${eol}${updatedLines.join(eol)}${eol}---${trailingAfterClosing}`
				: `---${eol}---${trailingAfterClosing}`;
		return {
			content: `${newFm}${restOfDoc}`,
			previousCover,
			hadCoverKey: true,
			changed: true,
		};
	}

	const formattedLine = `${matchedKey}: ${formatYamlScalar(coverValue)}`;
	const updatedLines = [...fmLines];
	if (hadCoverKey) {
		if (updatedLines[coverIdx] === formattedLine) {
			return { content, previousCover, hadCoverKey: true, changed: false };
		}
		updatedLines[coverIdx] = formattedLine;
	} else {
		updatedLines.push(formattedLine);
	}

	const newFm = `---${eol}${updatedLines.join(eol)}${eol}---${trailingAfterClosing}`;
	return {
		content: `${newFm}${restOfDoc}`,
		previousCover,
		hadCoverKey,
		changed: true,
	};
}

// ============================================================================
// Standalone offline HTML Gallery export (strict HTML escaping, zero network)
// ============================================================================

export function escapeHtml(input: string): string {
	return input
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function sanitizeImageSrc(src: string | undefined): string | null {
	if (!src) return null;
	const trimmed = src.trim();
	if (!trimmed) return null;
	if (/^(?:javascript:|vbscript:|file:)/i.test(trimmed)) return null;
	if (
		/^data:/i.test(trimmed) &&
		!/^data:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp|svg\+xml);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)
	) {
		return null;
	}
	if (/^https?:/i.test(trimmed)) return null;
	return trimmed;
}

const ASPECT_CSS: Record<AspectRatio, string> = {
	'16:9': '16 / 9',
	'4:3': '4 / 3',
	'1:1': '1 / 1',
	'3:4': '3 / 4',
	auto: 'auto',
};

const DENSITY_MIN_PX: Record<ColumnDensity, number> = {
	compact: 190,
	comfortable: 250,
	spacious: 320,
};

/**
 * Generates a standalone, offline-ready HTML5 gallery file with zero external assets or requests.
 */
export function renderOfflineHtmlGallery(
	cards: readonly GalleryCard[],
	options: HtmlExportOptions,
): string {
	const safeTitle = escapeHtml(options.title || 'Bases Card Gallery');
	const aspect = ASPECT_CSS[options.aspectRatio] ?? '16 / 9';
	const minWidth = DENSITY_MIN_PX[options.density] ?? 250;
	const generated = escapeHtml(options.generatedAt ?? new Date().toISOString().slice(0, 10));
	const layoutClass = `bcg-export-${options.layout}`;

	const cardItems = cards
		.map((card) => {
			const safeCardTitle = escapeHtml(card.title);
			const safePath = escapeHtml(card.path);
			const safeExcerpt = escapeHtml(card.excerpt);
			const mappedSrc = card.coverPath ? options.coverSrcMap?.[card.coverPath] : undefined;
			const safeSrc = sanitizeImageSrc(mappedSrc ?? card.coverPath ?? undefined);

			const coverHtml = safeSrc
				? `<div class="bcg-cover"><img src="${escapeHtml(safeSrc)}" alt="${safeCardTitle}" loading="lazy"></div>`
				: `<div class="bcg-cover bcg-cover-empty"><span>${escapeHtml(card.title.slice(0, 2).toUpperCase())}</span></div>`;

			const pillsHtml = card.pills
				.map(
					(p) =>
						`<span class="bcg-pill bcg-pill-${escapeHtml(p.color)}" title="${escapeHtml(p.label)}">${escapeHtml(p.value)}</span>`,
				)
				.join('');

			return `<article class="bcg-card" data-path="${safePath}">
${coverHtml}
<div class="bcg-body">
<h2 class="bcg-card-title">${safeCardTitle}</h2>
${safeExcerpt ? `<p class="bcg-excerpt">${safeExcerpt}</p>` : ''}
${pillsHtml ? `<div class="bcg-pills">${pillsHtml}</div>` : ''}
</div>
</article>`;
		})
		.join('\n');

	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
:root {
  color-scheme: light dark;
  --bg: #ffffff;
  --bg-card: #f7f7f9;
  --border: #e1e4e8;
  --text: #1f2328;
  --muted: #656d76;
  --accent: #5b4ce6;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #16181d;
    --bg-card: #1f222a;
    --border: #30363d;
    --text: #e6edf3;
    --muted: #8b949e;
    --accent: #8b7cf6;
  }
}
* { box-sizing: border-box; }
body { margin: 0; padding: 24px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); }
header { max-width: 1280px; margin: 0 auto 20px; display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 12px; }
h1 { margin: 0; font-size: 1.5rem; }
.bcg-meta { color: var(--muted); font-size: 0.9rem; }
.bcg-grid { max-width: 1280px; margin: 0 auto; }
.bcg-export-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(${minWidth}px, 1fr)); gap: 16px; }
.bcg-export-masonry { column-width: ${minWidth}px; column-gap: 16px; }
.bcg-export-masonry .bcg-card { break-inside: avoid; margin-bottom: 16px; }
.bcg-export-cover-wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(${minWidth}px, 1fr)); gap: 12px; }
.bcg-export-cover-wall .bcg-excerpt { display: none; }
.bcg-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; }
.bcg-cover { width: 100%; aspect-ratio: ${aspect}; background: var(--border); overflow: hidden; display: flex; align-items: center; justify-content: center; }
.bcg-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.bcg-cover-empty { font-size: 1.5rem; font-weight: 700; color: var(--muted); }
.bcg-body { padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.bcg-card-title { margin: 0; font-size: 1rem; line-height: 1.3; }
.bcg-excerpt { margin: 0; font-size: 0.85rem; color: var(--muted); line-height: 1.45; }
.bcg-pills { display: flex; flex-wrap: wrap; gap: 6px; }
.bcg-pill { font-size: 0.75rem; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--border); background: var(--bg); }
.bcg-pill-green { background: #dcfce7; color: #166534; border-color: #86efac; }
.bcg-pill-blue { background: #dbeafe; color: #1e40af; border-color: #93c5fd; }
.bcg-pill-amber { background: #fef3c7; color: #92400e; border-color: #fcd34d; }
.bcg-pill-red { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
.bcg-pill-purple { background: #f3e8ff; color: #6b21a8; border-color: #d8b4fe; }
.bcg-pill-pink { background: #fce7f3; color: #9d174d; border-color: #f9a8d4; }
.bcg-pill-teal { background: #ccfbf1; color: #115e59; border-color: #5eead4; }
.bcg-pill-gray { background: #f3f4f6; color: #374151; border-color: #d1d5db; }
</style>
</head>
<body>
<header>
<h1>${safeTitle}</h1>
<span class="bcg-meta">${cards.length} cards &middot; Generated ${generated}</span>
</header>
<main class="bcg-grid ${layoutClass}">
${cardItems}
</main>
</body>
</html>
`;
}
