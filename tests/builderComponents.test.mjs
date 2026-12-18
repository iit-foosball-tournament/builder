import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { computeStandings } from '../src/standings.js';

const edition = JSON.parse(readFileSync(new URL('../src/data/database_fallback.json', import.meta.url), 'utf8')).editions['2026'];

test('TeamEditor renders participation toggles, counts, and badges; KnockoutEditor projects seeds', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { default: TeamEditor } = await server.ssrLoadModule('/src/components/builder/TeamEditor.jsx');
    const { default: KnockoutEditor } = await server.ssrLoadModule('/src/components/builder/KnockoutEditor.jsx');

    const teams = edition.teams.slice(0, 14).map((team, idx) => {
      if (idx === 0) return { ...team, status: 'withdrawn', statusNote: 'Ritiro' };
      if (idx >= 1 && idx <= 4) return { ...team, playoffEligible: false, statusNote: 'Fuori' };
      return team;
    });
    const standings = computeStandings(teams, []);

    const teamHtml = renderToStaticMarkup(createElement(TeamEditor, {
      teams,
      onAddTeam() {},
      onDeleteTeam() {},
      onUpdateTeam() {},
      onUploadPhoto() {}
    }));
    assert.ok(teamHtml.includes('Ritirata dal torneo'));
    assert.ok(teamHtml.includes('Esclusa dalla fase finale'));
    assert.ok(teamHtml.includes('Fuori playoff (4)'));
    assert.ok(teamHtml.includes('Ritirate (1)'));

    const koHtml = renderToStaticMarkup(createElement(KnockoutEditor, {
      knockout: edition.knockout,
      standings,
      onUpdateKnockout() {}
    }));
    // First 5 teams are withdrawn/ineligible -> QF1 #1 seed must be teams[5] and #8 seed must be teams[12].
    assert.ok(koHtml.includes(teams[5].name));
    assert.ok(koHtml.includes(teams[12].name));
    assert.ok(koHtml.includes('Proiezione attuale'));
    assert.ok(koHtml.includes('Fissa squadre dalla classifica attuale'));
  } finally {
    await server.close();
  }
});
