import { browser, expect } from '@wdio/globals';
import { pluginId, reloadPlugin } from './load';
import type BasesCardGalleryPlugin from '../../src/main';

describe(`${pluginId} smoke test`, function () {
	it('is enabled and reloads with no console errors', async function () {
		const state = await reloadPlugin(pluginId);
		expect(state).toEqual({ enabled: true, reloaded: true, errors: [] });
	});

	it('opens the real Settings tab and renders ProValueCard with /pro/go attribution link', async function () {
		const settingsState = await browser.executeObsidian(async ({ app }, id) => {
			const p = (app as unknown as { plugins: { plugins: Record<string, BasesCardGalleryPlugin> } })
				.plugins.plugins[id]!;
			p.pro?.signOut();
			const setting = (
				app as unknown as {
					setting: {
						open(): void;
						openTabById(tabId: string): void;
						close(): void;
					};
				}
			).setting;
			setting.open();
			setting.openTabById(id);
			await new Promise((r) => setTimeout(r, 350));

			const modal = activeDocument.querySelector('.modal.mod-settings');
			const cardHeadline =
				modal?.querySelector('.pf-pro-value-card-headline')?.textContent?.trim() ?? '';
			const cardHref =
				modal?.querySelector<HTMLAnchorElement>('.pf-pro-value-card-cta')?.getAttribute('href') ?? '';
			const text = modal?.textContent ?? '';
			setting.close();
			return {
				cardHeadline,
				cardHref,
				hasCoverSetting: text.includes('Cover image properties'),
				hasWhatProButton: text.includes('What Pro adds'),
			};
		}, pluginId);

		expect(settingsState.hasCoverSetting).toBe(true);
		expect(settingsState.hasWhatProButton).toBe(true);
		expect(settingsState.cardHeadline).toContain('170+ NoteMods plugins');
		expect(settingsState.cardHref).toBe(`https://notemods.com/pro/go?p=${pluginId}&s=settings`);
	});

	it('opens Gallery view on a .base file, resolves YAML & embedded covers, filters, and opens card in separate tab', async function () {
		await browser.executeObsidian(async ({ app }, id) => {
			const p = (app as unknown as { plugins: { plugins: Record<string, BasesCardGalleryPlugin> } })
				.plugins.plugins[id]!;
			p.pro?.signOut();
			await p.openGalleryView({
				source: 'base:Library/Reading List.base',
				search: '',
				sortField: 'title',
				sortDirection: 'asc',
			});
		}, pluginId);

		await browser.waitUntil(
			async () =>
				await browser.execute(
					() => activeDocument.querySelectorAll('.bcg-view .bcg-card').length === 4,
				),
			{ timeout: 8000, timeoutMsg: 'Expected 4 cards from Reading List.base' },
		);

		const gridState = await browser.execute(() => {
			const cards = [...activeDocument.querySelectorAll('.bcg-view .bcg-card')];
			const imgs = activeDocument.querySelectorAll('.bcg-view .bcg-card-img').length;
			const placeholders = activeDocument.querySelectorAll('.bcg-view .bcg-card-placeholder').length;
			const pillCounts = cards.map((c) => c.querySelectorAll('.bcg-pill').length);
			const toolbarHref =
				activeDocument
					.querySelector<HTMLAnchorElement>('.bcg-toolbar a.pf-pro-value-card-cta')
					?.getAttribute('href') ?? '';
			return {
				cardCount: cards.length,
				imgs,
				placeholders,
				maxPills: Math.max(...pillCounts),
				toolbarHref,
			};
		});

		expect(gridState.cardCount).toBe(4);
		expect(gridState.imgs).toBe(3);
		expect(gridState.placeholders).toBe(1);
		expect(gridState.maxPills).toBeLessThanOrEqual(3);
		expect(gridState.toolbarHref).toBe(`https://notemods.com/pro/go?p=${pluginId}&s=view-toolbar`);

		// Live search via real input typing keeps focus on the same input element across keystrokes
		const focusKept = await browser.execute(async () => {
			const input = activeDocument.querySelector<HTMLInputElement>('.bcg-view .bcg-search-input');
			if (!input) return false;
			input.focus();
			input.value = 'alp';
			input.dispatchEvent(new Event('input', { bubbles: true }));
			await new Promise((r) => setTimeout(r, 100));
			const stillSame = activeDocument.activeElement === input;
			input.value = 'alpine';
			input.dispatchEvent(new Event('input', { bubbles: true }));
			await new Promise((r) => setTimeout(r, 100));
			return stillSame && activeDocument.activeElement === input;
		});
		expect(focusKept).toBe(true);

		await browser.waitUntil(
			async () =>
				await browser.execute(
					() => activeDocument.querySelectorAll('.bcg-view .bcg-card').length === 1,
				),
			{ timeout: 5000, timeoutMsg: 'Search filter did not narrow to 1 card' },
		);

		// Click card opens note in a separate tab
		const openedTabPath = await browser.executeObsidian(async ({ app }) => {
			const beforeLeaves = app.workspace.getLeavesOfType('markdown').length;
			activeDocument.querySelector<HTMLElement>('.bcg-view .bcg-card')?.click();
			await new Promise((r) => setTimeout(r, 400));
			const afterLeaves = app.workspace.getLeavesOfType('markdown').length;
			const activePath = app.workspace.getActiveFile()?.path ?? '';
			return { beforeLeaves, afterLeaves, activePath };
		});

		expect(openedTabPath.activePath).toBe('Library/Field Botany.md');
		expect(openedTabPath.afterLeaves).toBeGreaterThanOrEqual(openedTabPath.beforeLeaves);
	});

	it('activates Pro in-memory to verify Masonry/Cover-Wall, color pills, Set Cover + Undo, HTML export, and What Pro adds modal', async function () {
		const proResult = await browser.executeObsidian(async ({ app }, id) => {
			const p = (app as unknown as { plugins: { plugins: Record<string, BasesCardGalleryPlugin> } })
				.plugins.plugins[id]!;
			if (p.pro) {
				(p.pro as unknown as { opts: { http: () => Promise<unknown> } }).opts.http = async () => ({
					status: 200,
					json: {
						data: {
							viewer: { login: 'demo' },
							user: {
								sponsorshipForViewerAsSponsor: {
									isActive: true,
									isOneTimePayment: false,
									tier: { name: '$5 a month', monthlyPriceInCents: 500 },
								},
							},
						},
					},
				});
				(
					app as unknown as { secretStorage?: { setSecret(k: string, v: string): void } }
				).secretStorage?.setSecret(`${id}-github-token`, `gho_${'0'.repeat(36)}`);
				await p.pro.refreshNow();
			}

			const view = await p.openGalleryView({
				source: 'base:Library/Reading List.base',
				search: '',
				layout: 'masonry',
				aspectRatio: '4:3',
				density: 'compact',
			});

			const gridEl = activeDocument.querySelector('.bcg-view .bcg-grid');
			const layoutAttr = gridEl?.getAttribute('data-layout') ?? '';
			const masonryColCount = activeDocument.querySelectorAll('.bcg-view .bcg-masonry-col').length;
			const coloredPills = activeDocument.querySelectorAll(
				'.bcg-view .bcg-pill-green, .bcg-view .bcg-pill-blue, .bcg-view .bcg-pill-amber, .bcg-view .bcg-pill-red',
			).length;

			// Test atomic Set Cover + Undo on Coastal Atlas.md
			const target = app.vault.getAbstractFileByPath('Library/Coastal Atlas.md');
			let setCoverOk = false;
			let undoOk = false;
			if (target && 'extension' in target) {
				const before = await app.vault.read(target as never);
				await p.setCoverForFile(target as never, 'Assets/atlas-cover.png');
				const afterSet = await app.vault.read(target as never);
				setCoverOk = afterSet.includes('cover: Assets/atlas-cover.png');
				await p.undoLastCoverChange();
				const afterUndo = await app.vault.read(target as never);
				undoOk = afterUndo === before;
			}

			// Test standalone offline HTML gallery export with embedded cover data URIs
			const exportedPath = await p.exportHtmlGallery(
				view.getLastRenderedCards(),
				'Reading List',
				'masonry',
				'4:3',
				'compact',
			);
			let exportHasHtml = false;
			let exportHasEmbeddedCover = false;
			if (exportedPath) {
				const expFile = app.vault.getAbstractFileByPath(exportedPath);
				if (expFile && 'extension' in expFile) {
					const html = await app.vault.read(expFile as never);
					exportHasHtml = html.includes('<!DOCTYPE html>') && html.includes('Design Systems Handbook');
					exportHasEmbeddedCover = html.includes('data:image/png;base64,');
					await app.vault.delete(expFile as never);
				}
			}

			p.pro?.signOut();
			p.openWhatPro();
			await new Promise((r) => setTimeout(r, 300));
			const whatProOpen = activeDocument.querySelector('.pf-whatpro') !== null;
			activeDocument.querySelectorAll<HTMLElement>('.modal-close-button').forEach((b) => b.click());

			return {
				layoutAttr,
				masonryColCount,
				coloredPills,
				setCoverOk,
				undoOk,
				exportHasHtml,
				exportHasEmbeddedCover,
				whatProOpen,
			};
		}, pluginId);

		expect(proResult.layoutAttr).toBe('masonry');
		expect(proResult.masonryColCount).toBeGreaterThanOrEqual(1);
		expect(proResult.coloredPills).toBeGreaterThanOrEqual(3);
		expect(proResult.setCoverOk).toBe(true);
		expect(proResult.undoOk).toBe(true);
		expect(proResult.exportHasHtml).toBe(true);
		expect(proResult.exportHasEmbeddedCover).toBe(true);
		expect(proResult.whatProOpen).toBe(true);
	});
});
