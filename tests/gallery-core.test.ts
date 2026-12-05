import { describe, expect, it } from 'vitest';
import {
	buildGalleryCards,
	escapeHtml,
	evaluateBaseFilter,
	extractCoverTarget,
	extractExcerpt,
	extractFirstEmbeddedImage,
	extractPropertyPills,
	filterAndSortCards,
	filterNotesByBase,
	matchPillColor,
	normalizeCoverTarget,
	parseBaseYaml,
	parsePillRules,
	renderOfflineHtmlGallery,
	resolveVaultImagePath,
	upsertCoverFrontmatter,
	type GalleryNoteInput,
} from '../src/gallery-core';

describe('cover image extraction', () => {
	it('resolves YAML cover, image, and banner keys in priority order', () => {
		expect(extractCoverTarget({ cover: 'assets/book.png', image: 'assets/alt.jpg' })).toBe(
			'assets/book.png',
		);
		expect(extractCoverTarget({ image: '[[photos/hero.webp|400]]' })).toBe('photos/hero.webp');
		expect(extractCoverTarget({ banner: '![banner](imgs/top.jpeg)' })).toBe('imgs/top.jpeg');
		expect(extractCoverTarget({ cover: [['Assets/unquoted.png']] })).toBe('Assets/unquoted.png');
	});

	it('rejects external http/https and unsafe URLs to stay strictly offline', () => {
		expect(normalizeCoverTarget('https://example.com/cover.png')).toBeNull();
		expect(normalizeCoverTarget('http://example.com/cover.jpg')).toBeNull();
		expect(normalizeCoverTarget('javascript:alert(1)')).toBeNull();
		expect(extractCoverTarget({ cover: 'https://cdn.example.com/a.png' }, '![[local.png]]')).toBe(
			'local.png',
		);
	});

	it('extracts first local embedded image while skipping fenced code blocks and inline code', () => {
		const md = [
			'---',
			'title: Demo',
			'---',
			'```markdown',
			'![[ignored-in-backticks.png]]',
			'```',
			'~~~',
			'![ignored](ignored-in-tildes.jpg)',
			'~~~',
			'Inline `![[ignored-inline.webp]]` and `![alt](ignored-md.png)` should not match.',
			'Here is the real cover: ![[Assets/Real Cover.png|300]]',
			'And a second image: ![[Assets/Second.png]]',
		].join('\n');

		expect(extractFirstEmbeddedImage(md)).toBe('Assets/Real Cover.png');
		expect(extractCoverTarget({}, md)).toBe('Assets/Real Cover.png');
	});

	it('supports markdown local image embeds with spaces and angle brackets', () => {
		const md = 'Intro text.\n\n![Poster](<Media/My Poster.jpg> "Title")\n';
		expect(extractFirstEmbeddedImage(md)).toBe('Media/My Poster.jpg');
	});

	it('decodes percent-encoded filenames, parenthesized markdown paths, and array cover values', () => {
		expect(normalizeCoverTarget('Media/My%20Photo%20%281%29.png')).toBe('Media/My Photo (1).png');
		expect(normalizeCoverTarget('![shot](Assets/photo(2).jpg)')).toBe('Assets/photo(2).jpg');
		expect(normalizeCoverTarget('![shot](<Assets/photo (3).webp> "Cap")')).toBe(
			'Assets/photo (3).webp',
		);
		expect(normalizeCoverTarget(['https://example.com/skip.png', '[[Assets/second.png]]'])).toBe(
			'Assets/second.png',
		);
	});

	it('resolves vault image paths directly, relatively, and by shortest basename', () => {
		const images = ['Assets/hero.png', 'Library/Covers/dune.jpg', 'Shared/icon.webp'];
		expect(resolveVaultImagePath('Assets/hero.png', 'Library/Note.md', images)).toBe(
			'Assets/hero.png',
		);
		expect(resolveVaultImagePath('./Covers/dune.jpg', 'Library/Dune.md', images)).toBe(
			'Library/Covers/dune.jpg',
		);
		expect(resolveVaultImagePath('../Assets/hero.png', 'Library/Dune.md', images)).toBe(
			'Assets/hero.png',
		);
		expect(resolveVaultImagePath('dune.jpg', 'Other/Note.md', images)).toBe(
			'Library/Covers/dune.jpg',
		);
		expect(resolveVaultImagePath('missing.png', 'Other/Note.md', images)).toBeNull();
	});
});

