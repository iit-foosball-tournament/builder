// Official group-stage standings and team participation rules. Pure and side-effect free so
// the ranking, the playoff cutoff and the withdrawn/ineligible handling can be unit-tested.
//
// Team participation is described by two optional, independent fields on each team:
//   - status: 'withdrawn' -> the team left the tournament. Its already played results stay
//     valid, its remaining matches are not played (shown disabled), and it is listed greyed
//     out at the bottom of the standings without a position.
//   - playoffEligible: false -> the team keeps playing and keeps its points and position,
//     but cannot take a playoff spot: the next eligible team qualifies instead.
// statusNote is an optional public explanation shown next to the badge.

export const PLAYOFF_SPOTS = 8;

export const isWithdrawn = team => team?.status === 'withdrawn';
export const isPlayoffEligible = team => Boolean(team) && !isWithdrawn(team) && team.playoffEligible !== false;

const key = name => String(name || '').toLowerCase();

export function isPlayedMatch(m) {
  if (!m || m.status !== 'played' || m.score1 === null || m.score1 === undefined ||
      m.score2 === null || m.score2 === undefined) return false;
  return !Number.isNaN(parseInt(m.score1, 10)) && !Number.isNaN(parseInt(m.score2, 10));
}

export function buildTeamLookup(teams) {
  const map = new Map();
  (teams || []).forEach(t => {
    if (t?.name) map.set(key(t.name), t);
  });
  return map;
}

export function findTeam(lookup, name) {
  return lookup.get(key(name)) || null;
}

// A match that will not be played because one of its teams withdrew. Played matches stay
// valid (and are therefore never void), even when one of the teams withdrew afterwards.
export function isVoidMatch(m, lookup) {
  if (!m || isPlayedMatch(m)) return false;
  return isWithdrawn(findTeam(lookup, m.team1)) || isWithdrawn(findTeam(lookup, m.team2));
}

export function withdrawnTeamsInMatch(m, lookup) {
  return [m?.team1, m?.team2].filter(name => isWithdrawn(findTeam(lookup, name)));
}

export function computeStandings(teams = [], matches = [], { playoffSpots = PLAYOFF_SPOTS } = {}) {
  const map = {};
  (teams || []).forEach(t => {
    map[key(t.name)] = {
      ...t,
      played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0
    };
  });

  const played = (matches || []).filter(isPlayedMatch);
  played.forEach(m => {
    const s1 = parseInt(m.score1, 10);
    const s2 = parseInt(m.score2, 10);
    const t1 = map[key(m.team1)];
    const t2 = map[key(m.team2)];
    if (!t1 || !t2) return;
    t1.played += 1; t2.played += 1;
    t1.gf += s1; t1.ga += s2;
    t2.gf += s2; t2.ga += s1;
    if (s1 > s2) { t1.won += 1; t1.points += 3; t2.lost += 1; }
    else if (s2 > s1) { t2.won += 1; t2.points += 3; t1.lost += 1; }
    else { t1.drawn += 1; t1.points += 1; t2.drawn += 1; t2.points += 1; }
  });

  const list = Object.values(map);
  list.forEach(t => { t.gd = t.gf - t.ga; });

  const h2hDiff = (a, b) => {
    let ptsA = 0; let ptsB = 0; let gdA = 0;
    const nameA = key(a.name); const nameB = key(b.name);
    played.forEach(m => {
      const m1 = key(m.team1); const m2 = key(m.team2);
      if (!((m1 === nameA && m2 === nameB) || (m1 === nameB && m2 === nameA))) return;
      const s1 = parseInt(m.score1, 10); const s2 = parseInt(m.score2, 10);
      const sA = m1 === nameA ? s1 : s2;
      const sB = m1 === nameA ? s2 : s1;
      if (sA > sB) ptsA += 3; else if (sB > sA) ptsB += 3; else { ptsA += 1; ptsB += 1; }
      gdA += sA - sB;
    });
    return ptsA !== ptsB ? ptsA - ptsB : gdA;
  };

  list.sort((a, b) => {
    const wa = isWithdrawn(a) ? 1 : 0;
    const wb = isWithdrawn(b) ? 1 : 0;
    if (wa !== wb) return wa - wb; // withdrawn teams always at the bottom
    if (b.points !== a.points) return b.points - a.points;
    if (b.gd !== a.gd) return b.gd - a.gd;
    const h2h = h2hDiff(a, b);
    if (h2h !== 0) return -h2h;
    return b.gf - a.gf;
  });

  let qualified = 0;
  return list.map((t, idx) => {
    const withdrawn = isWithdrawn(t);
    const eligible = isPlayoffEligible(t);
    const qualifies = eligible && qualified < playoffSpots;
    if (qualifies) qualified += 1;
    return {
      ...t,
      position: withdrawn ? null : idx + 1,
      withdrawn,
      playoffIneligible: !withdrawn && !eligible,
      qualifies
    };
  });
}

// Index of the last qualifying row: the cutoff line is drawn right after it. -1 if none.
export function lastQualifyingIndex(rows) {
  for (let i = (rows || []).length - 1; i >= 0; i -= 1) {
    if (rows[i].qualifies) return i;
  }
  return -1;
}

// Teams that take the playoff spots, in seeding order.
export function playoffTeams(rows) {
  return (rows || []).filter(r => r.qualifies);
}

// Matches a placeholder seed label like "1ª Classificata" (1..8) and returns its 1-based seed, or null.
export function seedSlotNumber(label) {
  if (typeof label !== 'string') return null;
  const m = /^\s*([1-8])ª\s*Classificata\s*$/i.exec(label);
  return m ? Number(m[1]) : null;
}

// Resolves seed placeholders in a knockout match against the current qualifying teams
// (withdrawn and playoff-ineligible teams already excluded). Played matches stay untouched.
export function resolveKnockoutMatch(match, qualifyingTeams = []) {
  if (!match) {
    return { team1: '—', team2: '—', seed1: null, seed2: null, projected1: false, projected2: false };
  }
  const played = isPlayedMatch(match);
  const resolveSide = (label) => {
    const seed = seedSlotNumber(label);
    if (played || !seed) return { name: label || '—', seed: null, projected: false };
    const team = qualifyingTeams[seed - 1];
    if (!team) return { name: label, seed: null, projected: false };
    return { name: team.name, seed, projected: true };
  };
  const s1 = resolveSide(match.team1);
  const s2 = resolveSide(match.team2);
  return {
    team1: s1.name,
    team2: s2.name,
    seed1: s1.seed,
    seed2: s2.seed,
    projected1: s1.projected,
    projected2: s2.projected
  };
}
