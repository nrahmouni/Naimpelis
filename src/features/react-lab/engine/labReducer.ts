import type { LabExecutionAction, LabExecutionState } from '../types';

export const MAX_VFS_FILE_BYTES = 128 * 1024; // 128 KB per virtual file
export const MAX_VFS_PROJECT_BYTES = 1024 * 1024; // 1 MB per virtual project

export class InvalidFsmTransitionError extends Error {
  public readonly from: LabExecutionState['status'];
  public readonly to: LabExecutionState['status'];
  public readonly actionType: LabExecutionAction['type'];

  constructor(
    from: LabExecutionState['status'],
    to: LabExecutionState['status'],
    actionType: LabExecutionAction['type']
  ) {
    super(`Transición FSM ilegal: ${from} -> ${to} mediante acción ${actionType}`);
    this.name = 'InvalidFsmTransitionError';
    this.from = from;
    this.to = to;
    this.actionType = actionType;
  }
}

export const VALID_FSM_TRANSITIONS: Record<
  LabExecutionState['status'],
  readonly LabExecutionState['status'][]
> = {
  idle: ['idle', 'editing', 'compiling', 'timeout_error'],
  editing: ['idle', 'editing', 'compiling', 'timeout_error'],
  compiling: ['idle', 'editing', 'compiling', 'auditing_ast', 'testing', 'passed', 'timeout_error'],
  auditing_ast: ['idle', 'editing', 'compiling', 'testing', 'passed', 'timeout_error'],
  testing: ['idle', 'editing', 'compiling', 'passed', 'timeout_error'],
  timeout_error: ['idle', 'editing', 'compiling', 'timeout_error'],
  passed: ['idle', 'editing', 'compiling', 'timeout_error'],
};

export function assertValidFsmTransition(
  from: LabExecutionState['status'],
  to: LabExecutionState['status'],
  actionType: LabExecutionAction['type']
): void {
  const allowed = VALID_FSM_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new InvalidFsmTransitionError(from, to, actionType);
  }
}

export function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length * 2;
}

export function computeVfsTotalBytes(files: Map<string, string> | Record<string, string>): number {
  let total = 0;
  const entries = files instanceof Map ? files.entries() : Object.entries(files);
  for (const [, content] of entries) {
    total += utf8ByteLength(content);
  }
  return total;
}

function validateVfsCaps(files: Map<string, string>): string | null {
  let total = 0;
  for (const [name, content] of files.entries()) {
    const fileBytes = utf8ByteLength(content);
    if (fileBytes > MAX_VFS_FILE_BYTES) {
      return `El archivo ${name} supera el límite VFS de 128 KB (${Math.round(fileBytes / 1024)} KB).`;
    }
    total += fileBytes;
  }
  if (total > MAX_VFS_PROJECT_BYTES) {
    return `El proyecto virtual supera el límite VFS de 1 MB (${Math.round(total / 1024)} KB).`;
  }
  return null;
}

function makeVfsLimitErrorState(
  state: LabExecutionState,
  errorMessage: string
): LabExecutionState {
  return {
    status: 'timeout_error',
    challengeId: state.challengeId,
    files: state.files,
    activeFile: state.activeFile,
    reason: 'vfs_limit',
    errorMessage,
    diagnostics: [],
    audit: null,
    tests: [],
    logs: [],
    telemetry: {
      compileMs: 0,
      testMs: 0,
      totalMs: 1,
      renderCounts: {},
      networkMode: 'fast',
    },
  };
}

export function createInitialLabState(
  challengeId: string,
  files: Record<string, string>,
  activeFile: string
): LabExecutionState {
  const map = new Map<string, string>(Object.entries(files));
  return {
    status: 'idle',
    challengeId,
    files: map,
    activeFile: map.has(activeFile) ? activeFile : Array.from(map.keys())[0] || 'App.tsx',
  };
}

function hasActiveRunId(
  state: LabExecutionState
): state is Extract<LabExecutionState, { runId: string }> {
  return (
    state.status === 'compiling' ||
    state.status === 'auditing_ast' ||
    state.status === 'testing'
  );
}

