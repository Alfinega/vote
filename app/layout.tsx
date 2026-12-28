import '@fontsource-variable/ibm-plex-sans/wght.css'
import '@fontsource-variable/playfair-display/wght.css'
import './globals.css'
import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = { title: 'School elections', robots: { index: false, follow: false } }
export const viewport: Viewport = { themeColor: '#5F0D0F' }
export const dynamic = 'force-dynamic'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en-GB"><body>{children}</body></html>
}
