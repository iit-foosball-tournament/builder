import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Home,
  Calendar,
  Flame,
  Trophy,
  Users,
  BookOpen,
  Wrench,
  Eye
} from 'lucide-react';

import databaseFallback from './data/database_fallback.json';
import { translations } from './translations';
import { supabase, updatePasswordForSession } from './supabase';
import { parseInvitation, signOutInvitationSession } from './authInvitation';
import {
  cleanupAbandonedTeamPhotos,
  loadTournamentEditions,
  removeTeamPhotos,
  saveTournamentEdition,
  uploadTeamPhoto
} from './tournamentData';
import { initialTournamentState, tournamentDraftReducer } from './tournamentDraft';
import { computeStandings } from './standings';
import PublicHome from './components/public/PublicHome';
import PublicCalendar from './components/public/PublicCalendar';
import PublicResults from './components/public/PublicResults';
import PublicStandings from './components/public/PublicStandings';
import PublicTeams from './components/public/PublicTeams';
import PublicRules from './components/public/PublicRules';
import BuilderMain from './components/builder/BuilderMain';
import BuilderLogin from './components/builder/BuilderLogin';
import BuilderActivation from './components/builder/BuilderActivation';

import './App.css';

const isBuilderAvailable = import.meta.env.VITE_BUILDER !== 'false';

