import type { Speaker } from '../campaign/mission';

/** Small portraits, drawn to match the figures on the islands: a coat, a face and the hat that tells you who it is. */
const face = (coat: string, hat: string, extra = '') => `<svg viewBox="0 0 60 60" aria-hidden="true"><path fill="#34508a" d="M0 0h60v60H0z"/>
<path fill="${coat}" d="M8 60c0-14 9-20 22-20s22 6 22 20z"/><path fill="#c98f63" d="M18 24h24v11c0 8-5 12-12 12s-12-4-12-12z"/>
<path fill="#a86f48" d="M29 31h4v6h-5z"/><path fill="#2c1f14" d="M23 29h3v4h-3zM35 29h3v4h-3z"/>${extra}${hat}</svg>`;

export const FACES: Record<Speaker, { name: string; svg: string }> = {
  pim: { name: 'Pim Underhay', svg: face('#6b7a3a', '<path fill="#8a6a3c" d="M16 24c0-14 28-14 28 0z"/><path fill="#6f5330" d="M14 23h34v4H14z"/>', '<path fill="#e8c23c" d="M44 26l7 3-7 3z"/><path fill="#8e5a38" d="M25 40h10v2H25z"/>') },
  grist: { name: 'Dame Ottoline Grist', svg: face('#1f63a8', '<path fill="#d9cfb8" d="M20 22c0-14 20-14 20 0z"/><path fill="#efe6d0" d="M4 25c8-7 44-7 52 0-8 4-44 4-52 0z"/><path fill="#1f63a8" d="M19 19h22v3H19z"/>', '<path fill="#d8d8dc" d="M15 26h4v14h-4zM41 26h4v14h-4z"/><path fill="#8e5a38" d="M25 41h10v2H25z"/>') },
  carrow: { name: 'Big Tam Carrow', svg: face('#b5281c', '<path fill="#c43a2c" d="M15 26c0-20 30-20 30 0z"/><path fill="#8c1f16" d="M14 24h32v4H14z"/><circle cx="30" cy="8" r="4" fill="#efe3c8"/>', '<path fill="#5a2f18" d="M17 36h26v6c0 9-6 12-13 12s-13-3-13-12z"/><path fill="#c98f63" d="M25 40h10v3H25z"/>') },
  featherstone: { name: 'Hob Featherstone', svg: face('#d09a22', '<path fill="#d09a22" d="M21 22V2h18v20z"/><path fill="#efe6d0" d="M12 21h36v5H12z"/><path fill="#7d5c12" d="M21 16h18v4H21z"/>', '<path fill="#5a3a20" d="M22 38h16v2H22z"/><path fill="#8e5a38" d="M26 42h8v2h-8z"/>') },
};
