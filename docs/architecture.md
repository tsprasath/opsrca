# Architecture

Static site (`index.html`) on Vercel plus a Rust Vercel Function (`api/chat.rs`, `vercel_runtime` 2).
No database, no accounts, no log storage in the beta.

## System overview

```mermaid
flowchart LR
  subgraph Browser["Browser (logs never leave)"]
    RCA["Rule-engine RCA<br/>37 patterns"]
    PM["Postmortem generator<br/>timeline to Markdown"]
    SIM["Break-it simulator<br/>26 labs, auto-checker"]
    CHAT["Chatbot panel"]
  end
  subgraph Vercel["Vercel"]
    CDN["Static site on CDN<br/>index.html, og.png, CSP headers"]
    FN["Rust function api/chat.rs<br/>35-rule keyword engine"]
  end
  Browser -- "GET /" --> CDN
  CHAT -- "POST /api/chat {message}" --> FN
  FN -- "{reply, engine, patterns}" --> CHAT
  GH["GitHub tsprasath/opsrca"] --> BUILD["vercel build"] --> Vercel
```

## Components

| Component | Where it runs | What it does |
| --- | --- | --- |
| Rule-engine RCA | Browser | 37 patterns, evidence lines, ranked causes, mitigation, commands |
| Postmortem generator | Browser | Timeline plus RCA turned into blameless Markdown |
| Simulator | Browser | In-browser terminal, 26 labs, task checker, hint, timer, score |
| Chatbot | Vercel Rust function | `POST /api/chat {message}` returns `{reply, engine, patterns}` |

## Chatbot request flow

```mermaid
sequenceDiagram
  participant U as Engineer
  participant B as Browser
  participant F as Rust function
  U->>B: Paste alert or question
  B->>F: POST /api/chat {message}
  F->>F: Cap body at 64 KB, lowercase
  F->>F: Score every rule by its longest matching keyword
  F-->>B: Best rule reply, or a greeting, or the fallback
  B-->>U: Likely cause and exact checks
```

The rule engines are deterministic. An LLM layer is on the roadmap, with the rules kept as the guardrail.
