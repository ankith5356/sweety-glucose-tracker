import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { dateError, readingError, slots } from '../shared/readings.js';
import './style.css';

async function api(path, method = 'GET', data, signal) {
  const response = await fetch('/api' + path, {
    method, signal,
    ...(method !== 'GET' && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data ?? {}) }),
  });
  if (response.status === 204) return;
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.message), { status: response.status });
  return result;
}

function formatDate(date, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
}

function Brand() {
  return <div className="brand"><span className="mark" aria-hidden="true">S</span> Sweety</div>;
}

function Auth({ onLogin }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api(signup ? '/register' : '/login', 'POST', data);
      if (signup) {
        setSignup(false);
        setNotice(result.message);
      } else onLogin(result);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth">
    <section className="auth-intro">
      <Brand />
      <div><p className="eyebrow">BLOOD GLUCOSE TRACKER</p><h1>Your glucose<br />journal.</h1>
        <p>Log daily readings and see how they come together across the month.</p></div>
    </section>
    <section className="panel auth-form" aria-labelledby="auth-title">
      <h2 id="auth-title">{signup ? 'Create an account' : 'Log in'}</h2>
      <form key={String(signup)} onSubmit={submit}>
        {signup && <label>Name<input name="name" autoComplete="name" maxLength={100} required /></label>}
        <label>Email<input name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 8 : undefined} required /></label>
        {signup && <small>Use at least 8 characters.</small>}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}</button>
      </form>
      <button className="link" type="button" disabled={busy} onClick={() => { setSignup(!signup); setError(''); setNotice(''); }}>
        {signup ? 'Already have an account? Log in' : 'New to Sweety? Create an account'}
      </button>
    </section>
  </main>;
}

const reportTitles = { daily: 'Daily', monthToDate: 'Month-to-date', monthly: 'Monthly' };

function Report({ name, report }) {
  const { start, end, count, average, lowest, highest } = report;
  return <article className={'panel report ' + (name === 'daily' ? 'report-primary' : '')}>
    <h3>{reportTitles[name]}</h3>
    <p className="muted">{start === end ? formatDate(start) : formatDate(start, { day: 'numeric', month: 'short' }) + ' – ' + formatDate(end)}</p>
    {count === 0 ? <p className="empty">No readings for this period yet.</p> : <dl className="metrics">
      <div><dt>Average</dt><dd>{average.toFixed(1)} <small>mg/dl</small></dd></div>
      <div><dt>Lowest</dt><dd>{lowest}</dd></div>
      <div><dt>Highest</dt><dd>{highest}</dd></div>
      <div><dt>Readings</dt><dd>{count}</dd></div>
    </dl>}
    {name === 'daily' && count > 0 && <ul className="daily-list">
      {report.readings.map((reading) => <li key={reading.id}><span>{slots[reading.slot]}</span><strong>{reading.value} mg/dl</strong></li>)}
    </ul>}
  </article>;
}

