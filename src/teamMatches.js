// Builds the schedule rows shown in a team's matches popup. Pure and side-effect free so
// the score ownership (which score belongs to the team, which to the opponent) can be
// unit-tested regardless of which side of the match the team is on (team1 or team2).
import { buildTeamLookup, findTeam, isWithdrawn } from './standings.js';

// Traffic-light outcome from the subject's point of view.
export function matchOutcome(subjectScore, oppScore) {
  if (subjectScore === null || subjectScore === undefined || oppScore === null || oppScore === undefined) return 'pending';
  const a = Number(subjectScore);
  const b = Number(oppScore);
  if (a > b) return 'win';
  if (a < b) return 'loss';
  return 'draw';
}

export function teamMatchRow(team, m, lookup = null) {
  const myId = team.id;
  const myName = team.name && team.name.toLowerCase();
  const t1 = String(m.team1 || '');
  const t2 = String(m.team2 || '');
  const involved = (myId && (t1 === myId || t2 === myId))
    || (t1.toLowerCase() === myName) || (t2.toLowerCase() === myName);
  if (!involved) return null;

  const isMyFirst = (m.team1 === myId) || (myName && t1.toLowerCase() === myName);
  const opponent = isMyFirst ? t2 : t1;
  const full = m.status === 'played' && m.score1 !== null && m.score1 !== undefined
    && m.score2 !== null && m.score2 !== undefined;
  const subjectScore = full ? (isMyFirst ? m.score1 : m.score2) : null;
  const oppScore = full ? (isMyFirst ? m.score2 : m.score1) : null;
  const opponentWithdrawn = Boolean(lookup) && isWithdrawn(findTeam(lookup, opponent));
  const subjectWithdrawn = isWithdrawn(team);
  return {
    id: m.id,
    round: m.round || '',
    roundNum: m.roundNum || 0,
    opponent,
    full,
    // Subject's score is always the one on the subject's side, independent of team1/team2.
    subjectScore,
    oppScore,
    outcome: matchOutcome(subjectScore, oppScore),
    opponentWithdrawn,
    // Not played and one of the two teams withdrew: the match will not take place.
    isVoid: !full && (subjectWithdrawn || opponentWithdrawn),
    date: m.date || ''
  };
}

export function buildTeamSchedule(team, matches, teams = null) {
  const lookup = teams ? buildTeamLookup(teams) : null;
  const played = [];
  const upcoming = [];
  (matches || []).forEach(m => {
    const entry = teamMatchRow(team, m, lookup);
    if (!entry) return;
    (entry.full ? played : upcoming).push(entry);
  });
  const byRound = (a, b) => (a.roundNum || 0) - (b.roundNum || 0) || String(a.round).localeCompare(String(b.round));
  played.sort(byRound);
  upcoming.sort(byRound);
  return { played, upcoming };
}
