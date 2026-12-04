import type { BootcampPhase } from '../../../shared/reactLabMerge';
import type { QuizQuestionItem, WrittenRubricSpec } from '../engine/evaluationEngine';

export interface BootcampTopicLesson {
  id: string;
  number?: number;
  title: string;
  summary: string;
  keyTakeaways: string[];
  codeExample?: string;
}

export type BootcampActivityKind = 'coding' | 'written' | 'quiz' | 'state-decision' | 'architecture';

export interface BootcampActivitySpec {
  id: string;
  day: 1 | 2 | 3 | 4 | 5 | 6;
  phase: BootcampPhase;
  kind: BootcampActivityKind;
  title: string;
  estimatedMinutes: number;
  competencyTag: string;
  prompt: string;
  instructions: string[];
  hints: string[];
  noSpoilerUntilSubmit?: boolean;
  starterFiles?: Record<string, string>;
  referenceFiles?: Record<string, string>;
  entryFile?: string;
  testFile?: string;
  writtenPlaceholder?: string;
  writtenRubric?: WrittenRubricSpec;
  quizQuestions?: QuizQuestionItem[];
}

export interface BootcampSessionSpec {
  day: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  subtitle: string;
  targetMinutes: number;
  breakdown: {
    theoryMin: number;
    practiceMin: number;
    examMin: number;
    reviewMin: number;
  };
  unlockRuleText: string;
  objectives: string[];
  topics: BootcampTopicLesson[];
  stateManagement30Topics?: BootcampTopicLesson[];
  softwareArchitecture24Topics?: BootcampTopicLesson[];
  activities: BootcampActivitySpec[];
  formalExamActivityId: string;
  noSpoilerExam?: boolean;
}

export {
  STATE_MANAGEMENT_30_CURRICULUM,
  SOFTWARE_ARCHITECTURE_24_CURRICULUM,
} from './curriculumTopics';

export { BOOTCAMP_SESSIONS } from './bootcampSessionsData';
