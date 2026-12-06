import { Modal, type App, type TFile } from 'obsidian';
import { IMAGE_EXTENSIONS } from './gallery-core';

export class CoverPickerModal extends Modal {
	private filterText = '';
	private statusEl: HTMLElement | null = null;
	private listEl: HTMLElement | null = null;

	constructor(
		app: App,
		private readonly targetNote: TFile,
		private readonly onSelect: (imagePath: string | null) => Promise<void>,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		this.modalEl.addClass('bcg-cover-modal');
		this.setTitle(`Set cover image for ${this.targetNote.basename}`);

		const controls = contentEl.createDiv({ cls: 'bcg-cover-modal-controls' });
		const searchInput = controls.createEl('input', {
			type: 'search',
			placeholder: 'Filter vault images...',
			cls: 'bcg-cover-modal-search',
			attr: { 'aria-label': 'Filter vault images' },
		});
		searchInput.addEventListener('input', () => {
			this.filterText = searchInput.value;
			this.renderList();
		});
		searchInput.addEventListener('keydown', (evt) => {
			if (evt.key === 'Escape' && searchInput.value) {
				evt.preventDefault();
				evt.stopPropagation();
				searchInput.value = '';
				this.filterText = '';
				this.renderList();
			}
		});

		const clearBtn = controls.createEl('button', {
			type: 'button',
			text: 'Remove cover',
			cls: 'bcg-cover-modal-clear',
			attr: { 'aria-label': 'Remove cover image' },
		});
		clearBtn.addEventListener('click', () => {
			void this.applyChoice(null);
		});

		this.statusEl = contentEl.createDiv({
			cls: 'bcg-cover-modal-status',
			attr: { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
		});

		this.listEl = contentEl.createDiv({
			cls: 'bcg-cover-modal-grid',
			attr: { role: 'listbox', 'aria-label': 'Vault images' },
		});
		this.renderList();
		searchInput.focus();
	}

	onClose(): void {
		this.statusEl = null;
		this.listEl = null;
		this.modalEl.removeClass('bcg-cover-modal');
		this.contentEl.empty();
	}

	private getLocalImages(): TFile[] {
		const term = this.filterText.trim().toLowerCase();
		return this.app.vault
			.getFiles()
			.filter((f) => IMAGE_EXTENSIONS.has(f.extension.toLowerCase()))
			.filter((f) => !term || f.path.toLowerCase().includes(term))
			.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }));
	}

	private renderList(): void {
		if (!this.listEl) return;
		this.listEl.empty();

		const images = this.getLocalImages();
		if (this.statusEl) {
			const shown = Math.min(images.length, 80);
			this.statusEl.setText(
				images.length === 0
					? '0 matching images'
					: images.length > shown
						? `Showing ${shown} of ${images.length} matching images`
						: `${images.length} ${images.length === 1 ? 'image' : 'images'}`,
			);
		}
		if (images.length === 0) {
			this.listEl.createEl('p', {
				text: 'No matching local images found in this vault.',
				cls: 'bcg-empty-state',
			});
			return;
		}

		for (const imgFile of images.slice(0, 80)) {
			const btn = this.listEl.createEl('button', {
				type: 'button',
				cls: 'bcg-cover-choice',
				attr: {
					'data-image-path': imgFile.path,
					'aria-label': `Select cover image ${imgFile.path}`,
				},
			});
			const thumbWrap = btn.createDiv({ cls: 'bcg-cover-choice-thumb' });
			thumbWrap.createEl('img', {
				attr: {
					src: this.app.vault.getResourcePath(imgFile),
					alt: imgFile.name,
					loading: 'lazy',
				},
			});
			btn.createDiv({ text: imgFile.name, cls: 'bcg-cover-choice-name' });
			btn.createDiv({ text: imgFile.path, cls: 'bcg-cover-choice-path' });
			btn.addEventListener('click', () => {
				void this.applyChoice(imgFile.path);
			});
		}
	}

	private async applyChoice(imagePath: string | null): Promise<void> {
		this.close();
		await this.onSelect(imagePath);
	}
}
