import { PluginSettingTab, type App, type Setting, type SettingDefinitionItem } from 'obsidian';
import {
	proNoticeKind,
	redrawKeepFocus,
	renderProValueCard,
	sponsorsSettingItemsWithWhatPro,
} from './license/github-obsidian';
import { helloSettingItems } from './hello/settings';
import {
	DEFAULT_COVER_KEYS,
	DEFAULT_PILL_KEYS,
	normalizeAspectRatio,
	normalizeDensity,
	normalizeLayout,
	normalizeSortDirection,
	normalizeSortField,
	normalizeVaultPath,
	type AspectRatio,
	type ColumnDensity,
	type GalleryLayout,
	type SortDirection,
	type SortField,
} from './gallery-core';
import {
	ASPECT_DENSITY_PRO_LEAD,
	HTML_EXPORT_PRO_LEAD,
	LAYOUT_PRO_LEAD,
	PILL_RULES_PRO_LEAD,
	PLUGIN_ID,
	PRO_LABEL,
	PRO_UI,
	isPro,
	proNotice,
} from './pro';
import type BasesCardGalleryPlugin from './main';

export interface BasesCardGallerySettings {
	defaultFolder: string;
	coverKeys: string;
	pillKeys: string;
	maxPills: number;
	excerptLength: number;
	defaultSortField: SortField;
	defaultSortDirection: SortDirection;
	showConfirmationNotices: boolean;
	/** Pro: preferred gallery layout (grid is Free; masonry and cover-wall are Pro). */
	defaultLayout: GalleryLayout;
	/** Pro: custom cover aspect ratio. */
	aspectRatio: AspectRatio;
	/** Pro: column density. */
	columnDensity: ColumnDensity;
	/** Pro: enable status/tag color-coded pill rules. */
	enablePillColors: boolean;
	/** Pro: newline-separated pill color rules (e.g. "status=Done -> green"). */
	pillColorRules: string;
	/** Pro: destination folder for standalone offline HTML gallery exports. */
	exportFolder: string;
}

export const DEFAULT_PILL_RULES_TEXT = [
	'status=Done -> green',
	'status=Active -> blue',
	'status=Review -> amber',
	'status=Blocked -> red',
	'#priority -> purple',
].join('\n');

export const DEFAULT_SETTINGS: BasesCardGallerySettings = {
	defaultFolder: '',
	coverKeys: DEFAULT_COVER_KEYS.join(', '),
	pillKeys: DEFAULT_PILL_KEYS.join(', '),
	maxPills: 3,
	excerptLength: 140,
	defaultSortField: 'title',
	defaultSortDirection: 'asc',
	showConfirmationNotices: true,
	defaultLayout: 'grid',
	aspectRatio: '16:9',
	columnDensity: 'comfortable',
	enablePillColors: true,
	pillColorRules: DEFAULT_PILL_RULES_TEXT,
	exportFolder: 'Gallery-Exports',
};

export function parseCsvKeys(raw: string, fallback: readonly string[]): string[] {
	const list = raw
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	return list.length > 0 ? list : [...fallback];
}

export function normalizeSettings(raw: unknown): BasesCardGallerySettings {
	const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
	const maxPillsRaw = typeof obj.maxPills === 'number' ? obj.maxPills : Number(obj.maxPills);
	const maxPills = Number.isFinite(maxPillsRaw)
		? Math.max(0, Math.min(3, Math.round(maxPillsRaw)))
		: DEFAULT_SETTINGS.maxPills;
	const excerptRaw =
		typeof obj.excerptLength === 'number' ? obj.excerptLength : Number(obj.excerptLength);
	const excerptLength = Number.isFinite(excerptRaw)
		? Math.max(40, Math.min(320, Math.round(excerptRaw)))
		: DEFAULT_SETTINGS.excerptLength;
	const exportFolderRaw =
		typeof obj.exportFolder === 'string' ? normalizeVaultPath(obj.exportFolder) : '';

	return {
		defaultFolder:
			typeof obj.defaultFolder === 'string' ? normalizeVaultPath(obj.defaultFolder) : '',
		coverKeys:
			typeof obj.coverKeys === 'string' && obj.coverKeys.trim()
				? obj.coverKeys.trim()
				: DEFAULT_SETTINGS.coverKeys,
		pillKeys:
			typeof obj.pillKeys === 'string' && obj.pillKeys.trim()
				? obj.pillKeys.trim()
				: DEFAULT_SETTINGS.pillKeys,
		maxPills,
		excerptLength,
		defaultSortField: normalizeSortField(obj.defaultSortField, DEFAULT_SETTINGS.defaultSortField),
		defaultSortDirection: normalizeSortDirection(
			obj.defaultSortDirection,
			DEFAULT_SETTINGS.defaultSortDirection,
		),
		showConfirmationNotices: obj.showConfirmationNotices !== false,
		defaultLayout: normalizeLayout(obj.defaultLayout, DEFAULT_SETTINGS.defaultLayout),
		aspectRatio: normalizeAspectRatio(obj.aspectRatio, DEFAULT_SETTINGS.aspectRatio),
		columnDensity: normalizeDensity(obj.columnDensity, DEFAULT_SETTINGS.columnDensity),
		enablePillColors: obj.enablePillColors !== false,
		pillColorRules:
			typeof obj.pillColorRules === 'string'
				? obj.pillColorRules
				: DEFAULT_SETTINGS.pillColorRules,
		exportFolder: exportFolderRaw || DEFAULT_SETTINGS.exportFolder,
	};
}

