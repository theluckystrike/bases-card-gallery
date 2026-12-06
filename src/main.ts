import { Notice, Plugin, TFile, normalizePath } from 'obsidian';
import type { SponsorsManager } from './license/index';
import { createGitHubSponsors } from './license/github-obsidian';
import { setupHello, type HelloController } from './hello/index';
import whatsNew from './whats-new.json';
import { CoverPickerModal } from './cover-picker-modal';
import {
	normalizeVaultPath,
	renderOfflineHtmlGallery,
	upsertCoverFrontmatter,
	type AspectRatio,
	type ColumnDensity,
	type GalleryCard,
	type GalleryLayout,
} from './gallery-core';
import {
	BasesCardGalleryView,
	VIEW_TYPE_BASES_CARD_GALLERY,
	type GalleryViewState,
} from './gallery-view';
import {
	HTML_EXPORT_PRO_LEAD,
	PLUGIN_ID,
	SET_COVER_PRO_LEAD,
	SPONSORS,
	UPGRADE_COMMAND_ID,
	UPGRADE_COMMAND_NAME,
	bindPro,
	bindWhatPro,
	isPro,
	onProChange,
	openUpgradePage,
	proLabel,
	proNotice,
	resetPro,
} from './pro';
import {
	BasesCardGallerySettingTab,
	DEFAULT_SETTINGS,
	normalizeSettings,
	parseCsvKeys,
	type BasesCardGallerySettings,
} from './settings';
import { openWhatPro } from './what-pro';

interface CoverUndoEntry {
	path: string;
	previousCover: string | null;
	hadCoverKey: boolean;
	coverKeys: string[];
}

export default class BasesCardGalleryPlugin extends Plugin {
	settings: BasesCardGallerySettings = { ...DEFAULT_SETTINGS };
	pro: SponsorsManager | null = null;
	hello: HelloController | null = null;
	private unbindProChange: (() => void) | null = null;
	private lastCoverUndo: CoverUndoEntry | null = null;

	async onload(): Promise<void> {
		this.hello = setupHello(this, whatsNew);

		const raw = (await this.loadData()) as unknown;
		this.settings = normalizeSettings(raw);

		this.pro = createGitHubSponsors(this.app, this.manifest.id, SPONSORS, this);
		this.pro.init();
		bindPro(this.pro);
		bindWhatPro(() => this.openWhatPro());
		this.unbindProChange = onProChange(() => this.refreshViews());

		this.registerView(
			VIEW_TYPE_BASES_CARD_GALLERY,
			(leaf) => new BasesCardGalleryView(leaf, this),
		);

		this.addRibbonIcon('layout-grid', 'Open Bases card gallery', () => {
			void this.openGalleryView();
		});

		this.addCommand({
			id: 'open-gallery',
			name: 'Open card gallery',
			callback: () => {
				void this.openGalleryView();
			},
		});

		this.addCommand({
			id: 'set-cover-image',
			name: proLabel('Set cover image for active note'),
			checkCallback: (checking) => {
				const active = this.app.workspace.getActiveFile();
				if (!active || active.extension !== 'md') return false;
				if (!checking) {
					this.openCoverPickerForFile(active);
				}
				return true;
			},
		});

		this.addCommand({
			id: 'undo-cover-change',
			name: proLabel('Undo last cover image change'),
			callback: () => {
				void this.undoLastCoverChange();
			},
		});

		this.addCommand({
			id: 'export-html-gallery',
			name: proLabel('Export current gallery as offline HTML'),
			callback: () => {
				if (!isPro()) {
					proNotice(HTML_EXPORT_PRO_LEAD);
					return;
				}
				const view = this.getFirstGalleryView();
				if (!view) {
					new Notice('Open Bases Card Gallery first to export the current gallery.');
					return;
				}
				const cards = view.getLastRenderedCards();
				const st = view.getCurrentState();
				void this.exportHtmlGallery(
					cards,
					formatExportTitle(st.source, st.baseViewName),
					st.layout,
					st.aspectRatio,
					st.density,
				);
			},
		});

		this.addCommand({
			id: 'what-pro-adds',
			name: 'What Pro adds',
			callback: () => {
				this.openWhatPro();
			},
		});

		this.addCommand({
			id: UPGRADE_COMMAND_ID,
			name: UPGRADE_COMMAND_NAME,
			callback: () => {
				openUpgradePage('command');
			},
		});

		this.addSettingTab(new BasesCardGallerySettingTab(this.app, this));

		this.registerEvent(
			this.app.metadataCache.on('changed', () => {
				this.refreshViews();
			}),
		);
		this.registerEvent(
			this.app.vault.on('create', () => {
				this.refreshViews();
			}),
		);
		this.registerEvent(
			this.app.vault.on('delete', () => {
				this.refreshViews();
			}),
		);
		this.registerEvent(
			this.app.vault.on('modify', (file) => {
				if (file instanceof TFile && file.extension.toLowerCase() === 'base') {
					this.refreshViews();
				}
			}),
		);
		this.registerEvent(
			this.app.vault.on('rename', () => {
				this.refreshViews();
			}),
		);

		this.app.workspace.onLayoutReady(() => {
			void this.pro?.refresh();
		});
	}

