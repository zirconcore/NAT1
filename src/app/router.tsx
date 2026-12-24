import { createBrowserRouter } from 'react-router'
import { RequireGame, RootLayout } from './layouts'
import { Creditos, ErrorDeRuta, NoEncontrado, Privacidad } from './routes/Legal'
import { Entrar } from '@/features/auth/Entrar'

// Cada pantalla se carga al visitarla; /entrar va en el paquete inicial (spec §11: rendimiento).
const auth = () => import('@/features/auth/Verificar')
const dosFa = () => import('@/features/auth/DosFactores')

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <ErrorDeRuta />,
    children: [
      { path: '/entrar', element: <Entrar /> },
      { path: '/registro', lazy: async () => ({ Component: (await import('@/features/auth/Registro')).Registro }) },
      { path: '/verificar-correo', lazy: async () => ({ Component: (await auth()).VerificarCorreo }) },
      { path: '/2fa', lazy: async () => ({ Component: (await dosFa()).Desafio2fa }) },
      { path: '/recuperar', lazy: async () => ({ Component: (await auth()).Recuperar }) },
      { path: '/restablecer', lazy: async () => ({ Component: (await import('@/features/auth/Restablecer')).Restablecer }) },
      { path: '/privacidad', element: <Privacidad /> },
      { path: '/creditos', element: <Creditos /> },
      { path: '/demo/hoja', lazy: async () => ({ Component: (await import('./routes/DemoHoja')).DemoHoja }) },
      {
        element: <RequireGame />,
        children: [
          {
            lazy: async () => ({ Component: (await import('./AppLayout')).AppLayout }),
            children: [
              { index: true, lazy: async () => ({ Component: (await import('@/features/mesas/Inicio')).Inicio }) },
              { path: 'ajustes', lazy: async () => ({ Component: (await import('@/features/auth/Ajustes')).Ajustes }) },
            ],
          },
          { path: 'mesa/:mesaId/*', lazy: async () => ({ Component: (await import('@/features/mesa/MesaRoutes')).MesaRoutes }) },
        ],
      },
      { path: '*', element: <NoEncontrado /> },
    ],
  },
])
