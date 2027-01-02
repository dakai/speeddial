import { Check, ChevronLeft, ChevronRight, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createJournalEntry, deleteJournalEntry, getJournal, updateJournalEntry } from "../api";
import type { JournalDay, JournalEntry, JournalKind, JournalStatus } from "../types";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function parseDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(year, month - 1, date);
}

function formatDay(day: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(parseDay(day));
}

function formatMonth(month: string): string {
  const [year, value] = month.split("-").map(Number) as [number, number];
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(new Date(year, value - 1, 1));
}

function shiftMonth(month: string, delta: number): string {
  const [year, value] = month.split("-").map(Number) as [number, number];
  const date = new Date(year, value - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function bulletFor(entry: JournalEntry): string {
  if (entry.kind === "event") return "○";
  if (entry.kind === "note") return "–";
  if (entry.status === "done") return "×";
  if (entry.status === "migrated") return ">";
  if (entry.status === "dropped") return "<";
  return "•";
}

export function JournalPanel() {
  const [journal, setJournal] = useState<JournalDay | null>(null);
  const [selectedDay, setSelectedDay] = useState("");
  const [month, setMonth] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [taskText, setTaskText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [eventText, setEventText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  useEffect(() => {
    let cancelled = false;
    getJournal()
      .then((data) => {
        if (cancelled) return;
        setJournal(data);
        setSelectedDay(data.day);
        setMonth(data.month);
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "The journal could not load.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const days = useMemo(() => {
    if (!month) return [];
    const [year, value] = month.split("-").map(Number) as [number, number];
    const first = new Date(year, value - 1, 1);
    const start = first.getDay();
    const count = new Date(year, value, 0).getDate();
    const cells: Array<{ key: string; day: string | null; label: string }> = [];
    for (let index = 0; index < start; index += 1) {
      cells.push({ key: `pad-${index}`, day: null, label: "" });
    }
    for (let date = 1; date <= count; date += 1) {
      const day = `${month}-${String(date).padStart(2, "0")}`;
      cells.push({ key: day, day, label: String(date) });
    }
    return cells;
  }, [month]);

  async function refresh(day: string, nextMonth: string) {
    try {
      const data = await getJournal(day, nextMonth);
      setJournal(data);
      setSelectedDay(data.day);
      setMonth(data.month);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The journal could not load.");
    }
  }

  function selectDay(day: string) {
    setEditingId(null);
    void refresh(day, month);
  }

  function changeMonth(delta: number) {
    if (!month) return;
    const next = shiftMonth(month, delta);
    setMonth(next);
    void refresh(selectedDay, next);
  }

  function goToday() {
    if (!journal) return;
    setEditingId(null);
    void refresh(journal.today, journal.today.slice(0, 7));
  }

  async function addEntry(kind: JournalKind, text: string, clear: () => void) {
    const trimmed = text.trim();
    if (!trimmed || !selectedDay || busy) return;
    setBusy(true);
    try {
      await createJournalEntry({ kind, text: trimmed, day: selectedDay });
      clear();
      await refresh(selectedDay, month);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The entry could not be added.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleDone(entry: JournalEntry) {
    if (busy) return;
    setBusy(true);
    try {
      const status: JournalStatus = entry.status === "done" ? "open" : "done";
      await updateJournalEntry(entry.id, { status });
      await refresh(selectedDay, month);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The entry could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  function startEdit(entry: JournalEntry) {
    setEditingId(entry.id);
    setEditText(entry.text);
  }

  async function saveEdit(entry: JournalEntry) {
    const trimmed = editText.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await updateJournalEntry(entry.id, { text: trimmed });
      setEditingId(null);
      await refresh(selectedDay, month);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The entry could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  async function removeEntry(entry: JournalEntry) {
    if (busy) return;
    setBusy(true);
    try {
      await deleteJournalEntry(entry.id);
      await refresh(selectedDay, month);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The entry could not be deleted.");
    } finally {
      setBusy(false);
    }
  }

  function renderEntry(entry: JournalEntry) {
    const done = entry.kind === "task" && entry.status === "done";
    return (
      <li
        key={entry.id}
        className={`journal-entry kind-${entry.kind} status-${entry.status}`}
        data-entry-id={entry.id}
      >
        {entry.kind === "task" ? (
          <button
            type="button"
            className="journal-bullet"
            onClick={() => void toggleDone(entry)}
            aria-label={done ? `Reopen ${entry.text}` : `Mark ${entry.text} done`}
            title={done ? "Mark open" : "Mark done"}
          >
            {bulletFor(entry)}
          </button>
        ) : (
          <span className="journal-bullet static" aria-hidden="true">
            {bulletFor(entry)}
          </span>
        )}
        {editingId === entry.id ? (
          <form
            className="journal-edit"
            onSubmit={(event) => {
              event.preventDefault();
              void saveEdit(entry);
            }}
          >
            <input
              value={editText}
              onChange={(event) => setEditText(event.target.value)}
              maxLength={500}
              autoFocus
              aria-label="Edit entry"
            />
            <button type="submit" className="icon-btn" aria-label="Save entry" disabled={busy || !editText.trim()}>
              <Check size={14} />
            </button>
            <button type="button" className="icon-btn" aria-label="Cancel edit" onClick={() => setEditingId(null)}>
              <X size={14} />
            </button>
          </form>
        ) : (
          <>
            <div className="journal-entry-text">
              <span className="journal-entry-title">{entry.text}</span>
              {entry.migratedFrom ? (
                <small className="journal-carried">from {formatDay(entry.migratedFrom)}</small>
              ) : null}
            </div>
            <div className="journal-entry-actions">
              <button
                type="button"
                className="icon-btn"
                aria-label={`Edit ${entry.text}`}
                title="Edit entry"
                onClick={() => startEdit(entry)}
              >
                <Pencil size={13} />
              </button>
              <button
                type="button"
                className="icon-btn danger"
                aria-label={`Delete ${entry.text}`}
                title="Delete entry"
                onClick={() => void removeEntry(entry)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </>
        )}
      </li>
    );
  }

  if (!journal) {
    return (
      <aside className="journal-panel" aria-label="Journal">
        {error ? (
          <p className="journal-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="journal-loading">Loading journal…</p>
        )}
      </aside>
    );
  }

  const taskEntries = journal.entries.filter((entry) => entry.kind === "task");
  const eventEntries = journal.entries.filter((entry) => entry.kind === "event");
  const noteEntries = journal.entries.filter((entry) => entry.kind === "note");

  return (
    <aside className="journal-panel" aria-label="Journal">
      {error ? (
        <p className="journal-error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="journal-card" aria-label="Calendar">
        <header className="journal-card-head">
          <button type="button" className="icon-btn" onClick={() => changeMonth(-1)} aria-label="Previous month">
            <ChevronLeft size={15} />
          </button>
          <strong className="journal-month">{formatMonth(month)}</strong>
          <button type="button" className="icon-btn" onClick={() => changeMonth(1)} aria-label="Next month">
            <ChevronRight size={15} />
          </button>
        </header>
        <div className="calendar-weekdays" aria-hidden="true">
          {WEEKDAYS.map((weekday, index) => (
            <span key={index}>{weekday}</span>
          ))}
        </div>
        <div className="calendar-grid">
          {days.map((cell) =>
            cell.day ? (
              <button
                key={cell.key}
                type="button"
                className={`calendar-day${cell.day === selectedDay ? " selected" : ""}${cell.day === journal.today ? " today" : ""}${journal.calendar[cell.day] ? " has-entries" : ""}`}
                onClick={() => selectDay(cell.day!)}
                aria-label={cell.day}
                aria-pressed={cell.day === selectedDay}
              >
                {cell.label}
                {journal.calendar[cell.day] ? <i className="calendar-dot" aria-hidden="true" /> : null}
              </button>
            ) : (
              <span key={cell.key} className="calendar-pad" />
            ),
          )}
        </div>
      </section>

      <section className="journal-card" aria-label="Todo list">
        <header className="journal-card-head">
          <h2>Todo list</h2>
          <button
            type="button"
            className="journal-today-btn"
            onClick={goToday}
            disabled={selectedDay === journal.today && month === journal.today.slice(0, 7)}
          >
            Today
          </button>
        </header>
        <p className="journal-day-label">
          {selectedDay === journal.today ? "Today · " : ""}
          {formatDay(selectedDay)}
        </p>
        {taskEntries.length > 0 ? (
          <ul className="journal-list">{taskEntries.map(renderEntry)}</ul>
        ) : (
          <p className="journal-empty">No tasks.</p>
        )}
        <form
          className="journal-add"
          onSubmit={(event) => {
            event.preventDefault();
            void addEntry("task", taskText, () => setTaskText(""));
          }}
        >
          <input
            value={taskText}
            onChange={(event) => setTaskText(event.target.value)}
            placeholder="Add task…"
            maxLength={500}
            aria-label="New task"
          />
          <button
            type="submit"
            className="journal-add-btn"
            aria-label="Add task"
            disabled={busy || !taskText.trim()}
          >
            <Plus size={16} />
          </button>
        </form>
      </section>

      <section className="journal-card" aria-label="Note">
        <header className="journal-card-head">
          <h2>Note</h2>
        </header>
        {noteEntries.length > 0 ? (
          <ul className="journal-list">{noteEntries.map(renderEntry)}</ul>
        ) : (
          <p className="journal-empty">No notes.</p>
        )}
        <form
          className="journal-add"
          onSubmit={(event) => {
            event.preventDefault();
            void addEntry("note", noteText, () => setNoteText(""));
          }}
        >
          <input
            value={noteText}
            onChange={(event) => setNoteText(event.target.value)}
            placeholder="Add note…"
            maxLength={500}
            aria-label="New note"
          />
          <button
            type="submit"
            className="journal-add-btn"
            aria-label="Add note"
            disabled={busy || !noteText.trim()}
          >
            <Plus size={16} />
          </button>
        </form>
      </section>

      <section className="journal-card" aria-label="Event">
        <header className="journal-card-head">
          <h2>Event</h2>
        </header>
        {eventEntries.length > 0 ? (
          <ul className="journal-list">{eventEntries.map(renderEntry)}</ul>
        ) : (
          <p className="journal-empty">No events.</p>
        )}
        <form
          className="journal-add"
          onSubmit={(event) => {
            event.preventDefault();
            void addEntry("event", eventText, () => setEventText(""));
          }}
        >
          <input
            value={eventText}
            onChange={(event) => setEventText(event.target.value)}
            placeholder="Add event…"
            maxLength={500}
            aria-label="New event"
          />
          <button
            type="submit"
            className="journal-add-btn"
            aria-label="Add event"
            disabled={busy || !eventText.trim()}
          >
            <Plus size={16} />
          </button>
        </form>
      </section>
    </aside>
  );
}
