import { useState } from 'react';
import {
  TEXT_KEYS,
  TEXT_KEY_LABELS,
  type TemplateDocument,
  type TemplateFaqItem,
  type TextKey,
} from '../copy/document.js';

export function TemplateScreen({
  document,
  onSaveText,
  onSaveFaq,
}: {
  document: TemplateDocument;
  onSaveText: (key: TextKey, value: string) => void;
  onSaveFaq: (faq: readonly TemplateFaqItem[]) => void;
}) {
  const [selected, setSelected] = useState<TextKey | 'faq'>('disclaimer');
  const [draft, setDraft] = useState(document.texts.disclaimer);
  const [editingFaqId, setEditingFaqId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  function selectKey(key: TextKey) {
    setSelected(key);
    setDraft(document.texts[key]);
    setEditingFaqId(null);
  }

  return (
    <div className="template-screen">
      <aside className="template-nav" aria-label="Texty šablony">
        <h2>Texty šablony</h2>
        <ul>
          {TEXT_KEYS.map((key) => (
            <li key={key}>
              <button
                type="button"
                aria-current={selected === key ? 'true' : undefined}
                onClick={() => selectKey(key)}
              >
                {TEXT_KEY_LABELS[key]}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              aria-current={selected === 'faq' ? 'true' : undefined}
              onClick={() => setSelected('faq')}
            >
              {`Časté otázky (${document.faq.length})`}
            </button>
          </li>
        </ul>
      </aside>
      <div className="template-main">
        {selected === 'faq' ? (
          <section aria-labelledby="template-faq-title">
            <div className="template-heading">
              <h2 id="template-faq-title">Časté otázky</h2>
              <button
                type="button"
                onClick={() => {
                  const id = `faq-${String(Date.now())}`;
                  onSaveFaq([
                    ...document.faq,
                    { id, question: 'Nová otázka', answer: 'Nová odpověď' },
                  ]);
                  setEditingFaqId(id);
                }}
              >
                Přidat otázku
              </button>
            </div>
            <ol className="template-faq">
              {document.faq.map((item, index) => (
                <li key={item.id}>
                  {editingFaqId === item.id ? (
                    <FaqDraft
                      item={item}
                      onCancel={() => setEditingFaqId(null)}
                      onSave={(question, answer) => {
                        onSaveFaq(
                          document.faq.map((entry) =>
                            entry.id === item.id ? { id: item.id, question, answer } : entry,
                          ),
                        );
                        setEditingFaqId(null);
                      }}
                    />
                  ) : (
                    <div className="template-faq-row">
                      <span aria-hidden="true">⋮⋮</span>
                      <div>
                        <strong>{item.question}</strong>
                        <p>{item.answer}</p>
                      </div>
                      <div className="faq-controls">
                        <button
                          type="button"
                          aria-label="Posunout otázku nahoru"
                          disabled={index === 0}
                          onClick={() => onSaveFaq(move(document.faq, index, -1))}
                        >
                          Nahoru
                        </button>
                        <button
                          type="button"
                          aria-label="Posunout otázku dolů"
                          disabled={index === document.faq.length - 1}
                          onClick={() => onSaveFaq(move(document.faq, index, 1))}
                        >
                          Dolů
                        </button>
                        <button type="button" onClick={() => setEditingFaqId(item.id)}>
                          Upravit
                        </button>
                        {pendingDeleteId === item.id ? (
                          <span className="edit-confirm">
                            Opravdu smazat tuto otázku?
                            <button
                              type="button"
                              onClick={() => {
                                onSaveFaq(document.faq.filter((entry) => entry.id !== item.id));
                                setPendingDeleteId(null);
                              }}
                            >
                              Smazat
                            </button>
                            <button type="button" onClick={() => setPendingDeleteId(null)}>
                              Zrušit
                            </button>
                          </span>
                        ) : (
                          <button type="button" onClick={() => setPendingDeleteId(item.id)}>
                            Smazat
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onSaveText(selected, draft);
            }}
          >
            <h2>{TEXT_KEY_LABELS[selected]}</h2>
            <label>
              Text
              <textarea
                value={draft}
                rows={8}
                onChange={(event) => setDraft(event.currentTarget.value)}
              />
            </label>
            <div className="edit-actions">
              <button type="button" onClick={() => setDraft(document.texts[selected])}>
                Zrušit
              </button>
              <button type="submit">Uložit šablonu</button>
            </div>
          </form>
        )}
        <p className="storage-note">
          Změny platí pro nové reporty. Už vydané texty zůstávají ve svém snímku. Úpravy se zatím
          ukládají jen v tomto prohlížeči.
        </p>
      </div>
    </div>
  );
}

function FaqDraft({
  item,
  onSave,
  onCancel,
}: {
  item: TemplateFaqItem;
  onSave: (question: string, answer: string) => void;
  onCancel: () => void;
}) {
  const [question, setQuestion] = useState(item.question);
  const [answer, setAnswer] = useState(item.answer);
  return (
    <form
      className="edit-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(question, answer);
      }}
    >
      <label>
        Otázka
        <textarea
          value={question}
          rows={2}
          onChange={(event) => setQuestion(event.currentTarget.value)}
        />
      </label>
      <label>
        Odpověď
        <textarea
          value={answer}
          rows={4}
          onChange={(event) => setAnswer(event.currentTarget.value)}
        />
      </label>
      <div className="edit-actions">
        <button type="button" onClick={onCancel}>
          Zrušit
        </button>
        <button type="submit">Hotovo</button>
      </div>
    </form>
  );
}

function move(
  items: readonly TemplateFaqItem[],
  index: number,
  direction: -1 | 1,
): TemplateFaqItem[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return [...items];
  const next = [...items];
  const current = next[index];
  const swap = next[target];
  if (current === undefined || swap === undefined) return next;
  next[index] = swap;
  next[target] = current;
  return next;
}
