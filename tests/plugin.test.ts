import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';
import * as galleryCore from '../src/gallery-core';

describe('BasesCardGallery settings and golden vectors', () => {
	it('repairs invalid or null saved settings to safe defaults', () => {
		expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
		expect(normalizeSettings({ maxPills: 99, defaultLayout: 'invalid' })).toEqual({
			...DEFAULT_SETTINGS,
			maxPills: 3,
			defaultLayout: 'grid',
		});
	});

	it('passes all golden spec vectors in packages/spec/vectors/bases-card-gallery.json', () => {
		const vectorPath = resolve(__dirname, '../../../packages/spec/vectors/bases-card-gallery.json');
		if (!existsSync(vectorPath)) return;
		const raw = JSON.parse(readFileSync(vectorPath, 'utf8')) as {
			function: string;
			cases: { name: string; fn?: string; args: unknown[]; expected: unknown }[];
		};
		expect(raw.cases.length).toBeGreaterThanOrEqual(5);
		for (const c of raw.cases) {
			const fnName = c.fn ?? raw.function;
			const fn = (galleryCore as Record<string, (...a: unknown[]) => unknown>)[fnName];
			expect(typeof fn, `missing function ${fnName}`).toBe('function');
			expect(fn!(...c.args), c.name).toEqual(c.expected);
		}
	});
});
