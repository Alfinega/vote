'use client'
import { usePathname } from 'next/navigation'

export function NavLinks({ links }: { links: [string, string][] }) {
  const path = usePathname()
  return <nav aria-label="Main">{links.map(([href, label]) => <a key={href} href={href} aria-current={(href === '/admin' ? path === '/admin' || path.startsWith('/admin/elections') : path.startsWith(href)) ? 'page' : undefined}>{label}</a>)}</nav>
}
