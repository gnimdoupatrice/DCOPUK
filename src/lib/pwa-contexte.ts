/** Partagé par l'installation et les notifications : jamais de worker dans l'aperçu. */
export function contextePwaRefuse(production: boolean, hostname: string, iframe: boolean, search: string): boolean {
  const h = hostname.toLowerCase();
  const domaineLovable = /\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(h);
  const label = h.split('.')[0] ?? '';
  return !production || iframe || new URLSearchParams(search).get('sw') === 'off' ||
    (domaineLovable && (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label))) ||
    ['lovableproject.com', 'lovableproject-dev.com', 'beta.lovable.dev'].some((d) => h === d || h.endsWith(`.${d}`));
}