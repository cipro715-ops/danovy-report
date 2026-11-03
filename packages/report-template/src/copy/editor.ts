import type { ResolvedFaqItem, ResolvedText, TextKey } from './document.js';

/** Callbacks for the on-page editor. Absent while printing or rendering to HTML. */
export interface ReportEditorController {
  readonly fields: Readonly<Record<TextKey, ResolvedText>>;
  readonly faqItems: readonly ResolvedFaqItem[];
  readonly faqOrderStale: boolean;
  saveText(key: TextKey, value: string): void;
  revertText(key: TextKey): void;
  adoptText(key: TextKey): void;
  saveFaq(id: string, question: string, answer: string): void;
  deleteFaq(id: string): void;
  addFaq(id: string): void;
  moveFaq(id: string, direction: -1 | 1): void;
  reorderFaq(sourceId: string, targetId: string): void;
  adoptFaq(id: string): void;
  adoptFaqOrder(): void;
}
