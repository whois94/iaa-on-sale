const svg = (path: string) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
  path +
  '</svg>'
const paths = {
  down: 'M6 9l6 6 6-6',
  box: 'M2 7l10-5 10 5v10l-10 5-10-5zM2 7l10 5 10-5M12 12v10M7 4.5l10 5v4',
  clip: 'M8 5H5v17h14V5h-3M9 2h6v5H9zM9 12h6M9 17h4',
  truck:
    'M2 16V5h12v11M14 8h4l4 5v3h-2M7 16h9M4 16H2M8 17a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 1 1 4.6 0M20 17a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 1 1 4.6 0',
  bulb: 'M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8zM10 21h4M10 9l2 2 2-2M12 11v5',
  fast: 'M3 5l9 7-9 7zM12 5l9 7-9 7z',
  volume: 'M3 9h4l6-5v16l-6-5H3zM17 8q3 4 0 8M20 5q5 7 0 14',
  mute: 'M3 9h4l6-5v16l-6-5H3zM17 9l5 6M22 9l-5 6',
  pause: 'M6 5h3v14H6zM15 5h3v14h-3z',
  help: 'M8 8a4 4 0 1 1 6 3.5Q12 12 12 15M12 19v.1',
  tick: 'M4 12l5 5L20 6',
  again: 'M20 4v6h-6M20 10A8.5 8.5 0 1 0 20 16',
  close: 'M6 6l12 12M6 18L18 6',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
}
export function icon(k: keyof typeof paths) {
  return svg(
    '<path d="' +
      paths[k] +
      '"' +
      (['fast', 'pause', 'star'].includes(k) ? ' fill="currentColor"' : '') +
      '/>',
  )
}
export function initIcons() {
  document
    .querySelectorAll<HTMLElement>('[data-icon]')
    .forEach((el) => (el.innerHTML = icon(el.dataset.icon as keyof typeof paths)))
}
export function carIcon() {
  return (
    '<svg class="mini" viewBox="0 0 60 43" aria-hidden="true" stroke="#1b5268" stroke-width="2.6" stroke-linejoin="round">' +
    '<rect x="9" y="28" width="9" height="13" rx="4" fill="#285465"/><rect x="42" y="28" width="9" height="13" rx="4" fill="#285465"/>' +
    '<rect x="6" y="6" width="48" height="29" rx="7" fill="var(--car)"/><rect x="4" y="4" width="52" height="7" rx="3" fill="#fafff2"/>' +
    '<rect x="14" y="15" width="32" height="15" rx="6" fill="#164e64" stroke="none"/><path d="M22 20v4M38 20v4M28 23q2 3 4 0" fill="none" stroke="#d4fff6" stroke-linecap="round"/></svg>'
  )
}