function App() {
  // Global language state (it / en), persisted in localStorage
  const [lang, setLang] = useState(() => {
    try {
      const savedLang = localStorage.getItem('iit_foosball_lang');
      if (savedLang === 'en' || savedLang === 'it') return savedLang;
    } catch (e) {
      console.warn('Could not read lang from localStorage:', e);
    }
    return 'it';
  });

  const t = translations[lang] || translations.it;

  const handleLanguageChange = (newLang) => {
    setLang(newLang);
    try {
      localStorage.setItem('iit_foosball_lang', newLang);
    } catch (e) {
      console.warn('Could not save lang to localStorage:', e);
    }
  };

  // Navigation tabs: 'home' | 'calendar' | 'results' | 'standings' | 'teams' | 'rules'
  const [activeTab, setActiveTab] = useState(() => {
    const hash = window.location.hash.replace('#/', '');
    if (['home', 'calendar', 'results', 'standings', 'teams', 'rules'].includes(hash)) {
      return hash;
    }
    return 'home';
  });

  // Builder mode toggle
  const [isBuilder, setIsBuilder] = useState(() => {
    return isBuilderAvailable && window.location.hash.startsWith('#/builder');
  });

  const [dataState, setDataState] = useState(() => initialTournamentState(
    Object.fromEntries(Object.entries(databaseFallback.editions || {}))
  ));
  const stateRef = useRef(dataState);
  const pendingPhotos = useRef(new Map());
  const busyRef = useRef(false);
  const authUserRef = useRef(null);
  const activationOwnerRef = useRef(null);
  const draftRestoredRef = useRef(false);
  const [invitation, setInvitation] = useState(() => isBuilderAvailable ? parseInvitation(window.location) : null);
  const [dataLoading, setDataLoading] = useState(Boolean(supabase));
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [session, setSession] = useState(null);
  const [activationNotice, setActivationNotice] = useState('');
  const needsPasswordSetup = session?.user?.user_metadata?.foosball_password_setup_required === true;
  const [authLoading, setAuthLoading] = useState(Boolean(supabase));
  const [editorAccess, setEditorAccess] = useState('checking');
  const { editions, dirty: isDirty, source: dataSource, error: dataLoadError } = dataState;
  const activeEditionYear = String(databaseFallback.activeEditionYear) in editions
    ? String(databaseFallback.activeEditionYear) : Object.keys(editions).sort().at(-1);
  const draftKey = useCallback((year) => `iit_foosball_draft_${year}`, []);
  const clearDraftBackup = useCallback((year = activeEditionYear) => {
    try { localStorage.removeItem(draftKey(year)); } catch { /* ignore */ }
  }, [activeEditionYear, draftKey]);

  const dispatchData = useCallback(action => {
    stateRef.current = tournamentDraftReducer(stateRef.current, action);
    setDataState(stateRef.current);
  }, []);

  const clearPendingPhotos = useCallback(() => {
    for (const url of pendingPhotos.current.keys()) URL.revokeObjectURL(url);
    pendingPhotos.current.clear();
  }, []);

  const refreshCloud = useCallback(async (discard = false, checkRevision = false) => {
    if (!supabase) return;
    try {
      const identity = authUserRef.current;
      const result = await loadTournamentEditions(supabase, checkRevision ? stateRef.current.savedRevisions : undefined);
      const canDiscard = discard && identity === authUserRef.current;
      if (result) dispatchData({ type: 'loaded', result, discard: canDiscard });
      else dispatchData({ type: 'error', message: '' });
      if (canDiscard) clearPendingPhotos();
      return true;
    } catch (error) {
      dispatchData({ type: 'error', message: error.message });
      return false;
    } finally {
      setDataLoading(false);
    }
  }, [dispatchData, clearPendingPhotos]);

  // Restore an unsaved draft recovered from browser storage (once, after the cloud has loaded).
  useEffect(() => {
    if (dataState.source !== 'cloud' || dataState.dirty || draftRestoredRef.current) return;
    draftRestoredRef.current = true;
    const year = activeEditionYear;
    let raw;
    try { raw = localStorage.getItem(draftKey(year)); } catch { return; }
    if (!raw) return;
    try {
      const stored = JSON.parse(raw);
      if (!stored || String(stored.year) !== year || !stored.edition) return;
      const cleaned = {
        ...stored.edition,
        teams: (stored.edition.teams || []).map((t) => (t.photo && t.photo.startsWith('blob:') ? { ...t, photo: '' } : t)),
      };
      dispatchData({ type: 'restore', year, edition: cleaned });
      queueMicrotask(() => {
        setSaveMessage('Bozza non salvata ripristinata dal browser: premi Salva per pubblicarla.');
        setSaveError(false);
      });
    } catch { /* ignore corrupt payload */ }
  }, [dataState.source, dataState.dirty, activeEditionYear, dispatchData, draftKey]);

  // Persist the dirty draft to localStorage (debounced) so an accidental reload/close loses nothing.
  useEffect(() => {
    if (!dataState.dirty) return;
    const year = activeEditionYear;
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(draftKey(year), JSON.stringify({ year, edition: dataState.editions[year] })); }
      catch { /* quota exceeded: keep the draft in memory only */ }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [dataState.dirty, dataState.editions, activeEditionYear, draftKey]);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#/', '');
      setIsBuilder(isBuilderAvailable && hash.startsWith('builder'));
      if (!hash.startsWith('builder')) setInvitation(null);
      if (['home', 'calendar', 'results', 'standings', 'teams', 'rules'].includes(hash)) setActiveTab(hash);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    const refresh = () => { if (active) void refreshCloud(false, true); };
    refresh();
    const channel = supabase.channel('tournament-editions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_editions' }, refresh)
      .subscribe();
    // Re-fetch after sleeping/reconnecting, and as a fallback if Realtime is unavailable.
    const interval = window.setInterval(() => { if (!document.hidden) refresh(); }, 60000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
      void supabase.removeChannel(channel);
    };
  }, [refreshCloud]);

  useEffect(() => {
    const protectDraft = event => {
      if (!stateRef.current.dirty && !busyRef.current && !activationOwnerRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', protectDraft);
    return () => window.removeEventListener('beforeunload', protectDraft);
  }, []);

  useEffect(() => () => clearPendingPhotos(), [clearPendingPhotos]);

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    let authEventReceived = false;
    const applySession = nextSession => {
      if (!active) return;
      const userId = nextSession?.user.id || null;
      if (authUserRef.current !== userId) {
        dispatchData({ type: 'discard' });
        clearPendingPhotos();
        setSaveMessage('');
        setEditorAccess('checking');
        if (activationOwnerRef.current && activationOwnerRef.current !== userId) {
          activationOwnerRef.current = null;
          setInvitation(null);
        }
      }
      authUserRef.current = userId;
      setSession(nextSession);
      setAuthLoading(false);
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authEventReceived = true;
      applySession(nextSession);
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) console.warn('Session restore failed:', error.message);
      if (!authEventReceived) applySession(data?.session || null);
    }).catch(() => { if (!authEventReceived) applySession(null); });
    return () => { active = false; subscription.unsubscribe(); };
  }, [dispatchData, clearPendingPhotos]);

  useEffect(() => {
    if (!isBuilder || !supabase || !session) return undefined;
    let active = true;
    supabase.rpc('is_tournament_editor').then(({ data, error }) => {
      if (!active) return;
      setEditorAccess(error ? 'error' : data === true ? 'allowed' : 'denied');
      if (!error && data === true) {
        void cleanupAbandonedTeamPhotos(supabase).catch(() => console.warn('Pulizia delle foto abbandonate rinviata.'));
      }
    }).catch(() => { if (active) setEditorAccess('error'); });
    return () => { active = false; };
  }, [isBuilder, session]);

  const demoParam = import.meta.env.DEV
    && !isBuilder
    && typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('demo')
    : null;
  const demoIneligibleCount = demoParam && /^\d+$/.test(demoParam) ? Math.max(0, Number(demoParam)) : 0;
  const isDemoPreview = demoIneligibleCount > 0;

  const currentEdition = useMemo(() => {
    const visible = isBuilder ? dataState.editions : dataState.savedEditions;
    const base = visible[activeEditionYear] || { name: '', teams: [], matches: [] };
    if (!isDemoPreview || !Array.isArray(base.teams) || base.teams.length === 0) return base;
    const teams = base.teams.map(t => ({ ...t }));
    const gone = teams.find(t => /tigrillas/i.test(t.name)) || teams[teams.length - 1];
    if (gone) gone.status = 'withdrawn';
    // Flag FC PRESI A CASO first, then (if ?demo=N with N>1) the highest-ranked active teams.
    let remaining = demoIneligibleCount;
    const fc = teams.find(t => t !== gone && /presi a caso/i.test(t.name));
    if (fc && remaining > 0) {
      fc.playoffEligible = false;
      fc.statusNote = fc.statusNote || 'Non potrà giocare la fase finale.';
      remaining -= 1;
    }
    if (remaining > 0) {
      const ranked = computeStandings(teams, base.matches || []);
      for (const row of ranked) {
        if (remaining <= 0) break;
        const target = teams.find(t => t.name === row.name);
        if (!target || target === gone || target.playoffEligible === false) continue;
        target.playoffEligible = false;
        target.statusNote = target.statusNote || 'Esclusa nella simulazione locale.';
        remaining -= 1;
      }
    }
    return { ...base, teams };
  }, [dataState, activeEditionYear, isBuilder, isDemoPreview, demoIneligibleCount]);

  // Helper to resolve team name and color
  const getTeamName = (teamIdOrName) => {
    if (!teamIdOrName) return 'TBD';
    const found = (currentEdition.teams || []).find(t => 
      t.id === teamIdOrName || t.name.toLowerCase() === String(teamIdOrName).toLowerCase()
    );
    return found ? found.name : teamIdOrName;
  };

  const getTeamColor = (teamIdOrName) => {
    if (!teamIdOrName) return '#94a3b8';
    const found = (currentEdition.teams || []).find(t => 
      t.id === teamIdOrName || t.name.toLowerCase() === String(teamIdOrName).toLowerCase()
    );
    return found?.logoColor || '#3b82f6';
  };

  // Official Standings Calculation (see standings.js for withdrawn / playoff-ineligible rules)
  const standings = useMemo(
    () => computeStandings(currentEdition.teams || [], currentEdition.matches || []),
    [currentEdition]
  );

  const handleTabChange = (tab) => {
    if (invitation || needsPasswordSetup) return;
    setActiveTab(tab);
    window.location.hash = `#/${tab}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateEdition = update => {
    if (busyRef.current || editorAccess !== 'allowed') return;
    dispatchData({ type: 'edit', year: activeEditionYear, update });
    const used = new Set(Object.values(stateRef.current.editions).flatMap(edition => edition.teams.map(team => team.photo)));
    for (const url of pendingPhotos.current.keys()) {
      if (!used.has(url)) {
        URL.revokeObjectURL(url);
        pendingPhotos.current.delete(url);
      }
    }
    setSaveMessage('');
    setSaveError(false);
  };

  // Keep selected files in this browser until the editor explicitly presses Save.
  const handleUploadPhoto = (teamId, file) => {
    if (busyRef.current) throw new Error('Attendi la fine del salvataggio.');
    if (!file || file.size <= 0 || file.size > 5 * 1024 * 1024) throw new Error('Scegli una foto non vuota fino a 5 MB.');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Usa JPG, PNG o WebP.');
    const url = URL.createObjectURL(file);
    pendingPhotos.current.set(url, { file, teamId });
    return url;
  };

  const handleSave = async () => {
    if (!supabase || !session || busyRef.current || editorAccess !== 'allowed') return;
    const snapshot = stateRef.current;
    if (snapshot.error || snapshot.source !== 'cloud') {
      setSaveMessage('Riprova la lettura dei dati online prima di salvare.');
      setSaveError(true);
      return;
    }
    const year = activeEditionYear;
    const userId = session.user.id;
    const edition = structuredClone(snapshot.editions[year]);
    // A played match (with a result) MUST have a date before saving.
    const missingDateMatches = (edition.matches || []).filter(m =>
      m.status === 'played' &&
      (m.score1 !== null && m.score1 !== undefined) &&
      (m.score2 !== null && m.score2 !== undefined) &&
      !String(m.date || '').trim()
    );
    if (missingDateMatches.length > 0) {
      setSaveMessage(`Non puoi salvare: ${missingDateMatches.length} partita/e giocata/e senza data. Nella tab "Risultati & Partite" la data di ogni partita con risultato è evidenziata in rosso: impostala per poter salvare.`);
      setSaveError(true);
      return;
    }
    const selectedPhotos = new Map(pendingPhotos.current);
    const uploaded = [];
    busyRef.current = true;
    setIsSaving(true);
    setSaveMessage('');
    setSaveError(false);
    let committed = false;
    try {
      for (const team of edition.teams) {
        if (!team.photo?.startsWith('blob:')) continue;
        const selected = selectedPhotos.get(team.photo);
        if (!selected) throw new Error('Seleziona di nuovo la foto prima di salvare.');
        if (authUserRef.current !== userId) throw new Error('La sessione è cambiata. Accedi di nuovo.');
        const path = await uploadTeamPhoto(supabase, team.id, selected.file);
        uploaded.push(path);
        team.photo = path;
      }
      if (authUserRef.current !== userId) throw new Error('La sessione è cambiata. Accedi di nuovo.');
      const revision = await saveTournamentEdition(supabase, {
        year, edition, expectedRevision: snapshot.revisions[year]
      });
      committed = true;
      clearDraftBackup(year);
      if (authUserRef.current === userId) {
        dispatchData({ type: 'saved', year, edition, revision });
        clearPendingPhotos();
        setSaveMessage('Salvato online: il sito pubblico si aggiorna automaticamente.');
      } else {
        await refreshCloud();
      }
      // Auto-reload the online data after saving so the admin always sees the latest state
      // (including edits made by other editors) without having to reload manually.
      await refreshCloud(true);
      const currentPhotos = new Set(Object.values(stateRef.current.savedEditions).flatMap(item => item.teams.map(team => team.photo)));
      const obsolete = snapshot.savedEditions[year].teams.map(team => team.photo).filter(path => path && !currentPhotos.has(path));
      try {
        await removeTeamPhotos(supabase, obsolete);
      } catch {
        setSaveMessage('Dati salvati online. Pulizia delle vecchie foto non riuscita.');
      }
    } catch (error) {
      setSaveMessage(error.message || 'Salvataggio non riuscito. Riprova.');
      setSaveError(true);
    } finally {
      if (!committed && uploaded.length) {
        try { await removeTeamPhotos(supabase, uploaded); }
        catch { console.warn('Pulizia foto non completata.'); }
      }
      busyRef.current = false;
      setIsSaving(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase || busyRef.current) return;
    if (stateRef.current.dirty && !confirm('Uscire e scartare le modifiche non salvate?')) return;
    const { error } = await supabase.auth.signOut();
    clearDraftBackup();
    if (error) {
      setSaveMessage('Non è stato possibile uscire: riprova.');
      setSaveError(true);
    }
  };

  return (
    <div className="app-container">
      {/* Top Header */}
      <header className="main-header">
        <div className="header-logo-group" onClick={() => handleTabChange('home')} style={{ cursor: 'pointer' }}>
          <img src={`${import.meta.env.BASE_URL}logo_foosball.svg`} alt="IIT Foosball Logo" className="header-foosball-logo" />
          <div className="header-titles">
            <h1 className="header-main-title">{t.tournamentTitle}</h1>
            <p className="header-sub-title">{t.tournamentSubTitle}</p>
          </div>
          <img src={`${import.meta.env.BASE_URL}logo_iit.svg`} alt="IIT Logo" className="header-iit-logo" />
        </div>

        {/* Header Right Actions: Language Switcher + Builder Switch */}
        <div className="header-right-actions">
          {/* Global Language Switcher */}
          <div className="global-lang-switch">
            <button 
              className={`lang-toggle-btn ${lang === 'it' ? 'active' : ''}`}
              onClick={() => handleLanguageChange('it')}
              title="Italiano"
            >
              🇮🇹 IT
            </button>
            <button 
              className={`lang-toggle-btn ${lang === 'en' ? 'active' : ''}`}
              onClick={() => handleLanguageChange('en')}
              title="English"
            >
              🇬🇧 EN
            </button>
          </div>

          {/* Builder Admin Switch */}
          {isBuilderAvailable && (
            <div className="header-admin-action">
              {isBuilder ? (
                <button 
                  className="cta-btn primary-btn btn-sm"
                  onClick={() => { setIsBuilder(false); window.location.hash = '#/home'; }}
                  disabled={isSaving || Boolean(invitation) || needsPasswordSetup}
                >
                  <Eye size={14} /> {t.backToPublic}
                </button>
              ) : (
                <button 
                  className="cta-btn outline-btn btn-sm"
                  onClick={() => { setIsBuilder(true); window.location.hash = `#/builder`; }}
                  title="Accedi al pannello per aggiornare partite, classifiche e foto"
                >
                  <Wrench size={14} /> {t.builderBtn}
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main View Router */}
      {isBuilder ? (
        /* ==================== BUILDER VIEW ==================== */
        !supabase ? (
          <main className="builder-access-wrap">
            <section className="builder-access-card">
              <h2>Salvataggio cloud non configurato</h2>
              <p>Il pannello resta disattivato finché non è collegato al database condiviso.</p>
            </section>
          </main>
        ) : authLoading || dataLoading ? (
          <BuilderLogin client={supabase} checkingSession />
        ) : invitation || (needsPasswordSetup && editorAccess === 'allowed') ? (
          <BuilderActivation
            key={invitation?.tokenHash || session?.user?.id || 'invalid'}
            client={supabase}
            invitation={invitation}
            resumeUser={!invitation && needsPasswordSetup ? session.user : null}
            updateForSession={updatePasswordForSession}
            onRecipientVerified={recipient => {
              if (authUserRef.current !== recipient.id) return false;
              activationOwnerRef.current = recipient.id;
              return true;
            }}
            onComplete={async recipient => {
              activationOwnerRef.current = null;
              await signOutInvitationSession(supabase, recipient.id);
              setActivationNotice('Password impostata. Accedi con la tua email e la nuova password.');
              setInvitation(null);
              setIsBuilder(true);
              window.history.replaceState(window.history.state, '', `${window.location.pathname}#/builder`);
            }}
            onCancel={() => {
              activationOwnerRef.current = null;
              setInvitation(null);
            }}
          />
        ) : !session ? (
          <BuilderLogin client={supabase} notice={activationNotice} />
        ) : editorAccess === 'checking' ? (
          <BuilderLogin client={supabase} checkingSession />
        ) : editorAccess !== 'allowed' ? (
          <main className="builder-access-wrap">
            <section className="builder-access-card" role="alert">
              <span className="badge badge-accent">Area riservata</span>
              <h2>Account non abilitato</h2>
              <p>Il tuo account può accedere ma non è stato autorizzato a modificare i dati del torneo.</p>
              {editorAccess === 'error' && <p>Non è stato possibile verificare i permessi. Riprova più tardi.</p>}
              <button className="cta-btn outline-btn" onClick={handleSignOut}>Esci</button>
            </section>
          </main>
        ) : (
          <BuilderMain
            editions={editions}
            activeEditionYear={activeEditionYear}
            onUpdateEdition={handleUpdateEdition}
            onUploadPhoto={handleUploadPhoto}
            onSave={handleSave}
            onSignOut={handleSignOut}
            saveError={saveError}
            standings={standings}
            isDirty={isDirty}
            isSaving={isSaving}
            saveMessage={saveMessage}
            dataLoadError={dataLoadError}
            t={t}
            lang={lang}
          />
        )
      ) : (
        /* ==================== PUBLIC SITE VIEW ==================== */
        <main className="public-content-wrap">
          {isDemoPreview && (
            <div className="cloud-fallback-banner" role="status" style={{ background: '#fffbeb', borderColor: '#fcd34d', color: '#92400e', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span>
                Anteprima locale demo ({demoIneligibleCount} fuori playoff + 1 squadra ritirata simulate solo nel browser, nessuna modifica su Supabase).
              </span>
              <button
                className="cta-btn outline-btn btn-sm"
                onClick={() => {
                  const url = new URL(window.location.href);
                  url.searchParams.delete('demo');
                  window.location.href = url.toString();
                }}
              >
                Mostra dati reali
              </button>
            </div>
          )}
          {supabase && dataLoadError && (
            <div className="cloud-fallback-banner" role="status">
              {dataSource === 'cloud' ? 'Aggiornamento non riuscito: mostro gli ultimi dati letti.' : 'Dati cloud non disponibili: mostro la copia locale.'}
              <button className="cta-btn outline-btn btn-sm" onClick={() => refreshCloud()}>Riprova</button>
            </div>
          )}
          {/* Navigation Bar */}
          <nav className="public-navbar">
            <div className="nav-tabs-list">
              <button 
                className={`nav-tab-btn ${activeTab === 'home' ? 'active' : ''}`}
                onClick={() => handleTabChange('home')}
              >
                <Home size={17} /> <span>{t.navHome}</span>
              </button>
              <button 
                className={`nav-tab-btn ${activeTab === 'calendar' ? 'active' : ''}`}
                onClick={() => handleTabChange('calendar')}
              >
                <Calendar size={17} /> <span>{t.navCalendar}</span>
              </button>
              <button 
                className={`nav-tab-btn ${activeTab === 'results' ? 'active' : ''}`}
                onClick={() => handleTabChange('results')}
              >
                <Flame size={17} /> <span>{t.navResults}</span>
              </button>
              <button 
                className={`nav-tab-btn ${activeTab === 'standings' ? 'active' : ''}`}
                onClick={() => handleTabChange('standings')}
              >
                <Trophy size={17} /> <span>{t.navStandings}</span>
              </button>
              <button 
                className={`nav-tab-btn ${activeTab === 'teams' ? 'active' : ''}`}
                onClick={() => handleTabChange('teams')}
              >
                <Users size={17} /> <span>{t.navTeams}</span>
              </button>
              <button 
                className={`nav-tab-btn ${activeTab === 'rules' ? 'active' : ''}`}
                onClick={() => handleTabChange('rules')}
              >
                <BookOpen size={17} /> <span>{t.navRules}</span>
              </button>
            </div>
          </nav>

          {/* Tab Views */}
          <div className="tab-render-container">
            {activeTab === 'home' && (
              <PublicHome 
                edition={currentEdition}
                getTeamName={getTeamName}
                getTeamColor={getTeamColor}
                standings={standings}
                onNavigateTab={handleTabChange}
                t={t}
                lang={lang}
              />
            )}

            {activeTab === 'calendar' && (
              <PublicCalendar 
                edition={currentEdition}
                getTeamName={getTeamName}
                getTeamColor={getTeamColor}
                t={t}
                lang={lang}
              />
            )}

            {activeTab === 'results' && (
              <PublicResults 
                edition={currentEdition}
                getTeamName={getTeamName}
                getTeamColor={getTeamColor}
                t={t}
                lang={lang}
              />
            )}

            {activeTab === 'standings' && (
              <PublicStandings 
                edition={currentEdition}
                standings={standings}
                getTeamName={getTeamName}
                getTeamColor={getTeamColor}
                t={t}
                lang={lang}
              />
            )}

            {activeTab === 'teams' && (
              <PublicTeams 
                edition={currentEdition}
                standings={standings}
                getTeamColor={getTeamColor}
                t={t}
              />
            )}

            {activeTab === 'rules' && (
              <PublicRules 
                lang={lang}
                setLang={handleLanguageChange}
                t={t}
              />
            )}
          </div>
        </main>
      )}

      {/* Footer */}
      <footer className="main-footer">
        <div className="footer-content">
          <p>{t.footerCopyright}</p>
          <p className="footer-subtext">{t.footerLocation}</p>
          <div className="footer-links">
            <span onClick={() => handleTabChange('rules')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>
              {t.footerRulesLink}
            </span>
            <span>·</span>
            <a href="mailto:filippo.drago@iit.it,simone.nitti@iit.it,calogero.boscarini@iit.it">
              {t.footerContactLink}
            </a>

          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
