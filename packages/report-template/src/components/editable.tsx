import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import type { ReportEditorController } from '../copy/editor.js';
import { TEXT_KEY_LABELS, type ResolvedFaqItem, type TextKey } from '../copy/document.js';
import { mentionsSecurities } from '../presentation.js';

const EditorContext = createContext<ReportEditorController | null>(null);

export function ReportEditorProvider({
  value,
  children,
}: {
  value: ReportEditorController | null;
  children: ReactNode;
}) {
  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}

export function useReportEditor(): ReportEditorController | null {
  return useContext(EditorContext);
}

export function PlainText({ text, className }: { text: string; className: string }) {
  const blocks = text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);
  if (blocks.length === 0) {
    return <div className={className} />;
  }
  return (
    <div className={className}>
      {blocks.map((block, index) => (
        <p key={index}>{block}</p>
      ))}
    </div>
  );
}

export function EditableText({
  textKey,
  text,
  className,
}: {
  textKey: TextKey;
  text: string;
  className: string;
}) {
  const editor = useReportEditor();
  if (!editor) {
    return <PlainText text={text} className={className} />;
  }
  return <EditableField editor={editor} textKey={textKey} text={text} className={className} />;
}

function EditableField({
  editor,
  textKey,
  text,
  className,
}: {
  editor: ReportEditorController;
  textKey: TextKey;
  text: string;
  className: string;
}) {
  const field = editor.fields[textKey];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(field.value);
  const [showTemplate, setShowTemplate] = useState(false);
  const label = TEXT_KEY_LABELS[textKey];

  function cancel() {
    setDraft(field.value);
    setEditing(false);
  }

  return (
    <div className="editable" data-editable={textKey}>
      <div className="edit-toolbar">
        <button
          type="button"
          className="edit-pencil"
          aria-label={`Upravit: ${label}`}
          onClick={() => {
            setDraft(field.value);
            setEditing(true);
          }}
        >
          ✎
        </button>
        {field.overridden ? (
          <>
            <span className="edit-badge">upraveno pro klienta</span>
            <button
              type="button"
              className="edit-revert"
              onClick={() => {
                editor.revertText(textKey);
                setEditing(false);
              }}
            >
              vrátit na šablonu
            </button>
          </>
        ) : null}
      </div>
      {field.stale ? (
        <div className="edit-stale" role="status">
          <p>Šablona se mezitím změnila.</p>
          <button
            type="button"
            onClick={() => {
              setShowTemplate((open) => !open);
            }}
          >
            {showTemplate ? 'Skrýt novou verzi' : 'Zobrazit novou verzi'}
          </button>
          <button
            type="button"
            onClick={() => {
              editor.adoptText(textKey);
              setShowTemplate(false);
              setEditing(false);
            }}
          >
            Převzít
          </button>
          {showTemplate ? (
            <PlainText text={field.templateValue} className="edit-template-preview" />
          ) : null}
        </div>
      ) : null}
      {editing ? (
        <form
          className="edit-form"
          onSubmit={(event) => {
            event.preventDefault();
            editor.saveText(textKey, draft);
            setEditing(false);
          }}
        >
          <label>
            {label}
            <textarea
              value={draft}
              rows={4}
              onChange={(event) => {
                setDraft(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  cancel();
                }
              }}
            />
          </label>
          <div className="edit-actions">
            <button type="button" onClick={cancel}>
              Zrušit
            </button>
            <button type="submit">Uložit</button>
          </div>
        </form>
      ) : (
        <PlainText text={text} className={className} />
      )}
    </div>
  );
}

function showsFaqItem(
  item: { readonly question: string; readonly answer: string },
  suppressSecuritiesMentions: boolean,
): boolean {
  if (!suppressSecuritiesMentions) return true;
  return !mentionsSecurities(item.question) && !mentionsSecurities(item.answer);
}

export function EditableFaq({
  fallback,
  suppressSecuritiesMentions = false,
}: {
  fallback: readonly ResolvedFaqItem[];
  suppressSecuritiesMentions?: boolean;
}) {
  const editor = useReportEditor();
  const items = fallback.filter((item) => showsFaqItem(item, suppressSecuritiesMentions));
  if (!editor) {
    return (
      <div className="faq-list">
        {items.map((item) => (
          <article key={item.id} className="faq-item">
            <h3>{item.question}</h3>
            <p>{item.answer}</p>
          </article>
        ))}
      </div>
    );
  }
  return <FaqEditor editor={editor} suppressSecuritiesMentions={suppressSecuritiesMentions} />;
}

