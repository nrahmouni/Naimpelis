import type {
  CompetencyAxis,
  LabLevel,
  LabMode,
} from '../../shared/reactLabMerge';

export type { CompetencyAxis, LabLevel, LabMode };

export type LabTabId =
  | 'dashboard'
  | 'challenges'
  | 'bootcamp'
  | 'lab'
  | 'drills'
  | 'quiz'
  | 'interviewer'
  | 'simulacro'
  | 'state-lab'
  | 'architecture-lab'
  | 'analytics'
  | 'history'
  | 'learn'
  | 'progress'
  | 'settings';
export type NetworkSimulationMode = 'fast' | 'slow3g' | 'offline' | 'error500';
export type RightPanelTab = 'preview' | 'tests' | 'console' | 'ast';

export type AstSeverity = 'blocker' | 'warning';

export type AstRuleId =
  | 'no-explicit-any'
  | 'no-ts-ignore'
  | 'domain-layer-boundary'
  | 'domain-dom-boundary'
  | 'monolithic-component'
  | 'derived-state-useeffect'
  | 'cyclomatic-complexity'
  | 'cyclic-dependencies';

export interface AstFinding {
  rule: AstRuleId;
  severity: AstSeverity;
  file: string;
  line: number;
  column: number;
  message: string;
}

export interface DependencyEdge {
  from: string;
  to: string;
}

export interface DependencyGraphReport {
  nodes: string[];
  edges: DependencyEdge[];
  cycles: string[][];
}

export interface AstAuditReport {
  passed: boolean;
  blockers: AstFinding[];
  warnings: AstFinding[];
  graph: DependencyGraphReport;
  metrics: {
    fileLineCounts: Record<string, number>;
    maxViewComplexity: number;
    durationMs: number;
  };
}

export interface CompilerDiagnostic {
  file: string;
  line: number;
  column: number;
  code: number;
  category: 'error' | 'warning';
  message: string;
}

