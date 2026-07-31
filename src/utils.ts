import type { ReducedTrialRow } from "psyflow-web";

export type Judgment = "parity" | "magnitude";
export type ParityMapping = "even_left" | "odd_left";
export type MagnitudeMapping = "smaller_left" | "larger_left";

export type TrialPlan = {
  condition_id: string;
  judgment: Judgment;
  target_number: number;
  mapping: ParityMapping | MagnitudeMapping;
  correct_key: "f" | "j";
  is_practice: boolean;
  trial_index_in_block: number;
  magnitude_side: "small" | "large" | "smaller" | "larger";
  distance: number | null;
  distance_bin: "not_applicable" | "close" | "medium" | "far";
  parity: "even" | "odd";
};

export type BlockSpec = {
  judgment: Judgment;
  mapping: ParityMapping | MagnitudeMapping;
};

const PARITY_DIGITS = Array.from({ length: 10 }, (_, index) => index);
export const REFERENCE_NUMBER = 65;
const DISTANCE_POOLS = {
  close: {
    smaller: [60, 61, 62, 63, 64],
    larger: [66, 67, 68, 69]
  },
  medium: {
    smaller: Array.from({ length: 10 }, (_, index) => 50 + index),
    larger: Array.from({ length: 10 }, (_, index) => 70 + index)
  },
  far: {
    smaller: Array.from({ length: 20 }, (_, index) => 30 + index),
    larger: Array.from({ length: 20 }, (_, index) => 80 + index)
  }
} as const;

function stableSeed(baseSeed: number, ...parts: Array<string | number>) {
  let hash = 0x811c9dc5;
  const text = [baseSeed, ...parts].join("|");
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function makeRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(values: T[], random: () => number) {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [values[index], values[swap]] = [values[swap], values[index]];
  }
  return values;
}

export function blockSpecs(seed: number): BlockSpec[] {
  const parity: ParityMapping[] = ["even_left", "odd_left"];
  const magnitude: MagnitudeMapping[] = ["smaller_left", "larger_left"];
  if (Math.trunc(seed) % 2 !== 0) {
    parity.reverse();
    magnitude.reverse();
  }
  return [
    ...parity.map((mapping) => ({ judgment: "parity" as const, mapping })),
    ...magnitude.map((mapping) => ({ judgment: "magnitude" as const, mapping }))
  ];
}

function eulerianParityDigits(random: () => number) {
  const adjacency = new Map<number, number[]>();
  for (const digit of PARITY_DIGITS) {
    adjacency.set(
      digit,
      shuffle(PARITY_DIGITS.filter((other) => other !== digit), random)
    );
  }
  const start = PARITY_DIGITS[Math.floor(random() * PARITY_DIGITS.length)];
  const stack = [start];
  const circuit: number[] = [];
  while (stack.length > 0) {
    const node = stack.at(-1)!;
    const edges = adjacency.get(node)!;
    if (edges.length > 0) stack.push(edges.pop()!);
    else circuit.push(stack.pop()!);
  }
  circuit.reverse();
  if (circuit.length !== 91) {
    throw new Error("Parity transition generator did not produce 90 edges");
  }
  return circuit.slice(0, -1);
}

function shortParityDigits(count: number, random: () => number) {
  const digits: number[] = [];
  while (digits.length < count) {
    const batch = shuffle([...PARITY_DIGITS], random);
    for (const digit of batch) {
      if (digits.at(-1) === digit) continue;
      digits.push(digit);
      if (digits.length === count) break;
    }
  }
  return digits;
}

function parityKey(digit: number, mapping: ParityMapping): "f" | "j" {
  const category = digit % 2 === 0 ? "even" : "odd";
  const left = mapping === "even_left" ? "even" : "odd";
  return category === left ? "f" : "j";
}

