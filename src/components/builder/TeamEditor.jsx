import { useState } from 'react';
import { Users, Plus, Trash2, Camera, Upload } from 'lucide-react';
import { supabase } from '../../supabase';
import { resolveTeamPhoto } from '../../tournamentData';
import { isWithdrawn } from '../../standings';
import PhotoWithFallback from '../PhotoWithFallback';

function TeamEditor({ teams = [], onAddTeam, onDeleteTeam, onUpdateTeam, onUploadPhoto }) {
  const [name, setName] = useState('');
  const [logoColor, setLogoColor] = useState('#2563eb');
  const [player1, setPlayer1] = useState('');
  const [player2, setPlayer2] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [uploadingTeamId, setUploadingTeamId] = useState('');
  const [photoError, setPhotoError] = useState('');

  // Handle adding a new team
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddTeam(name.trim(), logoColor, {
      player1: player1.trim(),
      player2: player2.trim(),
      photo: ''
    });
    setName('');
    setPlayer1('');
    setPlayer2('');
  };

  const handlePhotoUpload = async (teamId, file) => {
    if (!file) return;
    setPhotoError('');
    setUploadingTeamId(teamId);

    try {
      const objectPath = await onUploadPhoto(teamId, file);
      onUpdateTeam(teamId, { photo: objectPath });
    } catch (error) {
      setPhotoError(error.message || 'Impossibile caricare la foto.');
    } finally {
      setUploadingTeamId('');
    }
  };

  const withdrawnCount = teams.filter(isWithdrawn).length;
  const ineligibleCount = teams.filter(t => !isWithdrawn(t) && t.playoffEligible === false).length;

  // Filtered teams list
  const filteredTeams = teams.filter(t => {
    const matchesSearch = t.name.toLowerCase().includes(searchFilter.toLowerCase()) ||
      (t.player1 || '').toLowerCase().includes(searchFilter.toLowerCase()) ||
      (t.player2 || '').toLowerCase().includes(searchFilter.toLowerCase());
    if (!matchesSearch) return false;
    if (statusFilter === 'withdrawn') return isWithdrawn(t);
    if (statusFilter === 'ineligible') return !isWithdrawn(t) && t.playoffEligible === false;
    return true;
  });

  return (
    <div className="team-editor-container">
      {/* Header */}
      <div className="card-header-banner">
        <div>
          <h3><Users className="inline-icon mr-2 text-primary" /> Gestione Squadre, Giocatori e Foto</h3>
          <p className="subtitle">
            Qui puoi modificare i nomi delle squadre, i dettagli dei 2 giocatori (Player 1 e Player 2) e caricare le foto ufficiali.
          </p>
        </div>
      </div>

      {/* Form: Add New Team */}
      <div className="card mb-4">
        <div className="card-header">
          <h4>Aggiungi Nuova Squadra</h4>
        </div>
        <div className="card-body">
          <form onSubmit={handleSubmit} className="admin-form">
            <div className="form-grid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 2fr 2fr 1fr', gap: '12px', alignItems: 'flex-end' }}>
              <div>
                <label>Nome Squadra</label>
                <input 
                  type="text" 
                  value={name} 
                  onChange={(e) => setName(e.target.value)} 
                  placeholder="Es. I Campioni" 
                  required 
                />
              </div>
              <div>
                <label>Colore</label>
                <input 
                  type="color" 
                  value={logoColor} 
                  onChange={(e) => setLogoColor(e.target.value)} 
                  style={{ padding: '2px', height: '40px', width: '100%', cursor: 'pointer' }}
                />
              </div>
              <div>
                <label>Giocatore 1 (Nome e cognome)</label>
                <input 
                  type="text" 
                  value={player1} 
                  onChange={(e) => setPlayer1(e.target.value)} 
                  placeholder="Nome Cognome"
                />
              </div>
              <div>
                <label>Giocatore 2 (Nome e cognome)</label>
                <input 
                  type="text" 
                  value={player2} 
                  onChange={(e) => setPlayer2(e.target.value)} 
                  placeholder="Nome Cognome"
                />
              </div>
              <div>
                <button type="submit" className="success-btn" style={{ width: '100%', height: '40px' }}>
                  <Plus size={16} /> Aggiungi
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Search & Status Filter Bar for Teams */}
      <div className="search-bar-wrap mb-3" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <input 
          type="text" 
          placeholder="Cerca squadra o giocatore..."
          value={searchFilter}
          onChange={e => setSearchFilter(e.target.value)}
          style={{ maxWidth: '340px', padding: '10px 14px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
        />
        <div className="team-filter-pills" role="group" aria-label="Filtro stato partecipazione">
          <button type="button" className={`team-filter-pill ${statusFilter === 'all' ? 'active' : ''}`} onClick={() => setStatusFilter('all')}>
            Tutte ({teams.length})
          </button>
          <button type="button" className={`team-filter-pill ${statusFilter === 'ineligible' ? 'active' : ''}`} onClick={() => setStatusFilter('ineligible')}>
            Fuori playoff ({ineligibleCount})
          </button>
          <button type="button" className={`team-filter-pill ${statusFilter === 'withdrawn' ? 'active' : ''}`} onClick={() => setStatusFilter('withdrawn')}>
            Ritirate ({withdrawnCount})
          </button>
        </div>
        <span className="text-muted font-semibold">
          Squadre visibili: {filteredTeams.length} di {teams.length}
        </span>
      </div>

      {photoError && <p className="builder-login-error" role="alert">{photoError}</p>}

      {/* Teams Grid with Photo Uploaders */}
      <div className="admin-teams-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 350px), 1fr))', gap: '16px' }}>
        {filteredTeams.map((t, idx) => {
          const withdrawn = isWithdrawn(t);
          const ineligible = !withdrawn && t.playoffEligible === false;
          return (
          <div
            key={t.id || idx}
            className={`card team-admin-card${withdrawn ? ' is-withdrawn' : ''}${ineligible ? ' is-ineligible' : ''}`}
            style={{ borderLeft: `6px solid ${withdrawn ? '#94a3b8' : t.logoColor || '#3b82f6'}` }}
          >
            <div className="card-body">
              {(withdrawn || ineligible) && (
                <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
                  {withdrawn && <span className="participation-badge is-withdrawn" style={{ marginLeft: 0 }}>Ritirata</span>}
                  {ineligible && <span className="participation-badge is-ineligible" style={{ marginLeft: 0 }}>Fuori playoff</span>}
                </div>
              )}
              {/* Photo Area */}
              <div style={{ display: 'flex', gap: '14px', marginBottom: '14px', alignItems: 'center' }}>
                <div style={{ position: 'relative', width: '90px', height: '90px', flexShrink: 0, borderRadius: '8px', overflow: 'hidden', border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <PhotoWithFallback key={t.photo || ''} src={resolveTeamPhoto(t.photo, supabase)} alt={t.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }}>
                    <div style={{ textAlign: 'center', color: '#94a3b8' }}>
                      <Camera size={26} />
                      <div style={{ fontSize: '10px', marginTop: '2px' }}>No foto</div>
                    </div>
                  </PhotoWithFallback>
                </div>

                <div style={{ flex: 1 }}>
                  <label className="file-upload-btn-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#0284c7', color: '#fff', padding: '7px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                    {uploadingTeamId === t.id ? 'Caricamento…' : <><Upload size={14} /> Carica Foto</>}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      style={{ display: 'none' }}
                      disabled={uploadingTeamId === t.id}
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          handlePhotoUpload(t.id, e.target.files[0]);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {t.photo && (
                    <button 
                      onClick={() => onUpdateTeam(t.id, { photo: '' })}
                      style={{ display: 'block', marginTop: '6px', background: 'transparent', border: 'none', color: '#ef4444', fontSize: '11px', cursor: 'pointer', padding: 0 }}
                    >
                      Rimuovi foto
                    </button>
                  )}
                </div>
              </div>

              {/* Team Details Inputs */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>Nome Squadra:</label>
                  <input 
                    type="text" 
                    value={t.name} 
                    onChange={(e) => onUpdateTeam(t.id, { name: e.target.value })}
                    style={{ width: '100%', fontWeight: 'bold', fontSize: '14px', padding: '6px' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <div style={{ width: '60px' }}>
                    <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>Colore:</label>
                    <input 
                      type="color" 
                      value={t.logoColor || '#3b82f6'} 
                      onChange={(e) => onUpdateTeam(t.id, { logoColor: e.target.value })}
                      style={{ width: '100%', height: '32px', cursor: 'pointer', padding: 0 }}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>Giocatore 1 (P1):</label>
                    <input 
                      type="text" 
                      value={t.player1 || ''} 
                      placeholder="Nome Cognome"
                      onChange={(e) => onUpdateTeam(t.id, { player1: e.target.value })}
                      style={{ width: '100%', fontSize: '12px', padding: '6px' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>Giocatore 2 (P2):</label>
                  <input 
                    type="text" 
                    value={t.player2 || ''} 
                    placeholder="Nome Cognome"
                    onChange={(e) => onUpdateTeam(t.id, { player2: e.target.value })}
                    style={{ width: '100%', fontSize: '12px', padding: '6px' }}
                  />
                </div>
              </div>

              {/* Tournament participation: withdrawn / excluded from the final stage */}
              <fieldset style={{ marginTop: '12px', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <legend style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', padding: '0 4px' }}>Partecipazione al torneo</legend>
                <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '12px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={isWithdrawn(t)}
                    onChange={(e) => onUpdateTeam(t.id, { status: e.target.checked ? 'withdrawn' : undefined })}
                  />
                  <span>
                    <strong>Ritirata dal torneo</strong>
                    <span style={{ display: 'block', color: '#64748b', fontSize: '11px' }}>
                      Grigia e in fondo alla classifica; i risultati già giocati restano validi, le partite da giocare vengono annullate.
                    </span>
                  </span>
                </label>
                <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '12px', cursor: isWithdrawn(t) ? 'not-allowed' : 'pointer', opacity: isWithdrawn(t) ? 0.5 : 1 }}>
                  <input
                    type="checkbox"
                    checked={t.playoffEligible === false}
                    disabled={isWithdrawn(t)}
                    onChange={(e) => onUpdateTeam(t.id, { playoffEligible: e.target.checked ? false : undefined })}
                  />
                  <span>
                    <strong>Esclusa dalla fase finale</strong>
                    <span style={{ display: 'block', color: '#64748b', fontSize: '11px' }}>
                      Continua a giocare il girone con punti validi, ma non occupa un posto playoff: si qualifica la squadra successiva.
                    </span>
                  </span>
                </label>
                {(isWithdrawn(t) || t.playoffEligible === false) && (
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>Nota pubblica (facoltativa):</label>
                    <input
                      type="text"
                      maxLength={160}
                      value={t.statusNote || ''}
                      placeholder="Es. Non disponibile per la fase finale"
                      onChange={(e) => onUpdateTeam(t.id, { statusNote: e.target.value || undefined })}
                      style={{ width: '100%', fontSize: '12px', padding: '6px' }}
                    />
                  </div>
                )}
              </fieldset>

              {/* Actions Footer */}
              <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
                <button 
                  onClick={() => {
                    if (confirm(`Sei sicuro di voler eliminare la squadra ${t.name}?`)) {
                      onDeleteTeam(t.id);
                    }
                  }} 
                  className="danger-btn btn-sm"
                  style={{ padding: '4px 10px', fontSize: '11px' }}
                >
                  <Trash2 size={12} /> Elimina Squadra
                </button>
              </div>
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
}

export default TeamEditor;
