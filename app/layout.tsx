import type { Metadata, Viewport } from 'next';
import { BASE } from '@/lib/ruta';
import { Inter, Zen_Kaku_Gothic_New } from 'next/font/google';
import './globals.css';
const texto = Inter({ subsets: ['latin'], variable: '--font-texto', display: 'swap' });
const titulo = Zen_Kaku_Gothic_New({
  subsets: ['latin'],
  weight: ['500', '700', '900'],
  variable: '--font-titulo',
  display: 'swap',
});
export const metadata: Metadata = {
  title: 'Helper Holding · The Coffee',
  description: 'Plataforma de Helper Holding: sucursales, ventas, costeo, CRM y abastos de The Coffee',
  // Instalable como app (app/manifest.ts); en iPad/iPhone «Agregar a inicio» usa estos datos.
  applicationName: 'The Coffee',
  appleWebApp: { capable: true, title: 'The Coffee', statusBarStyle: 'default' },
  icons: { apple: `${BASE}/app/apple-touch-icon.png` },
};
// Color de la barra del sistema en la app instalada: día; con el modo noche (data-luz) lo cambia el script de <head>.
export const viewport: Viewport = { themeColor: '#f6f4ef' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${texto.variable} ${titulo.variable}`} suppressHydrationWarning>
      <head>
        {/* Modo noche guardado (InterruptorLuz), aplicado antes de pintar; la barra del sistema (theme-color) lo sigue. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var d=document.documentElement;try{if(localStorage.getItem("luz")==="noche")d.setAttribute("data-luz","noche")}catch(e){}function barra(){var c=d.getAttribute("data-luz")==="noche"?"#121212":"#f6f4ef";document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){if(m.content!==c)m.content=c})}barra();var o=new MutationObserver(barra);o.observe(d,{attributes:true,attributeFilter:["data-luz"]});o.observe(document.head,{childList:true})})()`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
