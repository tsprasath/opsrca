# Regression testing
Before every deploy: JS syntax check all scripts, anchors/duplicate IDs, no pricing/placeholder,
pattern count consistency, chatbot live cases (CrashLoop, nodeAffinity, drift, Argo, OpenShift, Vault, Kafka, fallback).
Script: tests/regression-test.py
Lesson learned: a broken quote in waitlist JS killed Analyse button; syntax check is mandatory.
