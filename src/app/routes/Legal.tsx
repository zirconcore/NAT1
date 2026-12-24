import { useEffect } from 'react'
import { useRouteError } from 'react-router'
import { AuthLayout } from '@/app/layouts'
import { TextLink } from '@/ui/misc'

export function Privacidad() {
  useEffect(() => {
    document.title = 'Privacidad · Grimorio'
  }, [])
  return (
    <AuthLayout title="Política de tratamiento de datos" subtitle="Borrador basado en la Ley 1581 de 2012 (Colombia). Debe revisarlo una persona con criterio legal antes de abrir la plataforma al público.">
      <div className="flex flex-col gap-3 text-text-soft">
        <p className="m-0"><strong>Qué datos recogemos:</strong> nombre, apellido, nick, correo, avatar e imágenes que subas, y los datos de tus partidas.</p>
        <p className="m-0"><strong>Para qué:</strong> crear y proteger tu cuenta (verificación del correo y, si lo activas, 2FA) y que tus mesas funcionen. No vendemos ni compartimos tus datos con terceros fuera de los proveedores que alojan el servicio (Cloudflare, Railway y el envío de correos).</p>
        <p className="m-0"><strong>Quién ve qué:</strong> tu correo solo lo ves tú. Las personas con las que compartes mesa ven tu nick, nombre y avatar.</p>
        <p className="m-0"><strong>Tus derechos:</strong> puedes consultar, corregir y borrar tus datos desde Ajustes. Borrar la cuenta elimina tus datos personales.</p>
        <p className="m-0"><strong>Contacto:</strong> la persona responsable de la plataforma (completar antes de publicar).</p>
        <TextLink to="/registro">Volver al registro</TextLink>
      </div>
    </AuthLayout>
  )
}

export function Creditos() {
  useEffect(() => {
    document.title = 'Créditos · Grimorio'
  }, [])
  return (
    <AuthLayout title="Créditos">
      <div className="flex flex-col gap-3 text-text-soft">
        <p className="m-0">
          La plantilla <strong>DnD clásico</strong> usa contenido del <em>System Reference Document 5.1</em> de Wizards of the Coast LLC, disponible bajo la licencia
          Creative Commons Attribution 4.0 International (CC-BY-4.0). Grimorio no está afiliado ni respaldado por Wizards of the Coast.
        </p>
        <p className="m-0">La plantilla <strong>Reminiscencia</strong> sale de la hoja de personaje del grupo. Los íconos son originales.</p>
        <p className="m-0">Tipografías Literata y Nunito (SIL Open Font License).</p>
        <TextLink to="/">Volver</TextLink>
      </div>
    </AuthLayout>
  )
}

export function NoEncontrado() {
  return (
    <AuthLayout title="No encontramos esa página" subtitle="Puede que el enlace esté mal o que ya no tengas acceso.">
      <TextLink to="/">Ir a mis mesas</TextLink>
    </AuthLayout>
  )
}

/** Error boundary por ruta con "Reintentar" (spec §12). */
export function ErrorDeRuta() {
  const e = useRouteError()
  if (import.meta.env.DEV) console.error(e)
  return (
    <AuthLayout title="Algo salió mal" subtitle="No pudimos mostrar esta pantalla.">
      <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-control bg-brasa-ink px-4 font-bold text-[#151315]">
        Reintentar
      </button>
    </AuthLayout>
  )
}
