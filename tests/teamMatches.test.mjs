import test from 'node:test';
import assert from 'node:assert/strict';
import { teamMatchRow, buildTeamSchedule } from '../src/teamMatches.js';

const team = { id: 'T1', name: 'ALPHA' };
const mk = (team1, team2, score1, score2, status = 'played') => ({
  id: `${team1}-${team2}`,
  team1, team2, score1, score2, status, round: 'Giornata 1', roundNum: 1
});

test('subject keeps its own score whether it is team1 or team2', () => {
  // ALPHA as team1: subject score = score1
  assertRow(teamMatchRow(team, mk('ALPHA', 'BETA', 10, 7)), 'BETA', 10, 7);
  // ALPHA as team2: subject score must still be ALPHA's (score2), not inverted
  assertRow(teamMatchRow(team, mk('BETA', 'ALPHA', 7, 10)), 'BETA', 10, 7);
});

function assertRow(row, opponent, subjectScore, oppScore, full = true) {
  assert.equal(row.opponent, opponent);
  assert.equal(row.subjectScore, subjectScore);
  assert.equal(row.oppScore, oppScore);
  assert.equal(row.full, full);
}

test('unplayed matches have no score', () => {
  const row = teamMatchRow(team, mk('ALPHA', 'BETA', null, null, 'scheduled'));
  assert.equal(row.full, false);
  assert.equal(row.subjectScore, null);
  assert.equal(row.oppScore, null);
  assert.equal(row.opponent, 'BETA');
});

test('matches not involving the team are excluded', () => {
  assert.equal(teamMatchRow(team, mk('GAMMA', 'DELTA', 5, 5)), null);
});

test('buildTeamSchedule splits played and upcoming, sorted by round', () => {
  const played = buildTeamSchedule(team, [
    mk('ALPHA', 'BETA', 10, 7, 'scheduled'),
    mk('BETA', 'ALPHA', 3, 9),
    mk('ALPHA', 'GAMMA', 6, 4)
  ]);
  assert.equal(played.played.length, 2);
  assert.equal(played.upcoming.length, 1);
  // played correctly owns scores regardless of side
  assert.deepEqual(played.played.map(r => [r.opponent, r.subjectScore, r.oppScore]), [
    ['BETA', 9, 3],
    ['GAMMA', 6, 4]
  ]);
});
