import { COLORS, HOME_LANE, SAFE, TRACK, tokenCell, type LudoColor, type LudoGame } from '../lib/ludo';

const S = 20; // taille d'une case (unités SVG) ; plateau 15 × 15 = 300
const INACTIVE = { vert: '#A5D6A7', bleu: '#90CAF9' };

interface Props {
  game: LudoGame;
  movable: number[];
  mine: LudoColor | null;
  onPick: (token: number) => void;
}

export function LudoBoard({ game, movable, mine, onPick }: Props) {
  // Regroupe les pions posés sur la même case pour les décaler légèrement.
  const placed: { color: LudoColor; index: number; r: number; c: number }[] = [];
  (['rouge', 'jaune'] as LudoColor[]).forEach((color) =>
    game.tokens[color].forEach((pos, index) => {
      const [r, c] = tokenCell(color, pos, index);
      placed.push({ color, index, r, c });
    }),
  );
  const groups = new Map<string, number>();
  const slot = new Map<string, number>();
  for (const p of placed) {
    const key = `${p.r.toFixed(2)}:${p.c.toFixed(2)}`;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const OFFS = [
    [-4, -4],
    [4, -4],
    [-4, 4],
    [4, 4],
  ];

  return (
    <svg className="ludo-board" viewBox="0 0 300 300" role="img" aria-label="Plateau de Ludo">
      <rect x="0" y="0" width="300" height="300" fill="#fff" />

      {/* Bases */}
      <Base x={0} y={0} fill={COLORS.rouge.fill} />
      <Base x={180} y={0} fill={INACTIVE.vert} />
      <Base x={180} y={180} fill={COLORS.jaune.fill} />
      <Base x={0} y={180} fill={INACTIVE.bleu} />
      {[
        [2, 2],
        [2, 4],
        [4, 2],
        [4, 4],
      ].map(([r, c]) => (
        <circle key={`br${r}${c}`} cx={c! * S} cy={r! * S} r={11} fill={COLORS.rouge.light} />
      ))}
      {[
        [11, 11],
        [11, 13],
        [13, 11],
        [13, 13],
      ].map(([r, c]) => (
        <circle key={`bj${r}${c}`} cx={c! * S} cy={r! * S} r={11} fill={COLORS.jaune.light} />
      ))}

      {/* Parcours */}
      {TRACK.map(([r, c], i) => {
        const start = i === 0 ? COLORS.rouge.fill : i === 26 ? COLORS.jaune.fill : i === 13 ? INACTIVE.vert : i === 39 ? INACTIVE.bleu : '#fff';
        return (
          <g key={`t${i}`}>
            <rect x={c * S} y={r * S} width={S} height={S} fill={start} stroke="#cfd4da" strokeWidth={0.8} />
            {SAFE.includes(i) && i % 13 !== 0 && (
              <text x={c * S + S / 2} y={r * S + S / 2 + 4.5} textAnchor="middle" fontSize="13" fill="#9aa1a9">
                ★
              </text>
            )}
          </g>
        );
      })}

      {/* Couloirs de la maison */}
      {HOME_LANE.rouge.map(([r, c]) => (
        <rect key={`hr${c}`} x={c * S} y={r * S} width={S} height={S} fill={COLORS.rouge.fill} stroke="#fff" strokeWidth={0.8} />
      ))}
      {HOME_LANE.jaune.map(([r, c]) => (
        <rect key={`hj${c}`} x={c * S} y={r * S} width={S} height={S} fill={COLORS.jaune.fill} stroke="#fff" strokeWidth={0.8} />
      ))}
      {[1, 2, 3, 4, 5].map((r) => (
        <rect key={`hv${r}`} x={7 * S} y={r * S} width={S} height={S} fill={INACTIVE.vert} stroke="#fff" strokeWidth={0.8} />
      ))}
      {[9, 10, 11, 12, 13].map((r) => (
        <rect key={`hb${r}`} x={7 * S} y={r * S} width={S} height={S} fill={INACTIVE.bleu} stroke="#fff" strokeWidth={0.8} />
      ))}

      {/* Maison centrale */}
      <polygon points="120,120 120,180 150,150" fill={COLORS.rouge.fill} />
      <polygon points="120,120 180,120 150,150" fill={INACTIVE.vert} />
      <polygon points="180,120 180,180 150,150" fill={COLORS.jaune.fill} />
      <polygon points="120,180 180,180 150,150" fill={INACTIVE.bleu} />

      {/* Pions */}
      {placed.map((p) => {
        const key = `${p.r.toFixed(2)}:${p.c.toFixed(2)}`;
        const crowd = groups.get(key) ?? 1;
        const n = slot.get(key) ?? 0;
        slot.set(key, n + 1);
        const [dx, dy] = crowd > 1 ? OFFS[n % 4]! : [0, 0];
        const cx = p.c * S + dx;
        const cy = p.r * S + dy;
        const can = p.color === mine && movable.includes(p.index);
        const radius = crowd > 1 ? 6 : 7.5;
        return (
          <g
            key={`${p.color}${p.index}`}
            className={`ludo-token${can ? ' can-move' : ''}`}
            style={{ transform: `translate(${cx}px, ${cy}px)` }}
            onClick={can ? () => onPick(p.index) : undefined}
            role={can ? 'button' : undefined}
            aria-label={can ? `Jouer le pion ${p.index + 1}` : undefined}
          >
            {can && <circle r={radius + 4} className="ludo-halo" />}
            <circle r={radius} fill={COLORS[p.color].fill} stroke="#fff" strokeWidth={2} />
            <circle r={radius} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={0.6} />
            <text y={3} textAnchor="middle" fontSize={crowd > 1 ? 7 : 8} fontWeight="700" fill="#fff">
              {p.index + 1}
            </text>
            {can && <circle r={radius + 9} fill="transparent" />}
          </g>
        );
      })}
    </svg>
  );
}

function Base({ x, y, fill }: { x: number; y: number; fill: string }) {
  return (
    <g>
      <rect x={x} y={y} width={120} height={120} fill={fill} />
      <rect x={x + 16} y={y + 16} width={88} height={88} rx={10} fill="#fff" />
    </g>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
};

export function Die({ value, rolling, color }: { value: number | null; rolling?: boolean; color?: string }) {
  return (
    <svg className={`die${rolling ? ' rolling' : ''}`} viewBox="0 0 100 100" aria-label={value ? `Dé : ${value}` : 'Dé'}>
      <rect x="4" y="4" width="92" height="92" rx="18" fill="#fff" stroke={color ?? '#1c1e21'} strokeWidth="5" />
      {value ? (
        PIPS[value]!.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="9" fill="#1c1e21" />)
      ) : (
        <text x="50" y="64" textAnchor="middle" fontSize="42" fill="#9aa1a9">
          ?
        </text>
      )}
    </svg>
  );
}
