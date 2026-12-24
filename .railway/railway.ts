// Infraestructura de Grimorio en Railway (Infrastructure as Code; reemplaza a railway.json).
// Se aplica con la CLI de Railway: `railway config plan` y luego `railway config apply`.
// Ver docs/DESPLIEGUE.md. Cambia "TU-USUARIO/grimorio" por tu repositorio de GitHub.
import { defineRailway, github, postgres, preserve, project, service } from 'railway/iac'

export default defineRailway(() => {
  const db = postgres('postgres')

  const api = service('api', {
    // checkSuites: Railway espera a que el CI de GitHub pase antes de desplegar.
    source: github('TU-USUARIO/grimorio', { branch: 'main', checkSuites: true }),
    build: {
      builder: 'RAILPACK',
      // La API corre TypeScript directo con Node: no hay nada que compilar (ni el front).
      buildCommand: 'node --version',
      // Solo se vuelve a desplegar si cambia algo de la API o de la base.
      watchPatterns: ['server/**', 'db/**', 'package.json', 'pnpm-lock.yaml', '.railway/**'],
    },
    deploy: {
      startCommand: 'node server/src/index.ts',
      // Si una migración falla, el despliegue se detiene y sigue la versión anterior.
      preDeployCommand: ['node server/src/db/migrar.ts'],
      healthcheckPath: '/api/salud',
      healthcheckTimeout: 60,
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 5,
      numReplicas: 1,
    },
    env: {
      NODE_ENV: 'production',
      DATABASE_URL: db.env.DATABASE_URL,
      // Se cargan una vez en el panel de Railway (Variables) y aquí se conservan.
      PROXY_SECRET: preserve(),
      RESEND_API_KEY: preserve(),
      EMAIL_FROM: preserve(),
      APP_URL: preserve(),
    },
  })

  return project('grimorio', { resources: [api, db] })
})