	onunload(): void {
		this.unbindProChange?.();
		this.unbindProChange = null;
		this.lastCoverUndo = null;
		this.pro = null;
		this.hello = null;
		resetPro();
	}

	async saveSettings(): Promise<void> {
		const existing = (await this.loadData()) as Record<string, unknown> | null;
		const merged = existing && typeof existing === 'object' ? { ...existing, ...this.settings } : { ...this.settings };
		await this.saveData(merged);
	}

	openWhatPro(): void {
		openWhatPro(this.app, this.pro, this.manifest.id || PLUGIN_ID, this.manifest.name);
	}

	getFirstGalleryView(): BasesCardGalleryView | null {
		const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_BASES_CARD_GALLERY);
		const first = leaves[0];
		if (first?.view instanceof BasesCardGalleryView) return first.view;
		return null;
	}

	async openGalleryView(options?: Partial<GalleryViewState>): Promise<BasesCardGalleryView> {
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_BASES_CARD_GALLERY);
		const leaf = existing[0] ?? this.app.workspace.getLeaf('tab');
		await leaf.setViewState({ type: VIEW_TYPE_BASES_CARD_GALLERY, active: true });
		void this.app.workspace.revealLeaf(leaf);
		const view = leaf.view as BasesCardGalleryView;
		if (options) {
			await view.setViewOptions(options);
		}
		return view;
	}

	refreshViews(settingsPatch?: Partial<GalleryViewState>): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_BASES_CARD_GALLERY)) {
			if (leaf.view instanceof BasesCardGalleryView) {
				if (settingsPatch) {
					leaf.view.applySettingsUpdate(settingsPatch);
				} else {
					leaf.view.scheduleRefresh(true);
				}
			}
		}
	}

	openCoverPickerForFile(file: TFile): void {
		if (!isPro()) {
			proNotice(SET_COVER_PRO_LEAD);
			return;
		}
		new CoverPickerModal(this.app, file, async (imagePath) => {
			await this.setCoverForFile(file, imagePath);
		}).open();
	}

	async setCoverForFile(file: TFile, imagePath: string | null): Promise<boolean> {
		if (!isPro()) {
			proNotice(SET_COVER_PRO_LEAD);
			return false;
		}
		const coverKeys = parseCsvKeys(this.settings.coverKeys, ['cover', 'image', 'banner']);
		let undoRecord: CoverUndoEntry | null = null;
		let changed = false;

		try {
			await this.app.vault.process(file, (data) => {
				const res = upsertCoverFrontmatter(data, imagePath, coverKeys);
				changed = res.changed;
				if (res.changed) {
					undoRecord = {
						path: file.path,
						previousCover: res.previousCover,
						hadCoverKey: res.hadCoverKey,
						coverKeys,
					};
				}
				return res.content;
			});
		} catch (err) {
			new Notice(
				`Could not update cover image: ${err instanceof Error ? err.message : String(err)}`,
			);
			return false;
		}

		if (changed && undoRecord) {
			this.lastCoverUndo = undoRecord;
			if (this.settings.showConfirmationNotices) {
				const msg = imagePath
					? `Set cover for ${file.basename} to ${imagePath}.`
					: `Removed cover for ${file.basename}.`;
				new Notice(msg);
			}
			this.refreshViews();
		}
		return changed;
	}

	async undoLastCoverChange(): Promise<boolean> {
		if (!isPro()) {
			proNotice(SET_COVER_PRO_LEAD);
			return false;
		}
		if (!this.lastCoverUndo) {
			new Notice('No recent cover image change to undo.');
			return false;
		}
		const entry = this.lastCoverUndo;
		const abstract = this.app.vault.getAbstractFileByPath(entry.path);
		if (!(abstract instanceof TFile)) {
			this.lastCoverUndo = null;
			new Notice('Original note is no longer available.');
			return false;
		}

		const restoreValue = entry.hadCoverKey ? entry.previousCover : null;
		try {
			await this.app.vault.process(abstract, (data) => {
				return upsertCoverFrontmatter(data, restoreValue, entry.coverKeys).content;
			});
		} catch (err) {
			new Notice(
				`Could not restore previous cover: ${err instanceof Error ? err.message : String(err)}`,
			);
			return false;
		}

		this.lastCoverUndo = null;
		if (this.settings.showConfirmationNotices) {
			new Notice(`Restored previous cover for ${abstract.basename}.`);
		}
		this.refreshViews();
		return true;
	}

	async exportHtmlGallery(
		cards: readonly GalleryCard[],
		title: string,
		layout: GalleryLayout,
		aspectRatio: AspectRatio,
		density: ColumnDensity,
	): Promise<string | null> {
		if (!isPro()) {
			proNotice(HTML_EXPORT_PRO_LEAD);
			return null;
		}
		if (cards.length === 0) {
			new Notice('No cards to export in the current gallery view.');
			return null;
		}

		const folder = normalizeVaultPath(this.settings.exportFolder || 'Gallery-Exports');
		if (folder) {
			const existingFolder = this.app.vault.getAbstractFileByPath(folder);
			if (!existingFolder) {
				try {
					await this.app.vault.createFolder(folder);
				} catch {
					// Folder may already exist due to a concurrent export or case-insensitive FS
				}
			}
		}

		const coverSrcMap: Record<string, string> = {};
		const uniqueCovers = new Set<string>();
		for (const card of cards) {
			if (card.coverPath) uniqueCovers.add(card.coverPath);
		}
		for (const coverPath of uniqueCovers) {
			const imgFile = this.app.vault.getAbstractFileByPath(coverPath);
			if (imgFile instanceof TFile) {
				try {
					const buf = await this.app.vault.readBinary(imgFile);
					const mime = imageMimeForExtension(imgFile.extension);
					if (mime) {
						coverSrcMap[coverPath] = `data:${mime};base64,${arrayBufferToBase64(buf)}`;
					}
				} catch {
					// Skip unreadable cover file cleanly
				}
			}
		}

		const slug =
			title
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-+|-+$/g, '')
				.slice(0, 48) || 'gallery';
		const stamp = new Date().toISOString().slice(0, 10);
		let targetPath = normalizePath(folder ? `${folder}/${slug}-${stamp}.html` : `${slug}-${stamp}.html`);
		let counter = 1;
		while (this.app.vault.getAbstractFileByPath(targetPath)) {
			targetPath = normalizePath(
				folder ? `${folder}/${slug}-${stamp}-${counter}.html` : `${slug}-${stamp}-${counter}.html`,
			);
			counter++;
		}

		const html = renderOfflineHtmlGallery(cards, {
			title,
			layout,
			aspectRatio,
			density,
			generatedAt: stamp,
			coverSrcMap,
		});

		try {
			await this.app.vault.create(targetPath, html);
		} catch (err) {
			new Notice(
				`Could not export HTML gallery: ${err instanceof Error ? err.message : String(err)}`,
			);
			return null;
		}
		if (this.settings.showConfirmationNotices) {
			new Notice(`Exported offline HTML gallery to ${targetPath}.`);
		}
		return targetPath;
	}
}

