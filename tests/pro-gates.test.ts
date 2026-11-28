import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { missingGates, whatProModel } from '../src/license/github-obsidian';
import { PRO_FEATURES } from '../src/pro-features';
import { PLUGIN_ID, PRO_UI, SPONSORS, proGoUrl } from '../src/pro';

const PRODUCT_DIR = resolve(__dirname, '..');

describe('Pro gates and /pro/go attribution', () => {
	it('verifies every What Pro adds feature gate literal exists in its source file', () => {
		const missing = missingGates(PRO_FEATURES, (file) => {
			try {
				return readFileSync(resolve(PRODUCT_DIR, file), 'utf8');
			} catch {
				return null;
			}
		});
		expect(missing).toEqual([]);
	});

	it('builds clean /pro/go attribution links with zero hardcoded Sponsors URLs in UI/pro facade', () => {
		expect(proGoUrl('settings')).toBe(
			`https://notemods.com/pro/go?p=${PLUGIN_ID}&s=settings`,
		);
		expect(proGoUrl('view-toolbar')).toBe(
			`https://notemods.com/pro/go?p=${PLUGIN_ID}&s=view-toolbar`,
		);

		for (const rel of ['src/pro.ts', 'src/settings.ts', 'src/gallery-view.ts', 'src/main.ts']) {
			const src = readFileSync(resolve(PRODUCT_DIR, rel), 'utf8');
			expect(src).not.toContain('github.com/sponsors/');
		}
	});

	it('produces pitch model when Pro is inactive', () => {
		const model = whatProModel(
			null,
			{ pluginId: PLUGIN_ID, features: [...PRO_FEATURES], priceText: PRO_UI.priceText },
			SPONSORS,
		);
		expect(model.state).toBe('pitch');
		expect(model.lines.length).toBe(PRO_FEATURES.length);
		expect(model.priceText).toBe(PRO_UI.priceText);
	});
});
