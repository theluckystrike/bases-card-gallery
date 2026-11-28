// Interactive What Pro adds demos on in-memory sample notes. Never reads or modifies vault files.
import type { App } from 'obsidian';
import type { SponsorsManager } from './license/index';
import {
	demoText,
	showWhatProAdds,
	type WhatProDemoFeature,
	type WhatProModal,
} from './license/github-obsidian';
import {
	buildGalleryCards,
	parsePillRules,
	renderOfflineHtmlGallery,
	upsertCoverFrontmatter,
	type GalleryLayout,
	type GalleryNoteInput,
} from './gallery-core';
import { PRO_FEATURES } from './pro-features';
import { PRO_UI, SPONSORS } from './pro';

const SAMPLE_NOTES: readonly GalleryNoteInput[] = [
	{
		path: 'Library/Design Systems.md',
		basename: 'Design Systems',
		mtime: 1730000000000,
		ctime: 1729000000000,
		frontmatter: {
			title: 'Design Systems Handbook',
			status: 'Done',
			category: 'Design',
			rating: 5,
			cover: 'assets/design-systems.png',
		},
		body: 'A practical guide to component tokens, spacing scales, and visual hierarchy.',
	},
	{
		path: 'Library/Field Botany.md',
		basename: 'Field Botany',
		mtime: 1730100000000,
		ctime: 1729100000000,
		frontmatter: {
			title: 'Field Botany Atlas',
			status: 'Active',
			category: 'Science',
			rating: 4,
			cover: 'assets/botany.jpg',
		},
		body: 'Illustrated alpine species notes with seasonal bloom logs.',
	},
	{
		path: 'Library/Sourdough Notes.md',
		basename: 'Sourdough Notes',
		mtime: 1730200000000,
		ctime: 1729200000000,
		frontmatter: {
			title: 'Sourdough Hydration Log',
			status: 'Review',
			category: 'Cooking',
			rating: 5,
			cover: 'assets/bread.webp',
		},
		body: '78% hydration country loaf timings and fermentation temperatures.',
	},
];

const SAMPLE_IMAGES = ['assets/design-systems.png', 'assets/botany.jpg', 'assets/bread.webp'];

function layoutDemo(el: HTMLElement): void {
	let layout: GalleryLayout = 'masonry';
	const controls = el.createDiv({ cls: 'bcg-demo-controls' });
	const out = demoText(el, 'Layout preview:', '');

	const render = (): void => {
		const cards = buildGalleryCards(SAMPLE_NOTES, { vaultImagePaths: SAMPLE_IMAGES });
		const summary =
			layout === 'masonry'
				? 'Masonry: natural-height multi-column flow with variable excerpts.'
				: 'Cover-Wall: compact visual cover tiles with title and pill overlays.';
		out.setText(
			`${summary}\nCards: ${cards.map((c) => `${c.title} [${c.coverPath ?? 'placeholder'}]`).join(' | ')}`,
		);
	};

	const btnMasonry = controls.createEl('button', { type: 'button', text: 'Masonry' });
	btnMasonry.addEventListener('click', () => {
		layout = 'masonry';
		render();
	});

	const btnWall = controls.createEl('button', { type: 'button', text: 'Cover-wall' });
	btnWall.addEventListener('click', () => {
		layout = 'cover-wall';
		render();
	});

	render();
}

function setCoverDemo(el: HTMLElement): void {
	const initial = '---\ntitle: Field Botany Atlas\nstatus: Active\n---\n\nAlpine species notes.\n';
	let doc = initial;
	const controls = el.createDiv({ cls: 'bcg-demo-controls' });
	const out = demoText(el, 'Atomic YAML cover upsert (in-memory):', '');

	const render = (): void => {
		out.setText(doc);
	};

	const btnApply = controls.createEl('button', { type: 'button', text: 'Set cover' });
	btnApply.addEventListener('click', () => {
		doc = upsertCoverFrontmatter(doc, 'assets/botany-cover.png').content;
		render();
	});

	const btnUndo = controls.createEl('button', { type: 'button', text: 'Undo' });
	btnUndo.addEventListener('click', () => {
		doc = upsertCoverFrontmatter(doc, null).content;
		render();
	});

	render();
}

function pillRulesDemo(el: HTMLElement): void {
	const rulesText = 'status=Done -> green\nstatus=Active -> blue\nstatus=Review -> amber';
	const rules = parsePillRules(rulesText);
	const cards = buildGalleryCards(SAMPLE_NOTES, {
		vaultImagePaths: SAMPLE_IMAGES,
		pillRules: rules,
		enablePillColors: true,
	});
	const out = demoText(el, 'Color-coded pill matches:', '');
	const lines = cards.map(
		(c) => `${c.title}: ${c.pills.map((p) => `${p.label} [${p.color}]`).join(', ')}`,
	);
	out.setText(lines.join('\n'));
}

function htmlExportDemo(el: HTMLElement): void {
	const rules = parsePillRules('status=Done -> green\nstatus=Active -> blue\nstatus=Review -> amber');
	const cards = buildGalleryCards(SAMPLE_NOTES, {
		vaultImagePaths: SAMPLE_IMAGES,
		pillRules: rules,
		enablePillColors: true,
	});
	const html = renderOfflineHtmlGallery(cards, {
		title: 'Library Gallery',
		layout: 'masonry',
		aspectRatio: '4:3',
		density: 'comfortable',
		generatedAt: '2026-11-27',
	});
	const out = demoText(el, 'Standalone offline HTML export snippet:', '');
	out.setText(`${html.slice(0, 420)}\n... (${html.length} bytes self-contained HTML5)`);
}

const DEMOS: Record<string, (el: HTMLElement) => void> = {
	'masonry-cover-wall': layoutDemo,
	'set-cover-modal': setCoverDemo,
	'pill-color-rules': pillRulesDemo,
	'offline-html-export': htmlExportDemo,
};

export function whatProFeatures(): WhatProDemoFeature[] {
	return PRO_FEATURES.map((f) => ({
		...f,
		demo:
			DEMOS[f.id] ??
			((el: HTMLElement) => {
				el.createEl('p', { text: f.line });
			}),
	}));
}

export function openWhatPro(
	app: App,
	pro: SponsorsManager | null,
	pluginId: string,
	pluginName: string,
): WhatProModal {
	return showWhatProAdds(
		app,
		pro,
		{ pluginId, pluginName, features: whatProFeatures(), priceText: PRO_UI.priceText },
		SPONSORS,
	);
}
