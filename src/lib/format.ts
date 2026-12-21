import { LOGIN_DOMAIN } from './supabase';

/** Ramène un numéro burkinabè à ses 8 chiffres, ou null s'il n'est pas valable. */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/[\s.\-()]/g, '');
  if (d.startsWith('+226')) d = d.slice(4);
  else if (d.startsWith('00226')) d = d.slice(5);
  else if (d.startsWith('226') && d.length === 11) d = d.slice(3);
  return /^[0-9]{8}$/.test(d) ? d : null;
}

/** Identifiant technique de connexion : le membre ne voit que son numéro. */
export function phoneToLogin(digits: string): string {
  return `226${digits}@${LOGIN_DOMAIN}`;
}

export function prettyPhone(e164: string): string {
  const d = e164.replace('+226', '');
  return `+226 ${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4, 6)} ${d.slice(6, 8)}`;
}

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export function timeAgo(iso: string): string {
  const date = new Date(iso);
  const s = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (s < 60) return "à l'instant";
  const m = Math.round(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const days = Math.round(h / 24);
  if (days === 1) return 'hier';
  if (days < 7) return `il y a ${days} j`;
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return `${date.getDate()} ${MONTHS[date.getMonth()]}${sameYear ? '' : ' ' + date.getFullYear()}`;
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
