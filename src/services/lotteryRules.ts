import { MultipleBetType, DrawSimulationResult, TicketDraw } from '../types/lottery';

export interface BetOption {
  type: MultipleBetType;
  label: string;
  numbersCount: number;
  betsGenerated: number;
  totalCost: number;
  description: string;
}

export const OFFICIAL_MULTIPLE_BETS: BetOption[] = [
  {
    type: 'MULTIPLE_7',
    label: 'Múltiple de 7 números',
    numbersCount: 7,
    betsGenerated: 7,
    totalCost: 7.0,
    description: '7 apuestas simples (1 bloque de 7 números marcados)',
  },
  {
    type: 'MULTIPLE_8',
    label: 'Múltiple de 8 números',
    numbersCount: 8,
    betsGenerated: 28,
    totalCost: 28.0,
    description: '28 apuestas simples (1 bloque de 8 números)',
  },
  {
    type: 'MULTIPLE_5',
    label: 'Múltiple de 5 números (Autorizada)',
    numbersCount: 5,
    betsGenerated: 44,
    totalCost: 44.0,
    description: '44 apuestas simples (el terminal combina con los restantes 44 números)',
  },
  {
    type: 'MULTIPLE_9',
    label: 'Múltiple de 9 números',
    numbersCount: 9,
    betsGenerated: 84,
    totalCost: 84.0,
    description: '84 apuestas simples (1 bloque de 9 números)',
  },
  {
    type: 'MULTIPLE_10',
    label: 'Múltiple de 10 números',
    numbersCount: 10,
    betsGenerated: 210,
    totalCost: 210.0,
    description: '210 apuestas simples (1 bloque de 10 números)',
  },
  {
    type: 'MULTIPLE_11',
    label: 'Múltiple de 11 números',
    numbersCount: 11,
    betsGenerated: 462,
    totalCost: 462.0,
    description: '462 apuestas simples (1 bloque de 11 números)',
  },
];

export type CombinationStatus = 'READY' | 'CLOSE' | 'WAITING';

export interface BlockCombinationOption {
  id: string;
  description: string;
  blocks: number[];
  ticketsCount: number;
  totalPlayers: number;
  totalCost: number;
  diffFromEnrolled: number; // positivo = faltan jugadores, <= 0 = cubierto/sobran
  status: CombinationStatus;
  statusLabel: string;
  gapLabel: string;
}

const PRIMITIVA_BLOCK_VALUES = [7, 28, 44, 84, 210, 462] as const;

function formatBlocksDescription(blocks: number[]): string {
  const counts = new Map<number, number>();
  for (const b of blocks) {
    counts.set(b, (counts.get(b) || 0) + 1);
  }
  const sortedEntries = Array.from(counts.entries()).sort((a, b) => b[0] - a[0]);
  return sortedEntries
    .map(([val, qty]) => (qty > 1 ? `${val} × ${qty}` : `${val}`))
    .join(' + ');
}

/**
 * Genera combinaciones válidas (1 a 3 boletos, más múltiplos directos de 4x pequeños)
 * a partir de los bloques oficiales [7, 28, 44, 84, 210, 462] a 1 €/apuesta.
 */
