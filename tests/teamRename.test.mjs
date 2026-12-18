import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTeamUpdate } from '../src/teamRename.js';

function makeEdition() {
  return {
    name: 'Torneo',
    teams: [
      { id: 't1', name: 'I PUPI DEI CARUGGI', player1: 'A', player2: 'B' },
      { id: 't2', name: 'LAST-MINUTE CREW', player1: 'C', player2: 'D' }
    ],
    matches: [
      { id: 'm1', team1: 'I PUPI DEI CARUGGI', team2: 'LAST-MINUTE CREW', status: 'played', score1: 10, score2: 7 },
      { id: 'm2', team1: 'LAST-MINUTE CREW', team2: 'I PUPI DEI CARUGGI', status: 'scheduled' },
      { id: 'm3', team1: 'I PUPI DEI CARUGGI', team2: 'ALTRA', status: 'scheduled' }
    ],
    knockout: {
      qf1: { id: 'k1', team1: 'I PUPI DEI CARUGGI', team2: 'LAST-MINUTE CREW', status: 'scheduled' }
    }
  };
}

test('renaming a team propagates the new name to matches and knockout references', () => {
  const out = applyTeamUpdate(makeEdition(), 't1', { name: 'PUPI NUOVI' });
  assert.equal(out.teams.find(t => t.id === 't1').name, 'PUPI NUOVI');
  assert.equal(out.matches[0].team1, 'PUPI NUOVI');
  assert.equal(out.matches[0].team2, 'LAST-MINUTE CREW');
  assert.equal(out.matches[1].team2, 'PUPI NUOVI');
  assert.equal(out.matches[2].team1, 'PUPI NUOVI');
  assert.equal(out.knockout.qf1.team1, 'PUPI NUOVI');
});

test('a rename only rewrites the exact old name, not other teams', () => {
  const out = applyTeamUpdate(makeEdition(), 't1', { name: 'PUPI NUOVI' });
  assert.equal(out.teams.find(t => t.id === 't2').name, 'LAST-MINUTE CREW');
  assert.equal(out.matches[0].team2, 'LAST-MINUTE CREW');
});

test('updating other fields leaves the name references untouched', () => {
  const out = applyTeamUpdate(makeEdition(), 't1', { logoColor: '#ff0000' });
  assert.equal(out.matches[0].team1, 'I PUPI DEI CARUGGI');
  assert.equal(out.knockout.qf1.team1, 'I PUPI DEI CARUGGI');
});

test('renaming to the same name is a no-op for match references', () => {
  const out = applyTeamUpdate(makeEdition(), 't1', { name: 'I PUPI DEI CARUGGI' });
  assert.equal(out.matches[1].team2, 'I PUPI DEI CARUGGI');
});
