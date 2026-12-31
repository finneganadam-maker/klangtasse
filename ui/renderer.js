const $ = (selector) => document.querySelector(selector);
const clone = (template) => $(template).content.firstElementChild.cloneNode(true);
const jobs = new Map();
// Lines on the page "Zuletzt" by download: finished ones and those still loading.
const rows = new Map();
// The list on the page "Laden" of everyone who is not using the app right now.
const otherLists = new Map();
let profile;
// The profile whose password is being asked for.
let selected;
let state;

// Downloads

function createJob(id, text, format) {
  const item = clone('#job');
  const job = {
    item,
    row: createRow({ id, title: text, format, date: Date.now() }),
    profile,
    running: true,
    text,
    format,
    title: item.querySelector('.title'),
    status: item.querySelector('.status'),
    wave: item.querySelector('.wave'),
    button: item.querySelector('button'),
  };
  job.title.textContent = text;
  job.status.textContent = 'Wird vorbereitet';
  job.wave.classList.add('busy');
  job.button.onclick = () => {
    klangtasse.cancel(id);
    jobs.delete(id);
    finish(job, 'Abgebrochen');
    removeRow(job);
    offerRetry(job);
  };
  jobs.set(id, job);
  return job;
}

function setProgress(job, percent) {
  job.wave.style.setProperty('--percent', `${percent}%`);
  job.wave.setAttribute('aria-valuenow', Math.round(percent));
  job.row.size.textContent = `${Math.round(percent)} %`;
}

function finish(job, text) {
  job.running = false;
  job.wave.remove();
  job.status.textContent = text;
}

function offerRetry(job) {
  job.button.textContent = 'Nochmal versuchen';
  job.button.onclick = () => {
    job.item.remove();
    // Keeps the keyboard focus in the list.
    start(job.text, job.format).then(() => $('#jobs button').focus());
  };
}

klangtasse.onEvent((event) => {
  const job = jobs.get(event.id);
  if (!job) return;
  switch (event.type) {
    case 'title':
      job.title.textContent = event.title;
      job.row.title.textContent = event.title;
      break;
    case 'progress':
      job.wave.classList.remove('busy');
      setProgress(job, event.percent);
      job.status.textContent = `${Math.round(event.percent)} % geladen`;
      break;
    case 'convert':
      job.wave.classList.add('busy');
      setProgress(job, 100);
      job.status.textContent = `Wird in ${job.format.toUpperCase()} umgewandelt`;
      break;
    case 'done':
      finish(job, `Fertig als ${job.format.toUpperCase()}`);
      job.button.textContent = 'Im Ordner zeigen';
      job.button.onclick = () => klangtasse.showFile(event.file);
      loadHistory();
      break;
    case 'failed':
      finish(job, event.message);
      removeRow(job);
      job.status.classList.add('error');
      job.status.title = event.detail ?? '';
      offerRetry(job);
      break;
  }
});

async function start(text, format) {
  const id = crypto.randomUUID();
  const job = createJob(id, text, format);
  const accepted = await klangtasse.start({ id, text, format });
  if (accepted) {
    $('#jobs').prepend(job.item);
    if (job.running) rows.set(id, job.row);
    renderRows();
  } else {
    jobs.delete(id);
  }
  return accepted;
}

$('#form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const accepted = await start($('#url').value.trim(), new FormData(event.target).get('format'));
  $('#url-error').hidden = accepted;
  if (accepted) $('#url').value = '';
  $('#url').focus();
});

$('#paste').addEventListener('click', async () => {
  $('#url').value = (await klangtasse.paste()).trim();
  $('#url-error').hidden = true;
  $('#url').focus();
});

// History

const dayOf = (date) => date.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });

function dayLabel(day) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === dayOf(new Date())) return 'Heute';
  if (day === dayOf(yesterday)) return 'Gestern';
  return day.replace(` ${new Date().getFullYear()}`, '');
}

function createRow({ id, title, format, date }) {
  const element = clone('#recent-row');
  const row = { id, element, date: new Date(date) };
  for (const part of ['time', 'title', 'format', 'size', 'button']) row[part] = element.querySelector(part === 'time' || part === 'button' ? part : `.${part}`);
  row.time.textContent = row.date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  row.title.textContent = title;
  row.format.textContent = format.toUpperCase();
  return row;
}

function finishRow({ element, size, button }, entry) {
  size.textContent = `${Math.max(1, Math.round(entry.size / 1e6))} MB`;
  // Is already being loaded again.
  button.disabled = [...jobs.values()].some((job) => job.running && job.text === entry.url && job.format === entry.format);
  button.textContent = entry.exists ? 'Im Ordner zeigen' : 'Nochmal laden';
  button.onclick = () => {
    if (entry.exists) return klangtasse.showFile(entry.file);
    // Progress and errors are shown there.
    openPage('laden');
    start(entry.url, entry.format);
  };
  element.classList.toggle('missing', !entry.exists);
  element.draggable = entry.exists;
  element.ondragstart = (event) => {
    event.preventDefault();
    klangtasse.dragFile(entry.file);
  };
}

function removeRow({ row }) {
  rows.delete(row.id);
  renderRows();
  loadHistory();
}