export function generateBlockCombinations(enrolledCount: number): BlockCombinationOption[] {
  const safeEnrolled = Math.max(0, Math.floor(enrolledCount));
  const bestBySum = new Map<number, { blocks: number[]; ticketsCount: number; maxBlock: number }>();

  const registerCombo = (blocks: number[]) => {
    const sum = blocks.reduce((acc, v) => acc + v, 0);
    const maxAllowed = Math.max(safeEnrolled + 90, 220);
    // Siempre incluimos bloques individuales (210, 462) o sumas cercanas al cupo actual
    if (blocks.length > 1 && sum > maxAllowed) return;

    const sortedDesc = [...blocks].sort((a, b) => b - a);
    const maxBlock = sortedDesc[0] || 0;
    const existing = bestBySum.get(sum);

    if (
      !existing ||
      sortedDesc.length < existing.ticketsCount ||
      (sortedDesc.length === existing.ticketsCount && maxBlock > existing.maxBlock)
    ) {
      bestBySum.set(sum, {
        blocks: sortedDesc,
        ticketsCount: sortedDesc.length,
        maxBlock,
      });
    }
  };

  // Combinaciones de 1, 2 y 3 boletos
  for (let i = 0; i < PRIMITIVA_BLOCK_VALUES.length; i++) {
    const a = PRIMITIVA_BLOCK_VALUES[i];
    registerCombo([a]);
    for (let j = i; j < PRIMITIVA_BLOCK_VALUES.length; j++) {
      const b = PRIMITIVA_BLOCK_VALUES[j];
      registerCombo([a, b]);
      for (let k = j; k < PRIMITIVA_BLOCK_VALUES.length; k++) {
        const c = PRIMITIVA_BLOCK_VALUES[k];
        registerCombo([a, b, c]);
      }
    }
  }

  // Múltiplos adicionales útiles de 4 boletos para bloques medios/pequeños (ej. 44 × 4 = 176)
  for (const val of [7, 28, 44]) {
    registerCombo([val, val, val, val]);
  }

  const list: BlockCombinationOption[] = Array.from(bestBySum.entries())
    .map(([multipleSum, meta]) => {
      const diff = multipleSum - safeEnrolled;
      const closeThreshold = Math.max(6, Math.ceil(multipleSum * 0.15));

      let status: CombinationStatus = 'WAITING';
      let statusLabel = '⚪ En espera';
      let gapLabel = `Faltan ${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'jugador' : 'jugadores'}`;
      let description = formatBlocksDescription(meta.blocks);
      let simpleBetsCount = 0;
      let effectivePlayers = multipleSum;

      if (multipleSum <= safeEnrolled) {
        simpleBetsCount = safeEnrolled - multipleSum;
        effectivePlayers = safeEnrolled;
        status = 'READY';
        statusLabel = '🟢 Listo para jugar';
        if (simpleBetsCount === 0) {
          gapLabel = 'Cupo exacto (0 suplentes)';
          description = formatBlocksDescription(meta.blocks);
        } else {
          gapLabel = `Cubierto con ${simpleBetsCount} ${simpleBetsCount === 1 ? 'apuesta simple' : 'apuestas sencillas'} (0 fuera)`;
          description = `${formatBlocksDescription(meta.blocks)} + ${simpleBetsCount} sencillas`;
        }
      } else {
        const missing = multipleSum - safeEnrolled;
        if (missing <= closeThreshold) {
          status = 'CLOSE';
          statusLabel = '🟡 Muy cerca';
        } else {
          status = 'WAITING';
          statusLabel = '⚪ En espera';
        }
        gapLabel = `Faltan ${missing} ${missing === 1 ? 'jugador' : 'jugadores'}`;
      }

      const multipleResguardos = meta.blocks.length;
      const simpleResguardos = simpleBetsCount > 0 ? Math.ceil(simpleBetsCount / 8) : 0;
      const totalTickets = multipleResguardos + simpleResguardos;

      return {
        id: meta.blocks.join('-'),
        description,
        blocks: meta.blocks,
        ticketsCount: totalTickets,
        totalPlayers: multipleSum,
        effectivePlayers,
        simpleBetsCount,
        totalCost: safeEnrolled >= multipleSum ? safeEnrolled : multipleSum,
        diffFromEnrolled: diff,
        status,
        statusLabel,
        gapLabel,
      };
    })
    .sort((a, b) => {
      const statusOrder: Record<CombinationStatus, number> = { READY: 1, CLOSE: 2, WAITING: 3 };
      if (statusOrder[a.status] !== statusOrder[b.status]) {
        return statusOrder[a.status] - statusOrder[b.status];
      }
      if (a.status === 'READY' && b.status === 'READY') {
        if (a.simpleBetsCount !== b.simpleBetsCount) {
          return a.simpleBetsCount - b.simpleBetsCount;
        }
        if (a.ticketsCount !== b.ticketsCount) {
          return a.ticketsCount - b.ticketsCount;
        }
      }
      return a.totalCost - b.totalCost;
    });

  return list;
}

