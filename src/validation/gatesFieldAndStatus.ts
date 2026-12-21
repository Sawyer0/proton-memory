import type { SimulationDataset, ValidationIssue } from '../domain/types';
import { buildIssue } from './validationHelpers';

export interface ParsedFilenameField {
  readonly label: string;
  readonly sign: -1 | 0 | 1 | 'ambiguous';
}

export function extractFieldLabelFromName(
  fileName: string,
): ParsedFilenameField | undefined {
  const hasPos = /(?:^|[^a-z0-9])(z\+\d+(?:\.\d+)?|fzp)(?:[^a-z0-9]|$)/i.test(fileName);
  const hasNeg = /(?:^|[^a-z0-9])(z-\d+(?:\.\d+)?|fzm)(?:[^a-z0-9]|$)/i.test(fileName);
  const hasZero = /(?:^|[^a-z0-9])(f0|zerofield|field0|z0)(?:[^a-z0-9]|$)/i.test(fileName);

  const matchCount = Number(hasPos) + Number(hasNeg) + Number(hasZero);
  if (matchCount === 0) return undefined;
  if (matchCount > 1) return { label: 'multiple conflicting tags', sign: 'ambiguous' };
  if (hasPos) return { label: fileName.match(/z\+\d+(?:\.\d+)?|fzp/i)?.[0] ?? 'Fzp', sign: 1 };
  if (hasNeg) return { label: fileName.match(/z-\d+(?:\.\d+)?|fzm/i)?.[0] ?? 'Fzm', sign: -1 };
  return { label: fileName.match(/f0|zerofield|field0|z0/i)?.[0] ?? 'F0', sign: 0 };
}

export function validateV4GaussianStatus(
  dataset: SimulationDataset,
): readonly ValidationIssue[] {
  if (dataset.format !== 'gaussian_log') {
    return [];
  }

  const status = dataset.gaussianStatus;
  if (!status) {
    return [
      buildIssue(
        'V4',
        'SOFT_BLOCK_WITH_OVERRIDE',
        dataset.fileName,
        'Gaussian 16 termination and convergence metadata',
        'Missing termination status',
        'Could not determine whether this Gaussian 16 run finished normally.',
      ),
    ];
  }

  if (status.errorTermination) {
    return [
      buildIssue(
        'V4',
        'HARD_REJECT',
        dataset.fileName,
        'Normal termination of Gaussian 16',
        'Error termination',
        'Gaussian 16 crashed with an error termination and cannot be rendered.',
      ),
    ];
  }

  const stepDetail =
    status.lastStepNumber !== undefined ? ` (stopped at Step ${status.lastStepNumber})` : '';

  if (!status.normalTermination || status.isPartialOrUnconverged) {
    return [
      buildIssue(
        'V4',
        'SOFT_BLOCK_WITH_OVERRIDE',
        dataset.fileName,
        'Normal termination + Optimization completed + all convergence YES',
        `Incomplete / unconverged run${stepDetail}`,
        `Gaussian 16 run did not reach normal convergence${stepDetail}. You may inspect the partial frames with the override button.`,
      ),
    ];
  }

  return [];
}

function signOfField(value: number): -1 | 0 | 1 {
  if (value > 0) return 1;
  if (value < 0) return -1;
  return 0;
}

export function validateV5ElectricField(
  dataset: SimulationDataset,
): {
  readonly issues: readonly ValidationIssue[];
  readonly fieldLabelFromName?: string;
  readonly fieldSignConventionNote?: string;
} {
  const issues: ValidationIssue[] = [];
  const nameField = extractFieldLabelFromName(dataset.fileName);
  const rawHeader = dataset.frames.find((f) => f.rawFieldHeader !== undefined)?.rawFieldHeader;
  const headerFieldZ =
    dataset.axialFieldZ ??
    dataset.frames.find((f) => f.electricFieldZ !== undefined)?.electricFieldZ;

  if (nameField?.sign === 'ambiguous') {
    const note = 'Filename contains conflicting E-field tags; field sign was not altered.';
    issues.push(
      buildIssue(
        'V5',
        'WARNING',
        dataset.fileName,
        'Single unambiguous E-field label matching Field= header',
        `Ambiguous filename tags (header: ${rawHeader ?? 'none'})`,
        note,
      ),
    );
    return { issues, fieldLabelFromName: nameField.label, fieldSignConventionNote: note };
  }

  if (rawHeader !== undefined && headerFieldZ === undefined) {
    const note = `Ambiguous internal header "${rawHeader}"; sign convention was not guessed or flipped.`;
    issues.push(
      buildIssue(
        'V5',
        'WARNING',
        dataset.fileName,
        'Signed numeric Field=Z±N or Field=0 header',
        rawHeader,
        note,
      ),
    );
    return {
      issues,
      ...(nameField ? { fieldLabelFromName: nameField.label } : {}),
      fieldSignConventionNote: note,
    };
  }

  if (nameField && headerFieldZ !== undefined) {
    const headerSign = signOfField(headerFieldZ);
    if (nameField.sign !== headerSign) {
      const note = `Filename suggests "${nameField.label}" (sign ${nameField.sign}) but internal header reports "${rawHeader ?? headerFieldZ}" (sign ${headerSign}). Header value preserved without flipping.`;
      issues.push(
        buildIssue(
          'V5',
          'WARNING',
          dataset.fileName,
          `Filename tag "${nameField.label}" consistent with ${rawHeader ?? headerFieldZ}`,
          `Contradiction: ${nameField.label} vs ${rawHeader ?? headerFieldZ}`,
          note,
        ),
      );
      return {
        issues,
        fieldLabelFromName: nameField.label,
        fieldSignConventionNote: note,
      };
    }
  }

  return {
    issues,
    ...(nameField ? { fieldLabelFromName: nameField.label } : {}),
  };
}
