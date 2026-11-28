import { Modal, type App, type TFile } from 'obsidian';
import { IMAGE_EXTENSIONS } from './gallery-core';

export class CoverPickerModal extends Modal {
	private filterText = '';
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
		this.setTitle(`Set cover image: ${this.targetNote.basename}`);

		const controls = contentEl.createDiv({ cls: 'bcg-cover-modal-controls' });
		const searchInput = controls.createEl('input', {
			type: 'search',
			placeholder: 'Filter vault images...',
			cls: 'bcg-cover-modal-search',
		});
		searchInput.addEventListener('input', () => {
			this.filterText = searchInput.value;
			this.renderList();
		});

		const clearBtn = controls.createEl('button', {
			type: 'button',
			text: 'Remove cover',
			cls: 'bcg-cover-modal-clear',
		});
		clearBtn.addEventListener('click', () => {
			void this.applyChoice(null);
		});

		this.listEl = contentEl.createDiv({ cls: 'bcg-cover-modal-grid' });
		this.renderList();
		searchInput.focus();
	}

	onClose(): void {
		this.listEl = null;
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
				attr: { 'data-image-path': imgFile.path },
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
