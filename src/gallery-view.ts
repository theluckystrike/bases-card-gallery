import { ItemView, TFile, type WorkspaceLeaf } from 'obsidian';
import {
	buildGalleryCards,
	filterAndSortCards,
	filterNotesByBase,
	IMAGE_EXTENSIONS,
	normalizeAspectRatio,
	normalizeDensity,
	normalizeLayout,
	normalizeSortDirection,
	normalizeSortField,
	normalizeVaultPath,
	parseBaseYaml,
	parsePillRules,
	type AspectRatio,
	type BaseViewDef,
	type ColumnDensity,
	type GalleryCard,
	type GalleryLayout,
	type GalleryNoteInput,
	type SortDirection,
	type SortField,
} from './gallery-core';
import {
	ASPECT_DENSITY_PRO_LEAD,
	LAYOUT_PRO_LEAD,
	isPro,
	proGoUrl,
	proLabel,
	proNotice,
} from './pro';
import { parseCsvKeys } from './settings';
import type BasesCardGalleryPlugin from './main';

export const VIEW_TYPE_BASES_CARD_GALLERY = 'bases-card-gallery-view';

export interface GalleryViewState {
	/** "vault", "base:<path>", or "folder:<path>" */
	source: string;
	baseViewName: string;
	search: string;
	sortField: SortField;
	sortProperty: string;
	sortDirection: SortDirection;
	layout: GalleryLayout;
	aspectRatio: AspectRatio;
	density: ColumnDensity;
}

const DENSITY_MIN_WIDTH: Record<ColumnDensity, number> = {
	compact: 185,
	comfortable: 240,
	spacious: 310,
};

export class BasesCardGalleryView extends ItemView {
	private state: GalleryViewState;
	private baseViews: BaseViewDef[] = [];
	private cachedSourceCards: GalleryCard[] = [];
	private cacheDirty = true;
	private lastRenderedCards: GalleryCard[] = [];

	private toolbarEl: HTMLElement | null = null;
	private statusEl: HTMLElement | null = null;
	private gridEl: HTMLElement | null = null;

	// Mounted toolbar controls (never destroyed during search typing so focus stays intact)
	private sourceSelect: HTMLSelectElement | null = null;
	private baseViewSelect: HTMLSelectElement | null = null;
	private searchInput: HTMLInputElement | null = null;
	private sortSelect: HTMLSelectElement | null = null;
	private dirBtn: HTMLButtonElement | null = null;
	private layoutButtons = new Map<GalleryLayout, HTMLButtonElement>();
	private ratioSelect: HTMLSelectElement | null = null;
	private densitySelect: HTMLSelectElement | null = null;
	private exportBtn: HTMLButtonElement | null = null;
	private proCtaLink: HTMLAnchorElement | null = null;

