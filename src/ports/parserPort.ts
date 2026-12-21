import type { SimulationDataset } from '../domain/types';

export interface FileParserPort {
  parse(
    file: File,
    onProgress: (bytesRead: number, totalBytes: number) => void,
    signal: AbortSignal,
  ): Promise<SimulationDataset>;
}
