import type {
  AtomRecord,
  ProtonLocalization,
  ValidationIssue,
} from '../domain/types';
import { buildIssue, distance3D } from './validationHelpers';

const WATER_O_EXPECTED = 16;
const OH_BOND_CUTOFF_A = 1.3;
const MAX_OO_GAP_WARNING_A = 3.5;
const ZUNDEL_TIE_TOLERANCE_A = 0.08;

export interface ProtonChainResult {
  readonly atoms: readonly AtomRecord[];
  readonly proton?: ProtonLocalization;
  readonly issues: readonly ValidationIssue[];
}

export function analyzeProtonChainV6(
  atoms: readonly AtomRecord[],
  fileName: string,
  frameIndex: number,
): ProtonChainResult {
  const oxygens = atoms
    .filter((a) => a.role === 'water_o')
    .slice()
    .sort((a, b) => a.z - b.z || a.index - b.index);
  const hydrogens = atoms.filter((a) => a.role === 'water_h');

  if (oxygens.length !== WATER_O_EXPECTED || hydrogens.length === 0) {
    return {
      atoms,
      issues: [
        buildIssue(
          'V6',
          'HARD_REJECT',
          fileName,
          `${WATER_O_EXPECTED} water oxygens with hydrogens`,
          `${oxygens.length} oxygen(s), ${hydrogens.length} water hydrogen(s)`,
          'Water wire is missing or structurally broken; cannot localize excess proton.',
          frameIndex,
        ),
      ],
    };
  }

  // Assign O1..O16 along ascending z-axis.
  const oxygenWaterIndex = new Map<number, number>();
  let maxOoGapAngstrom = 0;
  for (let i = 0; i < oxygens.length; i += 1) {
    oxygenWaterIndex.set(oxygens[i].index, i + 1);
    if (i > 0) {
      maxOoGapAngstrom = Math.max(maxOoGapAngstrom, distance3D(oxygens[i - 1], oxygens[i]));
    }
  }

  // Bonded hydrogens within 1.3 A of each oxygen, assigned to nearest oxygen.
  const bondedByO = new Map<number, Array<{ atom: AtomRecord; dist: number }>>();
  for (const o of oxygens) {
    bondedByO.set(o.index, []);
  }
  const hWaterIndex = new Map<number, number>();
  let hasZundelTie = false;

  for (const h of hydrogens) {
    const withinCutoff = oxygens
      .map((o) => ({ o, dist: distance3D(h, o) }))
      .filter((entry) => entry.dist <= OH_BOND_CUTOFF_A)
      .sort((a, b) => a.dist - b.dist || a.o.index - b.o.index);

    if (withinCutoff.length === 0) {
      continue;
    }
    if (
      withinCutoff.length >= 2 &&
      Math.abs(withinCutoff[1].dist - withinCutoff[0].dist) < ZUNDEL_TIE_TOLERANCE_A
    ) {
      hasZundelTie = true;
    }
    const owner = withinCutoff[0];
    bondedByO.get(owner.o.index)?.push({ atom: h, dist: owner.dist });
    hWaterIndex.set(h.index, oxygenWaterIndex.get(owner.o.index) ?? 0);
  }

  // Count O-H bond orientations along +z vs -z.
  let ohPlusZCount = 0;
  let ohMinusZCount = 0;
  for (const o of oxygens) {
    for (const bond of bondedByO.get(o.index) ?? []) {
      const dz = bond.atom.z - o.z;
      if (dz > 0) ohPlusZCount += 1;
      else if (dz < 0) ohMinusZCount += 1;
    }
  }

  // Locate hydronium / excess-proton host (oxygen with >= 3 bonded H).
  const hydroniumCandidates = oxygens
    .map((o) => ({ o, bonds: bondedByO.get(o.index) ?? [] }))
    .filter((entry) => entry.bonds.length >= 3);

  let ambiguous = hasZundelTie;
  let hostEntry: { o: AtomRecord; bonds: Array<{ atom: AtomRecord; dist: number }> };

  if (hydroniumCandidates.length === 1) {
    hostEntry = hydroniumCandidates[0];
  } else if (hydroniumCandidates.length > 1) {
    ambiguous = true;
    hostEntry = hydroniumCandidates
      .slice()
      .sort((a, b) => {
        const meanA = a.bonds.reduce((s, x) => s + x.dist, 0) / a.bonds.length;
        const meanB = b.bonds.reduce((s, x) => s + x.dist, 0) / b.bonds.length;
        return meanA - meanB || a.o.index - b.o.index;
      })[0];
  } else {
    ambiguous = true;
    // Fallback: pick oxygen closest to an unbonded hydrogen, or O8 if none.
    const unbonded = hydrogens.filter((h) => !hWaterIndex.has(h.index));
    const fallbackO =
      unbonded.length > 0
        ? oxygens
            .slice()
            .sort(
              (a, b) =>
                distance3D(unbonded[0], a) - distance3D(unbonded[0], b) ||
                a.index - b.index,
            )[0]
        : oxygens[7];
    hostEntry = { o: fallbackO, bonds: bondedByO.get(fallbackO.index) ?? [] };
  }

  // Excess proton is the longest O-H bond on the host (or nearest unbonded H).
  const excessProtonAtomIndex =
    hostEntry.bonds.length > 0
      ? hostEntry.bonds
          .slice()
          .sort((a, b) => b.dist - a.dist || a.atom.index - b.atom.index)[0].atom.index
      : hydrogens
          .slice()
          .sort(
            (a, b) =>
              distance3D(hostEntry.o, a) - distance3D(hostEntry.o, b) ||
              a.index - b.index,
          )[0].index;

  const enrichedAtoms: AtomRecord[] = atoms.map((atom) => {
    const waterIndex =
      atom.role === 'water_o'
        ? oxygenWaterIndex.get(atom.index)
        : atom.role === 'water_h'
          ? hWaterIndex.get(atom.index)
          : undefined;
    return waterIndex !== undefined ? { ...atom, waterIndex } : atom;
  });

  const hostOxygenIndex = oxygenWaterIndex.get(hostEntry.o.index) ?? 1;
  const issues: ValidationIssue[] = [];

  if (maxOoGapAngstrom > MAX_OO_GAP_WARNING_A) {
    issues.push(
      buildIssue(
        'V6', 'WARNING', fileName,
        `Consecutive O-O distances <= ${MAX_OO_GAP_WARNING_A} A`,
        `Max O-O gap ${maxOoGapAngstrom.toFixed(2)} A`,
        `Potential break detected in the 16-water proton chain (max O-O gap ${maxOoGapAngstrom.toFixed(2)} A).`,
        frameIndex,
      ),
    );
  }
  if (ambiguous) {
    issues.push(
      buildIssue(
        'V6', 'WARNING', fileName,
        'Unambiguous single hydronium host (3 O-H bonds <= 1.3 A)',
        hasZundelTie ? `Shared proton tie near O${hostOxygenIndex}` : `${hydroniumCandidates.length} hydronium candidate(s)`,
        `Excess-proton host assignment near O${hostOxygenIndex} is ambiguous.`,
        frameIndex,
      ),
    );
  }

  return {
    atoms: enrichedAtoms,
    proton: {
      hostOxygenIndex,
      hostAtomIndex: hostEntry.o.index,
      excessProtonAtomIndex,
      ohPlusZCount,
      ohMinusZCount,
      maxOoGapAngstrom,
      ambiguous,
    },
    issues,
  };
}
