# Deployment
Vercel project: opsrca (https://opsrca.vercel.app)
CLI: vercel deploy --prod --yes --project opsrca
Rust function: Cargo.toml [[bin]] chat -> api/chat.rs, vercel_runtime 2, http-body-util.
Static site + function deploy together. Verify: curl site, POST /api/chat sample, run regression.