export interface TestCaseResult {
  id: string;
  suite: string;
  name: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

export interface ConsoleLogEntry {
  id: string;
  level: 'log' | 'warn' | 'error' | 'info';
  text: string;
  timestamp: number;
}

export interface ExecutionTelemetry {
  compileMs: number;
  testMs: number;
  totalMs: number;
  renderCounts: Record<string, number>;
  networkMode: NetworkSimulationMode;
}

/**
 * Closed Discriminated Union Finite State Machine for Lab Execution.
 * Forbids contradictory boolean flags (e.g. compiling + error + passed simultaneously).
 */
export type LabExecutionState =
  | {
      status: 'idle';
      challengeId: string;
      files: Map<string, string>;
      activeFile: string;
    }
  | {
      status: 'editing';
      challengeId: string;
      files: Map<string, string>;
      activeFile: string;
      dirty: boolean;
      lastDiagnostics: CompilerDiagnostic[];
      lastAudit: AstAuditReport | null;
    }
  | {
      status: 'compiling';
      challengeId: string;
      files: Map<string, string>;
      activeFile: string;
      runId: string;
      startedAt: number;
    }
  | {
      status: 'auditing_ast';
      challengeId: string;
      files: Map<string, string>;
      activeFile: string;
      runId: string;
      startedAt: number;
    }
  | {
      status: 'testing';
      challengeId: string;
      files: Map<string, string>;
      activeFile: string;
      runId: string;
      startedAt: number;
      audit: AstAuditReport;
      diagnostics: CompilerDiagnostic[];
    }
  | {
      status: 'timeout_error';
      challengeId: string;
      files: Map<string, string>;
      activeFile: string;
      reason:
        | 'watchdog_1500ms'
        | 'compile_error'
        | 'runtime_error'
        | 'test_failure'
        | 'ast_blocked'
        | 'vfs_limit';
      errorMessage: string;
      diagnostics: CompilerDiagnostic[];
      audit: AstAuditReport | null;
      tests: TestCaseResult[];
      logs: ConsoleLogEntry[];
      telemetry: ExecutionTelemetry;
    }
  | {
      status: 'passed';
      challengeId: string;
      files: Map<string, string>;
      activeFile: string;
      audit: AstAuditReport;
      diagnostics: CompilerDiagnostic[];
      tests: TestCaseResult[];
      logs: ConsoleLogEntry[];
      telemetry: ExecutionTelemetry;
      score: number;
    };

export type LabExecutionAction =
  | {
      type: 'LOAD_CHALLENGE';
      challengeId: string;
      files: Record<string, string>;
      activeFile: string;
    }
  | {
      type: 'SELECT_FILE';
      file: string;
    }
  | {
      type: 'UPDATE_FILE';
      file: string;
      content: string;
    }
  | {
      type: 'START_COMPILE';
      runId: string;
      startedAt: number;
    }
  | {
      type: 'ENTER_AST_AUDIT';
      runId: string;
    }
  | {
      type: 'START_TESTING';
      runId: string;
      audit: AstAuditReport;
      diagnostics: CompilerDiagnostic[];
    }
  | {
      type: 'FINISH_PASSED';
      runId: string;
      audit: AstAuditReport;
      diagnostics: CompilerDiagnostic[];
      tests: TestCaseResult[];
      logs: ConsoleLogEntry[];
      telemetry: ExecutionTelemetry;
      score: number;
    }
  | {
      type: 'FINISH_ERROR';
      runId: string;
      reason:
        | 'watchdog_1500ms'
        | 'compile_error'
        | 'runtime_error'
        | 'test_failure'
        | 'ast_blocked'
        | 'vfs_limit';
      errorMessage: string;
      diagnostics: CompilerDiagnostic[];
      audit: AstAuditReport | null;
      tests: TestCaseResult[];
      logs: ConsoleLogEntry[];
      telemetry: ExecutionTelemetry;
    };

export interface SeniorDiffAnnotation {
  id: string;
  file: string;
  title: string;
  beforeSnippet: string;
  afterSnippet: string;
  rationale: string;
}

export interface OralDefenseQuestion {
  id: string;
  question: string;
  keyPoints: string[];
  sampleAnswer: string;
}

export interface AiPromptTokenFile {
  file: string;
  tokens: number;
  essential: boolean;
  hint: string;
}

export interface ChallengeRubricItem {
  id: string;
  label: string;
  weight: number;
}

export interface DocumentedBug {
  id: string;
  file: string;
  description: string;
}

export interface ChallengeScenario {
  id: string;
  number: number;
  title: string;
  level: LabLevel;
  mode: LabMode;
  estimatedMinutes: number;
  readingSeconds: number;
  competencies: CompetencyAxis[];
  summary: string;
  brief: string;
  acceptanceCriteria: string[];
  pivotRequirement: string;
  starterFiles: Record<string, string>;
  referenceSolutionFiles: Record<string, string>;
  entryFile: string;
  testFile: string;
  hiddenTests: string;
  rubric: ChallengeRubricItem[];
  bugsDocumented?: DocumentedBug[];
  isTypeOnly?: boolean;
  seniorDiffs?: SeniorDiffAnnotation[];
  aiBugHints?: string[];
  aiTokenBudget?: {
    maxTokens: number;
    files: AiPromptTokenFile[];
  };
  oralQuestions: [OralDefenseQuestion, OralDefenseQuestion];
}

export interface DiagnosticQuizQuestion {
  id: string;
  competency: CompetencyAxis;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export interface PlaybookItem {
  id: string;
  title: string;
  subtitle: string;
  estimatedMin: number;
  competency: CompetencyAxis;
  principles: string[];
  antiPatternTitle: string;
  antiPatternCode: string;
  cleanPatternTitle: string;
  cleanPatternCode: string;
  breakAndFixTitle: string;
  breakAndFixPrompt: string;
  breakAndFixStarter: Record<string, string>;
  breakAndFixSolution: Record<string, string>;
  breakAndFixTestFile: string;
}

export interface FlashcardItem {
  id: string;
  category: string;
  competency: CompetencyAxis;
  scenario: string;
  question: string;
  answer: string;
  codeHint?: string;
}

export interface CodeSmellItem {
  id: string;
  title: string;
  category: 'React' | 'TypeScript' | 'Architecture' | 'Async' | 'Performance';
  severity: 'Alta' | 'Media';
  symptom: string;
  badCode: string;
  cleanFix: string;
  ruleDetectedByAst?: AstRuleId;
}

export interface DecisionTreeNode {
  id: string;
  question: string;
  context: string;
  yesLabel: string;
  noLabel: string;
  yesNextId?: string;
  noNextId?: string;
  yesRecommendation?: string;
  noRecommendation?: string;
}

export interface DecisionTreeSpec {
  id: string;
  title: string;
  subtitle: string;
  rootId: string;
  nodes: Record<string, DecisionTreeNode>;
}

export interface SyncStatusBadge {
  mode: 'saving' | 'saved' | 'error' | 'offline' | 'local' | 'cloud' | 'syncing' | 'conflict';
  label: string;
  lastSyncedAt: number | null;
  pendingCloudSync?: boolean;
  detail?: string;
}
