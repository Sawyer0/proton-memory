const SEP = ' ---------------------------------------------------------------------';

export interface OrientationAtomRow {
  readonly atomicNumber: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export function buildOrientationBlock(
  kind: 'Standard' | 'Input',
  atoms: readonly OrientationAtomRow[],
): string {
  const rows = atoms.map(
    (a, idx) =>
      `${String(idx + 1).padStart(7)}${String(a.atomicNumber).padStart(11)}${String(0).padStart(12)}` +
      `${a.x.toFixed(6).padStart(16)}${a.y.toFixed(6).padStart(12)}${a.z.toFixed(6).padStart(12)}`,
  );
  return [
    `                         ${kind} orientation:`,
    SEP,
    ' Center     Atomic      Atomic             Coordinates (Angstroms)',
    ' Number     Number       Type             X           Y           Z',
    SEP,
    ...rows,
    SEP,
  ].join('\n');
}

export function buildScfAndDipole(
  energy: number,
  x: number,
  y: number,
  z: number,
  tot: number,
): string {
  return [
    ` SCF Done:  E(RB3LYP) =  ${energy.toFixed(9)}     A.U. after   12 cycles`,
    ' Dipole moment (field-independent basis, Debye):',
    `    X=   ${x.toFixed(4)}    Y=   ${y.toFixed(4)}    Z=   ${z.toFixed(4)}  Tot=   ${tot.toFixed(4)}`,
  ].join('\n');
}

export function buildConvergenceTable(allYes: boolean, stepNumber: number): string {
  const flag = allYes ? 'YES' : 'NO';
  return [
    ` GradGradGradGradGradGradGradGradGradGradGradGradGradGradGradGradGradGrad`,
    ` Step number ${stepNumber} out of a maximum of 300`,
    '         Item               Value     Threshold  Converged?',
    ` Maximum Force            0.000123     0.000450     ${flag}`,
    ` RMS     Force            0.000045     0.000300     ${flag}`,
    ` Maximum Displacement     0.001234     0.001800     ${flag}`,
    ` RMS     Displacement     0.000456     0.001200     ${flag}`,
  ].join('\n');
}

export const SAMPLE_ATOMS: readonly OrientationAtomRow[] = [
  { atomicNumber: 6, x: -4.123456, y: 0.234567, z: -12.345678 },
  { atomicNumber: 1, x: -4.890123, y: 0.345678, z: -13.012345 },
  { atomicNumber: 8, x: 0.123456, y: -0.234567, z: 1.234567 },
];

export function makeStreamingLogFile(
  prefix: string,
  fillerLine: string,
  fillerBytesTarget: number,
  suffix: string,
  name: string,
): File {
  const encoder = new TextEncoder();
  const prefixBytes = encoder.encode(prefix);
  const fillerChunk = encoder.encode((fillerLine + '\n').repeat(512));
  const suffixBytes = encoder.encode(suffix);
  const fillerChunkCount = Math.ceil(fillerBytesTarget / fillerChunk.byteLength);
  const totalBytes =
    prefixBytes.byteLength + fillerChunkCount * fillerChunk.byteLength + suffixBytes.byteLength;

  const file = new File([], name, { type: 'text/plain' });
  Object.defineProperty(file, 'size', { value: totalBytes });
  Object.defineProperty(file, 'stream', {
    value: () => {
      let step = -1;
      return new ReadableStream<Uint8Array>({
        pull(controller) {
          if (step === -1) {
            controller.enqueue(prefixBytes);
          } else if (step < fillerChunkCount) {
            controller.enqueue(fillerChunk);
          } else if (step === fillerChunkCount) {
            controller.enqueue(suffixBytes);
          } else {
            controller.close();
            return;
          }
          step += 1;
        },
      });
    },
  });
  return file;
}
