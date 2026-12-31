'use strict';
/* ============================================================
   Single place for branding, API key and product constants.
   ============================================================ */
window.SGW = window.SGW || {};

SGW.config = {
  brand: {
    name: 'GameOVault',
    mark: 'G',
    tagline: 'Discover your next obsession',
  },
  api: {
    key: '313d29dcc3124954aef59777cc5db9ca',
    base: 'https://api.rawg.io/api',
    keyStorage: 'sgw_api_key',
  },
  pageSize: 24,
  storage: {
    key: 'sgw_data_v2',
    journalFallback: 'sgw_journal_v1',
    backupPrefix: 'sgw_backup_',
    exportFormat: 'gameovault-export',
    exportVersion: 2,
  },
  defaultAccent: 'amber',
  accents: ['amber', 'lime', 'teal', 'violet', 'ember'],
  statuses: [
    { id: 'want', label: 'Want to Play', short: 'Want to Play', color: '#6fb1ff' },
    { id: 'playing', label: 'Playing', short: 'Playing', color: '#e2a45b' },
    { id: 'completed', label: 'Completed', short: 'Completed', color: '#8bd450' },
    { id: 'dropped', label: 'Dropped', short: 'Dropped', color: '#d07a45' },
  ],
  platformsShort: {
    pc: 'PC', playstation: 'PS', xbox: 'XBX', ios: 'iOS', android: 'AND',
    'apple-macintosh': 'Mac', linux: 'LNX', nintendo: 'NSW', web: 'Web',
  },
  /* Platform ids used for the "Popular on consoles & PC" home rail. */
  popularPlatformIds: '4,187,18,1,186,7',

  /* Mood options for the Play Session Assistant. Genres are matched by RAWG slug. */
  moods: [
    { id: 'any', label: 'Any mood', emoji: '🎲' },
    { id: 'fierce', label: 'Fierce and action-packed', emoji: '⚔️', genres: ['action', 'fighting', 'shooter'], tags: ['hack and slash', 'fast', 'difficult'] },
    { id: 'thinky', label: 'Thinky and tactical', emoji: '🧠', genres: ['strategy', 'puzzle', 'card', 'board-games', 'educational'], tags: ['turn-based strategy', 'puzzle'] },
    { id: 'chill', label: 'Chill and relaxing', emoji: '😌', genres: ['casual', 'simulation', 'indie'], tags: ['relaxing', 'cute', 'family friendly'] },
    { id: 'story', label: 'Story-driven', emoji: '📖', genres: ['adventure', 'role-playing-games-rpg'], tags: ['story rich', 'atmospheric', 'narrative'] },
    { id: 'explore', label: 'Explore and wander', emoji: '🗺️', genres: ['adventure', 'role-playing-games-rpg'], tags: ['open world', 'exploration'] },
    { id: 'compete', label: 'Competitive', emoji: '🏆', genres: ['sports', 'racing', 'fighting', 'shooter'], tags: ['multiplayer', 'competitive', 'esports'] },
    { id: 'spooky', label: 'Spooky and tense', emoji: '👻', genres: [], tags: ['horror', 'survival', 'dark'] },
  ],

  quickies: [
    { key: 'critics', emoji: '🏅', title: 'Critic picks', sub: 'Metacritic 80+ from recent years', params: { ordering: '-metacritic', metacritic: '80,100', dates: '2021-01-01,2026-12-31' } },
    { key: 'deepcuts', emoji: '🕰️', title: 'Deep cuts', sub: 'Older games still rated highly', params: { ordering: '-rating', dates: '1998-01-01,2012-12-31' } },
    { key: 'free', emoji: '💸', title: 'Free to play', sub: 'Popular free-to-play games', params: { tags: 'free-to-play', ordering: '-added' } },
    { key: 'fire', emoji: '🔥', title: 'On fire', sub: 'Most added to RAWG recently', params: { ordering: '-added' } },
  ],

  nav: [
    { key: 'home', href: '#/', label: 'Home' },
    { key: 'explore', href: '#/explore', label: 'Explore' },
    { key: 'library', href: '#/library', label: 'My Library' },
    { key: 'collections', href: '#/collections', label: 'Collections' },
    { key: 'insights', href: '#/insights', label: 'Gaming Insights' },
    { key: 'radar', href: '#/radar', label: 'Release Radar' },
    { key: 'journal', href: '#/journal', label: 'Gaming Journal' },
    { key: 'tools', href: '#/tools', label: 'Play Tools' },
    { key: 'profile', href: '#/profile', label: 'Profile & Settings' },
  ],

  /* Personal achievements. Each one is calculated from local user data only. */
  achievements: [
    { id: 'first-steps', name: 'First Steps', desc: 'Add your first game to the library', icon: '👟', target: 1, progress: (c) => c.total },
    { id: 'explorer', name: 'Explorer', desc: 'Save 10 games', icon: '🧭', target: 10, progress: (c) => c.total },
    { id: 'collector', name: 'Game Collector', desc: 'Save 50 games', icon: '🗃️', target: 50, progress: (c) => c.total },
    { id: 'finisher', name: 'The Finisher', desc: 'Complete 5 games', icon: '🏁', target: 5, progress: (c) => c.completed },
    { id: 'completionist', name: 'Completionist', desc: 'Complete 20 games', icon: '🏆', target: 20, progress: (c) => c.completed },
    { id: 'genre-hopper', name: 'Genre Hopper', desc: 'Complete games from 5 different genres', icon: '🌈', target: 5, progress: (c) => c.completedGenres },
    { id: 'backlog-slayer', name: 'Backlog Slayer', desc: 'Complete 5 games from your backlog', icon: '⚔️', target: 5, progress: (c) => c.backlogCompleted },
    { id: 'critic', name: 'The Critic', desc: 'Give a personal rating to 5 games', icon: '⭐', target: 5, progress: (c) => c.ratedCount },
    { id: 'marathon', name: 'Marathon Runner', desc: 'Record 50 hours of play', icon: '⏱️', target: 50, progress: (c) => Math.floor(c.recordedHours) },
    { id: 'curator', name: 'Curator', desc: 'Create a collection with 3 or more games', icon: '📚', target: 1, progress: (c) => c.collectionsWith3 },
    { id: 'storyteller', name: 'Storyteller', desc: 'Write 3 journal entries', icon: '✍️', target: 3, progress: (c) => c.journalCount },
  ],
};

SGW.statusById = {};
SGW.config.statuses.forEach((s) => { SGW.statusById[s.id] = s; });
SGW.config.statusById = SGW.statusById;
