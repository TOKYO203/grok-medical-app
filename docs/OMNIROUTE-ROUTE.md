# Route OmniRoute → DSH (cadrage)

**Chantier suspendu le 2026-12-13.** Le service local est arrêté et la tâche planifiée
d'autostart a été retirée : rien ne tourne en arrière-plan. La route n'est **pas** branchée
dans DSH. Ce document conserve l'analyse, les mesures faites et la procédure, pour une reprise
ultérieure décidée explicitement.

Cause de la suspension : l'installation OmniRoute ne contient **aucun fournisseur connecté**,
et aucune clé fournisseur n'existe sur la machine (scan borné de 2 191 fichiers + variables
d'environnement, 0 résultat). Sans credential, aucune requête ne peut aboutir.

Cette route est **hors périmètre clinique** par décision (voir §3).

## 1. Ce qui a été constaté

| Élément | Valeur constatée |
|---|---|
| OmniRoute | `3.8.54`, CLI global (`C:\Users\Admin\AppData\Roaming\npm\omniroute`) |
| Écoute | `127.0.0.1:20128` **uniquement** (loopback), via `OMNIROUTE_SERVER_HOST=127.0.0.1` |
| Auth | `OMNIROUTE_API_KEY` dans `C:\Users\Admin\.omniroute\.env` ; `/v1/*` répond 401 sans `Bearer`, 200 avec |
| Données | `C:\Users\Admin\.omniroute\storage.sqlite` (SQLite + WAL) |
| Endpoint OpenAI-compatible | `http://127.0.0.1:20128/v1` |
| Providers connectés | **aucun** |
| Service | arrêté, aucun autostart |

L'installation livrée écoutait `0.0.0.0` **sans authentification** : l'exposition réseau a été
corrigée (loopback + clé obligatoire) avant l'arrêt du service.

## 2. Le maillon manquant

Sans credential fournisseur, `/v1/chat/completions` échoue. Les routes sans clé testées le 2026-12-13 :

| Provider | Résultat réel |
|---|---|
| `duckduckgo-web` | 418 ERR_CHALLENGE (anti-abus DuckDuckGo) |
| `uncloseai` | 401 « public beta is closed » |
| `cloudflare-playground` | 503 (exige Playwright + Chromium, scraping non officiel) |
| `aihorde` | crowdsourcé, sans tool-calling exploitable |

Conclusion : **il faut une clé API fournisseur** (palier gratuit suffisant). Candidats à palier gratuit
réel, classés par fiabilité de tool-calling : Groq (`gpt-oss-120b`), Cerebras (`gpt-oss-120b`), Gemini
(`gemini-2.5-flash`), puis NVIDIA NIM / Mistral.

## 3. Périmètre autorisé (encadrement)

La route OmniRoute serait un **secours et un outil auxiliaire**, jamais le moteur de la boucle agent.

| Usage | Autorisé |
|---|---|
| Dépannage quand `deepseek-official` est saturé (session de travail, pas de publication) | ✅ |
| Tâches mécaniques : résumé, extraction, titres, reformulation de brouillon, génération de cas de test | ✅ |
| Comparaison A/B ponctuelle d'un modèle sur une même question | ✅ |
| Rédaction ou audit d'une fiche `private/content/` | ❌ interdit |
| Envoi de données patient, de secrets, de `.env`, de clés | ❌ interdit |
| Runner critique : `medical_git`, `publish_gate`, checks CI, validation clinique | ❌ interdit |
| Routage `auto` / `auto/*` (choix du modèle non déterministe) | ❌ interdit — **épingler un modèle** |

Règles dérivées, non négociables :

1. **Modèle épinglé**, jamais `auto` : la trace d'audit doit nommer le modèle exact qui a répondu.
2. **Compression OmniRoute désactivée** pour cette route (`context-eng`), sinon le prompt peut perdre
   une nuance clinique, un chiffre ou une citation.
3. **Pas de bascule silencieuse en cours de tour** : si le modèle épinglé rend 429/5xx, on s'arrête et on
   rapporte, on ne laisse pas OmniRoute changer de fournisseur au milieu d'une boucle d'outils.
4. Le serveur reste **loopback** ; ne jamais le passer en `0.0.0.0` sans `REQUIRE_API_KEY=true`.

## 4. Reprise : branchement DSH

Prérequis : `node scripts/omni/verify-model.mjs <model-id>` doit afficher `TOOL_CALL ok`.
Sans `tool_calls` valides, la route est refusée : DSH est un agent à outils, un modèle qui ne les appelle
pas produira des tours vides.

```powershell
omniroute serve                     # ou une tâche planifiée, décidée explicitement
omniroute providers add groq --credential-env GROQ_API_KEY --default-model openai/gpt-oss-120b
node scripts/omni/verify-model.mjs groq/openai/gpt-oss-120b
```

Puis, dans `C:\Users\Admin\.dsh\profiles\desktop\cordis.patch.yml` (sous `llm-pi-ai`) :

```yaml
- id: llm-pi-ai
  config:
    providers:
      omniroute:
        apiKey: <OMNIROUTE_API_KEY>
        api: openai-completions
        baseURL: http://127.0.0.1:20128/v1
        compat:
          supportsDeveloperRole: false
          maxTokensField: max_tokens
        models:
          - id: groq/openai/gpt-oss-120b
            contextWindow: 131072
            maxTokens: 8192
```

- `contextWindow` / `maxTokens` : reprendre les valeurs publiées par le fournisseur, jamais les défauts
  pi-ai (262 144 / 32 768) qui sont faux pour la plupart des paliers gratuits.
- Deux protocoles = deux providers : un provider DSH ne parle qu'une API.
- Le Provider ID (`omniroute`) est permanent ; il apparaît dans les sessions et les réglages.

## 5. Reprise : persistance du serveur

`omniroute serve` lancé depuis une session d'agent meurt avec elle. Pour un service durable :
`omniroute serve --tray` (démarrage automatique depuis la barre système) ou une tâche planifiée
`omniroute serve --headless`. **Rien n'est installé à ce jour** : l'autostart a été retiré avec le
chantier.