function renderRows() {
  const focused = document.activeElement;
  const days = Map.groupBy([...rows.values()].sort((a, b) => b.date - a.date), (row) => dayOf(row.date));
  $('#recent').replaceChildren(...[...days].map(([day, list]) => {
    const group = clone('#day');
    group.querySelector('h2').textContent = dayLabel(day);
    group.querySelector('ul').append(...list.map((row) => row.element));
    return group;
  }));
  // Moving a line takes the keyboard focus away from it.
  if (focused !== document.activeElement && focused.isConnected) focused.focus();
}

async function loadHistory() {
  const current = profile;
  const entries = await klangtasse.history(current);
  if (current !== profile) return;
  const old = new Map(rows);
  rows.clear();
  for (const [id, job] of jobs) if (job.running && job.profile === current) rows.set(id, job.row);
  for (const entry of entries) {
    const row = old.get(entry.id) ?? createRow(entry);
    finishRow(row, entry);
    rows.set(entry.id, row);
  }
  renderRows();
}

// The song may have been moved or deleted in the meantime.
window.addEventListener('focus', () => profile && loadHistory());

let askedAt;

function resetClear() {
  $('#clear').textContent = 'Verlauf leeren';
  $('#clear').classList.remove('sure');
}

$('#clear').addEventListener('blur', resetClear);
// A held key or a double click must not confirm by itself.
$('#clear').addEventListener('keydown', (event) => event.repeat && event.preventDefault());
$('#clear').addEventListener('click', async () => {
  if (!$('#clear').classList.contains('sure')) {
    $('#clear').textContent = 'Wirklich leeren? Deine Songs bleiben.';
    $('#clear').classList.add('sure');
    askedAt = Date.now();
    return;
  }
  if (Date.now() - askedAt < 700) return;
  resetClear();
  await klangtasse.clearHistory(profile);
  loadHistory();
});

// Pages and profiles

function openPage(id) {
  $('nav [aria-current]')?.removeAttribute('aria-current');
  $(`nav [data-page=${id}]`).setAttribute('aria-current', 'page');
  for (const page of document.querySelectorAll('main > section')) page.hidden = page.id !== id;
  $('main').scrollTop = 0;
  if (id === 'zuletzt') loadHistory();
  if (id === 'laden') $('#url').focus();
  if (id === 'profil') showProfiles(state);
}

for (const button of document.querySelectorAll('nav button')) button.addEventListener('click', () => openPage(button.dataset.page));

function showName(element, name) {
  element.querySelector('.initial').textContent = [...name][0].toUpperCase();
  element.querySelector('.name').textContent = name;
  element.title = name;
}

// Which form is on the profile page: access code, password or a new profile.
function showForm(id) {
  for (const form of document.querySelectorAll('.forms form')) {
    form.hidden = form.id !== id;
    form.reset();
  }
  $('#profile-error').hidden = true;
  if (id) $(`#${id} input`).focus();
}

function markProfile(id) {
  selected = id;
  for (const button of document.querySelectorAll('#profiles button')) button.toggleAttribute('aria-current', button.dataset.id === id);
}

function showProfiles({ access, profiles, last }) {
  $('#profiles').replaceChildren(...(access ? profiles : []).map(({ id, name }) => {
    const item = clone('#profile');
    const button = item.querySelector('button');
    button.dataset.id = id;
    showName(button, name);
    button.onclick = () => {
      if (id === profile) return openPage('laden');
      markProfile(id);
      showForm('unlock-form');
    };
    return item;
  }));
  if ($('#profiles').children.length) {
    const item = clone('#profile');
    item.querySelector('.initial').textContent = '+';
    item.querySelector('.name').textContent = 'Neu';
    item.querySelector('button').onclick = () => {
      markProfile();
      showForm('profile-form');
    };
    $('#profiles').append(item);
  }
  markProfile(profile ?? last);
  if (!access) showForm('access-form');
  else if (!profiles.length) showForm('profile-form');
  else showForm(profile ? '' : 'unlock-form');
}

function showState(next) {
  state = next;
  const { profiles, active, folder } = state;
  document.body.classList.toggle('new', !active);
  if (!active) return;
  showName($('nav [data-page=profil]'), profiles.find(({ id }) => id === active).name);
  $('#folder').textContent = folder.label;
  $('#folder').title = folder.path;
  if (active === profile) return;
  $('#form').reset();
  $('#url-error').hidden = true;
  otherLists.set(profile, [...$('#jobs').children]);
  profile = active;
  $('#jobs').replaceChildren(...(otherLists.get(profile) ?? []));
  rows.clear();
  renderRows();
  loadHistory();
}

function onSubmit(form, action) {
  $(form).addEventListener('submit', async (event) => {
    event.preventDefault();
    const { error, ...next } = await action();
    $('#profile-error').textContent = error ?? '';
    $('#profile-error').hidden = !error;
    if (error) return $(`${form} input[type=password]`).select();
    showState(next);
    openPage(next.active ? 'laden' : 'profil');
  });
}

onSubmit('#access-form', () => klangtasse.enterCode($('#access-code').value));
onSubmit('#unlock-form', () => klangtasse.unlockProfile(selected, $('#unlock-password').value));
onSubmit('#profile-form', () => klangtasse.createProfile($('#profile-name').value, $('#profile-password').value));

$('#choose').addEventListener('click', async () => showState(await klangtasse.chooseFolder()));

klangtasse.getState().then((first) => {
  showState(first);
  openPage('profil');
});