export function getRecommendedBet(playersCount: number): BetOption {
  const exact = OFFICIAL_MULTIPLE_BETS.find(b => b.totalCost === playersCount);
  if (exact) return exact;

  if (playersCount <= 10) return OFFICIAL_MULTIPLE_BETS[0];
  if (playersCount <= 35) return OFFICIAL_MULTIPLE_BETS[1];
  if (playersCount <= 60) return OFFICIAL_MULTIPLE_BETS[2]; // 44 apuestas = 44€
  if (playersCount <= 120) return OFFICIAL_MULTIPLE_BETS[3]; // 84 apuestas = 84€
  if (playersCount <= 300) return OFFICIAL_MULTIPLE_BETS[4]; // 210 apuestas = 210€
  return OFFICIAL_MULTIPLE_BETS[5]; // 462 apuestas
}

/**
 * Cálculo del escrutinio de una jugada de La Primitiva
 */
export function calculateScrutiny(
  playedNumbers: number[],
  playedReintegro: number,
  winningNumbers: number[],
  complementario: number,
  reintegro: number,
  betType: MultipleBetType = 'MULTIPLE_5',
  activePlayersCount: number = 44
): DrawSimulationResult {
  const hitsArray = playedNumbers.filter(n => winningNumbers.includes(n));
  const hits = hitsArray.length;
  const complementarioHit = playedNumbers.includes(complementario);
  const reintegroHit = playedReintegro === reintegro;

  let prizeAmount = 0;
  let category = 'Sin premio oficial';

  if (betType === 'MULTIPLE_5') {
    if (hits === 5) {
      prizeAmount = 1850000;
      category = '¡Premio de Categoría Especial / 1ª Categoría!';
    } else if (hits === 4) {
      prizeAmount = 5200;
      category = '4 aciertos en Múltiple de 5 (2x 5 Aciertos + 42x 4 Aciertos)';
    } else if (hits === 3) {
      prizeAmount = 126.4;
      category = '3 aciertos en Múltiple de 5 (3x 4 Aciertos + 41x 3 Aciertos)';
    } else if (hits === 2) {
      prizeAmount = 8.0;
      category = '2 aciertos en Múltiple (4x 5ª Cat / Reintegros)';
    }
  } else if (betType === 'MULTIPLE_8') {
    if (hits === 6) {
      prizeAmount = 1450000;
      category = '¡6 Aciertos en Múltiple de 8!';
    } else if (hits === 5 && complementarioHit) {
      prizeAmount = 62000;
      category = '5 Aciertos + C en Múltiple de 8';
    } else if (hits === 5) {
      prizeAmount = 6800;
      category = '5 Aciertos en Múltiple de 8 (3x 5ª + 15x 4ª)';
    } else if (hits === 4) {
      prizeAmount = 350.0;
      category = '4 Aciertos en Múltiple de 8 (6x 4ª + 16x 5ª)';
    } else if (hits === 3) {
      prizeAmount = 80.0;
      category = '3 Aciertos en Múltiple de 8 (10x 5ª)';
    }
  } else {
    if (hits === 6) {
      prizeAmount = 1200000;
      category = '¡6 Aciertos (1ª Categoría)!';
    } else if (hits === 5 && complementarioHit) {
      prizeAmount = 28500;
      category = '5 Aciertos + C (2ª Categoría)';
    } else if (hits === 5) {
      prizeAmount = 1850;
      category = '5 Aciertos (3ª Categoría)';
    } else if (hits === 4) {
      prizeAmount = 58.2;
      category = '4 Aciertos (4ª Categoría)';
    } else if (hits === 3) {
      prizeAmount = 8.0;
      category = '3 Aciertos (5ª Categoría)';
    }
  }

  if (reintegroHit) {
    const reintegroValue =
      betType === 'MULTIPLE_5'
        ? 44.0
        : betType === 'MULTIPLE_8'
        ? 28.0
        : betType === 'MULTIPLE_9'
        ? 84.0
        : betType === 'MULTIPLE_10'
        ? 210.0
        : betType === 'MULTIPLE_11'
        ? 462.0
        : 7.0;
    prizeAmount += reintegroValue;
    category += ` + Reintegro (${reintegroValue.toFixed(2)} €)`;
  }

  const isMayor = prizeAmount > 2000;

  let taxWithheld = 0;
  if (prizeAmount > 40000) {
    taxWithheld = (prizeAmount - 40000) * 0.2;
  }
  const netTotal = prizeAmount - taxWithheld;
  const netPerPlayer = activePlayersCount > 0 ? netTotal / activePlayersCount : 0;

  return {
    hits,
    complementarioHit,
    reintegroHit,
    prizeAmount,
    category,
    isMayor,
    taxWithheld,
    netPerPlayer,
  };
}

