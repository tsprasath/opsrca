# Architecture
Static site (index.html) on Vercel + Rust Vercel Function api/chat.rs (vercel_runtime 2).
Browser rule engine: 31 patterns, evidence lines, ranked causes, mitigation, commands, postmortem.
Rust chatbot: keyword rule engine, POST /api/chat {message} -> {reply, engine, patterns}.
Simulator: in-browser terminal, 20 labs, task checker, hint, timer, score.
No database, no accounts, no log storage in MVP.