function FaqEditor({
  editor,
  suppressSecuritiesMentions,
}: {
  editor: ReportEditorController;
  suppressSecuritiesMentions: boolean;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const visible = editor.faqItems.filter(
    (item) => (!item.deleted || item.stale) && showsFaqItem(item, suppressSecuritiesMentions),
  );
  const order = editor.faqItems.filter((item) => !item.deleted).map((item) => item.id);

  return (
    <div className="faq-editor">
      {editor.faqOrderStale ? (
        <div className="edit-stale" role="status">
          <p>Pořadí otázek v šabloně se mezitím změnilo.</p>
          <button type="button" onClick={() => editor.adoptFaqOrder()}>
            Převzít pořadí šablony
          </button>
        </div>
      ) : null}
      <div className="faq-controls">
        <button
          type="button"
          onClick={() => {
            const id = createFaqId();
            editor.addFaq(id);
            setEditingId(id);
          }}
        >
          Přidat otázku
        </button>
      </div>
      <div className="faq-list">
        {visible.map((item) => {
          const index = order.indexOf(item.id);
          return (
            <FaqRow
              key={item.id}
              item={item}
              editing={editingId === item.id}
              confirmDelete={pendingDeleteId === item.id}
              canUp={index > 0}
              canDown={index >= 0 && index < order.length - 1}
              onEdit={() => {
                setEditingId(item.id);
                setPendingDeleteId(null);
              }}
              onCancel={() => setEditingId(null)}
              onSave={(question, answer) => {
                editor.saveFaq(item.id, question, answer);
                setEditingId(null);
              }}
              onAskDelete={() => setPendingDeleteId(item.id)}
              onCancelDelete={() => setPendingDeleteId(null)}
              onDelete={() => {
                editor.deleteFaq(item.id);
                setPendingDeleteId(null);
                setEditingId(null);
              }}
              onMove={(direction) => editor.moveFaq(item.id, direction)}
              onDropOn={(sourceId) => editor.reorderFaq(sourceId, item.id)}
              onAdopt={() => editor.adoptFaq(item.id)}
            />
          );
        })}
      </div>
    </div>
  );
}

function FaqRow({
  item,
  editing,
  confirmDelete,
  canUp,
  canDown,
  onEdit,
  onCancel,
  onSave,
  onAskDelete,
  onCancelDelete,
  onDelete,
  onMove,
  onDropOn,
  onAdopt,
}: {
  item: ResolvedFaqItem;
  editing: boolean;
  confirmDelete: boolean;
  canUp: boolean;
  canDown: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (question: string, answer: string) => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
  onDropOn: (sourceId: string) => void;
  onAdopt: () => void;
}) {
  const [question, setQuestion] = useState(item.question);
  const [answer, setAnswer] = useState(item.answer);
  const [showTemplate, setShowTemplate] = useState(false);

  return (
    <article
      className="faq-item editable"
      draggable={!editing}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', item.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(event) => {
        event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDropOn(event.dataTransfer.getData('text/plain'));
      }}
    >
      <div className="faq-controls">
        <span className="faq-handle" aria-hidden="true">
          ⋮⋮
        </span>
        <button
          type="button"
          aria-label="Posunout otázku nahoru"
          disabled={!canUp}
          onClick={() => onMove(-1)}
        >
          Nahoru
        </button>
        <button
          type="button"
          aria-label="Posunout otázku dolů"
          disabled={!canDown}
          onClick={() => onMove(1)}
        >
          Dolů
        </button>
        {item.overridden && !item.deleted ? (
          <span className="edit-badge">upraveno pro klienta</span>
        ) : null}
        {item.deleted ? <span className="edit-badge">skryto pro klienta</span> : null}
      </div>
      {item.stale ? (
        <div className="edit-stale" role="status">
          <p>Šablona se mezitím změnila.</p>
          <button type="button" onClick={() => setShowTemplate((open) => !open)}>
            {showTemplate ? 'Skrýt novou verzi' : 'Zobrazit novou verzi'}
          </button>
          <button type="button" onClick={onAdopt}>
            Převzít
          </button>
          {showTemplate ? (
            <p className="edit-template-preview">
              {item.templateQuestion}
              <br />
              {item.templateAnswer}
            </p>
          ) : null}
        </div>
      ) : null}
      {editing ? (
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
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  onCancel();
                }
              }}
            />
          </label>
          <label>
            Odpověď
            <textarea
              value={answer}
              rows={4}
              onChange={(event) => setAnswer(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  onCancel();
                }
              }}
            />
          </label>
          <div className="edit-actions">
            <button type="button" onClick={onCancel}>
              Zrušit
            </button>
            <button type="submit">Uložit</button>
          </div>
        </form>
      ) : (
        <>
          <h3>{item.question}</h3>
          <p>{item.answer}</p>
          <div className="faq-controls">
            <button
              type="button"
              className="edit-pencil"
              aria-label="Upravit otázku"
              onClick={() => {
                setQuestion(item.question);
                setAnswer(item.answer);
                onEdit();
              }}
            >
              ✎
            </button>
            {confirmDelete ? (
              <span className="edit-confirm">
                Opravdu smazat tuto otázku?
                <button type="button" onClick={onDelete}>
                  Smazat
                </button>
                <button type="button" onClick={onCancelDelete}>
                  Zrušit
                </button>
              </span>
            ) : (
              <button type="button" onClick={onAskDelete}>
                Smazat
              </button>
            )}
            {item.overridden && !item.deleted ? (
              <button type="button" className="edit-revert" onClick={onAdopt}>
                vrátit na šablonu
              </button>
            ) : null}
          </div>
        </>
      )}
    </article>
  );
}

function createFaqId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `faq-${cryptoApi.randomUUID()}`;
  }
  return `faq-${String(Date.now())}`;
}
