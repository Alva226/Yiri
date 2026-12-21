// Géométrie du plateau de Ludo (15 × 15 cases) et règles côté écran.
// Les règles qui comptent vraiment sont appliquées par la base ; ce fichier
// sert seulement à dessiner et à savoir quels pions mettre en évidence.

export type LudoColor = 'rouge' | 'jaune';
export type LudoStatus = 'ouvert' | 'en_cours' | 'termine' | 'annule';

export interface PlayerRef {
  id: string;
  display_name: string;
  avatar_path: string | null;
}

export interface LudoEvent {
  type: 'debut' | 'de' | 'passe' | 'coup' | 'victoire' | 'abandon' | 'forfait';
  color?: LudoColor;
  dice?: number;
  token?: number;
  captured?: number;
  home?: boolean;
  again?: boolean;
}

export interface LudoGame {
  id: string;
  zone_id: string;
  created_by: string;
  invited_id: string | null;
  message: string | null;
  status: LudoStatus;
  player_rouge: string | null;
  player_jaune: string | null;
  turn: LudoColor | null;
  dice: number | null;
  tokens: Record<LudoColor, number[]>;
  last_event: LudoEvent | null;
  moves: number;
  winner: string | null;
  end_reason: 'victoire' | 'abandon' | 'forfait' | null;
  created_at: string;
  started_at: string | null;
  last_action_at: string;
  finished_at: string | null;
  competition_id?: string | null;
  rouge?: PlayerRef | null;
  jaune?: PlayerRef | null;
  invited?: PlayerRef | null;
}

export const COLORS: Record<LudoColor, { fill: string; light: string; label: string }> = {
  rouge: { fill: '#E53935', light: '#FFCDD2', label: 'Rouge' },
  jaune: { fill: '#F9A825', light: '#FFF3C4', label: 'Jaune' },
};

export const OFFSET: Record<LudoColor, number> = { rouge: 0, jaune: 26 };
export const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];

/** Les 52 cases du parcours, en [ligne, colonne], à partir du départ de Rouge. */
export const TRACK: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

/** Couloirs de la maison (positions 51 à 55). */
export const HOME_LANE: Record<LudoColor, [number, number][]> = {
  rouge: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  jaune: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
};

/** Emplacements des pions à la base : [ligne, colonne] en unités de case (continues). */
const BASE_SPOTS: Record<LudoColor, [number, number][]> = {
  rouge: [[2, 2], [2, 4], [4, 2], [4, 4]],
  jaune: [[11, 11], [11, 13], [13, 11], [13, 13]],
};

/** Pions arrivés : regroupés dans le triangle de leur couleur, au centre. */
const FINISH_SPOTS: Record<LudoColor, [number, number][]> = {
  rouge: [[7.1, 6.55], [7.9, 6.55], [7.1, 7.05], [7.9, 7.05]],
  jaune: [[7.1, 8.45], [7.9, 8.45], [7.1, 7.95], [7.9, 7.95]],
};

/** Centre [ligne, colonne] (unités de case, continues) où dessiner un pion. */
export function tokenCell(color: LudoColor, pos: number, index: number): [number, number] {
  if (pos === -1) return BASE_SPOTS[color][index]!;
  if (pos === 56) return FINISH_SPOTS[color][index]!;
  if (pos >= 51) {
    const [r, c] = HOME_LANE[color][pos - 51]!;
    return [r + 0.5, c + 0.5];
  }
  const [r, c] = TRACK[(OFFSET[color] + pos) % 52]!;
  return [r + 0.5, c + 0.5];
}

export function canMove(pos: number, dice: number): boolean {
  if (pos === -1) return dice === 6;
  if (pos >= 0 && pos <= 55) return pos + dice <= 56;
  return false;
}

export function legalTokens(game: LudoGame, color: LudoColor): number[] {
  if (game.dice == null) return [];
  return game.tokens[color].map((p, i) => (canMove(p, game.dice!) ? i : -1)).filter((i) => i >= 0);
}

export function other(color: LudoColor): LudoColor {
  return color === 'rouge' ? 'jaune' : 'rouge';
}

export function myColor(game: LudoGame, uid: string | undefined): LudoColor | null {
  if (!uid) return null;
  if (game.player_rouge === uid) return 'rouge';
  if (game.player_jaune === uid) return 'jaune';
  return null;
}

export function homeCount(game: LudoGame, color: LudoColor): number {
  return game.tokens[color].filter((p) => p === 56).length;
}

/** Phrase courte décrivant le dernier événement de la partie. */
export function describeEvent(ev: LudoEvent | null, names: Record<LudoColor, string>, mine: LudoColor | null): string {
  if (!ev) return '';
  const who = ev.color ? (ev.color === mine ? 'Tu' : names[ev.color]) : '';
  const isMe = ev.color === mine;
  switch (ev.type) {
    case 'debut':
      return `Tirage au sort : ${ev.color === mine ? 'tu commences' : `${names[ev.color!]} commence`}.`;
    case 'de':
      return `${who} ${isMe ? 'as' : 'a'} fait ${ev.dice}.`;
    case 'passe':
      return `${who} ${isMe ? 'as' : 'a'} fait ${ev.dice} : aucun coup possible.`;
    case 'coup': {
      const parts = [`${who} ${isMe ? 'as' : 'a'} joué un ${ev.dice}`];
      if (ev.captured) parts.push(isMe ? 'et mangé un pion adverse !' : 'et mangé un de tes pions !');
      else if (ev.home) parts.push('et rentré un pion à la maison');
      return parts.join(' ') + (ev.again ? ' On rejoue.' : '.');
    }
    case 'victoire':
      return isMe ? 'Tu as rentré ton dernier pion !' : `${names[ev.color!]} a rentré son dernier pion.`;
    case 'abandon':
      return isMe ? 'Tu as abandonné.' : `${names[ev.color!]} a abandonné.`;
    case 'forfait':
      return `${isMe ? 'Tu as' : `${names[ev.color!]} a`} perdu par forfait (24 h sans jouer).`;
  }
}
