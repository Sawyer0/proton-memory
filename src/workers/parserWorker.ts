import {
  ParserValidationError,
  assertSupportedExtension,
  createV1Issue,
  isAbortError,
} from '../adapters/parserShared';
import { parseXyzFile } from '../adapters/xyzParser';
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

    cancelActive();
    const { requestId, file } = request;

    let ext: string;
    try {
      ext = assertSupportedExtension(
        file.name,
        ['.xyz', '.log'],
        '.xyz or Gaussian 16 .log file',
      );
    } catch (error) {
      if (error instanceof ParserValidationError) {
        postMessage({ type: 'ERROR', requestId, issues: [error.issue] });
      }
      return;
    }

    if (ext === '.log') {
      postMessage({
        type: 'ERROR',
        requestId,
        issues: [
          createV1Issue(
            file.name,
            '.xyz coordinate file (Gaussian .log parser pending Prompt 3)',
            '.log file',
            'Gaussian 16 .log streaming parser is not implemented yet (scheduled for Prompt 3).',
          ),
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
          if (activeRequestId === requestId && !controller.signal.aborted) {
            postMessage({ type: 'PROGRESS', requestId, fileName: file.name, ...details });
          }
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
      const issue =
        error instanceof ParserValidationError
          ? error.issue
          : createV1Issue(
              file.name,
              'Valid UTF-8 .xyz coordinate file',
              'Parse exception',
              error instanceof Error ? error.message : 'Unknown error while parsing .xyz file.',
            );
      postMessage({ type: 'ERROR', requestId, issues: [issue] });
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
  const controller = createParserWorkerController((msg) => workerScope.postMessage(msg));
  workerScope.onmessage = (event) => {
    void controller.handleMessage(event.data);
  };
}