describe('excerpt extraction', () => {
	it('strips frontmatter, headings, embeds, wikilinks, code blocks, callouts, and HTML', () => {
		const md = [
			'---',
			'title: Guide',
			'status: Done',
			'---',
			'# Main Heading',
			'![[cover.png]]',
			'> [!note] Summary',
			'> Read [[Design Systems|the handbook]] and [docs](https://example.com) with **bold** and `code`.',
			'```ts',
			'const hidden = true;',
			'```',
			'<span>Clean</span> ending.',
		].join('\n');

		expect(extractExcerpt(md, 200)).toBe(
			'Main Heading Summary Read the handbook and docs with bold and code. Clean ending.',
		);
	});

	it('truncates long excerpts at word boundaries with an ellipsis', () => {
		const longText = 'Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi.';
		const excerpt = extractExcerpt(longText, 32);
		expect(excerpt.endsWith('\u2026')).toBe(true);
		expect(excerpt.length).toBeLessThanOrEqual(32);
	});
});

describe('.base YAML parsing and filter matching', () => {
	const sampleNotes: GalleryNoteInput[] = [
		{
			path: 'Library/Dune.md',
			basename: 'Dune',
			mtime: 200,
			ctime: 100,
			frontmatter: { status: 'Done', category: 'Sci-Fi', rating: 5, tags: ['book', 'classic'] },
			body: 'Desert planet politics and ecology.',
		},
		{
			path: 'Library/Sourdough.md',
			basename: 'Sourdough',
			mtime: 300,
			ctime: 150,
			frontmatter: { status: 'Active', category: 'Cooking', rating: 4, tags: ['recipe'] },
			body: 'Country loaf hydration log.',
		},
		{
			path: 'Archive/Old Draft.md',
			basename: 'Old Draft',
			mtime: 50,
			ctime: 25,
			frontmatter: { status: 'Archived', category: 'Notes', rating: 2, tags: ['book'] },
			body: 'Archived draft note.',
		},
	];

	it('evaluates nested and/or/not filter trees and view-specific filters', () => {
		const baseYaml = `
filters:
  and:
    - file.inFolder("Library")
    - file.ext == "md"
views:
  - type: cards
    name: Top Rated
    filters:
      and:
        - rating >= 5
        - not:
            - status == "Archived"
  - type: cards
    name: Active or Books
    filters:
      or:
        - status == "Active"
        - file.hasTag("book")
    limit: 1
`;
		const parsed = parseBaseYaml(baseYaml);
		expect(parsed.views.map((v) => v.name)).toEqual(['Top Rated', 'Active or Books']);

		const topRated = filterNotesByBase(sampleNotes, parsed, 'Top Rated');
		expect(topRated.map((n) => n.basename)).toEqual(['Dune']);

		const activeOrBooks = filterNotesByBase(sampleNotes, parsed, 'Active or Books');
		expect(activeOrBooks.length).toBe(1);
		expect(activeOrBooks[0]?.basename).toBe('Dune');
	});

	it('evaluates 2-space nested not: blocks with multiple exclusions (neither condition matches)', () => {
		const baseYaml = `
filters:
  and:
    - file.inFolder("Library")
    - not:
      - status == "Archived"
      - status == "Active"
`;
		const parsed = parseBaseYaml(baseYaml);
		const matched = filterNotesByBase(sampleNotes, parsed);
		expect(matched.map((n) => n.basename)).toEqual(['Dune']);
	});

	it('supports contains, isEmpty, and leading negation expressions', () => {
		expect(
			evaluateBaseFilter({ kind: 'expr', expr: 'category.contains("Sci")' }, sampleNotes[0]!),
		).toBe(true);
		expect(
			evaluateBaseFilter({ kind: 'expr', expr: '!status.isEmpty()' }, sampleNotes[0]!),
		).toBe(true);
		expect(
			evaluateBaseFilter({ kind: 'expr', expr: 'file.name.contains("Sour")' }, sampleNotes[1]!),
		).toBe(true);
	});
});