export interface MultiTicketScrutinyItem {
  ticketId: string;
  ticket: TicketDraw;
  matchedNumbers: number[];
  result: DrawSimulationResult;
}

export interface MultiTicketScrutinySummary {
  items: MultiTicketScrutinyItem[];
  totalHits: number;
  anyComplementarioHit: boolean;
  anyReintegroHit: boolean;
  totalPrizeAmount: number;
  combinedCategory: string;
  isMayor: boolean;
  taxWithheld: number;
  netPerPlayer: number;
}

/**
 * Escrutinio conjunto para jornadas con 1, 2 o más resguardos sellados.
 * Suma los aciertos y los premios obtenidos entre todos los boletos de la jornada.
 */
export function calculateMultiTicketScrutiny(
  jornadaTickets: TicketDraw[],
  winningNumbers: number[],
  complementario: number,
  reintegro: number,
  activePlayersCount: number = 44
): MultiTicketScrutinySummary {
  const items: MultiTicketScrutinyItem[] = jornadaTickets.map(ticket => {
    const matchedNumbers = (ticket.playedNumbers || [])
      .filter(n => winningNumbers.includes(n))
      .sort((a, b) => a - b);
    const result = calculateScrutiny(
      ticket.playedNumbers || [],
      ticket.playedReintegro,
      winningNumbers,
      complementario,
      reintegro,
      ticket.betType,
      activePlayersCount
    );
    return {
      ticketId: ticket.id,
      ticket,
      matchedNumbers,
      result,
    };
  });

  const totalHits = items.reduce((sum, item) => sum + item.result.hits, 0);
  const anyComplementarioHit = items.some(item => item.result.complementarioHit);
  const anyReintegroHit = items.some(item => item.result.reintegroHit);
  const totalPrizeAmount = items.reduce((sum, item) => sum + item.result.prizeAmount, 0);
  const isMayor = totalPrizeAmount > 2000;
  const taxWithheld = totalPrizeAmount > 40000 ? (totalPrizeAmount - 40000) * 0.2 : 0;
  const netPerPlayer = activePlayersCount > 0 ? (totalPrizeAmount - taxWithheld) / activePlayersCount : 0;

  let combinedCategory = 'Sin premio oficial';
  if (items.length === 1) {
    combinedCategory = items[0].result.category;
  } else if (items.length > 1) {
    const winningCats = items
      .filter(item => item.result.prizeAmount > 0)
      .map((item, idx) => `B${idx + 1}: ${item.result.category}`);
    combinedCategory =
      winningCats.length > 0
        ? winningCats.join(' · ')
        : `Sin premio (${items.length} resguardos revisados)`;
  }

  return {
    items,
    totalHits,
    anyComplementarioHit,
    anyReintegroHit,
    totalPrizeAmount,
    combinedCategory,
    isMayor,
    taxWithheld,
    netPerPlayer,
  };
}