export class BasesCardGallerySettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: BasesCardGalleryPlugin,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const proActive = isPro();
		return [
			...(this.plugin.hello ? helloSettingItems(this.plugin.hello) : []),
			{
				type: 'group',
				heading: 'Gallery display',
				items: [
					{
						name: 'Default folder scope',
						desc: 'Optional vault folder to pre-select when opening the gallery (leave blank for the entire vault).',
						control: {
							type: 'text',
							key: 'defaultFolder',
							placeholder: 'Library',
						},
					},
					{
						name: 'Cover image properties',
						desc: 'Comma-separated YAML frontmatter keys checked in order before falling back to the first local embedded image.',
						control: {
							type: 'text',
							key: 'coverKeys',
							placeholder: 'cover, image, banner',
						},
					},
					{
						name: 'Property badge keys',
						desc: 'Comma-separated YAML frontmatter keys shown as up to 3 badge pills on each card.',
						control: {
							type: 'text',
							key: 'pillKeys',
							placeholder: 'status, category, rating',
						},
					},
					{
						name: 'Default sort field',
						desc: 'Initial sort order for cards in the gallery view.',
						control: {
							type: 'dropdown',
							key: 'defaultSortField',
							defaultValue: DEFAULT_SETTINGS.defaultSortField,
							options: {
								title: 'Title',
								mtime: 'Modified date',
								ctime: 'Created date',
							},
						},
					},
					{
						name: 'Show confirmation notices',
						desc: 'Show brief notices after setting cover images, undoing cover changes, or exporting HTML.',
						control: {
							type: 'toggle',
							key: 'showConfirmationNotices',
							defaultValue: DEFAULT_SETTINGS.showConfirmationNotices,
						},
					},
				],
			},
			{
				type: 'group',
				heading: `${PRO_LABEL} layouts, styling, and export`,
				items: [
					{
						name: 'Default gallery layout',
						desc: `${PRO_LABEL} unlocks Masonry and Cover-wall layouts in addition to Grid.`,
						control: {
							type: 'dropdown',
							key: 'defaultLayout',
							defaultValue: DEFAULT_SETTINGS.defaultLayout,
							options: {
								grid: 'Grid',
								masonry: proActive ? 'Masonry' : 'Masonry (Pro)',
								'cover-wall': proActive ? 'Cover-wall' : 'Cover-wall (Pro)',
							},
						},
					},
					{
						name: 'Cover aspect ratio',
						desc: `${PRO_LABEL}. Custom aspect ratio applied to card covers.`,
						control: {
							type: 'dropdown',
							key: 'aspectRatio',
							defaultValue: DEFAULT_SETTINGS.aspectRatio,
							options: {
								'16:9': '16:9',
								'4:3': proActive ? '4:3' : '4:3 (Pro)',
								'1:1': proActive ? '1:1 square' : '1:1 square (Pro)',
								'3:4': proActive ? '3:4 portrait' : '3:4 portrait (Pro)',
								auto: proActive ? 'Auto (natural)' : 'Auto (Pro)',
							},
						},
					},
					{
						name: 'Column density',
						desc: `${PRO_LABEL}. Adjust card width and spacing density across desktop and mobile.`,
						control: {
							type: 'dropdown',
							key: 'columnDensity',
							defaultValue: DEFAULT_SETTINGS.columnDensity,
							options: {
								comfortable: 'Comfortable',
								compact: proActive ? 'Compact' : 'Compact (Pro)',
								spacious: proActive ? 'Spacious' : 'Spacious (Pro)',
							},
						},
					},
					{
						name: 'Status and tag color-coded pills',
						desc: `${PRO_LABEL}. Color property pills using the rules below (one rule per line: key=value -> color).`,
						control: {
							type: 'toggle',
							key: 'enablePillColors',
							defaultValue: DEFAULT_SETTINGS.enablePillColors,
						},
					},
					{
						name: 'Pill color rules',
						desc: `${PRO_LABEL}. Format: status=Done -> green, #priority -> purple. Colors: green, blue, amber, red, purple, pink, teal, gray.`,
						control: {
							type: 'textarea',
							key: 'pillColorRules',
							placeholder: DEFAULT_PILL_RULES_TEXT,
						},
					},
					{
						name: 'HTML export folder',
						desc: `${PRO_LABEL}. Vault folder where standalone offline HTML gallery files are created.`,
						control: {
							type: 'text',
							key: 'exportFolder',
							placeholder: proActive ? 'Gallery-Exports' : 'Gallery-Exports (Pro)',
						},
					},
				],
			},
			{
				name: 'Pro catalog value',
				visible: () => !this.plugin.pro || proNoticeKind(this.plugin.pro) === 'pitch',
				render: (setting: Setting) => {
					setting.settingEl.empty();
					renderProValueCard(setting.settingEl, {
						pluginId: PLUGIN_ID,
						surface: 'settings',
						detail: PRO_UI.proSummary,
					});
				},
			},
			...(this.plugin.pro
				? sponsorsSettingItemsWithWhatPro(this.plugin.pro, PRO_UI, () => this.plugin.openWhatPro())
				: []),
		];
	}

	getControlValue(key: string): unknown {
		if (key === 'defaultLayout') {
			return isPro() ? this.plugin.settings.defaultLayout : 'grid';
		}
		if (key === 'aspectRatio') {
			return isPro() ? this.plugin.settings.aspectRatio : '16:9';
		}
		if (key === 'columnDensity') {
			return isPro() ? this.plugin.settings.columnDensity : 'comfortable';
		}
		if (key === 'enablePillColors') {
			return isPro() && this.plugin.settings.enablePillColors;
		}
		if (key === 'pillColorRules') {
			return isPro() ? this.plugin.settings.pillColorRules : '';
		}
		if (key === 'exportFolder') {
			return isPro() ? this.plugin.settings.exportFolder : '';
		}
		return (this.plugin.settings as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (
			key === 'defaultFolder' ||
			key === 'coverKeys' ||
			key === 'pillKeys' ||
			key === 'defaultSortField' ||
			key === 'showConfirmationNotices'
		) {
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, [key]: value });
			await this.plugin.saveSettings();
			this.plugin.refreshViews();
			return;
		}

		if (key === 'defaultLayout') {
			if (value !== 'grid' && !isPro()) {
				proNotice(LAYOUT_PRO_LEAD);
				redrawKeepFocus(this);
				return;
			}
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, defaultLayout: value });
			await this.plugin.saveSettings();
			this.plugin.refreshViews({ layout: this.plugin.settings.defaultLayout });
			return;
		}

		if (key === 'aspectRatio' || key === 'columnDensity') {
			const isFreeDefault =
				(key === 'aspectRatio' && value === '16:9') ||
				(key === 'columnDensity' && value === 'comfortable');
			if (!isFreeDefault && !isPro()) {
				proNotice(ASPECT_DENSITY_PRO_LEAD);
				redrawKeepFocus(this);
				return;
			}
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, [key]: value });
			await this.plugin.saveSettings();
			this.plugin.refreshViews(
				key === 'aspectRatio'
					? { aspectRatio: this.plugin.settings.aspectRatio }
					: { density: this.plugin.settings.columnDensity },
			);
			return;
		}

		if (key === 'enablePillColors' || key === 'pillColorRules') {
			if (!isPro()) {
				proNotice(PILL_RULES_PRO_LEAD);
				redrawKeepFocus(this);
				return;
			}
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, [key]: value });
			await this.plugin.saveSettings();
			this.plugin.refreshViews();
			return;
		}

		if (key === 'exportFolder') {
			if (!isPro()) {
				proNotice(HTML_EXPORT_PRO_LEAD);
				redrawKeepFocus(this);
				return;
			}
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, exportFolder: value });
			await this.plugin.saveSettings();
		}
	}
}
