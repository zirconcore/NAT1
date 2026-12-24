// `pnpm preview`: el front compilado y la API en un solo puerto (4173), como quedará en
// producción pero en tu equipo: PGlite en .data/, Buzón dev activo y sin Docker.
process.env.SERVE_STATIC ??= 'dist'
process.env.PORT ??= '4173'
process.env.APP_URL ??= `http://localhost:${process.env.PORT}`
await import('../server/src/dev.ts')
