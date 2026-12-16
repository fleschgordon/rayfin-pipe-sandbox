import { useState, type FormEvent } from 'react';

import { getRayfinClient } from '@/lib/rayfin-client';

const categories = [
  ['Any', 'Alle'],
  ['Misc', 'Verschiedenes'],
  ['Programming', 'Programmierung'],
  ['Dark', 'Schwarzer Humor'],
  ['Pun', 'Wortspiele'],
  ['Spooky', 'Grusel'],
  ['Christmas', 'Weihnachten'],
] as const;

export function JokePanel() {
  const [language, setLanguage] = useState('de');
  const [category, setCategory] = useState('Any');
  const [pending, setPending] = useState(false);
  const [joke, setJoke] = useState('');
  const [error, setError] = useState('');

  async function getJoke(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setJoke('');
    setError('');
    try {
      const client = await getRayfinClient();
      const result = await client.functions.getJoke.invoke({ language, category });
      if (result.ok) setJoke(result.text);
      else setError(result.error);
    } catch {
      setError('Der Witz konnte nicht abgerufen werden. Bitte versuche es erneut.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h2 className="text-500 font-semibold">External Functions</h2>
      <p className="mt-200 text-300 text-muted-foreground">
        Eine Rayfin-Funktion ruft die externe JokeAPI im Safe-Modus auf.
      </p>
      <form className="mt-600 space-y-500" onSubmit={getJoke}>
        <div>
          <label htmlFor="joke-language" className="mb-200 block text-300 font-semibold">Sprache</label>
          <select
            id="joke-language"
            value={language}
            disabled={pending}
            onChange={(event) => setLanguage(event.target.value)}
            className="w-full rounded-md border border-input bg-background px-300 py-200 text-400 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="de">Deutsch</option>
            <option value="en">English</option>
          </select>
        </div>
        <div>
          <label htmlFor="joke-category" className="mb-200 block text-300 font-semibold">Kategorie</label>
          <select
            id="joke-category"
            value={category}
            disabled={pending}
            onChange={(event) => setCategory(event.target.value)}
            className="w-full rounded-md border border-input bg-background px-300 py-200 text-400 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-primary px-500 py-300 text-300 font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
        >
          {pending ? 'Witz wird geladen…' : 'Get Joke'}
        </button>
        {pending && <p role="status" className="text-300 text-muted-foreground">Witz wird geladen…</p>}
        {joke && <div role="status" className="whitespace-pre-wrap rounded-md border border-border bg-secondary p-400 text-400">{joke}</div>}
        {error && <p role="alert" className="text-300 text-destructive">{error}</p>}
      </form>
    </>
  );
}
