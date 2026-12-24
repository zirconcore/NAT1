import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { BackendProvider, crearQueryClient } from './app/backend-context'
import { router } from './app/router'
import { createBackend } from './data/backend'
import { ToastProvider } from './ui/Toast'
import './index.css'

const raiz = document.getElementById('root')
if (!raiz) throw new Error('Falta el elemento #root')
const root = createRoot(raiz)

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <main className="mx-auto mt-20 max-w-md rounded-card border border-line bg-surface-1 p-6">
      <h1 className="m-0 font-display text-2xl">{titulo}</h1>
      <p className="m-0 mt-2 text-text-soft">{texto}</p>
    </main>
  )
}

try {
  const backend = await createBackend()
  root.render(
    <StrictMode>
      <BackendProvider backend={backend} client={crearQueryClient()}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </BackendProvider>
    </StrictMode>,
  )
} catch (e) {
  root.render(<Aviso titulo="No pudimos conectar con Grimorio" texto="Recarga la página en un momento. Si sigue pasando, revisa tu conexión." />)
  console.error(e)
}
