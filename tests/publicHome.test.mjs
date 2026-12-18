import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { translations } from '../src/translations.js';
import { computeStandings } from '../src/standings.js';

const edition = JSON.parse(readFileSync(new URL('../src/data/database_fallback.json', import.meta.url), 'utf8')).editions['2026'];

test('home previews at most ten teams with the qualification divider after eighth', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { default: PublicHome } = await server.ssrLoadModule('/src/components/public/PublicHome.jsx');
    for (const lang of ['it', 'en']) {
      assert.match(translations[lang].topStandingsTitle, /Top 10/);
      for (const count of [0, 1, 7, 8, 9, 10, 11, 30]) {
        const standings = edition.teams.slice(0, count);
        const html = renderToStaticMarkup(createElement(PublicHome, {
          edition, standings, lang, t: translations[lang], onNavigateTab() {},
        }));
        const table = html.match(/<table class="mini-standings-table">([\s\S]*?)<\/table>/)?.[1] || '';
        const ranks = [...table.matchAll(/class="pos-badge pos-\d+">(\d+)<\/span>/g)].map(match => Number(match[1]));
        assert.deepEqual(ranks, Array.from({ length: Math.min(count, 10) }, (_, index) => index + 1));
        assert.equal((table.match(/class="cutoff-divider-row"/g) || []).length, count > 8 ? 1 : 0);
        if (count > 8) {
          const cutoff = table.indexOf('class="cutoff-divider-row"');
          assert.ok(cutoff > table.indexOf('class="pos-badge pos-8"'));
          assert.ok(cutoff < table.indexOf('class="pos-badge pos-9"'));
          assert.match(table, /colSpan="7"/i);
          assert.ok(table.includes(translations[lang].cutoffLine));
        }
      }
    }
  } finally {
    await server.close();
  }
});

test('home moves the cutoff past a playoff-ineligible team and explains it', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { default: PublicHome } = await server.ssrLoadModule('/src/components/public/PublicHome.jsx');
    const teams = edition.teams.slice(0, 12).map((team, idx) => (idx === 2 ? { ...team, playoffEligible: false } : team));
    const standings = computeStandings(teams, []);
    const t = translations.it;
    const html = renderToStaticMarkup(createElement(PublicHome, {
      edition: { ...edition, teams }, standings, lang: 'it', t, onNavigateTab() {},
    }));
    const table = html.match(/<table class="mini-standings-table">([\s\S]*?)<\/table>/)?.[1] || '';
    const cutoff = table.indexOf('class="cutoff-divider-row"');
    // Positions are unchanged; the line now sits after the 9th row.
    assert.ok(cutoff > table.indexOf('class="pos-badge pos-9"'));
    assert.ok(cutoff < table.indexOf('class="pos-badge pos-10"'));
    assert.ok(table.includes(t.playoffIneligibleBadge));
    assert.ok(html.includes(t.legendIneligible));
  } finally {
    await server.close();
  }
});

test('home expands past 10 rows when 6 teams are playoff-ineligible and shows newest played dates first', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { default: PublicHome } = await server.ssrLoadModule('/src/components/public/PublicHome.jsx');
    const teams = edition.teams.slice(0, 18).map((team, idx) => (idx >= 1 && idx <= 6 ? { ...team, playoffEligible: false } : team));
    const standings = computeStandings(teams, []);
    const customMatches = [
      { id: 'old-r29', roundNum: 29, date: '2026-10-12', status: 'played', team1: teams[0].name, team2: teams[1].name, score1: 10, score2: 3 },
      { id: 'new-r1', roundNum: 1, date: '2026-12-17', status: 'played', team1: teams[2].name, team2: teams[3].name, score1: 10, score2: 8 }
    ];
    const t = translations.it;
    const html = renderToStaticMarkup(createElement(PublicHome, {
      edition: { ...edition, teams, matches: customMatches }, standings, lang: 'it', t, onNavigateTab() {},
    }));
    const table = html.match(/<table class="mini-standings-table">([\s\S]*?)<\/table>/)?.[1] || '';
    const cutoff = table.indexOf('class="cutoff-divider-row"');
    // 6 ineligible teams in positions 2..7 push the 8th spot to position 14, and row 15 stays visible below the line.
    assert.ok(cutoff > table.indexOf('class="pos-badge pos-14"'));
    assert.ok(cutoff < table.indexOf('class="pos-badge pos-15"'));
    assert.ok(html.includes('Classifica (Top 15)'));
    const recentSection = html.match(/class="recent-results-grid">([\s\S]*?)<section class="notice-banner">/)?.[1] || '';
    assert.ok(recentSection.indexOf('17/12/2026') !== -1);
    assert.ok(recentSection.indexOf('17/12/2026') < recentSection.indexOf('12/10/2026'));
  } finally {
    await server.close();
  }
});