export function generateParityPlans(options: {
  mapping: ParityMapping;
  practice_trials: number;
  experimental_trials: number;
  seed: number;
  block_idx: number;
}): TrialPlan[] {
  const { mapping, practice_trials, experimental_trials, seed, block_idx } = options;
  const random = makeRandom(stableSeed(seed, "parity", mapping, block_idx));
  const practice = shortParityDigits(practice_trials, random);
  const experimental =
    experimental_trials === 90
      ? eulerianParityDigits(random)
      : shortParityDigits(experimental_trials, random);
  return [
    ...practice.map((digit) => ({ digit, isPractice: true })),
    ...experimental.map((digit) => ({ digit, isPractice: false }))
  ].map(({ digit, isPractice }, index) => {
    const parity = digit % 2 === 0 ? "even" : "odd";
    const magnitudeSide = digit <= 4 ? "small" : "large";
    return {
      condition_id: `parity_${mapping}_${parity}_${magnitudeSide}`,
      judgment: "parity",
      target_number: digit,
      mapping,
      correct_key: parityKey(digit, mapping),
      is_practice: isPractice,
      trial_index_in_block: index,
      magnitude_side: magnitudeSide,
      distance: null,
      distance_bin: "not_applicable",
      parity
    };
  });
}

function balancedPoolDraw(pool: readonly number[], count: number, random: () => number) {
  const values: number[] = [];
  while (values.length < count) values.push(...shuffle([...pool], random));
  return values.slice(0, count);
}

function magnitudeKey(
  side: "smaller" | "larger",
  mapping: MagnitudeMapping
): "f" | "j" {
  const left = mapping === "smaller_left" ? "smaller" : "larger";
  return side === left ? "f" : "j";
}

function magnitudeRecords(count: number, random: () => number) {
  if (count % 6 !== 0) throw new Error("Magnitude trial count must be divisible by 6");
  const perCell = count / 6;
  const records: Array<{
    target: number;
    side: "smaller" | "larger";
    distance: number;
    distance_bin: "close" | "medium" | "far";
  }> = [];
  for (const distanceBin of ["close", "medium", "far"] as const) {
    for (const side of ["smaller", "larger"] as const) {
      for (const target of balancedPoolDraw(DISTANCE_POOLS[distanceBin][side], perCell, random)) {
        records.push({
          target,
          side,
          distance: Math.abs(target - REFERENCE_NUMBER),
          distance_bin: distanceBin
        });
      }
    }
  }
  return shuffle(records, random);
}

export function generateMagnitudePlans(options: {
  mapping: MagnitudeMapping;
  practice_trials: number;
  experimental_trials: number;
  seed: number;
  block_idx: number;
}): TrialPlan[] {
  const { mapping, practice_trials, experimental_trials, seed, block_idx } = options;
  const random = makeRandom(stableSeed(seed, "magnitude", mapping, block_idx));
  const roundedPractice = practice_trials % 6 === 0
    ? practice_trials
    : practice_trials + 6 - (practice_trials % 6);
  const practice = magnitudeRecords(roundedPractice, random).slice(0, practice_trials);
  const experimental = magnitudeRecords(experimental_trials, random);
  return [
    ...practice.map((record) => ({ record, isPractice: true })),
    ...experimental.map((record) => ({ record, isPractice: false }))
  ].map(({ record, isPractice }, index) => ({
    condition_id: `magnitude_${mapping}_${record.distance_bin}_${record.side}`,
    judgment: "magnitude",
    target_number: record.target,
    mapping,
    correct_key: magnitudeKey(record.side, mapping),
    is_practice: isPractice,
    trial_index_in_block: index,
    magnitude_side: record.side,
    distance: record.distance,
    distance_bin: record.distance_bin,
    parity: record.target % 2 === 0 ? "even" : "odd"
  }));
}

export function summarizeTrials(rows: ReducedTrialRow[]) {
  const scored = rows.filter((row) => !Boolean(row.is_practice));
  const correct = scored.filter((row) => Boolean(row.correct));
  const rts = correct
    .map((row) => row.response_rt)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return {
    trials: scored.length,
    accuracy: scored.length > 0
      ? scored.filter((row) => Boolean(row.correct)).length / scored.length
      : 0,
    mean_rt: rts.length > 0 ? rts.reduce((sum, value) => sum + value, 0) / rts.length : null,
    omissions: scored.filter((row) => row.outcome === "timeout").length
  };
}