function Dashboard({ user, signOut }) {
  const [page, setPage] = useState('reports');
  const [selected, setSelected] = useState(user.today);
  const [form, setForm] = useState({ date: user.today, slot: '0', value: '' });
  const [readings, setReadings] = useState(null);
  const [reports, setReports] = useState(null);
  const [version, refresh] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const readingValue = useRef(null);
  const selectedError = dateError(selected, user.today);

  useEffect(() => {
    const controller = new AbortController();
    const requests = [api('/readings', 'GET', undefined, controller.signal)];
    if (!selectedError) requests.push(api('/reports?date=' + selected, 'GET', undefined, controller.signal));
    Promise.all(requests).then(([data, summary]) => {
      setReadings(data);
      setReports(summary ?? null);
      setLoadError('');
    }).catch((error) => {
      if (error.status === 401) signOut();
      else if (error.name !== 'AbortError') setLoadError(error.message);
    });
    return () => controller.abort();
  }, [selected, selectedError, version, signOut]);

  function reset(date = selectedError ? user.today : selected) {
    setForm({ date, slot: '0', value: '' });
    setFormError('');
  }

  async function save(event) {
    event.preventDefault();
    setNotice('');
    const data = { date: form.date, slot: Number(form.slot), value: form.value.trim() === '' ? null : Number(form.value) };
    const error = readingError(data, user.today);
    if (error) return setFormError(error);
    setBusy(true);
    setFormError('');
    try {
      await api(form.id ? '/readings/' + form.id : '/readings', form.id ? 'PATCH' : 'POST', data);
      setNotice(form.id ? 'Reading updated.' : 'Reading added.');
      setSelected(data.date);
      reset(data.date);
      refresh((value) => value + 1);
    } catch (error) {
      if (error.status === 401) signOut();
      else setFormError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(reading) {
    if (!window.confirm('Delete this ' + slots[reading.slot] + ' reading from ' + formatDate(reading.date) + '?')) return;
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      await api('/readings/' + reading.id, 'DELETE');
      if (form.id === reading.id) reset();
      setNotice('Reading deleted.');
      refresh((value) => value + 1);
    } catch (error) {
      if (error.status === 401) signOut();
      else setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    try {
      await api('/logout', 'POST');
      signOut();
    } catch (error) {
      if (error.status === 401) signOut();
      else setActionError(error.message);
    }
  }

  return <>
    <header className="topbar"><div className="topbar-inner">
      <Brand />
      <nav aria-label="Dashboard">
        <button className="nav" aria-current={page === 'reports' ? 'page' : undefined} onClick={() => setPage('reports')}>Reports</button>
        <button className="nav" aria-current={page === 'history' ? 'page' : undefined} onClick={() => setPage('history')}>Reading history</button>
      </nav>
      <button className="secondary" onClick={logout}>Log out</button>
    </div></header>
    <main className="dashboard">
      <div className="welcome">
        <div><p className="eyebrow">BLOOD GLUCOSE TRACKER</p><h1>{page === 'reports' ? 'Glucose overview' : 'Reading history'}</h1>
          <p className="muted">{page === 'reports' ? 'Welcome, ' + user.name + '.' : 'View and manage your recorded readings.'}</p></div>
        {page === 'reports' && <label className="report-date">Report date
          <input type="date" value={selected} max={user.today} onChange={(event) => {
            setSelected(event.target.value);
            if (!form.id) setForm((current) => ({ ...current, date: event.target.value }));
          }} />
        </label>}
      </div>
      {loadError && <p className="error" role="alert">{loadError} <button className="link" onClick={() => refresh((value) => value + 1)}>Retry</button></p>}
      {actionError && <p className="error" role="alert">{actionError}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      <div className="workspace">
        <div className="main-area">
          {page === 'reports' && <>
            <h2>Reports</h2>
            {selectedError ? <p className="error" role="alert">{selectedError}</p> : reports?.daily.end === selected
              ? <div className="reports">{Object.entries(reports).map(([key, report]) => <Report key={key} name={key} report={report} />)}</div>
              : !loadError && <p role="status">Loading reports…</p>}
          </>}
          {page === 'history' && <section className="panel history" aria-label="All readings">
            {readings === null && !loadError && <p role="status">Loading readings…</p>}
            {readings?.length === 0 && <p className="empty">No readings yet. Add your first reading to start your journal.</p>}
            {readings?.length > 0 && <div className="table-scroll"><table>
              <thead><tr><th>Date</th><th>Time slot</th><th>mg/dl</th><th>Actions</th></tr></thead>
              <tbody>{readings.map((reading) => <tr key={reading.id}><td>{formatDate(reading.date)}</td><td>{slots[reading.slot]}</td>
                <td><strong>{reading.value}</strong></td><td className="actions">
                  <button className="link" disabled={busy} onClick={() => {
                    setForm({ ...reading, slot: String(reading.slot), value: String(reading.value) });
                    setFormError('');
                    readingValue.current?.focus();
                  }}>Edit</button>
                  <button className="link danger" disabled={busy} onClick={() => remove(reading)}>Delete</button>
                </td></tr>)}</tbody>
            </table></div>}
          </section>}
        </div>
        <aside className="panel reading-form" aria-labelledby="reading-title">
          <h2 id="reading-title">{form.id ? 'Edit reading' : 'Add a reading'}</h2>
          <form onSubmit={save} noValidate>
            <label>Date<input type="date" value={form.date} max={user.today} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label>
            <label>Time slot<select value={form.slot} onChange={(event) => setForm({ ...form, slot: event.target.value })}>
              {slots.map((label, index) => <option key={label} value={index}>{label}</option>)}
            </select></label>
            <label>Glucose value (mg/dl)<input ref={readingValue} inputMode="numeric" placeholder="e.g. 108" value={form.value}
              onChange={(event) => setForm({ ...form, value: event.target.value })} /></label>
            {formError && <p className="error" role="alert">{formError}</p>}
            <button disabled={busy}>{form.id ? 'Save changes' : 'Save reading'}</button>
            {form.id && <button type="button" className="secondary" onClick={() => reset()} disabled={busy}>Cancel</button>}
          </form>
        </aside>
      </div>
    </main>
  </>;
}

function App() {
  const [user, setUser] = useState(undefined);
  const [error, setError] = useState('');
  const signOut = React.useCallback(() => setUser(null), []);
  const restore = React.useCallback(() => {
    setError('');
    api('/me').then(setUser).catch((error) => error.status === 401 ? setUser(null) : setError('Sweety could not connect to the server.'));
  }, []);
  useEffect(restore, [restore]);
  if (error) return <main className="connection"><p role="alert">{error}</p><button onClick={restore}>Retry</button></main>;
  if (user === undefined) return <main className="connection" role="status">Loading Sweety…</main>;
  return user ? <Dashboard user={user} signOut={signOut} /> : <Auth onLogin={setUser} />;
}

createRoot(document.getElementById('root')).render(<App />);
