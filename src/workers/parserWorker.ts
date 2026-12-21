import {
  ParserValidationError,
  isAbortError,
  parseXyzFile,
} from '../adapters/xyzParser';
import type {
  SimulationDataset,
  ValidationGateId,
  ValidationIssue,
} from '../domain/types';

export type ParserWorkerRequest =
  | {
      readonly type: 'PARSE_FILE';
      readonly requestId: string;
      readonly file: File;
    }
  | {
      readonly type: 'CANCEL';
      readonly requestId?: string;
    };

export type ParserWorkerResponse =
  | {
      readonly type: 'PROGRESS';
      readonly requestId: string;
      readonly fileName: string;
      readonly bytesRead: number;
      readonly totalBytes: number;
      readonly framesParsed: number;
      readonly activeGate: ValidationGateId;
    }
  | {
      readonly type: 'SUCCESS';
      readonly requestId: string;
      readonly dataset: SimulationDataset;
    }
  | {
      readonly type: 'ERROR';
      readonly requestId: string;
      readonly issues: readonly ValidationIssue[];
    }
  | {
      readonly type: 'CANCELLED';
      readonly requestId: string;
    };

function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1 || idx === fileName.length - 1) {
    return '';
  }
  return fileName.slice(idx).toLowerCase();
}

export function createParserWorkerController(
  postMessage: (message: ParserWorkerResponse) => void,
): { handleMessage: (request: ParserWorkerRequest) => Promise<void> } {
  let activeRequestId: string | null = null;
  let activeAbortController: AbortController | null = null;

  const cancelActive = (targetRequestId?: string): void => {
    if (
      activeAbortController === null ||
      activeRequestId === null ||
      (targetRequestId !== undefined && targetRequestId !== activeRequestId)
    ) {
      return;
    }
    const cancelledId = activeRequestId;
    const controller = activeAbortController;
    activeRequestId = null;
    activeAbortController = null;
    controller.abort();
    postMessage({ type: 'CANCELLED', requestId: cancelledId });
  };

  const handleMessage = async (request: ParserWorkerRequest): Promise<void> => {
    if (request.type === 'CANCEL') {
      cancelActive(request.requestId);
      return;
    }

    // Abort any superseded in-flight parse cleanly before starting the new one.
    cancelActive();

    const { requestId, file } = request;
    const ext = getExtension(file.name);

    if (ext === '.chk' || (ext !== '.xyz' && ext !== '.log')) {
      postMessage({
        type: 'ERROR',
        requestId,
        issues: [
          {
            gateId: 'V1',
            severity: 'HARD_REJECT',
            fileName: file.name,
            expected: '.xyz or Gaussian 16 .log file',
            actual: ext === '.chk' ? 'Binary .chk checkpoint file' : ext || 'no extension',
            message:
              ext === '.chk'
                ? 'Binary Gaussian checkpoint (.chk) files are out of scope and rejected before reading.'
                : `Unsupported file extension "${ext || '(none)'}". Only .xyz and .log files are accepted.`,
          },
        ],
      });
      return;
    }

    if (ext === '.log') {
      postMessage({
        type: 'ERROR',
        requestId,
        issues: [
          {
            gateId: 'V1',
            severity: 'HARD_REJECT',
            fileName: file.name,
            expected: '.xyz coordinate file (Gaussian .log parser pending Prompt 3)',
            actual: '.log file',
            message:
              'Gaussian 16 .log streaming parser is not implemented yet (scheduled for Prompt 3).',
          },
        ],
      });
      return;
    }

    const controller = new AbortController();
    activeRequestId = requestId;
    activeAbortController = controller;

    try {
      const dataset = await parseXyzFile(
        file,
        (details) => {
          if (activeRequestId !== requestId || controller.signal.aborted) {
            return;
          }
          postMessage({
            type: 'PROGRESS',
            requestId,
            fileName: file.name,
            ...details,
          });
        },
        controller.signal,
      );

      if (activeRequestId === requestId && !controller.signal.aborted) {
        activeRequestId = null;
        activeAbortController = null;
        postMessage({ type: 'SUCCESS', requestId, dataset });
      }
    } catch (error) {
      if (isAbortError(error)) {
        return;
      }

      if (activeRequestId === requestId) {
        activeRequestId = null;
        activeAbortController = null;
      }

      if (error instanceof ParserValidationError) {
        postMessage({
          type: 'ERROR',
          requestId,
          issues: [error.issue],
        });
        return;
      }

      const message =
        error instanceof Error ? error.message : 'Unknown error while parsing .xyz file.';
      postMessage({
        type: 'ERROR',
        requestId,
        issues: [
          {
            gateId: 'V1',
            severity: 'HARD_REJECT',
            fileName: file.name,
            expected: 'Valid UTF-8 .xyz coordinate file',
            actual: 'Parse exception',
            message,
          },
        ],
      });
    }
  };

  return { handleMessage };
}

interface WorkerGlobalLike {
  onmessage: ((event: MessageEvent<ParserWorkerRequest>) => void) | null;
  postMessage: (message: ParserWorkerResponse) => void;
}

if (
  typeof self !== 'undefined' &&
  typeof (self as unknown as WorkerGlobalLike).postMessage === 'function' &&
  typeof window === 'undefined'
) {
  const workerScope = self as unknown as WorkerGlobalLike;
  const controller = createParserWorkerController((message) => {
    workerScope.postMessage(message);
  });

  workerScope.onmessage = (event) => {
    void controller.handleMessage(event.data);
  };
}
