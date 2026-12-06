import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	PRO_MONTHLY_CHECKOUT_URL_V2,
	PRO_SPONSOR_CHECKOUT_URL_V2,
	TIER2_CUTOFF_MS,
	monthlySponsorUrl,
	sponsorUrl,
} from '../src/license/github';
import { missingGates, whatProModel } from '../src/license/github-obsidian';
import { PRO_VALUE_HEADLINE } from '../src/license/pro-value-card';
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

	it('produces pitch model when Pro is inactive with both lifetime and monthly checkout URLs', () => {
		const model = whatProModel(
			null,
			{ pluginId: PLUGIN_ID, features: [...PRO_FEATURES], priceText: PRO_UI.priceText },
			SPONSORS,
		);
		expect(model.state).toBe('pitch');
		expect(model.lines.length).toBe(PRO_FEATURES.length);
		expect(model.priceText).toBe(PRO_UI.priceText);
		expect(model.sponsorUrl).toContain('tier_id=690565&frequency=one-time');
		expect(model.monthlySponsorUrl).toContain('tier_id=690564&frequency=recurring');
		expect(model.monthlySponsorText).toContain('cancel anytime');
	});

	it('keeps TIER2_CUTOFF_MS, dual checkout tiers, and 278+ NoteMods copy intact', () => {
		expect(TIER2_CUTOFF_MS).toBe(Date.parse('2026-12-04T00:00:00Z'));
		expect(PRO_SPONSOR_CHECKOUT_URL_V2).toContain('tier_id=690565&frequency=one-time');
		expect(PRO_MONTHLY_CHECKOUT_URL_V2).toContain('tier_id=690564&frequency=recurring');
		expect(sponsorUrl(SPONSORS)).toContain('tier_id=690565&frequency=one-time');
		expect(monthlySponsorUrl(SPONSORS)).toContain('tier_id=690564&frequency=recurring');
		expect(PRO_VALUE_HEADLINE).toContain('278+');
	});
});
