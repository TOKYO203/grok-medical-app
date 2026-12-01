/**
 * Conversation journal — a left-sidebar global panel that lists the sessions
 * known to the Harness and renders the durable transcript of one selected
 * session. Read-only: it retains a session to observe its event window and
 * never appends to the log.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-conversation-journal',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'conversationJournal'
    const PANEL_ID = 'conversation-journal'
    // A distinct retain source keeps this panel's reference visible in retain info.
    const RETAIN_SOURCE = 'conversation-journal'

    const en = {
      'panel.label': 'Journal',
      'panel.title': 'Conversation journal',
      'panel.subtitle': 'Every session, without leaving the panel.',
      'action.new': 'New conversation',
      'action.open': 'Open',
      'action.back': 'Back to sessions',
      'action.retry': 'Retry',
      'action.refresh': 'Refresh',
      'action.loadOlder': 'Load older history',
      'action.loadingOlder': 'Loading…',
      'action.history': 'History',
      'action.clearSearch': 'Clear the search',
      'search.placeholder': 'Filter conversations',
      'search.empty': 'No conversation matches this filter.',
      'list.empty': 'No conversations yet',
      'list.emptyHint': 'Start a conversation and it will appear here.',
      'list.countLabel': 'conversations',
      'list.oneConversation': 'conversation',
      'list.subagent': 'Subagent',
      'list.running': 'Running',
      'session.untitled': 'Untitled session',
      'detail.emptyTitle': 'Choose a conversation',
      'detail.emptyHint': 'Pick a session on the left to read its transcript. Nothing is modified.',
      'detail.loading': 'Reading the session journal…',
      'detail.error': 'This session could not be read.',
      'detail.noMessages': 'No message is available in the loaded window.',
      'detail.partial': 'Older history is not loaded yet.',
      'detail.partialShort': 'Partial history',
      'detail.messagesLabel': 'Session transcript',
      'detail.metaId': 'Session',
      'role.user': 'You',
      'role.assistant': 'Assistant',
      'role.context': 'Context',
      'role.tool': 'Tool',
      'tools.one': 'tool',
      'tools.many': 'tools',
      'tools.errors': 'errors',
      'tools.errorOne': 'error',
      'tools.errorMany': 'errors',
      'tools.done': 'done',
      'tools.pending': 'pending',
      'tools.arguments': 'Arguments',
      'tools.result': 'Result',
      'tools.noArguments': 'No arguments',
      'reasoning.show': 'Reasoning',
      'context.expand': 'Show context',
      'block.image': 'Image',
      'block.file': 'File',
      'badge.interrupted': 'Interrupted',
      'badge.error': 'Error',
      'result.label': 'Result',
      'notice.errorTitle': 'Turn error',
      'notice.turnError': 'The turn ended with an error.',
      'open.failed': 'The conversation could not be opened.',
      'time.now': 'just now',
    }

    const fr = {
      'panel.label': 'Journal',
      'panel.title': 'Journal des conversations',
      'panel.subtitle': 'Toutes vos sessions, sans quitter le panneau.',
      'action.new': 'Nouvelle conversation',
      'action.open': 'Ouvrir',
      'action.back': 'Retour aux sessions',
      'action.retry': 'Réessayer',
      'action.refresh': 'Actualiser',
      'action.loadOlder': 'Charger l’historique ancien',
      'action.loadingOlder': 'Chargement…',
      'action.history': 'Historique',
      'action.clearSearch': 'Effacer la recherche',
      'search.placeholder': 'Filtrer les conversations',
      'search.empty': 'Aucune conversation ne correspond à ce filtre.',
      'list.empty': 'Aucune conversation pour le moment',
      'list.emptyHint': 'Démarrez une conversation : elle apparaîtra ici.',
      'list.countLabel': 'conversations',
      'list.oneConversation': 'conversation',
      'list.subagent': 'Sous-agent',
      'list.running': 'En cours',
      'session.untitled': 'Session sans titre',
      'detail.emptyTitle': 'Choisissez une conversation',
      'detail.emptyHint': 'Sélectionnez une session à gauche pour relire sa transcription. Rien n’est modifié.',
      'detail.loading': 'Lecture du journal de la session…',
      'detail.error': 'Cette session n’a pas pu être lue.',
      'detail.noMessages': 'Aucun message n’est disponible dans la fenêtre chargée.',
      'detail.partial': 'L’historique ancien n’est pas encore chargé.',
      'detail.partialShort': 'Historique partiel',
      'detail.messagesLabel': 'Transcription de la session',
      'detail.metaId': 'Session',
      'role.user': 'Vous',
      'role.assistant': 'Assistant',
      'role.context': 'Contexte',
      'role.tool': 'Outil',
      'tools.one': 'outil',
      'tools.many': 'outils',
      'tools.errors': 'erreurs',
      'tools.errorOne': 'erreur',
      'tools.errorMany': 'erreurs',
      'tools.done': 'terminé',
      'tools.pending': 'en attente',
      'tools.arguments': 'Arguments',
      'tools.result': 'Résultat',
      'tools.noArguments': 'Aucun argument',
      'reasoning.show': 'Raisonnement',
      'context.expand': 'Afficher le contexte',
      'block.image': 'Image',
      'block.file': 'Fichier',
      'badge.interrupted': 'Interrompu',
      'badge.error': 'Erreur',
      'result.label': 'Résultat',
      'notice.errorTitle': 'Erreur du tour',
      'notice.turnError': 'Le tour s’est terminé sur une erreur.',
      'open.failed': 'La conversation n’a pas pu être ouverte.',
      'time.now': 'à l’instant',
    }

    const CSS = `
.cj-shell {
  container-type: inline-size;
  position: relative;
  height: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
}
.cj-grid {
  display: grid;
  grid-template-columns: 304px minmax(0, 1fr);
  height: 100%;
  min-height: 0;
}
.cj-master {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding-top: var(--dsh-frame-top-clearance, 0px);
  background: var(--dsw-alias-bg-layer-1);
  border-right: 1px solid var(--dsw-alias-border-l1);
}
.cj-master-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 18px 16px 10px;
}
.cj-heading { min-width: 0; }
.cj-heading h1 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.35;
}
.cj-count {
  margin-top: 3px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
}
.cj-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;
}
.cj-btn:hover {
  background: var(--dsw-alias-bg-layer-2);
  border-color: var(--dsw-alias-border-l2);
}
.cj-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.cj-btn:disabled { opacity: 0.55; cursor: default; }
.cj-btn--accent {
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-brand-primary);
}
.cj-btn--icon { width: 30px; padding: 0; }
.cj-search {
  padding: 0 12px 10px;
}
.cj-searchbox {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
}
.cj-searchbox:focus-within { border-color: var(--dsw-alias-brand-primary); }
.cj-searchbox input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
}
.cj-searchbox input::placeholder { color: var(--dsw-alias-label-secondary); }
.cj-searchbox button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.cj-searchbox button:hover { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.cj-searchbox button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.cj-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 8px 18px;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-border-l2) transparent;
}
.cj-session {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  margin: 0;
  padding: 9px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.cj-session:hover { background: var(--dsw-alias-bg-layer-2); }
.cj-session:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
}
.cj-session[aria-current='true'] {
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary);
}
.cj-session-title {
  display: block;
  width: 100%;
  overflow: hidden;
  font-size: 13.5px;
  font-weight: 550;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cj-session-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
}
.cj-session-meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cj-dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary);
}
.cj-dot--running { animation: cj-pulse 1.4s ease-in-out infinite; }
.cj-badge {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 5px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}
.cj-list-state {
  padding: 26px 16px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  text-align: center;
}
.cj-empty-title {
  margin-bottom: 4px;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 600;
}
.cj-empty-action { margin-top: 10px; }
.cj-skeleton { display: flex; flex-direction: column; gap: 8px; padding: 8px; }
.cj-skeleton span {
  display: block;
  height: 44px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  opacity: 0.6;
}
.cj-detail {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding-top: var(--dsh-frame-top-clearance, 0px);
}
.cj-detail--empty { justify-content: center; align-items: center; }
.cj-detail-head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 62px;
  padding: 13px 22px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.cj-detail-heading { flex: 1; min-width: 0; }
.cj-detail-heading h2 {
  margin: 0;
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cj-detail-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin-top: 2px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
}
.cj-detail-meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cj-detail-meta code {
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-family: var(--dsh-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11px;
  text-overflow: ellipsis;
}
.cj-actions { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.cj-back { display: none; }
.cj-alert {
  margin: 10px 22px 0;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-state-error-primary);
  border-radius: 8px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
}
.cj-transcript {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 22px 42px;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-border-l2) transparent;
}
.cj-messages {
  display: flex;
  flex-direction: column;
  gap: 15px;
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
}
.cj-message {
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  gap: 12px;
  padding: 1px 0;
}
.cj-message-head { padding-top: 1px; }
.cj-role {
  display: block;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 650;
  letter-spacing: 0.04em;
  line-height: 1.4;
  text-transform: uppercase;
}
.cj-message--user .cj-role { color: var(--dsw-alias-brand-primary); }
.cj-message--context .cj-role { color: var(--dsw-alias-label-secondary); }
.cj-time {
  display: block;
  margin-top: 2px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.cj-message-body { min-width: 0; }
.cj-message-text {
  overflow-wrap: anywhere;
  font-size: 14px;
  white-space: pre-wrap;
}
.cj-message--context .cj-message-text { color: var(--dsw-alias-label-secondary); }
.cj-context-block,
.cj-reasoning {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  font-size: 12.5px;
}
.cj-context-block summary,
.cj-reasoning summary {
  padding: 7px 10px;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  list-style: none;
}
.cj-context-block summary::-webkit-details-marker,
.cj-reasoning summary::-webkit-details-marker,
.cj-tool summary::-webkit-details-marker { display: none; }
.cj-context-block[open] summary,
.cj-reasoning[open] summary { border-bottom: 1px solid var(--dsw-alias-border-l1); }
.cj-context-block .cj-message-text,
.cj-reasoning-text {
  padding: 10px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  white-space: pre-wrap;
}
.cj-media {
  display: inline-flex;
  align-items: center;
  height: 20px;
  margin-top: 6px;
  margin-right: 6px;
  padding: 0 7px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 5px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 550;
}
.cj-tool {
  margin-top: 8px;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  font-size: 12px;
}
.cj-tool summary {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 7px 10px;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  list-style: none;
}
.cj-tool[open] summary { border-bottom: 1px solid var(--dsw-alias-border-l1); }
.cj-tool-name {
  flex: 0 0 auto;
  color: var(--dsw-alias-label-primary);
  font-family: var(--dsh-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11.5px;
}
.cj-tool-preview {
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cj-tool-body {
  max-height: 280px;
  margin: 0;
  padding: 10px;
  overflow: auto;
  color: var(--dsw-alias-label-secondary);
  font-family: var(--dsh-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11.5px;
  line-height: 1.5;
  white-space: pre-wrap;
}
.cj-tools-group {
  margin-top: 8px;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
}
.cj-tools-group > summary {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 10px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  cursor: pointer;
  list-style: none;
}
.cj-tools-group > summary::-webkit-details-marker { display: none; }
.cj-tools-group[open] > summary { border-bottom: 1px solid var(--dsw-alias-border-l1); }
.cj-tools-title {
  color: var(--dsw-alias-label-primary);
  font-size: 11.5px;
  font-weight: 600;
}
.cj-tool-list { display: flex; flex-direction: column; }
.cj-tool-line { border-top: 1px solid var(--dsw-alias-border-l1); }
.cj-tool-line:first-child { border-top: 0; }
.cj-tool-line > summary {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  list-style: none;
}
.cj-tool-line > summary::-webkit-details-marker { display: none; }
.cj-tool-line[open] > summary { background: var(--dsw-alias-bg-layer-2); }
.cj-tool-status {
  flex: 0 0 auto;
  margin-left: auto;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
}
.cj-tool-status--error {
  color: var(--dsw-alias-state-error-primary);
  font-weight: 600;
}
.cj-tool-detail {
  padding: 8px 10px 10px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.cj-tool-detail .cj-tool-body {
  max-height: 220px;
  padding: 0;
}
.cj-tool-part + .cj-tool-part { margin-top: 8px; }
.cj-tool-part-label {
  margin-bottom: 3px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.cj-chevron {
  flex: 0 0 auto;
  transition: transform 120ms ease;
}
.cj-tool[open] > summary .cj-chevron,
.cj-tools-group[open] > summary .cj-chevron,
.cj-tool-line[open] > summary .cj-chevron,
.cj-context-block[open] > summary .cj-chevron,
.cj-reasoning[open] > summary .cj-chevron { transform: rotate(90deg); }
.cj-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.cj-notice {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-state-error-primary);
  border-radius: 8px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
}
.cj-notice strong { font-weight: 650; }
.cj-loadolder { display: flex; justify-content: center; padding-bottom: 4px; }
.cj-hero {
  max-width: 380px;
  padding: 24px;
  color: var(--dsw-alias-label-secondary);
  text-align: center;
}
.cj-hero-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  margin-bottom: 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-brand-primary);
}
.cj-hero h2 {
  margin: 0 0 6px;
  color: var(--dsw-alias-label-primary);
  font-size: 17px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.cj-hero p { margin: 0; font-size: 13px; line-height: 1.55; }
.cj-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 40px 24px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  text-align: center;
}
.cj-state strong {
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 600;
}
@keyframes cj-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
@media (prefers-reduced-motion: reduce) {
  .cj-btn { transition: none; }
  .cj-dot--running { animation: none; }
}
@container (max-width: 780px) {
  .cj-grid { grid-template-columns: minmax(0, 1fr); }
  .cj-master { border-right: 0; }
  .cj-shell[data-selected='true'] .cj-master { display: none; }
  .cj-shell[data-selected='false'] .cj-detail { display: none; }
  .cj-detail-head { padding: 12px 14px; }
  .cj-alert { margin: 8px 14px 0; }
  .cj-transcript { padding: 16px 14px 32px; }
  .cj-back { display: inline-flex; }
  .cj-history-label { display: none; }
  .cj-message { grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .cj-message-head { display: flex; align-items: baseline; gap: 8px; }
  .cj-time { margin-top: 0; }
}
`
    const icon = (size, active) => h('svg', {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      'aria-hidden': true,
      style: { display: 'block', opacity: active ? 1 : 0.86 },
    },
    h('path', {
      d: 'M5 4.75h14a2.25 2.25 0 0 1 2.25 2.25v8.5A2.25 2.25 0 0 1 19 17.75h-8.3l-3.9 2.8a.75.75 0 0 1-1.2-.6v-2.2H5a2.25 2.25 0 0 1-2.25-2.25V7A2.25 2.25 0 0 1 5 4.75Z',
      stroke: 'currentColor',
      strokeWidth: 1.6,
      strokeLinejoin: 'round',
    }),
    h('path', {
      d: 'M8 9.25h7.5M8 12.25h6M8 15.25h4',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
    }),
    h('circle', { cx: 18.1, cy: 6.9, r: 1.45, fill: '#d99a4e' }))

    function PanelIcon(props) {
      return icon(props.size || 16, props.active === true)
    }

    function shortId(id) {
      const value = String(id)
      return value.length > 14 ? value.slice(0, 8) + '…' + value.slice(-4) : value
    }

    function safeString(value) {
      return typeof value === 'string' ? value : ''
    }

    function basename(cwd) {
      if (!cwd) return ''
      const parts = String(cwd).split(/[\\/]+/).filter(Boolean)
      return parts.length === 0 ? '' : parts[parts.length - 1]
    }

    function formatRelative(timestamp, locale, t) {
      const value = Number(timestamp)
      if (!Number.isFinite(value)) return ''
      const diff = value - Date.now()
      const abs = Math.abs(diff)
      if (abs < 45000) return t('time.now')
      let unit = 'minute'
      let amount = Math.round(diff / 60000)
      if (abs >= 7 * 86400000) {
        try {
          return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(value))
        } catch {
          return new Date(value).toLocaleDateString()
        }
      }
      if (abs >= 86400000) {
        unit = 'day'
        amount = Math.round(diff / 86400000)
      } else if (abs >= 3600000) {
        unit = 'hour'
        amount = Math.round(diff / 3600000)
      }
      try {
        return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(amount, unit)
      } catch {
        return new Date(value).toLocaleString()
      }
    }

    function formatClock(timestamp, locale) {
      const value = Number(timestamp)
      if (!Number.isFinite(value)) return ''
      try {
        return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(value))
      } catch {
        return new Date(value).toLocaleTimeString()
      }
    }

    function formatFull(timestamp) {
      const value = Number(timestamp)
      if (!Number.isFinite(value)) return ''
      try {
        return new Date(value).toLocaleString()
      } catch {
        return String(value)
      }
    }

    function splitContent(blocks) {
      const text = []
      const reasoning = []
      const tools = []
      const media = []
      for (const block of blocks || []) {
        if (!block || typeof block !== 'object') continue
        if (block.type === 'text') {
          if (typeof block.text === 'string' && block.text !== '') text.push(block.text)
        } else if (block.type === 'reasoning') {
          if (typeof block.text === 'string' && block.text !== '') reasoning.push(block.text)
        } else if (block.type === 'tool-call') {
          tools.push({
            id: safeString(block.id),
            name: safeString(block.name) || 'tool',
            arguments: safeString(block.arguments),
          })
        } else if (block.type === 'image') {
          media.push('image')
        } else if (block.type === 'file') {
          media.push('file')
        }
      }
      return {
        text: text.join('\n\n'),
        reasoning: reasoning.join('\n\n'),
        tools,
        media,
      }
    }

    function buildRows(entries, t) {
      const rows = []
      const toolNames = new Map()
      const toolResults = new Map()
      for (const entry of entries || []) {
        if (!entry || entry.type !== 'event') continue
        const event = entry.event
        if (!event || typeof event !== 'object' || typeof event.seq !== 'number') continue
        const data = event.data
        if (!data || typeof data !== 'object') continue
        const time = typeof event.time === 'number' ? event.time : Date.now()
        if (event.type === 'user/message') {
          // `user/message` data IS the UserMessage (unlike `assistant/message`,
          // whose data wraps the message with turn/step fields).
          const message = data.message !== undefined && Array.isArray(data.message.content) ? data.message : data
          const content = splitContent(message.content)
          if (content.text === '' && content.tools.length === 0 && content.media.length === 0) continue
          const source = message.source
          const context = source !== undefined && source !== null && source.kind !== 'user'
          rows.push({
            kind: context ? 'context' : 'user',
            seq: event.seq,
            time,
            ...content,
          })
        } else if (event.type === 'assistant/message') {
          const content = splitContent(data.message && data.message.content)
          if (content.text === '' && content.reasoning === '' && content.tools.length === 0) continue
          for (const tool of content.tools) {
            if (tool.id !== '') toolNames.set(tool.id, tool.name)
          }
          rows.push({
            kind: 'assistant',
            seq: event.seq,
            time,
            interrupted: data.interrupted === true,
            ...content,
          })
        } else if (event.type === 'tool/result') {
          const message = data.message
          if (!message || typeof message !== 'object') continue
          const content = splitContent(message.content)
          const callId = safeString(message.toolCallId)
          const resultRow = {
            kind: 'tool',
            seq: event.seq,
            time,
            callId,
            name: toolNames.get(callId) || t('role.tool'),
            text: content.text,
            isError: message.isError === true,
            tools: [],
            media: [],
            reasoning: '',
          }
          rows.push(resultRow)
          if (callId !== '') toolResults.set(callId, resultRow)
        } else if (event.type === 'turn/end') {
          const reason = data.reason
          if (reason && reason.kind === 'error') {
            const message = reason.error && typeof reason.error.message === 'string'
              ? reason.error.message
              : t('notice.turnError')
            rows.push({
              kind: 'notice',
              seq: event.seq,
              time,
              text: message,
              tools: [],
              media: [],
              reasoning: '',
            })
          }
        }
      }
      // Fold tool results into the assistant call that produced them so each
      // step renders one compact activity band instead of a box per event.
      const matched = new Set()
      for (const row of rows) {
        if (row.kind !== 'assistant' || row.tools.length === 0) continue
        row.toolEntries = row.tools.map(tool => {
          const result = tool.id === '' ? undefined : toolResults.get(tool.id)
          if (result !== undefined) matched.add(result)
          return { ...tool, result }
        })
      }
      return rows.filter(row => row.kind !== 'tool' || !matched.has(row))
    }

    function prettyArguments(raw) {
      if (!raw) return ''
      try {
        return JSON.stringify(JSON.parse(raw), null, 2)
      } catch {
        return raw
      }
    }

    function previewArguments(raw) {
      if (!raw) return ''
      const flat = raw.replace(/\s+/g, ' ').trim()
      return flat.length > 96 ? flat.slice(0, 96) + '…' : flat
    }

    function useLocaleSnapshot(ctx) {
      const [snapshot, setSnapshot] = React.useState(() => {
        try {
          return ctx.locale.getLocale()
        } catch {
          return { active: 'en' }
        }
      })
      React.useEffect(() => ctx.locale.subscribe(() => {
        try {
          setSnapshot(ctx.locale.getLocale())
        } catch {
          // Keep the last usable snapshot.
        }
      }), [ctx])
      return snapshot
    }

    function chevronIcon(size) {
      return h('svg', {
        className: 'cj-chevron',
        width: size,
        height: size,
        viewBox: '0 0 12 12',
        fill: 'none',
        'aria-hidden': true,
      },
      h('path', {
        d: 'M4.25 2.25 8 6l-3.75 3.75',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    function renderToolLine(entry, t, index) {
      const result = entry.result
      const status = result === undefined
        ? t('tools.pending')
        : result.isError ? t('badge.error') : t('tools.done')
      const body = []
      if (entry.arguments !== '') {
        body.push(h('div', { className: 'cj-tool-part', key: 'args' },
          h('div', { className: 'cj-tool-part-label' }, t('tools.arguments')),
          h('pre', { className: 'cj-tool-body' }, prettyArguments(entry.arguments))))
      }
      if (result !== undefined) {
        body.push(h('div', { className: 'cj-tool-part', key: 'result' },
          h('div', { className: 'cj-tool-part-label' }, result.isError ? t('badge.error') : t('tools.result')),
          h('pre', { className: 'cj-tool-body' }, result.text || t('detail.noMessages'))))
      }
      return h('details', {
        className: 'cj-tool-line',
        key: 'tool-' + (entry.id || entry.name) + '-' + index,
      },
      h('summary', null,
        chevronIcon(10),
        h('span', { className: 'cj-tool-name' }, entry.name),
        h('span', { className: 'cj-tool-preview' }, previewArguments(entry.arguments) || t('tools.noArguments')),
        h('span', { className: 'cj-tool-status' + (result !== undefined && result.isError ? ' cj-tool-status--error' : '') }, status)),
      body.length === 0 ? null : h('div', { className: 'cj-tool-detail' }, body))
    }

    function renderToolGroup(entries, t) {
      const errors = entries.filter(entry => entry.result !== undefined && entry.result.isError).length
      return h('details', { className: 'cj-tools-group', key: 'tools' },
        h('summary', null,
          chevronIcon(12),
          h('span', { className: 'cj-tools-title' }, entries.length + ' ' + (entries.length === 1 ? t('tools.one') : t('tools.many'))),
          errors > 0 ? h('span', { className: 'cj-tool-status cj-tool-status--error' }, errors + ' ' + (errors === 1 ? t('tools.errorOne') : t('tools.errorMany'))) : null),
        h('div', { className: 'cj-tool-list' },
          entries.map((entry, index) => renderToolLine(entry, t, index))))
    }

    function renderRow(row, t, locale) {
      if (row.kind === 'notice') {
        return h('div', { className: 'cj-notice', key: 'n' + row.seq, role: 'status' },
          h('strong', null, t('notice.errorTitle')),
          h('span', null, row.text))
      }
      const isContext = row.kind === 'context'
      const role = row.kind === 'user' ? t('role.user')
        : row.kind === 'context' ? t('role.context')
          : row.kind === 'tool' ? t('role.tool')
            : t('role.assistant')
      const body = []
      if (row.kind === 'tool') {
        const preview = row.text.replace(/\s+/g, ' ').trim()
        const summary = row.isError
          ? t('badge.error')
          : preview === ''
            ? t('result.label')
            : preview.length > 96 ? preview.slice(0, 96) + '…' : preview
        body.push(h('details', { className: 'cj-tool', key: 'result' },
          h('summary', null,
            chevronIcon(11),
            h('span', { className: 'cj-tool-name' }, row.name),
            h('span', { className: 'cj-tool-preview' }, summary)),
          h('pre', { className: 'cj-tool-body' }, row.text || t('detail.noMessages'))))
      } else if (isContext) {
        const preview = row.text.replace(/\s+/g, ' ').trim()
        body.push(h('details', { className: 'cj-context-block', key: 'ctx' },
          h('summary', null,
            chevronIcon(11),
            h('span', null, t('context.expand')),
            preview ? h('span', { className: 'cj-tool-preview' }, ' · ' + (preview.length > 90 ? preview.slice(0, 90) + '…' : preview)) : null),
          h('div', { className: 'cj-message-text' }, row.text)))
      } else if (row.text !== '') {
        body.push(h('div', { className: 'cj-message-text', key: 'txt' }, row.text))
      }
      if (row.interrupted) body.push(h('span', { className: 'cj-badge', key: 'int' }, t('badge.interrupted')))
      if (row.media.length > 0) {
        body.push(h('div', { key: 'media' }, row.media.map((kind, index) => h('span', {
          className: 'cj-media',
          key: kind + index,
        }, kind === 'image' ? t('block.image') : t('block.file')))))
      }
      if (row.reasoning !== '') {
        body.push(h('details', { className: 'cj-reasoning', key: 'reasoning' },
          h('summary', null, chevronIcon(11), h('span', null, t('reasoning.show'))),
          h('div', { className: 'cj-reasoning-text' }, row.reasoning)))
      }
      if (row.tools.length > 0) {
        const entries = Array.isArray(row.toolEntries)
          ? row.toolEntries
          : row.tools.map(tool => ({ ...tool, result: undefined }))
        body.push(renderToolGroup(entries, t))
      }
      return h('article', {
        className: 'cj-message cj-message--' + row.kind,
        key: 'm' + row.seq,
      },
      h('div', { className: 'cj-message-head' },
        h('span', { className: 'cj-role' }, role),
        h('time', {
          className: 'cj-time',
          dateTime: new Date(row.time).toISOString(),
          title: formatFull(row.time),
        }, formatClock(row.time, locale))),
      h('div', { className: 'cj-message-body' }, body))
    }

    function JournalView(props) {
      const { t, ctx } = props
      const localeSnapshot = useLocaleSnapshot(ctx)
      const locale = localeSnapshot && localeSnapshot.active ? localeSnapshot.active : 'en'
      const useSessions = props.useSessions
      const list = useSessions(state => state)
      const [query, setQuery] = React.useState('')
      const [selectedId, setSelectedId] = React.useState(undefined)
      const [phase, setPhase] = React.useState('idle')
      const [eventWindow, setEventWindow] = React.useState(undefined)
      const [error, setError] = React.useState('')
      const [actionError, setActionError] = React.useState('')
      const [reloadKey, setReloadKey] = React.useState(0)
      const [loadingOlder, setLoadingOlder] = React.useState(false)
      const retained = React.useRef(undefined)
      const transcriptRef = React.useRef(null)
      const masterRef = React.useRef(null)
      const detailTitleRef = React.useRef(null)
      const lastSelectedRef = React.useRef(undefined)
      const didScroll = React.useRef(false)
      const searchRef = React.useRef(null)

      const sessions = React.useMemo(() => {
        const ids = (list && list.ids) || []
        const byId = (list && list.byId) || {}
        return ids
          .map(id => byId[id])
          .filter(Boolean)
          .sort((left, right) => (right.updatedAt || 0) - (left.updatedAt || 0))
      }, [list])

      const normalisedQuery = query.trim().toLowerCase()
      const filtered = normalisedQuery === ''
        ? sessions
        : sessions.filter(session => (session.displayTitle + ' ' + session.id + ' ' + (session.cwd || '')).toLowerCase().includes(normalisedQuery))

      const selected = selectedId === undefined
        ? undefined
        : sessions.find(session => session.id === selectedId) || (list && list.byId && list.byId[selectedId])

      const rows = React.useMemo(() => buildRows(eventWindow && eventWindow.entries, t), [eventWindow, t])

      React.useEffect(() => {
        if (selectedId === undefined) {
          setPhase('idle')
          setEventWindow(undefined)
          setError('')
          setActionError('')
          return undefined
        }
        let alive = true
        let unsubscribe
        setPhase('loading')
        setEventWindow(undefined)
        setError('')
        setActionError('')
        didScroll.current = false
        let reference
        try {
          reference = ctx.sessions.retain(selectedId, { source: RETAIN_SOURCE })
        } catch (reason) {
          setPhase('error')
          setError(reason instanceof Error ? reason.message : String(reason))
          return undefined
        }
        retained.current = reference
        reference.ready.then(binding => {
          if (!alive) return
          const sync = () => {
            if (!alive) return
            setEventWindow(binding.eventSource.getSnapshot())
            setPhase('ready')
          }
          unsubscribe = binding.eventSource.subscribe(sync)
          sync()
        }).catch(reason => {
          if (!alive) return
          setPhase('error')
          setError(reason instanceof Error ? reason.message : String(reason))
        })
        return () => {
          alive = false
          if (unsubscribe !== undefined) unsubscribe()
          retained.current = undefined
          try {
            reference.release()
          } catch {
            // The reference may already be released by a failed open.
          }
        }
      }, [ctx, selectedId, reloadKey])

      React.useEffect(() => {
        if (selectedId === undefined) return
        const master = masterRef.current
        const title = detailTitleRef.current
        if (master !== null && title !== null && window.getComputedStyle(master).display === 'none') {
          title.focus({ preventScroll: true })
        }
      }, [selectedId])

      React.useEffect(() => {
        if (phase !== 'ready' || rows.length === 0 || didScroll.current) return undefined
        didScroll.current = true
        const frame = window.requestAnimationFrame(() => {
          const node = transcriptRef.current
          if (node !== null) node.scrollTop = node.scrollHeight
        })
        return () => window.cancelAnimationFrame(frame)
      }, [phase, rows.length, selectedId])

      const openSession = React.useCallback(() => {
        if (selectedId === undefined) return
        setActionError('')
        try {
          ctx.uiWorkspace.openSession(selectedId)
        } catch (reason) {
          setActionError(t('open.failed') + ' ' + (reason instanceof Error ? reason.message : String(reason)))
        }
      }, [ctx, selectedId, t])

      const startNew = React.useCallback(() => {
        setActionError('')
        try {
          ctx.uiWorkspace.startSession()
        } catch (reason) {
          setActionError(reason instanceof Error ? reason.message : String(reason))
        }
      }, [ctx])

      const loadOlder = React.useCallback(async () => {
        const reference = retained.current
        if (reference === undefined || loadingOlder) return
        setLoadingOlder(true)
        setActionError('')
        try {
          await reference.session.loadOlder()
          setEventWindow(reference.binding.eventSource.getSnapshot())
        } catch (reason) {
          setActionError(reason instanceof Error ? reason.message : String(reason))
        } finally {
          setLoadingOlder(false)
        }
      }, [loadingOlder])

      const selectSession = React.useCallback(id => {
        lastSelectedRef.current = id
        setSelectedId(id)
      }, [])

      const backToList = React.useCallback(() => {
        const previous = lastSelectedRef.current
        setSelectedId(undefined)
        window.requestAnimationFrame(() => {
          const row = previous === undefined ? null : document.getElementById('cj-session-' + previous)
          if (row !== null) row.focus()
          else if (searchRef.current !== null) searchRef.current.focus()
        })
      }, [])

      const countLabel = filtered.length === 1 ? t('list.oneConversation') : t('list.countLabel')
      const hasSelection = selectedId !== undefined
      const hasMore = eventWindow !== undefined && eventWindow.hasMore === true

      const master = h('aside', { className: 'cj-master', ref: masterRef },
        h('div', { className: 'cj-master-head' },
          h('div', { className: 'cj-heading' },
            h('h1', null, t('panel.title')),
            h('div', { className: 'cj-count' }, filtered.length + ' ' + countLabel)),
          h('button', {
            type: 'button',
            className: 'cj-btn cj-btn--icon cj-btn--accent',
            onClick: startNew,
            title: t('action.new'),
            'aria-label': t('action.new'),
          }, plusIcon(15))),
        h('div', { className: 'cj-search' },
          h('div', { className: 'cj-searchbox' },
            searchIcon(14),
            h('input', {
              ref: searchRef,
              type: 'search',
              value: query,
              placeholder: t('search.placeholder'),
              'aria-label': t('search.placeholder'),
              onChange: event => setQuery(event.target.value),
              onKeyDown: event => {
                if (event.key === 'Enter' && filtered.length > 0) {
                  event.preventDefault()
                  selectSession(filtered[0].id)
                }
              },
            }),
            query === '' ? null : h('button', {
              type: 'button',
              onClick: () => {
                setQuery('')
                if (searchRef.current !== null) searchRef.current.focus()
              },
              title: t('action.clearSearch'),
              'aria-label': t('action.clearSearch'),
            }, closeIcon(11)))),
        actionError === '' ? null : h('div', { className: 'cj-alert', role: 'alert' }, actionError),
        listBody())

      function listBody() {
        if (list && list.phase !== 'ready' && sessions.length === 0) {
          return h('div', { className: 'cj-skeleton', 'aria-hidden': true },
            h('span'), h('span'), h('span'))
        }
        if (filtered.length === 0) {
          return h('div', { className: 'cj-list-state' },
            normalisedQuery === ''
              ? h('div', null,
                h('div', { className: 'cj-empty-title' }, t('list.empty')),
                h('div', null, t('list.emptyHint')),
                h('button', { type: 'button', className: 'cj-btn cj-empty-action', onClick: startNew },
                  plusIcon(13), t('action.new')))
              : h('div', null,
                h('div', null, t('search.empty')),
                h('button', {
                  type: 'button',
                  className: 'cj-btn cj-empty-action',
                  onClick: () => {
                    setQuery('')
                    window.requestAnimationFrame(() => {
                      if (searchRef.current !== null) searchRef.current.focus()
                    })
                  },
                }, t('action.clearSearch'))))
        }
        return h('div', { className: 'cj-list', role: 'list', 'aria-label': t('panel.title') },
          filtered.map(session => h('div', { role: 'listitem', key: session.id },
            h('button', {
              type: 'button',
              id: 'cj-session-' + session.id,
              className: 'cj-session',
              'aria-current': session.id === selectedId ? 'true' : undefined,
              onClick: () => selectSession(session.id),
              title: session.displayTitle,
            },
            h('span', { className: 'cj-session-title' }, session.displayTitle || t('session.untitled')),
            h('span', { className: 'cj-session-meta' },
              session.running === true ? h('span', { className: 'cj-dot cj-dot--running', 'aria-hidden': 'true' }) : null,
              session.running === true ? h('span', { className: 'cj-sr-only' }, t('list.running')) : null,
              h('span', null, formatRelative(session.updatedAt, locale, t)),
              session.origin === 'subagent' ? h('span', { className: 'cj-badge' }, t('list.subagent')) : null,
              basename(session.cwd) === '' ? null : h('span', null, basename(session.cwd)))))))
      }

      let detail
      if (!hasSelection) {
        detail = h('section', { className: 'cj-detail cj-detail--empty' },
          h('div', { className: 'cj-hero' },
            h('div', { className: 'cj-hero-icon' }, icon(34, false)),
            h('h2', null, t('detail.emptyTitle')),
            h('p', null, t('detail.emptyHint'))))
      } else {
        const title = selected ? selected.displayTitle : String(selectedId)
        const meta = selected ? basename(selected.cwd) : ''
        detail = h('section', { className: 'cj-detail' },
          h('header', { className: 'cj-detail-head' },
            h('button', {
              type: 'button',
              className: 'cj-btn cj-btn--icon cj-back',
              onClick: backToList,
              title: t('action.back'),
              'aria-label': t('action.back'),
            }, backIcon(15)),
            h('div', { className: 'cj-detail-heading' },
              h('h2', { title, ref: detailTitleRef, tabIndex: -1 }, title || t('session.untitled')),
              h('div', { className: 'cj-detail-meta' },
                h('code', { title: String(selectedId) }, shortId(selectedId)),
                meta === '' ? null : h('span', null, '· ' + meta),
                hasMore ? h('span', { className: 'cj-badge' }, t('detail.partialShort')) : null)),
            h('div', { className: 'cj-actions' },
              hasMore ? h('button', {
                type: 'button',
                className: 'cj-btn',
                disabled: loadingOlder,
                onClick: loadOlder,
                title: t('action.loadOlder'),
                'aria-label': loadingOlder ? t('action.loadingOlder') : t('action.history'),
              }, historyIcon(14), h('span', { className: 'cj-history-label' }, loadingOlder ? t('action.loadingOlder') : t('action.history'))) : null,
              h('button', {
                type: 'button',
                className: 'cj-btn cj-btn--accent',
                onClick: openSession,
              }, openIcon(14), t('action.open')))),
          actionError === '' ? null : h('div', { className: 'cj-alert', role: 'alert' }, actionError),
          transcript())
      }

      function transcript() {
        if (phase === 'error') {
          return h('div', { className: 'cj-state', role: 'alert' },
            h('strong', null, t('detail.error')),
            h('span', null, error),
            h('button', {
              type: 'button',
              className: 'cj-btn',
              onClick: () => setReloadKey(value => value + 1),
            }, t('action.retry')))
        }
        if (phase !== 'ready') {
          return h('div', { className: 'cj-state', role: 'status', 'aria-live': 'polite' },
            h('span', null, t('detail.loading')))
        }
        return h('div', {
          className: 'cj-transcript',
          ref: transcriptRef,
          'aria-label': t('detail.messagesLabel'),
          role: 'region',
        },
        h('div', { className: 'cj-messages' },
          rows.length === 0
            ? h('div', { className: 'cj-state' }, h('span', null, t('detail.noMessages')))
            : rows.map(row => renderRow(row, t, locale))))
      }

      return h('div', {
        className: 'cj-shell',
        'data-selected': hasSelection ? 'true' : 'false',
      },
      h('style', null, CSS),
      h('div', { className: 'cj-grid' }, master, detail))
    }

    function searchIcon(size) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('circle', { cx: 7, cy: 7, r: 4.25, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M10.2 10.2 13 13', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))
    }

    function closeIcon(size) {
      return h('svg', { width: size, height: size, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'm2.5 2.5 7 7m0-7-7 7', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }))
    }

    function plusIcon(size) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M8 3v10M3 8h10', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))
    }

    function backIcon(size) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M10 3 5 8l5 5', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function historyIcon(size) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M8 3.5a4.5 4.5 0 1 1-4.1 2.65M3.5 3v3.5H7', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M8 5.75V8l1.5 1', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }))
    }

    function openIcon(size) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M9 3h4v4M13 3 7.5 8.5M6 4H4.5A1.5 1.5 0 0 0 3 5.5v6A1.5 1.5 0 0 0 4.5 13h6a1.5 1.5 0 0 0 1.5-1.5V10', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    /**
     * Client plugin body: register the panel icon and the main panel under the
     * same id. Both registrations live on the caller's fiber and disappear with
     * the plugin.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { en, fr }))
      const t = ctx.locale.bind(NS)
      const Journal = props => h(JournalView, Object.assign({}, props, { t, ctx }))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 25,
        label: () => t('panel.label'),
      }, PanelIcon))
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
      }, Journal))
    }

    return {
      inject: ['slots', 'sessions', 'uiWorkspace', 'locale'],
      apply,
    }
  },
})
