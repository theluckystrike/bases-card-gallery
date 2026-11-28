// Feature catalog for the What Pro adds modal.
import type { WhatProFeature } from './license/github-obsidian';

export const PRO_FEATURES: readonly WhatProFeature[] = [
	{
		id: 'masonry-cover-wall',
		line: 'Switch between Masonry and Compact Cover-Wall layouts with custom aspect-ratio and column-density controls.',
		gate: { file: 'src/gallery-view.ts', text: 'proNotice(LAYOUT_PRO_LEAD)' },
	},
	{
		id: 'set-cover-modal',
		line: 'Pick a local vault image in one click to write YAML cover frontmatter atomically with Undo.',
		gate: { file: 'src/main.ts', text: 'proNotice(SET_COVER_PRO_LEAD)' },
	},
	{
		id: 'pill-color-rules',
		line: 'Highlight status values and tags with theme-aware color-coded property pill rules.',
		gate: { file: 'src/settings.ts', text: 'proNotice(PILL_RULES_PRO_LEAD)' },
	},
	{
		id: 'offline-html-export',
		line: 'Export any filtered card gallery as a standalone offline HTML file in your vault.',
		gate: { file: 'src/main.ts', text: 'proNotice(HTML_EXPORT_PRO_LEAD)' },
	},
];