describe('property pills, color rules, filtering, and sorting', () => {
	it('parses and matches Pro pill color rules for key=value and #tag', () => {
		const rules = parsePillRules(
			'status=Done -> green\nstatus=Active -> blue\n#priority -> purple\nBlocked -> red\ninvalid line',
		);
		expect(rules.length).toBe(4);
		expect(matchPillColor('status', 'Done', rules)).toBe('green');
		expect(matchPillColor('status', 'active', rules)).toBe('blue');
		expect(matchPillColor('tags', '#priority', rules)).toBe('purple');
		expect(matchPillColor('state', 'Blocked', rules)).toBe('red');
		expect(matchPillColor('status', 'Unknown', rules)).toBe('default');
	});

	it('caps pills at maxPills (up to 3) and applies color rules only when enabled', () => {
		const fm = { status: 'Done', category: 'Design', rating: 5, author: 'Ada' };
		const rules = parsePillRules('status=Done -> green');
		const freePills = extractPropertyPills(fm, ['status', 'category', 'rating', 'author'], 3, rules, false);
		expect(freePills.length).toBe(3);
		expect(freePills[0]?.color).toBe('default');

		const proPills = extractPropertyPills(fm, ['status', 'category', 'rating'], 3, rules, true);
		expect(proPills[0]?.color).toBe('green');

		// Multi-tag frontmatter and inline body #tags match #priority -> purple
		const tagRules = parsePillRules('#priority -> purple');
		const multiTagPills = extractPropertyPills(
			{ tags: ['book', 'priority'] },
			['tags'],
			3,
			tagRules,
			true,
		);
		expect(multiTagPills[0]?.color).toBe('purple');

		const inlineTagPills = extractPropertyPills({}, ['tags'], 3, tagRules, true, ['#priority']);
		expect(inlineTagPills[0]?.color).toBe('purple');
	});

	it('filters by search term across title, excerpt, tags, and pills and sorts deterministically', () => {
		const notes: GalleryNoteInput[] = [
			{
				path: 'Library/Beta.md',
				basename: 'Beta',
				mtime: 100,
				ctime: 50,
				frontmatter: { status: 'Active', rating: 3 },
				body: 'Contains alpine flowers.',
			},
			{
				path: 'Library/Alpha.md',
				basename: 'Alpha',
				mtime: 300,
				ctime: 20,
				frontmatter: { status: 'Done', rating: 5 },
				body: 'System design tokens.',
			},
		];
		const cards = buildGalleryCards(notes);
		const byTitle = filterAndSortCards(cards, {
			search: '',
			sortField: 'title',
			sortDirection: 'asc',
		});
		expect(byTitle.map((c) => c.title)).toEqual(['Alpha', 'Beta']);

		const byMtimeDesc = filterAndSortCards(cards, {
			search: '',
			sortField: 'mtime',
			sortDirection: 'desc',
		});
		expect(byMtimeDesc.map((c) => c.title)).toEqual(['Alpha', 'Beta']);

		const bySearch = filterAndSortCards(cards, {
			search: 'alpine',
			sortField: 'title',
			sortDirection: 'asc',
		});
		expect(bySearch.map((c) => c.title)).toEqual(['Beta']);
	});
});

