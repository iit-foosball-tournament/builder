import { useState, useMemo, useCallback, useEffect } from 'react';
import { Users, Search, UserCheck, Camera, X, ChevronRight, Trophy, Clock, Ban, Info } from 'lucide-react';
import { supabase } from '../../supabase';
import { resolveTeamPhoto } from '../../tournamentData';
import { buildTeamSchedule } from '../../teamMatches';
import { isWithdrawn } from '../../standings';
import PhotoWithFallback from '../PhotoWithFallback';

function TeamMatchesModal({ team, schedule, getTeamColor, t, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const outcomeLabel = {
    win: t.outcomeWin,
    draw: t.outcomeDraw,
    loss: t.outcomeLoss,
    pending: t.outcomePending
  };

  const renderRow = item => {
    const opponentColor = getTeamColor(item.opponent);
    const isPlayed = item.full;
    const statusTitle = item.isVoid ? t.voidMatch : outcomeLabel[item.outcome];
    return (
      <div className={`tm-row${item.isVoid ? ' is-void' : ''}`} key={item.id || `${item.round}-${item.opponent}`} aria-disabled={item.isVoid || undefined}>
        <span className={`tm-status is-${item.isVoid ? 'void' : item.outcome}`} title={statusTitle} aria-label={statusTitle}>
          {item.isVoid ? <Ban size={11} /> : isPlayed ? <Trophy size={11} /> : <Clock size={11} />}
        </span>
        <span className="tm-round">{item.round || (item.roundNum ? `G${item.roundNum}` : '–')}</span>
        <span className="tm-pair">
          <span className="tm-team tm-subject">{team.name}</span>
          <span className="tm-dot" style={{ backgroundColor: team.logoColor || opponentColor }}></span>
          <span className="tm-vs-label">{t.scoreVs}</span>
          <span className="tm-dot" style={{ backgroundColor: opponentColor }}></span>
          <span className="tm-team">{item.opponent}</span>
          {item.opponentWithdrawn && <span className="tm-withdrawn-tag">{t.withdrawnBadge}</span>}
        </span>
        <span className="tm-result">
          {isPlayed
            ? <span className={`tm-score is-${item.outcome}`} title={outcomeLabel[item.outcome]}><strong>{item.subjectScore}</strong><span className="tm-score-dash">–</span><strong>{item.oppScore}</strong></span>
            : item.isVoid
              ? <span className="tm-void-label">{t.voidMatchShort}</span>
              : <span className="tm-scheduled">· {t.scoreVs} ·</span>}
        </span>
      </div>
    );
  };

  const withdrawn = isWithdrawn(team);
  const ineligible = !withdrawn && team.playoffEligible === false;

  return (
    <div className="tm-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${t.teamMatchesOf} ${team.name}`}>
      <div className="tm-modal" onClick={e => e.stopPropagation()}>
        <div className="tm-modal-header" style={{ borderLeft: `6px solid ${team.logoColor || getTeamColor(team.name)}` }}>
          <div className="tm-modal-title-wrap">
            <span className="tm-title-kicker">{t.teamMatchesOf}</span>
            <h3 className="tm-modal-title">
              {team.name}
              {withdrawn && <span className="participation-badge is-withdrawn">{t.withdrawnBadge}</span>}
              {ineligible && <span className="participation-badge is-ineligible">{t.playoffIneligibleBadge}</span>}
            </h3>
          </div>
          <button className="tm-close-btn" onClick={onClose} aria-label={t.teamMatchesClose}>
            <X size={20} />
          </button>
        </div>

        <div className="tm-modal-body">
          {(withdrawn || ineligible) && (
            <p className={`participation-note ${withdrawn ? 'is-withdrawn' : 'is-ineligible'}`}>
              <Info size={14} />
              <span>
                {withdrawn ? t.withdrawnExplain : t.playoffIneligibleExplain}
                {team.statusNote && <em className="participation-note-extra"> {team.statusNote}</em>}
              </span>
            </p>
          )}
          <div className="tm-legend" aria-label={t.outcomeLegend}>
            <span className="tm-legend-item"><span className="tm-legend-dot is-win"></span>{t.outcomeWin}</span>
            <span className="tm-legend-item"><span className="tm-legend-dot is-draw"></span>{t.outcomeDraw}</span>
            <span className="tm-legend-item"><span className="tm-legend-dot is-loss"></span>{t.outcomeLoss}</span>
            <span className="tm-legend-item"><span className="tm-legend-dot is-pending"></span>{t.outcomePending}</span>
          </div>
          <div className="tm-section">
            <div className="tm-section-head">
              <Trophy size={14} />
              <span>{t.teamMatchesPlayed}</span>
              <span className="tm-count">{schedule.played.length}</span>
            </div>
            {schedule.played.length === 0 ? (
              <p className="tm-empty">{t.teamMatchesNoPlayed}</p>
            ) : (
              <div className="tm-list">{schedule.played.map(renderRow)}</div>
            )}
          </div>

          <div className="tm-section">
            <div className="tm-section-head">
              <Clock size={14} />
              <span>{t.teamMatchesUpcoming}</span>
              <span className="tm-count">{schedule.upcoming.length}</span>
            </div>
            {schedule.upcoming.length === 0 ? (
              <p className="tm-empty">{t.teamMatchesNoUpcoming}</p>
            ) : (
              <div className="tm-list">{schedule.upcoming.map(renderRow)}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function PublicTeams({ edition, standings = [], getTeamColor, t }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTeam, setSelectedTeam] = useState(null);

  const teams = useMemo(() => edition.teams || [], [edition.teams]);
  // Withdrawn teams are listed last, like at the bottom of the standings.
  const orderedTeams = useMemo(
    () => [...teams].sort((a, b) => Number(isWithdrawn(a)) - Number(isWithdrawn(b))),
    [teams]
  );
  const matches = useMemo(() => edition.matches || [], [edition.matches]);

  const statsMap = useMemo(() => {
    const map = {};
    standings.forEach(s => {
      map[s.name.toLowerCase()] = {
        rank: s.position ?? '-',
        points: s.points || 0,
        played: s.played || 0,
        won: s.won || 0,
        drawn: s.drawn || 0,
        lost: s.lost || 0
      };
      if (s.id) {
        map[s.id] = map[s.name.toLowerCase()];
      }
    });
    return map;
  }, [standings]);

  const filteredTeams = useMemo(() => {
    if (!searchQuery.trim()) return orderedTeams;
    const q = searchQuery.toLowerCase();
    return orderedTeams.filter(item => {
      const nameMatch = item.name.toLowerCase().includes(q);
      const p1Match = (item.player1 || '').toLowerCase().includes(q);
      const p2Match = (item.player2 || '').toLowerCase().includes(q);
      return nameMatch || p1Match || p2Match;
    });
  }, [orderedTeams, searchQuery]);

  const selectedSchedule = useMemo(
    () => selectedTeam ? buildTeamSchedule(selectedTeam, matches, teams) : { played: [], upcoming: [] },
    [selectedTeam, matches, teams]
  );

  const openTeam = useCallback(team => setSelectedTeam(team), []);

  // Lock scroll while the modal is open (already handled in the modal component).

  return (
    <div className="teams-page">
      <div className="page-header">
        <div className="page-header-text">
          <h2>
            <Users className="page-icon text-primary" /> {t.teamsPageTitle}
          </h2>
          <p className="page-description">{t.teamsPageDesc}</p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="filter-controls-card mb-4">
        <div className="search-single-row">
          <div className="search-input-wrap">
            <Search size={18} className="search-icon" />
            <input
              type="text"
              placeholder={t.searchTeamOrPlayer}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="search-input-lg"
            />
            {searchQuery && (
              <button className="clear-search-btn" onClick={() => setSearchQuery('')}>×</button>
            )}
          </div>
          <span className="search-count">{t.teamsCountLabel} <strong>{filteredTeams.length}</strong> / {teams.length}</span>
        </div>
        <p className="tm-click-hint"><ChevronRight size={12} /> {t.clickTeamHint}</p>
      </div>

      {/* Teams Grid */}
      <div className="teams-cards-grid">
        {filteredTeams.map((team, idx) => {
          const stats = statsMap[team.name.toLowerCase()] || statsMap[team.id] || { rank: '-', points: 0, played: 0, won: 0 };
          const teamColor = team.logoColor || getTeamColor(team.name);
          const withdrawn = isWithdrawn(team);
          const ineligible = !withdrawn && team.playoffEligible === false;

          return (
            <button
              key={team.id || idx}
              type="button"
              className={`team-card team-card-clickable${withdrawn ? ' is-withdrawn' : ''}`}
              onClick={() => openTeam(team)}
              aria-haspopup="dialog"
            >
              {/* Card Photo / Emblem Header */}
              <span className="team-card-media" style={{ borderColor: teamColor }}>
                <PhotoWithFallback key={team.photo || ''} src={resolveTeamPhoto(team.photo, supabase)} alt={`Team ${team.name}`} className="team-photo-img">
                  <span className="team-emblem-fallback" style={{ background: `linear-gradient(135deg, ${teamColor}22 0%, ${teamColor}66 100%)` }}>
                    <span className="team-avatar-circle" style={{ backgroundColor: teamColor }}>
                      <span className="team-avatar-initials">
                        {team.name.substring(0, 2).toUpperCase()}
                      </span>
                    </span>
                    <span className="pending-photo-badge">
                      <Camera size={13} /> {t.pendingPhoto}
                    </span>
                  </span>
                </PhotoWithFallback>
                {stats.rank !== '-' && (
                  <span className="team-rank-overlay">
                    #{stats.rank}
                  </span>
                )}
                <span className="team-view-badge"><ChevronRight size={13} /> Partite</span>
              </span>

              {/* Card Body */}
              <span className="team-card-content">
                <span className="team-header-row">
                  <span className="team-color-dot" style={{ backgroundColor: teamColor }}></span>
                  <h3 className="team-title">{team.name}</h3>
                </span>
                {(withdrawn || ineligible) && (
                  <span className="team-participation-row">
                    <span
                      className={`participation-badge ${withdrawn ? 'is-withdrawn' : 'is-ineligible'}`}
                      title={team.statusNote || (withdrawn ? t.withdrawnExplain : t.playoffIneligibleExplain)}
                    >
                      {withdrawn ? t.withdrawnBadge : t.playoffIneligibleBadge}
                    </span>
                  </span>
                )}

                {/* Players / Roster */}
                <span className="roster-box">
                  <span className="roster-title">
                    <UserCheck size={14} className="text-accent" />
                    <span>{t.rosterLabel}</span>
                  </span>

                  <span className="player-entry">
                    <span className="player-role-badge">P1</span>
                    <span className="player-details">
                      {team.player1 || <em className="text-muted">{t.toRegister}</em>}
                    </span>
                  </span>

                  <span className="player-entry">
                    <span className="player-role-badge">P2</span>
                    <span className="player-details">
                      {team.player2 || <em className="text-muted">{t.toRegister}</em>}
                    </span>
                  </span>
                </span>

                {/* Card Quick Stats Footer */}
                <span className="team-stats-strip">
                  <span className="stat-mini">
                    <span className="stat-mini-val">{stats.points}</span>
                    <span className="stat-mini-lbl">{t.statPts}</span>
                  </span>
                  <span className="stat-mini">
                    <span className="stat-mini-val">{stats.played}</span>
                    <span className="stat-mini-lbl">{t.statPl}</span>
                  </span>
                  <span className="stat-mini">
                    <span className="stat-mini-val">{stats.won}</span>
                    <span className="stat-mini-lbl">{t.statW}</span>
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {filteredTeams.length === 0 && (
        <div className="no-matches-found mt-4">
          <Users size={48} className="text-muted mb-2" />
          <h3>{t.noTeamsMatch}</h3>
          <p>{t.noTeamsMatchSub}</p>
        </div>
      )}

      {selectedTeam && (
        <TeamMatchesModal
          team={selectedTeam}
          schedule={selectedSchedule}
          getTeamColor={getTeamColor}
          t={t}
          onClose={() => setSelectedTeam(null)}
        />
      )}
    </div>
  );
}

export default PublicTeams;
