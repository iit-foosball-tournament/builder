// The edition stores match participants as team-name strings (team1/team2), and every
// view (popup, standings, results, calendar) links a match to its team by that exact
// name. Renaming a team in the TeamEditor must therefore propagate to every match and
// knockout match that still references the OLD name, or those views silently lose the
// team's matches. This helper applies a team update and keeps that name index in sync.
export function applyTeamUpdate(edition, teamId, patch = {}) {
  const teams = (edition.teams || []).map(t => (t.id === teamId ? { ...t, ...patch } : t));
  const previous = (edition.teams || []).find(t => t.id === teamId);
  const oldName = previous && previous.name;
  const newName = patch.name;
  if (!oldName || !newName || String(oldName) === String(newName)) {
    return { ...edition, teams };
  }
  const sync = (value) => (String(value || '') === String(oldName) ? String(newName) : value);
  return {
    ...edition,
    teams,
    matches: (edition.matches || []).map(m => ({
      ...m,
      team1: sync(m.team1),
      team2: sync(m.team2)
    })),
    knockout: Object.fromEntries(
      Object.entries(edition.knockout || {}).map(([key, m]) => [
        key,
        { ...m, team1: sync(m.team1), team2: sync(m.team2) }
      ])
    )
  };
}
