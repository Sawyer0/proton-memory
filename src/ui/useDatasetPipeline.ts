import { useCallback, useRef, type Dispatch } from 'react';
import {
  ParserValidationError,
  assertSupportedExtension,
  createV1Issue,
} from '../adapters/parserShared';
import type { SimulationDataset, ValidationIssue } from '../domain/types';
import { sortAndStitchDatasets } from '../sorting/datasetSorter';
import type { AppAction } from '../state/appStateMachine';
import { validateDatasets } from '../validation/validationEngine';
import type {
  ParserWorkerRequest,
  ParserWorkerResponse,
} from '../workers/parserWorker';

export function preflightCheckFiles(files: readonly File[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const file of files) {
    try {
      assertSupportedExtension(file.name, ['.xyz', '.log'], '.xyz or Gaussian 16 .log file');
      if (file.size === 0) {
        issues.push(
          createV1Issue(file.name, 'Non-empty file (> 0 bytes)', '0 bytes', 'File is empty and contains no simulation data.'),
        );
      }
    } catch (error) {
      if (error instanceof ParserValidationError) issues.push(error.issue);
    }
  }
  return issues;
}

function parseSingleFileWithWorker(
  worker: Worker,
  requestId: string,
  file: File,
  onProgress: (msg: Extract<ParserWorkerResponse, { type: 'PROGRESS' }>) => void,
): Promise<SimulationDataset> {
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<ParserWorkerResponse>): void => {
      const msg = event.data;
      if (msg.requestId !== requestId) return;

      if (msg.type === 'PROGRESS') {
        onProgress(msg);
        return;
      }
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);

      if (msg.type === 'SUCCESS') {
        resolve(msg.dataset);
      } else if (msg.type === 'ERROR') {
        reject(msg.issues);
      } else {
        reject(new Error('CANCELLED'));
      }
    };

    const onError = (err: ErrorEvent): void => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      reject([createV1Issue(file.name, 'Valid .xyz or Gaussian 16 .log file', 'Worker runtime error', err.message || 'Web Worker encountered an unexpected error.')]);
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    const request: ParserWorkerRequest = { type: 'PARSE_FILE', requestId, file };
    worker.postMessage(request);
  });
}

export function useDatasetPipeline(dispatch: Dispatch<AppAction>) {
  const workerRef = useRef<Worker | null>(null);
  const runIdRef = useRef(0);

  const terminateWorker = useCallback(() => {
    runIdRef.current += 1;
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  const ingestFiles = useCallback(
    async (files: readonly File[]) => {
      if (files.length === 0) return;

      const descriptors = files.map((f) => ({ name: f.name, size: f.size }));
      dispatch({ type: 'UPLOAD_FILES', files: descriptors });

      const preflightIssues = preflightCheckFiles(files);
      if (preflightIssues.length > 0) {
        dispatch({ type: 'PARSE_FAILURE', issues: preflightIssues });
        return;
      }

      terminateWorker();
      const currentRunId = runIdRef.current;
      const worker = new Worker(
        new URL('../workers/parserWorker.ts', import.meta.url),
        { type: 'module' },
      );
      workerRef.current = worker;

      const totalBatchBytes = files.reduce((sum, f) => sum + f.size, 0);
      const parsedDatasets: SimulationDataset[] = [];
      let completedBytes = 0;
      let completedFrames = 0;

      try {
        for (let i = 0; i < files.length; i += 1) {
          if (runIdRef.current !== currentRunId) return;
          const file = files[i];
          const requestId = `${currentRunId}-${i}-${file.name}`;

          const dataset = await parseSingleFileWithWorker(
            worker,
            requestId,
            file,
            (msg) => {
              if (runIdRef.current !== currentRunId) return;
              dispatch({
                type: 'PARSE_PROGRESS',
                progress: {
                  fileName: msg.fileName,
                  bytesRead: completedBytes + msg.bytesRead,
                  totalBytes: totalBatchBytes,
                  framesParsed: completedFrames + msg.framesParsed,
                  activeGate: msg.activeGate,
                },
              });
            },
          );

          parsedDatasets.push(dataset);
          completedBytes += file.size;
          completedFrames += dataset.frames.length;
        }

        if (runIdRef.current !== currentRunId) return;
        terminateWorker();

        dispatch({
          type: 'PARSE_PROGRESS',
          progress: {
            fileName: files[files.length - 1].name,
            bytesRead: totalBatchBytes,
            totalBytes: totalBatchBytes,
            framesParsed: completedFrames,
            activeGate: 'V6',
          },
        });

        const validated = validateDatasets(parsedDatasets, descriptors);
        const sorted = sortAndStitchDatasets(validated.datasets);

        if (validated.validation.passed) {
          dispatch({
            type: 'PARSE_SUCCESS',
            datasets: sorted.datasets,
            validation: validated.validation,
            displayMode: validated.displayMode ?? undefined,
            sortMode: sorted.sortMode,
          });
        } else {
          dispatch({
            type: 'VALIDATION_FAIL',
            datasets: sorted.datasets,
            validation: validated.validation,
            displayMode: validated.displayMode ?? undefined,
          });
        }
      } catch (err) {
        if (runIdRef.current !== currentRunId) return;
        terminateWorker();
        const issues = Array.isArray(err) ? (err as ValidationIssue[]) : [];
        dispatch({ type: 'PARSE_FAILURE', issues });
      }
    },
    [dispatch, terminateWorker],
  );

  return { ingestFiles, terminateWorker };
}
