/**
 * 3D Print as a Service (3DPAS) pricing. Used by the server for real quotes (from slicing results)
 * and by the browser for the rough instant estimate, so both always match.
 * All amounts AUD. Change the numbers here to change prices.
 */
export const PRINT_PRICING = {
  /** Jaycar slic3D PETG 1.75 mm, 1 kg spool, single-spool price (checked 10 Dec 2026). */
  filamentPerKg: 17.95,
  /** Extra filament for purge lines, brims, supports trimmed off and the odd failed print. */
  filamentWaste: 1.15,
  /** Average draw of a Bambu Lab printer printing PETG (hot bed ~80 °C, nozzle ~250 °C). */
  printerKw: 0.15,
  /** Electricity, per kWh. */
  electricityPerKwh: 0.30,
  /** Printer running cost per print hour: nozzle and build plate wear, belts, lubrication, depreciation. */
  machinePerHour: 0.50,
  /** Per order: checking the slice, bed prep, removing supports, packing. */
  handlingPerOrder: 4.00,
  /** Per colour beyond the first: AMS filament swaps waste purge filament and add time. */
  extraColourFee: 1.50,
  /** Profit: 50% on top of every cost above. */
  markup: 0.50,
  /** Smallest order we accept (print price, before postage). */
  minimumOrder: 12.00,
  /** Flat postage per order, added after the markup (no profit on postage). */
  postage: 10.00,
} as const;

export const MAX_COLOURS = 4; // Bambu AMS holds 4 spools
export const MAX_QUANTITY = 20;
export const PRINT_FILE_EXT = ["stl", "3mf", "obj"] as const;
export const MAX_PRINT_FILE_MB = 50;

/** Jaycar slic3D PETG colours. Stock is confirmed before printing. */
export const PETG_COLOURS = ["Black", "White", "Grey", "Red", "Blue", "Green", "Yellow", "Orange", "Brown", "Transparent"] as const;

/** Colours for on-screen previews only (swatches and the 3D viewer). */
export const PETG_HEX: Record<string, string> = {
  Black: "#1d1f22", White: "#f1f1ee", Grey: "#8a8f98", Red: "#d0342c", Blue: "#2f6fe0", Green: "#2a9d55",
  Yellow: "#f2c200", Orange: "#f07a1a", Brown: "#7a4b2a", Transparent: "#cfe3ea",
};

export type PriceBreakdown = {
  grams_each: number; hours_each: number; quantity: number; colours: number;
  filament: number; electricity: number; machine: number; handling: number; extra_colours: number;
  cost: number; profit: number; minimum_applied: boolean; print_total: number; postage: number; total: number; total_cents: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Price for `quantity` copies of a model that uses `gramsEach` and `secondsEach` per copy. */
export function quotePrint(gramsEach: number, secondsEach: number, quantity: number, colours: number): PriceBreakdown {
  const p = PRINT_PRICING;
  const hoursEach = secondsEach / 3600;
  const filament = gramsEach * quantity * p.filamentWaste * (p.filamentPerKg / 1000);
  const electricity = hoursEach * quantity * p.printerKw * p.electricityPerKwh;
  const machine = hoursEach * quantity * p.machinePerHour;
  const handling = p.handlingPerOrder;
  const extra = Math.max(0, colours - 1) * p.extraColourFee;
  const cost = filament + electricity + machine + handling + extra;
  const withProfit = cost * (1 + p.markup);
  const minimumApplied = withProfit < p.minimumOrder;
  // Round up to the next 50 cents so prices look tidy, then add postage.
  const printTotal = Math.ceil(Math.max(withProfit, p.minimumOrder) * 2) / 2;
  const total = printTotal + p.postage;
  return {
    grams_each: r2(gramsEach), hours_each: r2(hoursEach), quantity, colours,
    filament: r2(filament), electricity: r2(electricity), machine: r2(machine), handling: r2(handling), extra_colours: r2(extra),
    cost: r2(cost), profit: r2(printTotal - cost), minimum_applied: minimumApplied,
    print_total: printTotal, postage: p.postage, total, total_cents: Math.round(total * 100),
  };
}

/**
 * Rough grams and print time from an STL's volume and surface area (mm³, mm²), assuming
 * Bambu's standard 0.20 mm PETG profile: ~0.8 mm of solid shell, 15% infill inside.
 */
export function estimateFromMesh(volumeMm3: number, areaMm2: number) {
  const shell = Math.min(volumeMm3, areaMm2 * 0.8);
  const solidMm3 = shell + 0.15 * Math.max(0, volumeMm3 - shell);
  const grams = (solidMm3 / 1000) * 1.27; // PETG density 1.27 g/cm³
  const seconds = (0.25 + grams / 25) * 3600; // rough: ~25 g an hour plus warm-up
  return { grams, seconds };
}
