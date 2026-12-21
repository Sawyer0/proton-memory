import type {
  AtomRecord,
  ValidationIssue,
} from '../domain/types';
import {
  buildIssue,
  distance3D,
  distanceSquared3D,
} from './validationHelpers';

export const CNT_CARBON_COUNT = 374;
export const CNT_CAP_H_COUNT = 24;
export const WATER_O_COUNT = 16;
export const WATER_H_COUNT = 33;
const MIN_INTERATOMIC_DIST_A = 0.5;
const MIN_INTERATOMIC_DIST_SQ = MIN_INTERATOMIC_DIST_A * MIN_INTERATOMIC_DIST_A;

export function assignRolesAndCheckV2(
  atoms: readonly AtomRecord[],
  isFullSystem: boolean,
  fileName: string,
  frameIndex: number,
): { readonly atoms: readonly AtomRecord[]; readonly issues: readonly ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const carbons = atoms.filter((a) => a.atomicNumber === 6 || a.element === 'C');
  const oxygens = atoms.filter((a) => a.atomicNumber === 8 || a.element === 'O');

  const assigned: AtomRecord[] = atoms.map((atom) => {
    if (atom.atomicNumber === 6 || atom.element === 'C') {
      return { ...atom, role: 'cnt_carbon' };
    }
    if (atom.atomicNumber === 8 || atom.element === 'O') {
      return { ...atom, role: 'water_o' };
    }
    if (atom.atomicNumber === 1 || atom.element === 'H') {
      if (!isFullSystem) return { ...atom, role: 'water_h' };
      const minDistO = oxygens.reduce(
        (m, o) => Math.min(m, distanceSquared3D(atom, o)),
        Infinity,
      );
      const minDistC = carbons.reduce(
        (m, c) => Math.min(m, distanceSquared3D(atom, c)),
        Infinity,
      );
      return { ...atom, role: minDistO < minDistC ? 'water_h' : 'cnt_cap_h' };
    }
    return { ...atom, role: 'unknown' };
  });

  if (!isFullSystem) {
    return { atoms: assigned, issues };
  }

  const cntC = assigned.filter((a) => a.role === 'cnt_carbon').length;
  const cntH = assigned.filter((a) => a.role === 'cnt_cap_h').length;
  const waterO = assigned.filter((a) => a.role === 'water_o').length;
  const waterH = assigned.filter((a) => a.role === 'water_h').length;

  if (
    cntC !== CNT_CARBON_COUNT ||
    cntH !== CNT_CAP_H_COUNT ||
    waterO !== WATER_O_COUNT ||
    waterH !== WATER_H_COUNT
  ) {
    issues.push(
      buildIssue(
        'V2',
        'HARD_REJECT',
        fileName,
        `CNT(${CNT_CARBON_COUNT} C + ${CNT_CAP_H_COUNT} H) + Water(${WATER_O_COUNT} O + ${WATER_H_COUNT} H)`,
        `CNT(${cntC} C + ${cntH} H) + Water(${waterO} O + ${waterH} H)`,
        'Full System does not cleanly separate into CNT(6,6) shell and 16-water proton wire.',
        frameIndex,
      ),
    );
  }

  for (let i = 0; i < assigned.length; i += 1) {
    for (let j = i + 1; j < assigned.length; j += 1) {
      if (distanceSquared3D(assigned[i], assigned[j]) < MIN_INTERATOMIC_DIST_SQ) {
        const d = distance3D(assigned[i], assigned[j]);
        issues.push(
          buildIssue(
            'V2',
            'HARD_REJECT',
            fileName,
            `All interatomic distances >= ${MIN_INTERATOMIC_DIST_A} A`,
            `${d.toFixed(3)} A between atoms ${assigned[i].index} and ${assigned[j].index}`,
            'Unphysical overlapping atoms detected (< 0.5 A separation).',
            frameIndex,
          ),
        );
        return { atoms: assigned, issues };
      }
    }
  }

  return { atoms: assigned, issues };
}