export function formatExportTitle(source: string, baseViewName = ''): string {
	if (!source || source === 'vault') return 'Vault Gallery';
	if (source.startsWith('base:')) {
		const rawPath = source.slice('base:'.length);
		const fileName = rawPath.split('/').pop() ?? rawPath;
		const baseTitle = fileName.replace(/\.base$/i, '') || 'Base Gallery';
		return baseViewName ? `${baseTitle} - ${baseViewName}` : baseTitle;
	}
	if (source.startsWith('folder:')) {
		const folder = source.slice('folder:'.length);
		return folder || 'Folder Gallery';
	}
	return source;
}

function imageMimeForExtension(ext: string): string | null {
	switch (ext.toLowerCase()) {
		case 'png':
			return 'image/png';
		case 'jpg':
		case 'jpeg':
			return 'image/jpeg';
		case 'webp':
			return 'image/webp';
		case 'gif':
			return 'image/gif';
		case 'svg':
			return 'image/svg+xml';
		case 'avif':
			return 'image/avif';
		case 'bmp':
			return 'image/bmp';
		default:
			return null;
	}
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer);
	const chunks: string[] = [];
	const step = 0x8000;
	for (let i = 0; i < bytes.length; i += step) {
		chunks.push(String.fromCharCode(...bytes.subarray(i, i + step)));
	}
	return btoa(chunks.join(''));
}

export const NOTEMODS_TIER2_META = { cutoff: '2026-12-04T00:00:00Z', oneTimeTier: 690565, monthlyTier: 690564, oneTimeUsd: 29, monthlyUsd: 9 };
