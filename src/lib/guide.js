// The guide: one list used by the Guide page and by the walkthrough on each page, so the
// two never disagree. Texts are in i18n.js: guide_<page> (what the page is for), then
// guide_<page>_<step> and guide_<page>_<step>_d. `at` finds the real thing to point at;
// a step whose thing isn't on screen (no jobs yet, say) is skipped.
const tour = (name) => `[data-tour="${name}"]`

export const GUIDE = [
  { page: 'dashboard', to: '/dashboard', title: 'nav_dashboard', steps: [
    { key: 'new',    at: tour('new-job') },
    { key: 'due',    at: tour('money') },
    { key: 'tiles',  at: tour('attention') },
    { key: 'search', at: tour('job-search') },
    { key: 'card',   at: '.stage-controls' },
    { key: 'photos', at: '.job-card button[aria-expanded]' },
    { key: 'pay',    at: '.job-card-actions' },
    { key: 'report', at: tour('daily-report') },
    { key: 'link',   at: tour('customer-link') },
  ] },
  { page: 'chats', to: '/chats', title: 'nav_chats', whatsapp: true, steps: [
    { key: 'list', at: tour('chat-list') },
    { key: 'filter', at: tour('chat-filter') },
    { key: 'quote', at: tour('chat-quote') },
    { key: 'car',  at: tour('chat-car') },
  ] },
  { page: 'quotations', to: '/quotations', title: 'nav_quotations', steps: [
    { key: 'new',    at: tour('new-quote') },
    { key: 'due',    at: tour('quote-due') },
    { key: 'filter', at: tour('quote-filter') },
    { key: 'card',   at: tour('quote-card') },
  ] },
  { page: 'inventory', to: '/inventory', title: 'nav_inventory', steps: [
    { key: 'tabs', at: tour('catalog-tabs') },
    { key: 'add',  at: tour('catalog-add') },
  ] },
  { page: 'finance', to: '/finance', title: 'nav_finance', steps: [
    { key: 'month',  at: tour('finance-month') },
    { key: 'totals', at: tour('finance-totals') },
    { key: 'add',    at: tour('finance-add') },
    { key: 'tax',    at: tour('finance-tax') },
  ] },
  { page: 'payroll', to: '/payroll', title: 'nav_payroll', steps: [
    { key: 'invite', at: tour('staff-invite') },
    { key: 'add',    at: tour('staff-add') },
    { key: 'stats',  at: tour('staff-stats') },
    { key: 'row',    at: tour('staff-row') },
    { key: 'tabs',   at: tour('staff-tabs') },
  ] },
  { page: 'settings', to: '/settings', title: 'nav_settings', steps: [
    { key: 'details', at: '#bengkel form' },
    { key: 'stages',  at: '#peringkat' },
    { key: 'plan',    at: '#langganan' },
    { key: 'gateway', at: '#pembayaran' },
    { key: 'link',    at: '#link' },
  ] },
]
// Workers have one page of their own, so theirs is a walkthrough only.
export const WORKER_GUIDE = { page: 'worker', title: 'wv_title', steps: [
  { key: 'search', at: tour('worker-search') },
  { key: 'stage',  at: tour('worker-stage') },
  { key: 'photo',  at: '.job-card-actions' },
] }

// Shown at the top of the Guide page. For the next batch: replace the list and raise the
// date; the dashboard then points everyone to the guide once.
export const WHATS_NEW = '2026-12f'
export const NEW_FEATURES = ['followup', 'receipts', 'staff', 'email', 'poster', 'bank', 'phone', 'photos', 'warranty', 'feedback']
