import { ChevronRight } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { PAGES } from '../lib/pages'
import { useApp } from '../context/AppContext'
import { AppIcon } from './ui'
import { HelpButton } from './Walkthrough'

// One header for every owner page: its icon, where you are (or a kicker), title, one-line
// description, and actions aligned right (wrapping below on phones).
export function PageHeader({ title, description, kicker, actions }) {
  const { workshop } = useApp()
  const { pathname } = useLocation()
  const page = PAGES.find(p => p.to === pathname)
  return (
    <header className="card page-heading">
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3.5 sm:gap-4">
        {page && <AppIcon icon={page.icon} tone={page.tone} size="lg" />}
        <div className="min-w-0">
          <p className="page-kicker flex items-center gap-1">
            <span className="truncate">{workshop?.name || 'Digital Depot'}</span>
            {kicker && <><ChevronRight className="h-3 w-3 flex-shrink-0 text-stone" aria-hidden="true" /><span className="flex-shrink-0">{kicker}</span></>}
          </p>
          <h1>{title}</h1>
          {description && <p className="page-description">{description}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actions}
        {pathname !== '/guide' && <HelpButton className="hidden sm:inline-flex" />}
      </div>
    </header>
  )
}