export interface CycleMilestone {
  title: string;
  jornadasLabel: string;
  dateRangeLabel: string;
  explanation: string;
  isCurrent?: boolean;
}

export function calculateCycleMilestones(
  startDateStr: string,
  cycleLength: number,
  currentJornada: number
): CycleMilestone[] {
  const baseDate = startDateStr ? new Date(startDateStr + 'T00:00:00') : new Date('2027-01-14T00:00:00');
  if (isNaN(baseDate.getTime())) {
    baseDate.setTime(new Date('2027-01-14T00:00:00').getTime());
  }

  const addWeeks = (date: Date, weeks: number): Date => {
    const d = new Date(date);
    d.setDate(d.getDate() + weeks * 7);
    return d;
  };

  const formatDate = (d: Date): string => {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const N = Math.max(1, cycleLength);
  const j1Date = baseDate;
  const jTr1Start = addWeeks(baseDate, N - 6);
  const jTr1End = addWeeks(baseDate, N - 4);
  const jTr2Start = jTr1End;
  const jTr2End = addWeeks(baseDate, N - 2);
  const jCloseStart = jTr2End;
  const jCloseEnd = addWeeks(baseDate, N - 1);
  const jNextStart = addWeeks(baseDate, N);

  const tr1StartNum = Math.max(1, N - 5);
  const tr1EndNum = Math.max(1, N - 3);
  const tr2StartNum = Math.max(1, N - 3);
  const tr2EndNum = Math.max(1, N - 1);
  const closeStartNum = Math.max(1, N - 1);
  const closeEndNum = N;

  return [
    {
      title: 'Inicio del Ciclo',
      jornadasLabel: `Jornada 1`,
      dateRangeLabel: formatDate(j1Date),
      explanation: 'Primer sorteo oficial del ciclo vigente y arranque de las apuestas del bloque.',
      isCurrent: currentJornada === 1,
    },
    {
      title: 'Tramo 1 — Renovación de Titulares',
      jornadasLabel: `Jornadas ${tr1StartNum} a ${tr1EndNum}`,
      dateRangeLabel: `${formatDate(jTr1Start)} al ${formatDate(jTr1End)}`,
      explanation: 'Plazo exclusivo de 2 semanas (14 días) para que los socios titulares actuales abonen su cuota y aseguren su plaza para el siguiente ciclo.',
      isCurrent: currentJornada >= tr1StartNum && currentJornada <= tr1EndNum,
    },
    {
      title: 'Tramo 2 — Bajas y Aviso a Suplentes',
      jornadasLabel: `Jornadas ${tr2StartNum} a ${tr2EndNum}`,
      dateRangeLabel: `${formatDate(jTr2Start)} al ${formatDate(jTr2End)}`,
      explanation: 'Tramitación de bajas de quienes no hayan renovado y plazo de 2 semanas (14 días) para avisar por orden a los suplentes y gestionar nuevas incorporaciones.',
      isCurrent: currentJornada >= tr2StartNum && currentJornada <= tr2EndNum,
    },
    {
      title: 'Cierre y Último Sorteo',
      jornadasLabel: `Jornadas ${closeStartNum} a ${closeEndNum}`,
      dateRangeLabel: `${formatDate(jCloseStart)} al ${formatDate(jCloseEnd)}`,
      explanation: 'Lista definitiva cerrada una semana antes para preparar las apuestas del nuevo bloque y celebración del último sorteo del ciclo vigente.',
      isCurrent: currentJornada >= closeStartNum && currentJornada <= closeEndNum,
    },
    {
      title: 'Arranque Siguiente Ciclo',
      jornadasLabel: `Ciclo Siguiente (J1)`,
      dateRangeLabel: formatDate(jNextStart),
      explanation: 'Comienzo del nuevo ciclo con el grupo actualizado y las nuevas combinaciones en juego.',
      isCurrent: false,
    },
  ];
}