export function labExecutionReducer(
  state: LabExecutionState,
  action: LabExecutionAction
): LabExecutionState {
  switch (action.type) {
    case 'LOAD_CHALLENGE': {
      assertValidFsmTransition(state.status, 'idle', action.type);
      const map = new Map<string, string>(Object.entries(action.files));
      const vfsErr = validateVfsCaps(map);
      if (vfsErr) {
        return makeVfsLimitErrorState(state, vfsErr);
      }
      const active = map.has(action.activeFile)
        ? action.activeFile
        : Array.from(map.keys())[0] || 'App.tsx';
      return {
        status: 'idle',
        challengeId: action.challengeId,
        files: map,
        activeFile: active,
      };
    }

    case 'SELECT_FILE': {
      if (!state.files.has(action.file)) return state;
      return {
        ...state,
        activeFile: action.file,
      };
    }

    case 'UPDATE_FILE': {
      assertValidFsmTransition(state.status, 'editing', action.type);
      const nextFiles = new Map(state.files);
      nextFiles.set(action.file, action.content);
      const vfsErr = validateVfsCaps(nextFiles);
      if (vfsErr) {
        return makeVfsLimitErrorState(state, vfsErr);
      }
      return {
        status: 'editing',
        challengeId: state.challengeId,
        files: nextFiles,
        activeFile: state.activeFile,
        dirty: true,
        lastDiagnostics:
          state.status === 'editing'
            ? state.lastDiagnostics
            : state.status === 'passed' || state.status === 'timeout_error'
              ? state.diagnostics
              : [],
        lastAudit:
          state.status === 'editing'
            ? state.lastAudit
            : state.status === 'passed' || state.status === 'timeout_error'
              ? state.audit
              : null,
      };
    }

    case 'START_COMPILE': {
      assertValidFsmTransition(state.status, 'compiling', action.type);
      return {
        status: 'compiling',
        challengeId: state.challengeId,
        files: state.files,
        activeFile: state.activeFile,
        runId: action.runId,
        startedAt: action.startedAt,
      };
    }

    case 'ENTER_AST_AUDIT': {
      if (hasActiveRunId(state) && state.runId !== action.runId) {
        return state;
      }
      assertValidFsmTransition(state.status, 'auditing_ast', action.type);
      if (!hasActiveRunId(state)) {
        throw new InvalidFsmTransitionError(state.status, 'auditing_ast', action.type);
      }
      return {
        status: 'auditing_ast',
        challengeId: state.challengeId,
        files: state.files,
        activeFile: state.activeFile,
        runId: action.runId,
        startedAt: state.startedAt,
      };
    }

    case 'START_TESTING': {
      if (hasActiveRunId(state) && state.runId !== action.runId) {
        return state;
      }
      assertValidFsmTransition(state.status, 'testing', action.type);
      if (!hasActiveRunId(state)) {
        throw new InvalidFsmTransitionError(state.status, 'testing', action.type);
      }
      return {
        status: 'testing',
        challengeId: state.challengeId,
        files: state.files,
        activeFile: state.activeFile,
        runId: action.runId,
        startedAt: state.startedAt,
        audit: action.audit,
        diagnostics: action.diagnostics,
      };
    }

    case 'FINISH_PASSED': {
      if (hasActiveRunId(state) && state.runId !== action.runId) {
        return state;
      }
      assertValidFsmTransition(state.status, 'passed', action.type);
      return {
        status: 'passed',
        challengeId: state.challengeId,
        files: state.files,
        activeFile: state.activeFile,
        audit: action.audit,
        diagnostics: action.diagnostics,
        tests: action.tests,
        logs: action.logs,
        telemetry: action.telemetry,
        score: action.score,
      };
    }

    case 'FINISH_ERROR': {
      if (hasActiveRunId(state) && state.runId !== action.runId) {
        return state;
      }
      assertValidFsmTransition(state.status, 'timeout_error', action.type);
      return {
        status: 'timeout_error',
        challengeId: state.challengeId,
        files: state.files,
        activeFile: state.activeFile,
        reason: action.reason,
        errorMessage: action.errorMessage,
        diagnostics: action.diagnostics,
        audit: action.audit,
        tests: action.tests,
        logs: action.logs,
        telemetry: action.telemetry,
      };
    }
  }
}
