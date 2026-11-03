import { useState } from 'react';
import type { TaxReport } from '@danovy-report/report-template';
import {
  addFaqItem,
  adoptFaqItem,
  adoptFaqOrder,
  createLocalOverridesStore,
  createLocalTemplateStore,
  deleteFaqItem,
  emptyOverrides,
  moveFaqItem,
  reorderFaqItem,
  resolveCopy,
  revertText,
  saveFaqItem,
  setTextOverride,
  storedOverridesOrEmpty,
  storedTemplateOrDefault,
  updateTemplateFaq,
  updateTemplateText,
  type ReportEditorController,
  type ReportTextOverrides,
  type TemplateDocument,
  type TemplateFaqItem,
  type TextKey,
} from '@danovy-report/report-template';

export function useReportCopy(clientId: string) {
  const [stores] = useState(() => {
    const storage = window.localStorage;
    return {
      templates: createLocalTemplateStore(storage),
      overrides: createLocalOverridesStore(storage),
    };
  });
  const [template, setTemplate] = useState<TemplateDocument>(() =>
    storedTemplateOrDefault(stores.templates),
  );
  const [overrides, setOverrides] = useState<ReportTextOverrides>(() =>
    storedOverridesOrEmpty(stores.overrides, clientId),
  );
  const [loadedFor, setLoadedFor] = useState(clientId);
  if (loadedFor !== clientId) {
    setLoadedFor(clientId);
    setOverrides(storedOverridesOrEmpty(stores.overrides, clientId));
  }

  const activeOverrides = overrides.clientId === clientId ? overrides : emptyOverrides(clientId);
  const resolved = resolveCopy(template, activeOverrides);

  function persist(next: ReportTextOverrides) {
    const stored = { ...next, clientId };
    setOverrides(stored);
    stores.overrides.save(clientId, stored);
  }

  function saveTemplateText(key: TextKey, value: string) {
    const next = updateTemplateText(template, key, value);
    setTemplate(next);
    stores.templates.save(next);
  }

  function saveTemplateFaq(faq: readonly TemplateFaqItem[]) {
    const next = updateTemplateFaq(template, faq);
    setTemplate(next);
    stores.templates.save(next);
  }

  const visibleIds = resolved.faq.map((item) => item.id);
  const editor: ReportEditorController = {
    fields: resolved.fields,
    faqItems: resolved.faqItems,
    faqOrderStale: resolved.faqOrderStale,
    saveText(key, value) {
      persist(setTextOverride(activeOverrides, template, key, value));
    },
    revertText(key) {
      persist(revertText(activeOverrides, key));
    },
    adoptText(key) {
      persist(revertText(activeOverrides, key));
    },
    saveFaq(id, question, answer) {
      persist(saveFaqItem(activeOverrides, template, id, question, answer));
    },
    deleteFaq(id) {
      persist(deleteFaqItem(activeOverrides, template, id));
    },
    addFaq(id) {
      persist(addFaqItem(activeOverrides, { id, question: 'Nová otázka', answer: 'Nová odpověď' }));
    },
    moveFaq(id, direction) {
      persist(moveFaqItem(activeOverrides, template, visibleIds, id, direction));
    },
    reorderFaq(sourceId, targetId) {
      persist(reorderFaqItem(activeOverrides, template, visibleIds, sourceId, targetId));
    },
    adoptFaq(id) {
      persist(adoptFaqItem(activeOverrides, id));
    },
    adoptFaqOrder() {
      persist(adoptFaqOrder(activeOverrides));
    },
  };

  function applyCopy(report: TaxReport): TaxReport {
    return {
      ...report,
      clientName: clientId,
      texts: resolved.texts,
      faq: resolved.faq,
    };
  }

  return {
    template,
    templateTexts: resolved.texts,
    editor,
    applyCopy,
    saveTemplateText,
    saveTemplateFaq,
  };
}
