const $ = (selector) => document.querySelector(selector);
const clone = (template) => $(template).content.firstElementChild.cloneNode(true);
const jobs = new Map();

function createJob(id, text, format) {
  const item = clone('#job');
  const row = clone('#recent-row');
  const job = {
    item,
    row,
    text,
    format,
    title: item.querySelector('.title'),
    status: item.querySelector('.status'),
    wave: item.querySelector('.wave'),
    button: item.querySelector('button'),
  };
  setTitle(job, text);
  row.querySelector('.format').textContent = format.toUpperCase();
  job.status.textContent = 'Wird vorbereitet';
  job.wave.classList.add('busy');
  job.button.onclick = () => {
    papafini.cancel(id);
    jobs.delete(id);
    finish(job, 'Abgebrochen');
    row.remove();
    offerRetry(job);
  };
  jobs.set(id, job);
  return job;
}

function setTitle(job, title) {
  job.title.textContent = title;
  job.row.querySelector('.title').textContent = title;
}

function setProgress(job, percent) {
  job.wave.style.setProperty('--percent', `${percent}%`);
  job.wave.setAttribute('aria-valuenow', Math.round(percent));
  job.row.querySelector('.size').textContent = `${Math.round(percent)} %`;
}

function finish(job, text) {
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

// The row is there from the start; a finished song can also be opened and dragged.
function finishRow({ row }, { file, size }) {
  row.querySelector('.size').textContent = `${Math.max(1, Math.round(size / 1e6))} MB`;
  const button = row.querySelector('button');
  button.disabled = false;
  button.onclick = () => papafini.showFile(file);
  row.draggable = true;
  row.ondragstart = (event) => {
    event.preventDefault();
    papafini.dragFile(file);
  };
}

papafini.onEvent((event) => {
  const job = jobs.get(event.id);
  if (!job) return;
  switch (event.type) {
    case 'title':
      setTitle(job, event.title);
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
      job.button.onclick = () => papafini.showFile(event.file);
      finishRow(job, event);
      break;
    case 'failed':
      finish(job, event.message);
      job.row.remove();
      job.status.classList.add('error');
      job.status.title = event.detail ?? '';
      offerRetry(job);
      break;
  }
});

async function start(text, format) {
  const id = crypto.randomUUID();
  const job = createJob(id, text, format);
  const accepted = await papafini.start({ id, text, format });
  if (accepted) {
    $('#jobs').prepend(job.item);
    $('#recent').prepend(job.row);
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
  $('#url').value = (await papafini.paste()).trim();
  $('#url-error').hidden = true;
  $('#url').focus();
});

function showFolder({ path, label }) {
  $('#folder').textContent = label;
  $('#folder').title = path;
}

$('#choose').addEventListener('click', async () => showFolder(await papafini.chooseFolder()));
papafini.getFolder().then(showFolder);

for (const button of document.querySelectorAll('nav button')) {
  button.addEventListener('click', () => {
    $('nav [aria-current]').removeAttribute('aria-current');
    button.setAttribute('aria-current', 'page');
    for (const page of document.querySelectorAll('main > section')) page.hidden = page.id !== button.dataset.page;
    $('main').scrollTop = 0;
  });
}
