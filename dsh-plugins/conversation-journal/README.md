# Conversation journal

Adds a **Conversation journal** entry to the left sidebar of DSH. It opens a main
panel that lists the sessions known to the current Harness, filters them by
title, and renders the durable user, assistant, tool-call, and tool-result
messages of the selected session.

- **Read-only:** the panel retains a session to read its event window; it never
  writes to the session log.
- **Open:** switches back to the live conversation and selects that session.
- **Tool activity:** each step's calls and results are folded into one collapsed
  activity band, with a per-tool status and a result preview. Expand a line to
  read the arguments and the full result.
- **History:** only the retained event window is shown. When older events are
  available, the detail header offers an **Historique** action and marks the
  session as partial.
- **Privacy:** everything stays inside the local DSH page. No network request,
  no external service, no analytics.

Disable the bundle in **Plugins** to remove both the sidebar entry and the panel.
