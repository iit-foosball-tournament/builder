import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStandings, lastQualifyingIndex, playoffTeams, isVoidMatch, buildTeamLookup,
  isPlayoffEligible, isWithdrawn, seedSlotNumber, resolveKnockoutMatch
} from '../src/standings.js';
import { teamMatchRow, buildTeamSchedule, matchOutcome } from '../src/teamMatches.js';

const mk = (team1, team2, score1, score2, status = 'played') => ({ team1, team2, score1, score2, status });

// N teams; team Tn beats every team with a higher n, so the natural order is T1..TN.
function league(overrides = {}, count = 10) {
  const teams = Array.from({ length: count }, (_, i) => ({ id: `t${i + 1}`, name: `T${i + 1}`, ...(overrides[`T${i + 1}`] || {}) }));
  const matches = [];
  for (let i = 1; i <= count; i += 1) {
    for (let j = i + 1; j <= count; j += 1) matches.push(mk(`T${i}`, `T${j}`, 10, 5));
  }
  return { teams, matches };
}

test('without flags the top 8 qualify and positions are 1..n', () => {
  const { teams, matches } = league();
  const rows = computeStandings(teams, matches);
  assert.deepEqual(rows.map(r => r.name), teams.map(t => t.name));
  assert.deepEqual(rows.map(r => r.position), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(playoffTeams(rows).length, 8);
  assert.equal(lastQualifyingIndex(rows), 7);
});

test('a playoff-ineligible team keeps position and points, and the 9th qualifies', () => {
  const { teams, matches } = league({ T5: { playoffEligible: false } });
  const base = computeStandings(league().teams, matches);
  const rows = computeStandings(teams, matches);
  const t5 = rows.find(r => r.name === 'T5');
  assert.equal(t5.position, 5);
  assert.equal(t5.points, base.find(r => r.name === 'T5').points);
  assert.equal(t5.qualifies, false);
  assert.equal(t5.playoffIneligible, true);
  assert.equal(rows.find(r => r.name === 'T9').qualifies, true);
  assert.equal(lastQualifyingIndex(rows), 8);
  assert.deepEqual(playoffTeams(rows).map(r => r.name), ['T1', 'T2', 'T3', 'T4', 'T6', 'T7', 'T8', 'T9']);
});

test('a withdrawn team goes to the bottom without position; its played results still count', () => {
  const { teams, matches } = league({ T2: { status: 'withdrawn' } });
  const rows = computeStandings(teams, matches);
  const last = rows[rows.length - 1];
  assert.equal(last.name, 'T2');
  assert.equal(last.position, null);
  assert.equal(last.withdrawn, true);
  assert.equal(last.qualifies, false);
  assert.equal(last.playoffIneligible, false);
  // T1 still has the win against T2
  assert.equal(rows[0].name, 'T1');
  assert.equal(rows[0].points, 27);
  assert.equal(rows[0].position, 1);
  assert.equal(rows[1].position, 2);
  assert.deepEqual(playoffTeams(rows).map(r => r.name), ['T1', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9']);
});

test('eligibility helpers', () => {
  assert.equal(isPlayoffEligible({ name: 'a' }), true);
  assert.equal(isPlayoffEligible({ name: 'a', playoffEligible: false }), false);
  assert.equal(isPlayoffEligible({ name: 'a', status: 'withdrawn' }), false);
  assert.equal(isWithdrawn({ status: 'active' }), false);
});

test('only unplayed matches of withdrawn teams are void', () => {
  const lookup = buildTeamLookup([{ name: 'A', status: 'withdrawn' }, { name: 'B' }, { name: 'C' }]);
  assert.equal(isVoidMatch(mk('A', 'B', null, null, 'scheduled'), lookup), true);
  assert.equal(isVoidMatch(mk('b', 'a', null, null, 'scheduled'), lookup), true);
  assert.equal(isVoidMatch(mk('A', 'B', 10, 3), lookup), false);
  assert.equal(isVoidMatch(mk('B', 'C', null, null, 'scheduled'), lookup), false);
});

test('traffic-light outcome from the subject point of view, on both sides', () => {
  const team = { name: 'ALPHA' };
  assert.equal(teamMatchRow(team, mk('ALPHA', 'BETA', 10, 7)).outcome, 'win');
  assert.equal(teamMatchRow(team, mk('BETA', 'ALPHA', 10, 7)).outcome, 'loss');
  assert.equal(teamMatchRow(team, mk('BETA', 'ALPHA', 9, 9)).outcome, 'draw');
  assert.equal(teamMatchRow(team, mk('BETA', 'ALPHA', null, null, 'scheduled')).outcome, 'pending');
  assert.equal(matchOutcome(0, 0), 'draw');
});

test('schedule rows flag void matches against withdrawn teams but keep played ones', () => {
  const teams = [{ name: 'ALPHA' }, { name: 'GONE', status: 'withdrawn' }, { name: 'BETA' }];
  const s = buildTeamSchedule(teams[0], [
    mk('ALPHA', 'GONE', 10, 2),
    mk('GONE', 'ALPHA', null, null, 'scheduled'),
    mk('ALPHA', 'BETA', null, null, 'scheduled')
  ], teams);
  assert.equal(s.played[0].isVoid, false);
  assert.equal(s.played[0].opponentWithdrawn, true);
  assert.equal(s.played[0].outcome, 'win');
  assert.deepEqual(s.upcoming.map(r => r.isVoid), [true, false]);
  // all upcoming matches of a withdrawn team are void
  const own = buildTeamSchedule(teams[1], [mk('ALPHA', 'GONE', null, null, 'scheduled')], teams);
  assert.equal(own.upcoming[0].isVoid, true);
});

test('supports 4, 6, and 10 playoff-ineligible teams plus withdrawn teams', () => {
  for (const ineligibleCount of [4, 6, 10]) {
    const overrides = { T2: { status: 'withdrawn' } };
    for (let i = 0; i < ineligibleCount; i += 1) {
      overrides[`T${3 + i}`] = { playoffEligible: false };
    }
    const { teams, matches } = league(overrides, 22);
    const rows = computeStandings(teams, matches);
    const qualifiers = playoffTeams(rows);
    assert.equal(qualifiers.length, 8);
    assert.ok(qualifiers.every(r => !r.withdrawn && !r.playoffIneligible));
    assert.equal(qualifiers[0].name, 'T1');
    // T2 is withdrawn, T3..T(2+ineligibleCount) are ineligible -> next 7 qualifiers start at T(3+ineligibleCount).
    const firstShifted = 3 + ineligibleCount;
    assert.deepEqual(
      qualifiers.slice(1).map(r => r.name),
      Array.from({ length: 7 }, (_, k) => `T${firstShifted + k}`)
    );
    assert.equal(rows[lastQualifyingIndex(rows)].name, `T${firstShifted + 6}`);
    assert.equal(rows[rows.length - 1].name, 'T2');
    assert.equal(rows[rows.length - 1].position, null);
  }
});

test('handles fewer than 8 eligible teams without failing', () => {
  const overrides = {};
  for (let i = 1; i <= 6; i += 1) overrides[`T${i}`] = { playoffEligible: false };
  const { teams, matches } = league(overrides, 10);
  const rows = computeStandings(teams, matches);
  const qualifiers = playoffTeams(rows);
  assert.deepEqual(qualifiers.map(r => r.name), ['T7', 'T8', 'T9', 'T10']);
  const qf1 = resolveKnockoutMatch({ team1: '1ª Classificata', team2: '8ª Classificata', status: 'scheduled' }, qualifiers);
  assert.equal(qf1.team1, 'T7');
  assert.equal(qf1.projected1, true);
  assert.equal(qf1.team2, '8ª Classificata');
  assert.equal(qf1.projected2, false);
});

test('resolveKnockoutMatch projects seeds skipping ineligible/withdrawn teams and preserves locked matches', () => {
  assert.equal(seedSlotNumber('1ª Classificata'), 1);
  assert.equal(seedSlotNumber('8ª Classificata'), 8);
  assert.equal(seedSlotNumber('Vincente QF1'), null);

  const overrides = { T2: { status: 'withdrawn' }, T3: { playoffEligible: false }, T5: { playoffEligible: false }, T6: { playoffEligible: false }, T7: { playoffEligible: false } };
  const { teams, matches } = league(overrides, 15);
  const rows = computeStandings(teams, matches);
  const qualifiers = playoffTeams(rows);
  // Eligible top 8: T1, T4, T8, T9, T10, T11, T12, T13
  assert.deepEqual(qualifiers.map(r => r.name), ['T1', 'T4', 'T8', 'T9', 'T10', 'T11', 'T12', 'T13']);

  const qf1 = resolveKnockoutMatch({ team1: '1ª Classificata', team2: '8ª Classificata', status: 'scheduled' }, qualifiers);
  assert.equal(qf1.team1, 'T1');
  assert.equal(qf1.seed1, 1);
  assert.equal(qf1.team2, 'T13');
  assert.equal(qf1.seed2, 8);
  assert.equal(qf1.projected1, true);
  assert.equal(qf1.projected2, true);

  const sf1 = resolveKnockoutMatch({ team1: 'Vincente QF1', team2: 'Vincente QF2', status: 'scheduled' }, qualifiers);
  assert.equal(sf1.team1, 'Vincente QF1');
  assert.equal(sf1.projected1, false);

  const locked = resolveKnockoutMatch({ team1: '1ª Classificata', team2: '8ª Classificata', score1: 10, score2: 5, status: 'played' }, qualifiers);
  assert.equal(locked.team1, '1ª Classificata');
  assert.equal(locked.projected1, false);
});
