const urlLang = new URLSearchParams(globalThis.location?.search).get('lang')
let english = (urlLang || globalThis.localStorage?.getItem('warszawa:lang')) === 'en'
export const L = (pl, en) => (english ? en : pl)
export function locale() {
  return L('pl-PL', 'en-GB')
}
export function choose(lang) {
  english = lang === 'en'
  document.documentElement.lang = lang
  document.title = L('Warszawa · Atlas 3D', 'Warsaw · 3D Atlas')
  localStorage.setItem('warszawa:lang', lang)
  if (urlLang) {
    const u = new URL(location.href)
    u.searchParams.set('lang', lang)
    history.replaceState(null, '', u)
  }
}
export const simple = (s) =>
  String(s || '')
    .toLowerCase()
    .replaceAll('ł', 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
export const number = (n) => n.toLocaleString(locale(), { maximumFractionDigits: 1 })
export const hhmm = (h) =>
  [Math.floor(h), Math.floor((h * 60 + 0.001) % 60)].map((n) => ('0' + n).slice(-2)).join(':')
export const coordinate = (lon, lat) => lat.toFixed(5) + '° N   ' + lon.toFixed(5) + '° E'
export function inWarsaw() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value])
  )
  return {
    date: new Date(+parts.year, +parts.month - 1, +parts.day, 12),
    hour: +parts.hour + +parts.minute / 60
  }
}
export const iso = (d) =>
  [d.getFullYear(), ('0' + (d.getMonth() + 1)).slice(-2), ('0' + d.getDate()).slice(-2)].join('-')
export const modes = { tram: 'TramFront', rail: 'TrainFront', bus: 'Bus', metro: 'TrainFrontTunnel' }
export const mode = (k) =>
  ({ tram: L('Tramwaj', 'Tram'), rail: 'SKM', bus: L('Autobus', 'Bus'), metro: 'Metro' })[k]
export const category = (k) =>
  ({
    office: L('Biurowiec', 'Office'),
    commercial: L('Budynek usługowy', 'Commercial building'),
    industrial: L('Obiekt przemysłowy', 'Industrial building'),
    apartments: L('Budynek mieszkalny', 'Apartment building'),
    house: L('Dom', 'House'),
    residential: L('Budynek mieszkalny', 'Residential building'),
    address: L('Adres', 'Address'),
    street: L('Ulica', 'Street'),
    restaurant: L('Restauracja', 'Restaurant'),
    cafe: L('Kawiarnia', 'Café'),
    school: L('Szkoła', 'School'),
    museum: L('Muzeum', 'Museum'),
    park: L('Park', 'Park'),
    hotel: 'Hotel',
    hospital: L('Szpital', 'Hospital'),
    church: L('Kościół', 'Church'),
    supermarket: 'Supermarket'
  })[k] || L('Obiekt', 'Place')
export const zone = (n) => L('Strefa ', 'Zone ') + String(n).replace('+', ' + ')
