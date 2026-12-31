const $ = (selector) => document.querySelector(selector);
const jobs = new Map();

function addJob(id, text, format) {
  const item = $('#job').content.firstElementChild.cloneNode(true);
  const job = {
    item,
    format: format.toUpperCase(),
    title: item.querySelector('.title'),
    status: item.querySelector('.status'),
    progress: item.querySelector('progress'),
    button: item.querySelector('button'),
  };
  job.title.textContent = text;
  job.status.textContent = 'Wird vorbereitet';
  job.button.textContent = 'Abbrechen';
  job.button.onclick = () => {
    songlader.cancel(id);
    jobs.delete(id);
    finish(job, 'Abgebrochen');
    job.button.remove();
  };
  jobs.set(id, job);
  $('#jobs').prepend(item);
}

function finish(job, text) {
  job.progress.remove();
  job.status.textContent = text;
}

songlader.onEvent((event) => {
  const job = jobs.get(event.id);
  if (!job) return;
  switch (event.type) {
    case 'title':
      job.title.textContent = event.title;
      break;
    case 'progress':
      job.progress.value = event.percent;
      job.status.textContent = `${Math.round(event.percent)} % geladen`;
      break;
    case 'convert':
      job.progress.removeAttribute('value');
      job.status.textContent = `Wird in ${job.format} umgewandelt`;
      break;
    case 'done':
      finish(job, `Fertig als ${job.format}`);
      job.button.textContent = 'Im Ordner zeigen';
      job.button.onclick = () => songlader.showFile(event.file);
      break;
    case 'failed':
      finish(job, `Download fehlgeschlagen. ${event.message}`);
      job.item.classList.add('failed');
      job.button.remove();
      break;
  }
});

$('#form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = crypto.randomUUID();
  const text = $('#url').value.trim();
  const format = new FormData(event.target).get('format');
  addJob(id, text, format);
  const accepted = await songlader.start({ id, text, format });
  $('#url-error').hidden = accepted;
  if (accepted) {
    $('#url').value = '';
  } else {
    jobs.get(id).item.remove();
    jobs.delete(id);
  }
  $('#url').focus();
});

$('#choose').addEventListener('click', async () => {
  $('#folder').textContent = await songlader.chooseFolder();
});

songlader.getFolder().then((folder) => {
  $('#folder').textContent = folder;
});
