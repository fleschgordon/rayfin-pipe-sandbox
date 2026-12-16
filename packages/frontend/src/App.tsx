import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import { useAuth } from '@/hooks/auth.context';
import { useTheme } from '@/hooks/theme.context';
import { getRayfinClient } from '@/lib/rayfin-client';
import { ApprovalPanel } from './ApprovalPanel';
import { JokePanel } from './JokePanel';
import { TodoPanel } from './TodoPanel';

const appVersion = '0.9.9.3';
const tabs = ['pipeline', 'approval', 'external', 'todo', 'version'] as const;
type Tab = (typeof tabs)[number];

function App() {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<Tab>('pipeline');
  const pipelineTab = useRef<HTMLButtonElement>(null);
  const approvalTab = useRef<HTMLButtonElement>(null);
  const externalTab = useRef<HTMLButtonElement>(null);
  const todoTab = useRef<HTMLButtonElement>(null);
  const versionTab = useRef<HTMLButtonElement>(null);
  const { session } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const appEnvironment = import.meta.env.VITE_APP_ENVIRONMENT?.trim() || 'Nicht gesetzt';
  const userEmail = session?.user?.email?.trim();
  const hasUserEmail = !!userEmail && userEmail.toLowerCase() !== 'unknown' && userEmail.length <= 320;

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    let next: Tab;
    if (event.key === 'Home') next = 'pipeline';
    else if (event.key === 'End') next = 'version';
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      next = tabs[(tabs.indexOf(activeTab) + direction + tabs.length) % tabs.length];
    }
    else return;
    event.preventDefault();
    setActiveTab(next);
    const refs = { pipeline: pipelineTab, approval: approvalTab, external: externalTab, todo: todoTab, version: versionTab };
    refs[next].current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!hasUserEmail) {
      setError('Die E-Mail-Adresse ist nicht verfügbar. Bitte melde dich erneut an.');
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setError('Bitte Subject und Body ausfüllen.');
      return;
    }

    setPending(true);
    setError('');
    setMessage('');
    try {
      const client = await getRayfinClient();
      const result = await client.functions.startPipeline.invoke({ subject, body, userEmail });
      setMessage(result);
    } catch {
      setError('Der Pipeline-Start konnte nicht bestätigt werden. Prüfe die Berechtigungen der App-Identität und den Pipeline-Verlauf, bevor du es erneut versuchst.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="min-h-screen bg-background px-400 py-800 text-foreground">
      <a
        href="https://www.youtube.com/watch?v=9ytei6bu7kQ"
        target="_blank"
        rel="noopener noreferrer"
        className="fixed right-0 top-0 z-50 cursor-pointer rounded-bl-lg bg-card px-400 py-100 text-300 font-semibold text-primary opacity-0 shadow-sm hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring"
      >
        ?
      </a>
      <div className={`mx-auto ${activeTab === 'approval' || activeTab === 'todo' ? 'max-w-7xl' : 'max-w-2xl'}`}>
        <header className="mb-800 flex items-start justify-between gap-400">
          <div>
            <p className="mb-200 text-200 font-semibold uppercase tracking-widest text-primary">
              Fabric / Orchestration
            </p>
            <h1 className="text-hero-800 font-semibold leading-hero-800">
              Rayfin Orchestrator
            </h1>
          </div>
          <div className="flex items-center gap-300">
            <div className="flex flex-col items-end gap-100">
              <span className="rounded-full border border-border bg-muted px-300 py-200 text-200 font-semibold uppercase tracking-wide text-muted-foreground">
                Environment: {appEnvironment}
              </span>
              <span className="text-200 font-semibold text-muted-foreground">
                Version {appVersion}
              </span>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-md border border-border px-300 py-200 text-300 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {isDark ? 'Helles Design' : 'Dunkles Design'}
            </button>
          </div>
        </header>

        <div role="tablist" aria-label="App-Bereiche" className="mb-400 flex gap-200 overflow-x-auto border-b border-border">
          <button
            ref={pipelineTab}
            id="tab-pipeline"
            role="tab"
            type="button"
            aria-selected={activeTab === 'pipeline'}
            aria-controls="panel-pipeline"
            tabIndex={activeTab === 'pipeline' ? 0 : -1}
            onClick={() => setActiveTab('pipeline')}
            onKeyDown={handleTabKey}
            className="border-b-2 border-transparent px-400 py-300 text-300 font-semibold text-muted-foreground aria-selected:border-primary aria-selected:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          >
            Pipeline Invoke
          </button>
          <button
            ref={approvalTab}
            id="tab-approval"
            role="tab"
            type="button"
            aria-selected={activeTab === 'approval'}
            aria-controls="panel-approval"
            tabIndex={activeTab === 'approval' ? 0 : -1}
            onClick={() => setActiveTab('approval')}
            onKeyDown={handleTabKey}
            className="border-b-2 border-transparent px-400 py-300 text-300 font-semibold text-muted-foreground aria-selected:border-primary aria-selected:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          >
            Pipeline Approval
          </button>
          <button
            ref={externalTab}
            id="tab-external"
            role="tab"
            type="button"
            aria-selected={activeTab === 'external'}
            aria-controls="panel-external"
            tabIndex={activeTab === 'external' ? 0 : -1}
            onClick={() => setActiveTab('external')}
            onKeyDown={handleTabKey}
            className="border-b-2 border-transparent px-400 py-300 text-300 font-semibold text-muted-foreground aria-selected:border-primary aria-selected:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          >
            External Functions
          </button>
          <button
            ref={todoTab}
            id="tab-todo"
            role="tab"
            type="button"
            aria-selected={activeTab === 'todo'}
            aria-controls="panel-todo"
            tabIndex={activeTab === 'todo' ? 0 : -1}
            onClick={() => setActiveTab('todo')}
            onKeyDown={handleTabKey}
            className="border-b-2 border-transparent px-400 py-300 text-300 font-semibold text-muted-foreground aria-selected:border-primary aria-selected:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          >
            Todo
          </button>
          <button
            ref={versionTab}
            id="tab-version"
            role="tab"
            type="button"
            aria-selected={activeTab === 'version'}
            aria-controls="panel-version"
            tabIndex={activeTab === 'version' ? 0 : -1}
            onClick={() => setActiveTab('version')}
            onKeyDown={handleTabKey}
            className="border-b-2 border-transparent px-400 py-300 text-300 font-semibold text-muted-foreground aria-selected:border-primary aria-selected:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          >
            Version
          </button>
        </div>

        <section id="panel-pipeline" role="tabpanel" aria-labelledby="tab-pipeline" hidden={activeTab !== 'pipeline'} className="rounded-xl border border-border bg-card p-600 shadow-sm sm:p-800">
          <h2 className="text-500 font-semibold">Pipeline start via app owner credentials</h2>
          <p className="mt-200 text-300 text-muted-foreground">
            Die Pipeline wird mit den Berechtigungen des App-Besitzers gestartet,
            nicht mit deinen persönlichen Berechtigungen.
          </p>
          <p className="mt-400 text-300 text-muted-foreground">
            Pipeline: <span className="font-semibold">pSendTeamsMessage</span>
          </p>

          <form className="mt-600 space-y-500" onSubmit={handleSubmit}>
            <div>
              <p className="mb-200 text-300 font-semibold">Angemeldeter Fabric-Benutzer</p>
              {hasUserEmail ? (
                <p className="break-all text-300">{userEmail}</p>
              ) : (
                <p role="alert" className="text-300 text-destructive">
                  Die E-Mail-Adresse ist nicht verfügbar. Bitte melde dich erneut an.
                </p>
              )}
            </div>
            <div>
              <label htmlFor="subject" className="mb-200 block text-300 font-semibold">
                Subject
              </label>
              <input
                id="subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                required
                maxLength={1000}
                className="w-full rounded-md border border-input bg-background px-300 py-200 text-400 focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
            <div>
              <label htmlFor="body" className="mb-200 block text-300 font-semibold">
                Body
              </label>
              <textarea
                id="body"
                rows={6}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                required
                maxLength={8000}
                className="w-full resize-y rounded-md border border-input bg-background px-300 py-200 text-400 focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
            {message && <p role="status" className="text-300">{message}</p>}
            {error && <p role="alert" className="text-300 text-destructive">{error}</p>}
            <button
              type="submit"
              disabled={pending || !hasUserEmail}
              className="rounded-md bg-primary px-500 py-300 text-300 font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            >
              {pending ? 'Pipeline wird gestartet…' : 'Start pipeline'}
            </button>
          </form>
        </section>
        <section id="panel-approval" role="tabpanel" aria-labelledby="tab-approval" hidden={activeTab !== 'approval'} className="rounded-xl border border-border bg-card p-600 shadow-sm sm:p-800">
          <ApprovalPanel />
        </section>
        <section id="panel-external" role="tabpanel" aria-labelledby="tab-external" hidden={activeTab !== 'external'} className="rounded-xl border border-border bg-card p-600 shadow-sm sm:p-800">
          <JokePanel />
        </section>
        <section id="panel-todo" role="tabpanel" aria-labelledby="tab-todo" hidden={activeTab !== 'todo'} className="rounded-xl border border-border bg-card p-600 shadow-sm sm:p-800">
          {activeTab === 'todo' ? <TodoPanel /> : null}
        </section>
        <section id="panel-version" role="tabpanel" aria-labelledby="tab-version" hidden={activeTab !== 'version'} className="rounded-xl border border-border bg-card p-600 shadow-sm sm:p-800">
          <h2 className="text-500 font-semibold">Version {appVersion}</h2>
          <p className="mt-400 text-300 text-muted-foreground">
            Die persönliche Todo-Verwaltung speichert Aufgaben in der bestehenden SQL-Datenbank.
            Todos können angelegt, bearbeitet, erledigt und gelöscht werden.
          </p>
          <p className="mt-200 text-300 text-muted-foreground">
            Environment wird als Text im Header angezeigt.
          </p>
          <p className="mt-200 text-300 text-muted-foreground">
            Pipeline-Aufrufe werden mit zufälligem Approval-Text in einer gemeinsamen SQL-Historie protokolliert.
            Offene Läufe werden alle 30 Sekunden synchronisiert und lassen sich im Grid sortieren, filtern und seitenweise anzeigen.
          </p>
        </section>
      </div>
    </main>
  );
}

export default App;
