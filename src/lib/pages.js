import { BookOpen, FileText, LayoutDashboard, MessageCircle, Package, Settings, Users, Wallet } from 'lucide-react'

// Every owner page with its icon and colour: the menu, the page headers and the guide all use this.
// tab: false keeps a page out of the five-slot phone tab bar (it stays in the menu).
// whatsapp: true = in the menu for every workshop, in the tab bar only once a number is connected.
export const PAGES = [
  { to: '/dashboard',  key: 'nav_dashboard',  icon: LayoutDashboard, tone: 'blue' },
  { to: '/chats',      key: 'nav_chats',      icon: MessageCircle,   tone: 'green',  tab: false, whatsapp: true },
  { to: '/quotations', key: 'nav_quotations', icon: FileText,        tone: 'indigo', tab: false },
  { to: '/inventory',  key: 'nav_inventory',  icon: Package,         tone: 'purple' },
  { to: '/finance',    key: 'nav_finance',    icon: Wallet,          tone: 'green' },
  { to: '/payroll',    key: 'nav_payroll',    icon: Users,           tone: 'teal' },
  { to: '/settings',   key: 'nav_settings',   icon: Settings,        tone: 'gray' },
  { to: '/guide',      key: 'nav_guide',      icon: BookOpen,        tone: 'orange', tab: false },
]

// `whatsapp` is false when chats are unavailable, null when no number is connected yet.
export const pagesFor = (whatsapp) => PAGES.filter(p => whatsapp !== false || !p.whatsapp)
// Five slots under the thumb: once connected, Chats takes the place of Settings (still in the menu).
export const tabsFor = (connected) => PAGES.filter(p => connected ? p.whatsapp || (p.tab !== false && p.to !== '/settings') : p.tab !== false)