	private resizeObserver: ResizeObserver | null = null;
	private lastMasonryCols = 0;
	private refreshTimer: number | null = null;
	private renderSeq = 0;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: BasesCardGalleryPlugin,
	) {
		super(leaf);
		const s = this.plugin.settings;
		this.state = {
			source: s.defaultFolder ? `folder:${s.defaultFolder}` : 'vault',
			baseViewName: '',
			search: '',
			sortField: s.defaultSortField,
			sortProperty: '',
			sortDirection: s.defaultSortDirection,
			layout: isPro() ? s.defaultLayout : 'grid',
			aspectRatio: isPro() ? s.aspectRatio : '16:9',
			density: isPro() ? s.columnDensity : 'comfortable',
		};
	}

	getViewType(): string {
		return VIEW_TYPE_BASES_CARD_GALLERY;
	}

	getDisplayText(): string {
		return 'Bases card gallery';
	}

	getIcon(): string {
		return 'layout-grid';
	}

	async setViewOptions(partial: Partial<GalleryViewState>): Promise<void> {
		const proActive = isPro();
		let sourceChanged = false;
		if (partial.source !== undefined && partial.source !== this.state.source) {
			this.state.source = partial.source;
			sourceChanged = true;
		}
		if (partial.baseViewName !== undefined && partial.baseViewName !== this.state.baseViewName) {
			this.state.baseViewName = partial.baseViewName;
			sourceChanged = true;
		}
		if (partial.search !== undefined) this.state.search = partial.search;
		if (partial.sortField !== undefined) {
			this.state.sortField = normalizeSortField(partial.sortField, this.state.sortField);
		}
		if (partial.sortProperty !== undefined) this.state.sortProperty = partial.sortProperty;
		if (partial.sortDirection !== undefined) {
			this.state.sortDirection = normalizeSortDirection(
				partial.sortDirection,
				this.state.sortDirection,
			);
		}
		if (partial.layout !== undefined) {
			const nextLayout = normalizeLayout(partial.layout, 'grid');
			this.state.layout = proActive || nextLayout === 'grid' ? nextLayout : 'grid';
		}
		if (partial.aspectRatio !== undefined) {
			const nextRatio = normalizeAspectRatio(partial.aspectRatio, '16:9');
			this.state.aspectRatio = proActive ? nextRatio : '16:9';
		}
		if (partial.density !== undefined) {
			const nextDensity = normalizeDensity(partial.density, 'comfortable');
			this.state.density = proActive ? nextDensity : 'comfortable';
		}
		if (sourceChanged) this.cacheDirty = true;
		await this.renderAll(sourceChanged);
	}

	applySettingsUpdate(partial?: Partial<GalleryViewState>): void {
		const s = this.plugin.settings;
		const proActive = isPro();
		if (partial?.layout !== undefined) {
			this.state.layout = proActive ? partial.layout : 'grid';
		} else if (!proActive) {
			this.state.layout = 'grid';
		}
		if (partial?.aspectRatio !== undefined) {
			this.state.aspectRatio = proActive ? partial.aspectRatio : '16:9';
		} else if (!proActive) {
			this.state.aspectRatio = '16:9';
		}
		if (partial?.density !== undefined) {
			this.state.density = proActive ? partial.density : 'comfortable';
		} else if (!proActive) {
			this.state.density = 'comfortable';
		}
		if (partial?.sortField !== undefined) {
			this.state.sortField = partial.sortField;
		}
		if (partial?.source !== undefined) {
			this.state.source = partial.source;
		} else if (s.defaultFolder === '' && this.state.source.startsWith('folder:')) {
			// Leave explicit user folder selections intact unless invalid
		}
		this.cacheDirty = true;
		this.scheduleRefresh(true);
	}

	getLastRenderedCards(): readonly GalleryCard[] {
		return this.lastRenderedCards;
	}

	getCurrentState(): Readonly<GalleryViewState> {
		return { ...this.state };
	}

	async onOpen(): Promise<void> {
		const container = this.contentEl;
		container.empty();
		container.addClass('bcg-view');

		this.toolbarEl = container.createDiv({
			cls: 'bcg-toolbar',
			attr: { role: 'toolbar', 'aria-label': 'Gallery controls' },
		});
		this.statusEl = container.createDiv({
			cls: 'bcg-status-bar',
			attr: { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
		});
		this.gridEl = container.createDiv({
			cls: 'bcg-grid-host',
			attr: { role: 'region', 'aria-label': 'Gallery cards' },
		});

		this.registerDomEvent(container, 'keydown', (evt: KeyboardEvent) => {
			if (evt.key !== '/' || evt.metaKey || evt.ctrlKey || evt.altKey) return;
			const target = evt.target as HTMLElement | null;
			const tag = target?.tagName?.toLowerCase();
			if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
				return;
			}
			if (this.searchInput) {
				evt.preventDefault();
				this.searchInput.focus();
				this.searchInput.select();
			}
		});

		this.mountToolbar();

		if (typeof ResizeObserver !== 'undefined' && this.gridEl) {
			this.resizeObserver = new ResizeObserver(() => {
				if (this.state.layout !== 'masonry' || !this.gridEl) return;
				const cols = this.computeMasonryColumns();
				if (cols !== this.lastMasonryCols) {
					this.renderCards(this.lastRenderedCards);
				}
			});
			this.resizeObserver.observe(this.gridEl);
		}

		this.cacheDirty = true;
		await this.renderAll(true);
	}

	async onClose(): Promise<void> {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
		this.resizeObserver?.disconnect();
		this.resizeObserver = null;
		this.toolbarEl = null;
		this.statusEl = null;
		this.gridEl = null;
		this.sourceSelect = null;
		this.baseViewSelect = null;
		this.searchInput = null;
		this.sortSelect = null;
		this.dirBtn = null;
		this.layoutButtons.clear();
		this.ratioSelect = null;
		this.densitySelect = null;
		this.exportBtn = null;
		this.proCtaLink = null;
		this.cachedSourceCards = [];
		this.lastRenderedCards = [];
		this.baseViews = [];
		this.contentEl.removeClass('bcg-view');
		this.contentEl.empty();
		await Promise.resolve();
	}

	scheduleRefresh(reloadSource = true): void {
		if (reloadSource) this.cacheDirty = true;
		if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			void this.renderAll(this.cacheDirty);
		}, 180);
	}

	async renderAll(reloadSource = false): Promise<void> {
		const seq = ++this.renderSeq;
		const proActive = isPro();
		if (!proActive) {
			this.state.layout = 'grid';
			this.state.aspectRatio = '16:9';
			this.state.density = 'comfortable';
		}

		// Validate source BEFORE loading cards so an invalid defaultFolder falls back cleanly to vault
		const sources = this.collectSources();
		if (!sources.some((s) => s.value === this.state.source)) {
			this.state.source = 'vault';
			this.state.baseViewName = '';
			reloadSource = true;
		}

		if (reloadSource || this.cacheDirty) {
			const loaded = await this.loadSourceCards();
			if (seq !== this.renderSeq) return;
			this.cachedSourceCards = loaded;
			this.cacheDirty = false;
		}

		const cards = filterAndSortCards(this.cachedSourceCards, {
			search: this.state.search,
			sortField: this.state.sortField,
			sortProperty: this.state.sortProperty,
			sortDirection: this.state.sortDirection,
		});

		this.lastRenderedCards = cards;
		this.syncToolbarControls(sources);
		this.renderStatus(cards.length);
		this.renderCards(cards);
	}

	private collectSources(): { value: string; label: string }[] {
		const options: { value: string; label: string }[] = [{ value: 'vault', label: 'Entire vault' }];
		const baseFiles = this.app.vault
			.getFiles()
			.filter((f) => f.extension.toLowerCase() === 'base')
			.sort((a, b) => a.path.localeCompare(b.path));
		for (const bf of baseFiles) {
			options.push({ value: `base:${bf.path}`, label: `Base: ${bf.path}` });
		}

		const folderSet = new Set<string>();
		for (const md of this.app.vault.getMarkdownFiles()) {
			const parts = md.path.split('/');
			parts.pop();
			let acc = '';
			for (const part of parts) {
				acc = acc ? `${acc}/${part}` : part;
				folderSet.add(acc);
			}
		}
		for (const folder of [...folderSet].sort((a, b) => a.localeCompare(b))) {
			options.push({ value: `folder:${folder}`, label: `Folder: ${folder}` });
		}
		return options;
	}

	private async loadSourceCards(): Promise<GalleryCard[]> {
		const mdFiles = this.app.vault.getMarkdownFiles();
		const vaultImagePaths = this.app.vault
			.getFiles()
			.filter((f) => IMAGE_EXTENSIONS.has(f.extension.toLowerCase()))
			.map((f) => f.path);

		let scopedFiles = mdFiles;
		this.baseViews = [];
		let parsedBase = null;

		if (this.state.source.startsWith('folder:')) {
			const folder = normalizeVaultPath(this.state.source.slice('folder:'.length));
			if (folder) {
				const prefix = `${folder.toLowerCase()}/`;
				scopedFiles = mdFiles.filter((f) => f.path.toLowerCase().startsWith(prefix));
			}
		} else if (this.state.source.startsWith('base:')) {
			const basePath = this.state.source.slice('base:'.length);
			const baseFile = this.app.vault.getAbstractFileByPath(basePath);
			if (baseFile instanceof TFile) {
				try {
					const yaml = await this.app.vault.cachedRead(baseFile);
					parsedBase = parseBaseYaml(yaml);
					this.baseViews = parsedBase.views;
					if (
						this.baseViews.length > 0 &&
						!this.baseViews.some((v) => v.name === this.state.baseViewName)
					) {
						this.state.baseViewName = this.baseViews[0]!.name;
					}
				} catch {
					parsedBase = null;
					this.baseViews = [];
				}
			}
		}

		const noteInputs: GalleryNoteInput[] = (
			await Promise.all(
				scopedFiles.map(async (file): Promise<GalleryNoteInput | null> => {
					try {
						const cache = this.app.metadataCache.getFileCache(file);
						const fm = (cache?.frontmatter ?? {}) as Record<string, unknown>;
						const inlineTags = (cache?.tags ?? []).map((t) => t.tag);
						const body = await this.app.vault.cachedRead(file);
						return {
							path: file.path,
							basename: file.basename,
							mtime: file.stat.mtime,
							ctime: file.stat.ctime,
							frontmatter: fm,
							tags: inlineTags,
							body,
						};
					} catch {
						return null;
					}
				}),
			)
		).filter((n): n is GalleryNoteInput => n !== null);

		const filteredNotes = parsedBase
			? filterNotesByBase(noteInputs, parsedBase, this.state.baseViewName || undefined)
			: noteInputs;

		const settings = this.plugin.settings;
		const proActive = isPro();
		const rules =
			proActive && settings.enablePillColors ? parsePillRules(settings.pillColorRules) : [];

		return buildGalleryCards(filteredNotes, {
			coverKeys: parseCsvKeys(settings.coverKeys, ['cover', 'image', 'banner']),
			pillKeys: parseCsvKeys(settings.pillKeys, ['status', 'category', 'rating']),
			maxPills: settings.maxPills,
			excerptLength: settings.excerptLength,
			vaultImagePaths,
			pillRules: rules,
			enablePillColors: proActive && settings.enablePillColors,
		});
	}

	private mountToolbar(): void {
		if (!this.toolbarEl) return;
		this.toolbarEl.empty();

		const rowPrimary = this.toolbarEl.createDiv({ cls: 'bcg-toolbar-row' });

		this.sourceSelect = rowPrimary.createEl('select', {
			cls: 'bcg-select bcg-source-select',
			attr: { 'aria-label': 'Gallery source' },
		});
		this.sourceSelect.addEventListener('change', () => {
			if (!this.sourceSelect) return;
			this.state.source = this.sourceSelect.value;
			this.state.baseViewName = '';
			this.cacheDirty = true;
			void this.renderAll(true);
		});

		this.baseViewSelect = rowPrimary.createEl('select', {
			cls: 'bcg-select bcg-base-view-select',
			attr: { 'aria-label': 'Base view' },
		});
		this.baseViewSelect.hide();
		this.baseViewSelect.addEventListener('change', () => {
			if (!this.baseViewSelect) return;
			this.state.baseViewName = this.baseViewSelect.value;
			this.cacheDirty = true;
			void this.renderAll(true);
		});

		this.searchInput = rowPrimary.createEl('input', {
			type: 'search',
			cls: 'bcg-search-input',
			placeholder: 'Search titles, excerpts, properties...',
			value: this.state.search,
			attr: { 'aria-label': 'Search cards' },
		});
		this.searchInput.addEventListener('input', () => {
			if (!this.searchInput) return;
			this.state.search = this.searchInput.value;
			void this.renderAll(false);
		});
		this.searchInput.addEventListener('keydown', (evt) => {
			if (evt.key === 'Escape' && this.searchInput && this.searchInput.value) {
				evt.preventDefault();
				evt.stopPropagation();
				this.searchInput.value = '';
				this.state.search = '';
				void this.renderAll(false);
			}
		});

		this.sortSelect = rowPrimary.createEl('select', {
			cls: 'bcg-select bcg-sort-select',
			attr: { 'aria-label': 'Sort cards' },
		});
		const sortOptions: { value: SortField; label: string }[] = [
			{ value: 'title', label: 'Sort: title' },
			{ value: 'mtime', label: 'Sort: modified' },
			{ value: 'ctime', label: 'Sort: created' },
		];
		for (const opt of sortOptions) {
			this.sortSelect.createEl('option', { value: opt.value, text: opt.label });
		}
		this.sortSelect.addEventListener('change', () => {
			if (!this.sortSelect) return;
			this.state.sortField = normalizeSortField(this.sortSelect.value, 'title');
			void this.renderAll(false);
		});

		this.dirBtn = rowPrimary.createEl('button', {
			type: 'button',
			cls: 'bcg-btn bcg-sort-dir-btn',
			text: 'Asc',
			attr: { 'aria-label': 'Toggle sort direction' },
		});
		this.dirBtn.addEventListener('click', () => {
			this.state.sortDirection = this.state.sortDirection === 'asc' ? 'desc' : 'asc';
			void this.renderAll(false);
		});

		const rowSecondary = this.toolbarEl.createDiv({ cls: 'bcg-toolbar-row' });

		const layoutGroup = rowSecondary.createDiv({
			cls: 'bcg-layout-group',
			attr: { role: 'group', 'aria-label': 'Gallery layout' },
		});
		this.layoutButtons.clear();
		const layoutIds: { id: GalleryLayout; pro: boolean }[] = [
			{ id: 'grid', pro: false },
			{ id: 'masonry', pro: true },
			{ id: 'cover-wall', pro: true },
		];
		for (const item of layoutIds) {
			const btn = layoutGroup.createEl('button', {
				type: 'button',
				cls: 'bcg-btn bcg-layout-btn',
				attr: { 'data-layout': item.id },
			});
			btn.addEventListener('click', () => {
				if (item.pro && !isPro()) {
					proNotice(LAYOUT_PRO_LEAD);
					return;
				}
				this.state.layout = item.id;
				void this.renderAll(false);
			});
			this.layoutButtons.set(item.id, btn);
		}

		this.ratioSelect = rowSecondary.createEl('select', {
			cls: 'bcg-select bcg-ratio-select',
			attr: { 'aria-label': 'Cover aspect ratio' },
		});
		this.ratioSelect.addEventListener('change', () => {
			if (!this.ratioSelect) return;
			if (this.ratioSelect.value !== '16:9' && !isPro()) {
				proNotice(ASPECT_DENSITY_PRO_LEAD);
				this.ratioSelect.value = '16:9';
				return;
			}
			this.state.aspectRatio = normalizeAspectRatio(this.ratioSelect.value, '16:9');
			void this.renderAll(false);
		});

		this.densitySelect = rowSecondary.createEl('select', {
			cls: 'bcg-select bcg-density-select',
			attr: { 'aria-label': 'Column density' },
		});
		this.densitySelect.addEventListener('change', () => {
			if (!this.densitySelect) return;
			if (this.densitySelect.value !== 'comfortable' && !isPro()) {
				proNotice(ASPECT_DENSITY_PRO_LEAD);
				this.densitySelect.value = 'comfortable';
				return;
			}
			this.state.density = normalizeDensity(this.densitySelect.value, 'comfortable');
			void this.renderAll(false);
		});

		this.exportBtn = rowSecondary.createEl('button', {
			type: 'button',
			cls: 'bcg-btn bcg-export-btn',
		});
		this.exportBtn.addEventListener('click', () => {
			const rawSource = this.state.source;
			const title =
				rawSource === 'vault'
					? 'Vault Gallery'
					: rawSource.startsWith('base:')
						? (rawSource.slice('base:'.length).split('/').pop() ?? rawSource).replace(/\.base$/i, '') +
							(this.state.baseViewName ? ` - ${this.state.baseViewName}` : '')
						: rawSource.startsWith('folder:')
							? rawSource.slice('folder:'.length)
							: rawSource;
			void this.plugin.exportHtmlGallery(
				this.lastRenderedCards,
				title,
				this.state.layout,
				this.state.aspectRatio,
				this.state.density,
			);
		});

		this.proCtaLink = rowSecondary.createEl('a', {
			text: 'Unlock Pro',
			cls: 'pf-pro-value-card-cta bcg-toolbar-pro-cta',
			href: proGoUrl('view-toolbar'),
			attr: {
				target: '_blank',
				rel: 'noopener noreferrer',
			},
		});
	}

	private syncToolbarControls(sources: readonly { value: string; label: string }[]): void {
		const proActive = isPro();

		if (this.sourceSelect) {
			const currentOpts = Array.from(this.sourceSelect.options, (o) => `${o.value}\0${o.text}`);
			const nextOpts = sources.map((o) => `${o.value}\0${o.label}`);
			if (currentOpts.join('\n') !== nextOpts.join('\n')) {
				this.sourceSelect.empty();
				for (const opt of sources) {
					this.sourceSelect.createEl('option', { value: opt.value, text: opt.label });
				}
			}
			this.sourceSelect.value = this.state.source;
		}

		if (this.baseViewSelect) {
			if (this.baseViews.length > 1) {
				this.baseViewSelect.show();
				const curViews = Array.from(this.baseViewSelect.options, (o) => o.value);
				const nextViews = this.baseViews.map((v) => v.name);
				if (curViews.join('\n') !== nextViews.join('\n')) {
					this.baseViewSelect.empty();
					for (const v of this.baseViews) {
						this.baseViewSelect.createEl('option', { value: v.name, text: v.name });
					}
				}
				this.baseViewSelect.value = this.state.baseViewName;
			} else {
				this.baseViewSelect.hide();
			}
		}

		if (this.searchInput && this.searchInput.value !== this.state.search) {
			this.searchInput.value = this.state.search;
		}

		if (this.sortSelect) {
			this.sortSelect.value = this.state.sortField;
		}

		if (this.dirBtn) {
			const isAsc = this.state.sortDirection === 'asc';
			this.dirBtn.setText(isAsc ? 'Asc' : 'Desc');
			this.dirBtn.setAttribute('aria-pressed', isAsc ? 'false' : 'true');
			this.dirBtn.setAttribute(
				'aria-label',
				isAsc ? 'Sort ascending, activate to reverse' : 'Sort descending, activate to reverse',
			);
		}

		const layoutLabels: Record<GalleryLayout, string> = {
			grid: 'Grid',
			masonry: proActive ? 'Masonry' : proLabel('Masonry'),
			'cover-wall': proActive ? 'Cover-wall' : proLabel('Cover-wall'),
		};
		for (const [id, btn] of this.layoutButtons) {
			const active = this.state.layout === id;
			btn.setText(layoutLabels[id]);
			btn.toggleClass('is-active', active);
			btn.setAttribute('aria-pressed', active ? 'true' : 'false');
		}

		if (this.ratioSelect) {
			const ratios: { value: AspectRatio; label: string }[] = [
				{ value: '16:9', label: '16:9' },
				{ value: '4:3', label: proActive ? '4:3' : proLabel('4:3') },
				{ value: '1:1', label: proActive ? '1:1' : proLabel('1:1') },
				{ value: '3:4', label: proActive ? '3:4' : proLabel('3:4') },
				{ value: 'auto', label: proActive ? 'Auto' : proLabel('Auto') },
			];
			const curR = Array.from(this.ratioSelect.options, (o) => `${o.value}\0${o.text}`);
			const nextR = ratios.map((r) => `${r.value}\0${r.label}`);
			if (curR.join('\n') !== nextR.join('\n')) {
				this.ratioSelect.empty();
				for (const r of ratios) {
					this.ratioSelect.createEl('option', { value: r.value, text: r.label });
				}
			}
			this.ratioSelect.value = this.state.aspectRatio;
		}

		if (this.densitySelect) {
			const densities: { value: ColumnDensity; label: string }[] = [
				{ value: 'comfortable', label: 'Comfortable' },
				{ value: 'compact', label: proActive ? 'Compact' : proLabel('Compact') },
				{ value: 'spacious', label: proActive ? 'Spacious' : proLabel('Spacious') },
			];
			const curD = Array.from(this.densitySelect.options, (o) => `${o.value}\0${o.text}`);
			const nextD = densities.map((d) => `${d.value}\0${d.label}`);
			if (curD.join('\n') !== nextD.join('\n')) {
				this.densitySelect.empty();
				for (const d of densities) {
					this.densitySelect.createEl('option', { value: d.value, text: d.label });
				}
			}
			this.densitySelect.value = this.state.density;
		}

		if (this.exportBtn) {
			this.exportBtn.setText(proActive ? 'Export HTML' : proLabel('Export HTML'));
		}

		if (this.proCtaLink) {
			if (proActive) this.proCtaLink.hide();
			else this.proCtaLink.show();
		}
	}

	private renderStatus(count: number): void {
		if (!this.statusEl) return;
		this.statusEl.empty();
		const label = count === 1 ? '1 card' : `${count} cards`;
		this.statusEl.createSpan({ text: label, cls: 'bcg-status-count' });
		this.statusEl.createSpan({
			text: `Layout: ${this.state.layout} · Ratio: ${this.state.aspectRatio}`,
			cls: 'bcg-status-meta',
		});
	}

	private computeMasonryColumns(): number {
		const width = this.gridEl?.clientWidth || 720;
		const minW = DENSITY_MIN_WIDTH[this.state.density] ?? 240;
		return Math.max(1, Math.min(6, Math.floor((width + 14) / (minW + 14))));
	}

	private renderCards(cards: readonly GalleryCard[]): void {
		if (!this.gridEl) return;
		const prevScrollTop = this.gridEl.scrollTop;
		this.gridEl.empty();

		const ratioAttr = this.state.aspectRatio.replace(':', '-');
		const grid = this.gridEl.createDiv({
			cls: `bcg-grid bcg-layout-${this.state.layout} bcg-density-${this.state.density} bcg-ratio-${ratioAttr}`,
			attr: {
				'data-layout': this.state.layout,
				'data-aspect-ratio': this.state.aspectRatio,
				'data-density': this.state.density,
			},
		});

		if (cards.length === 0) {
			grid.createDiv({
				text: 'No matching notes found for this source and search filter.',
				cls: 'bcg-empty-state',
			});
			return;
		}

		if (this.state.layout === 'masonry') {
			const colCount = this.computeMasonryColumns();
			this.lastMasonryCols = colCount;
			const columns: HTMLElement[] = [];
			for (let c = 0; c < colCount; c++) {
				columns.push(grid.createDiv({ cls: 'bcg-masonry-col' }));
			}
			cards.forEach((card, idx) => {
				const host = columns[idx % colCount]!;
				this.renderCardInto(host, card);
			});
		} else {
			this.lastMasonryCols = 0;
			for (const card of cards) {
				this.renderCardInto(grid, card);
			}
		}

		this.gridEl.scrollTop = prevScrollTop;
	}

	private renderCardInto(parent: HTMLElement, card: GalleryCard): void {
		const article = parent.createEl('article', {
			cls: 'bcg-card',
			attr: {
				'data-path': card.path,
				tabindex: '0',
				role: 'button',
				'aria-label': `Open note ${card.title}`,
			},
		});

		const openNoteInTab = (): void => {
			const abstract = this.app.vault.getAbstractFileByPath(card.path);
			if (abstract instanceof TFile) {
				void this.app.workspace.getLeaf('tab').openFile(abstract);
			}
		};

		article.addEventListener('click', (evt) => {
			if ((evt.target as HTMLElement | null)?.closest('.bcg-set-cover-btn')) return;
			openNoteInTab();
		});
		article.addEventListener('keydown', (evt) => {
			if ((evt.target as HTMLElement | null)?.closest('.bcg-set-cover-btn')) return;
			if (evt.key === 'Enter' || evt.key === ' ') {
				evt.preventDefault();
				openNoteInTab();
				return;
			}
			if (
				this.gridEl &&
				(evt.key === 'ArrowRight' ||
					evt.key === 'ArrowLeft' ||
					evt.key === 'ArrowDown' ||
					evt.key === 'ArrowUp' ||
					evt.key === 'Home' ||
					evt.key === 'End')
			) {
				const allCards = Array.from(this.gridEl.querySelectorAll<HTMLElement>('.bcg-card'));
				const idx = allCards.indexOf(article);
				if (idx < 0 || allCards.length === 0) return;
				let nextIdx = idx;
				if (evt.key === 'ArrowRight' || evt.key === 'ArrowDown') {
					nextIdx = Math.min(allCards.length - 1, idx + 1);
				} else if (evt.key === 'ArrowLeft' || evt.key === 'ArrowUp') {
					nextIdx = Math.max(0, idx - 1);
				} else if (evt.key === 'Home') {
					nextIdx = 0;
				} else if (evt.key === 'End') {
					nextIdx = allCards.length - 1;
				}
				if (nextIdx !== idx) {
					evt.preventDefault();
					allCards[nextIdx]?.focus();
				}
			}
		});

		const coverWrap = article.createDiv({ cls: 'bcg-card-cover' });
		const imgFile = card.coverPath ? this.app.vault.getAbstractFileByPath(card.coverPath) : null;

		if (imgFile instanceof TFile) {
			coverWrap.createEl('img', {
				cls: 'bcg-card-img',
				attr: {
					src: this.app.vault.getResourcePath(imgFile),
					alt: card.title,
					loading: 'lazy',
				},
			});
		} else {
			const placeholder = coverWrap.createDiv({ cls: 'bcg-card-placeholder' });
			placeholder.createSpan({
				text: card.title.slice(0, 2).toUpperCase(),
				cls: 'bcg-card-initials',
			});
		}

		const setCoverBtn = coverWrap.createEl('button', {
			type: 'button',
			cls: 'bcg-set-cover-btn',
			text: isPro() ? 'Set cover' : proLabel('Set cover'),
			attr: { 'aria-label': `Set cover image for ${card.title}` },
		});
		setCoverBtn.addEventListener('click', (evt) => {
			evt.stopPropagation();
			const abstract = this.app.vault.getAbstractFileByPath(card.path);
			if (abstract instanceof TFile) {
				this.plugin.openCoverPickerForFile(abstract);
			}
		});

		const body = article.createDiv({ cls: 'bcg-card-body' });
		body.createEl('h3', { text: card.title, cls: 'bcg-card-title' });

		if (card.excerpt) {
			body.createEl('p', { text: card.excerpt, cls: 'bcg-card-excerpt' });
		}

		if (card.pills.length > 0) {
			const pillsEl = body.createDiv({ cls: 'bcg-card-pills' });
			for (const pill of card.pills) {
				pillsEl.createSpan({
					text: pill.value,
					cls: `bcg-pill bcg-pill-${pill.color}`,
					attr: { title: pill.label, 'data-pill-key': pill.key, 'data-pill-color': pill.color },
				});
			}
		}
	}
}
