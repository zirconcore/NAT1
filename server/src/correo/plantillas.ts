import type { Mensaje } from './correo.ts'

const escapar = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

function marco(titulo: string, cuerpo: string): string {
  return `<!doctype html><html lang="es"><body style="margin:0;padding:24px;background:#151315;font-family:Arial,Helvetica,sans-serif;color:#efe7df">
<div style="max-width:480px;margin:0 auto;background:#1e1b1e;border:1px solid #3a3339;border-radius:12px;padding:24px">
<p style="margin:0 0 16px;font-size:18px;font-weight:700;color:#f6a983">Grimorio</p>
<h1 style="margin:0 0 12px;font-size:22px">${escapar(titulo)}</h1>
${cuerpo}
</div></body></html>`
}

const bloqueCodigo = (codigo: string) =>
  `<p style="margin:16px 0;font-size:30px;font-weight:700;letter-spacing:6px;color:#efe7df">${escapar(codigo)}</p>`

export function correoVerificacion(para: string, codigo: string): Mensaje {
  return {
    para,
    asunto: 'Verifica tu correo',
    texto: `Tu código de Grimorio es ${codigo}. Vence en 1 hora. Si no creaste una cuenta, ignora este correo.`,
    html: marco('Verifica tu correo', `<p style="margin:0">Tu código de Grimorio es:</p>${bloqueCodigo(codigo)}<p style="margin:0;color:#b9aea6">Vence en 1 hora. Si no creaste una cuenta, ignora este correo.</p>`),
  }
}

export function correoCambio(para: string, codigo: string): Mensaje {
  return {
    para,
    asunto: 'Confirma tu correo nuevo',
    texto: `Tu código de Grimorio es ${codigo}. Vence en 1 hora. Si no pediste este cambio, ignora este correo.`,
    html: marco('Confirma tu correo nuevo', `<p style="margin:0">Escribe este código en Ajustes para confirmar el cambio:</p>${bloqueCodigo(codigo)}<p style="margin:0;color:#b9aea6">Vence en 1 hora. Si no pediste este cambio, ignora este correo.</p>`),
  }
}

export function correoRecuperacion(para: string, enlace: string): Mensaje {
  return {
    para,
    asunto: 'Restablece tu contraseña',
    texto: `Abre este enlace para crear una contraseña nueva (vence en 1 hora): ${enlace}\n\nSi no lo pediste, ignora este correo: tu contraseña no cambia.`,
    html: marco(
      'Restablece tu contraseña',
      `<p style="margin:0 0 16px">Abre el enlace para crear una contraseña nueva. Vence en 1 hora y sirve una sola vez.</p>
<p style="margin:0 0 16px"><a href="${escapar(enlace)}" style="display:inline-block;background:#f6a983;color:#151315;font-weight:700;padding:12px 20px;border-radius:8px;text-decoration:none">Crear contraseña nueva</a></p>
<p style="margin:0;color:#b9aea6">Si no lo pediste, ignora este correo: tu contraseña no cambia.</p>`,
    ),
  }
}