describe('atomic YAML cover upsert and Undo', () => {
	it('inserts cover into existing frontmatter preserving CRLF line endings', () => {
		const src = '---\r\ntitle: Book\r\nstatus: Done\r\n---\r\n\r\nBody text.\r\n';
		const res = upsertCoverFrontmatter(src, 'assets/book.png');
		expect(res.changed).toBe(true);
		expect(res.hadCoverKey).toBe(false);
		expect(res.previousCover).toBeNull();
		expect(res.content).toBe(
			'---\r\ntitle: Book\r\nstatus: Done\r\ncover: assets/book.png\r\n---\r\n\r\nBody text.\r\n',
		);

		// Undo removes the inserted key cleanly while keeping CRLF
		const undone = upsertCoverFrontmatter(res.content, null);
		expect(undone.changed).toBe(true);
		expect(undone.content).toBe(src);
	});

	it('updates existing cover in-place, quotes special YAML characters, and supports Undo', () => {
		const src = '---\ntitle: Note\ncover: old/img.png\n---\nBody\n';
		const res = upsertCoverFrontmatter(src, 'assets/my: cover #1.png');
		expect(res.changed).toBe(true);
		expect(res.hadCoverKey).toBe(true);
		expect(res.previousCover).toBe('old/img.png');
		expect(res.content).toBe('---\ntitle: Note\ncover: "assets/my: cover #1.png"\n---\nBody\n');

		const restored = upsertCoverFrontmatter(res.content, res.previousCover);
		expect(restored.content).toBe(src);
	});

	it('honors image, banner, and custom coverKeys when updating or removing cover frontmatter', () => {
		const bannerDoc = '---\ntitle: Hero\nbanner: old/banner.png\n---\nBody\n';
		const removed = upsertCoverFrontmatter(bannerDoc, null, ['cover', 'image', 'banner']);
		expect(removed.changed).toBe(true);
		expect(removed.previousCover).toBe('old/banner.png');
		expect(removed.content).toBe('---\ntitle: Hero\n---\nBody\n');

		const customDoc = '---\ntitle: Card\n---\nBody\n';
		const inserted = upsertCoverFrontmatter(customDoc, 'thumbs/a.webp', ['thumbnail', 'image']);
		expect(inserted.changed).toBe(true);
		expect(inserted.content).toBe('---\ntitle: Card\nthumbnail: thumbs/a.webp\n---\nBody\n');
	});

	it('prepends frontmatter when note has none', () => {
		const src = '# Plain Note\n\nNo frontmatter yet.\n';
		const res = upsertCoverFrontmatter(src, 'covers/plain.webp');
		expect(res.changed).toBe(true);
		expect(res.content).toBe('---\ncover: covers/plain.webp\n---\n# Plain Note\n\nNo frontmatter yet.\n');
	});
});

describe('standalone offline HTML gallery export', () => {
	it('escapes HTML entities and blocks unsafe URLs', () => {
		expect(escapeHtml(`<script>alert("x&'y")</script>`)).toBe(
			'&lt;script&gt;alert(&quot;x&amp;&#39;y&quot;)&lt;/script&gt;',
		);

		const cards = buildGalleryCards([
			{
				path: 'Notes/<Unsafe>.md',
				basename: '<Unsafe>',
				mtime: 1,
				ctime: 1,
				frontmatter: {
					title: '<b>Title & "Quotes"</b>',
					status: 'Done',
					cover: 'assets/ok.png',
				},
				body: 'Excerpt with <img src=x onerror=alert(1)> safe text.',
			},
		], { vaultImagePaths: ['assets/ok.png'] });

		const html = renderOfflineHtmlGallery(cards, {
			title: 'My <Gallery> & "Cards"',
			layout: 'masonry',
			aspectRatio: '4:3',
			density: 'compact',
			generatedAt: '2026-11-27',
			coverSrcMap: { 'assets/ok.png': 'javascript:alert(1)' },
		});

		expect(html).toContain('<title>My &lt;Gallery&gt; &amp; &quot;Cards&quot;</title>');
		expect(html).toContain('&lt;b&gt;Title &amp; &quot;Quotes&quot;&lt;/b&gt;');
		expect(html).not.toContain('javascript:alert(1)');
		expect(html).not.toContain('onerror=alert(1)');
		expect(html).toContain('bcg-export-masonry');

		const embedded = renderOfflineHtmlGallery(cards, {
			title: 'Embedded',
			layout: 'grid',
			aspectRatio: '16:9',
			density: 'comfortable',
			generatedAt: '2026-11-27',
			coverSrcMap: { 'assets/ok.png': 'data:image/png;base64,iVBORw0KGgo=' },
		});
		expect(embedded).toContain('src="data:image/png;base64,iVBORw0KGgo="');
	});
});
