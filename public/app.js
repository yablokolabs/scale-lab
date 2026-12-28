const $ = (selector) => document.querySelector(selector);
const live = document.documentElement.dataset.mode === 'live';
const experiment = $('#experiment');
const controls = $('#controls');
const settings = () => ({
  rps: $('#rps').valueAsNumber,
  workers: Number(controls.elements.workers.value),
  hit: $('#hit').valueAsNumber,
});
let model;

function showPrediction() {
  const { rps, workers, hit } = settings();
  const apiMax = model.apiCapacity(workers);
  const demand = model.dbDemand(rps, workers, hit);
  const served = model.throughput(rps, workers, hit);
  const apiFull = rps > apiMax;
  const dbFull = demand > 50;
  const clear = !(apiFull || dbFull);
  $('#rate').textContent = rps + ' req/s';
  $('#percent').textContent = hit + '%';
  for (const input of controls.querySelectorAll('input[type=range]')) {
    input.style.setProperty('--fill', (100 * (input.value - input.min)) / (input.max - input.min) + '%');
  }
  $('#incoming').textContent = rps + ' req/s';
  $('#api').textContent = rps + ' / ' + apiMax + ' req/s';
  $('#hits').textContent = hit + '% hits';
  $('#reads').textContent = demand + ' / 50 req/s';
  $('#throughput').textContent = served;
  $('#rejected').textContent = rps - served;
  $('#bottleneck').textContent = apiFull ? (dbFull ? 'API + DB' : 'API') : dbFull ? 'Database' : 'None';
  $('.map').classList.toggle('clear', clear);
  const tip = $('#tip');
  tip.hidden = false;
  tip.classList.toggle('clear', clear);
  $('.badge use').setAttribute('href', clear ? '#check' : '#warn');
  const apply = $('#apply');
  apply.hidden = clear;
  if (dbFull) {
    $('#diagnosis').textContent = apiFull
      ? 'Both the API and database are overloaded'
      : 'The database is overloaded';
    $('#advice').textContent =
      'Cache misses send ' +
      demand +
      ' reads/s to the database. It can serve 50. Raise the hit rate to reduce reads.';
    const target = Math.ceil((100 - 5000 / Math.min(rps, apiMax)) / 5) * 5;
    $('#apply span').textContent = 'Try ' + target + '% hits';
    apply.onclick = () => {
      $('#hit').value = target;
      showPrediction();
    };
  } else if (apiFull) {
    $('#diagnosis').textContent = 'The API is overloaded';
    $('#advice').textContent =
      'Only ' +
      apiMax +
      ' of ' +
      rps +
      ' requests per second reach the cache. Add workers and check the database load again.';
    const count = Math.ceil(rps / 100);
    $('#apply span').textContent = 'Try ' + count + ' workers';
    apply.onclick = () => {
      controls.elements.workers.value = count;
      showPrediction();
    };
  } else {
    $('#diagnosis').textContent = 'All requests fit';
    $('#advice').textContent =
      'The API has room for ' +
      (apiMax - rps) +
      ' more requests per second. The database has room for ' +
      (50 - demand) +
      ' more reads per second.';
  }
}

function renderReport({ config, baseline, tuned, recordedAt }) {
  const { rps, workers, hit } = config;
  const origin = recordedAt
    ? 'Recorded on ' +
      new Date(recordedAt).toLocaleDateString('en', { dateStyle: 'medium', timeZone: 'UTC' })
    : 'Live run complete';
  $('#progress').textContent = origin + ' · ' + rps + ' req/s for both designs.';
  const rows = [
    ['API workers', 1, workers],
    ['Cache hits', '0%', hit + '%'],
    ['Predicted req/s', model.throughput(rps, 1, 0), model.throughput(rps, workers, hit)],
    ['Throughput (req/s)', baseline.throughput, tuned.throughput],
    ['p95 latency (ms)', baseline.p95, tuned.p95],
    ['Rejected', baseline.rejected + ' / ' + baseline.total, tuned.rejected + ' / ' + tuned.total],
    ['Database reads', baseline.dbReads, tuned.dbReads],
  ];
  $('tbody').replaceChildren(
    ...rows.map((row) => {
      const tr = document.createElement('tr');
      for (const [i, value] of row.entries()) {
        const cell = document.createElement(i ? 'td' : 'th');
        cell.textContent = value;
        tr.append(cell);
      }
      return tr;
    }),
  );
  const extra = baseline.rejected - tuned.rejected;
  $('#takeaway').textContent =
    extra === 0
      ? 'Both designs completed the same number of requests.'
      : 'The adjusted design completed ' +
        Math.abs(extra) +
        (extra > 0 ? ' more' : ' fewer') +
        ' requests at the same incoming rate.';
  $('#instructions').hidden = live;
  $('#report').hidden = false;
}

const results = $('#results');
const buttonText = $('#experiment span');
const idleLabel = live ? 'Run experiment' : 'Recorded experiment';
let pending = false;
let unread = false;

async function compare() {
  results.showModal();
  if (pending || unread) {
    unread = false;
    if (!pending) buttonText.textContent = idleLabel;
    return;
  }
  const selected = settings();
  pending = true;
  buttonText.textContent = 'View progress';
  $('#report').hidden = true;
  $('#progress').textContent = live
    ? 'Starting a temporary Sandcovery machine and testing both designs. This can take a minute.'
    : 'Opening the recorded comparison…';
  try {
    const response = live
      ? await fetch('./api/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(selected),
        })
      : await fetch('./recording.json');
    if (!response.ok) {
      $('#progress').textContent =
        (await response.json())?.error || 'Experiment unavailable. Please try again.';
      return;
    }
    const data = await response.json();
    if (live) {
      renderReport(data);
    } else {
      const match = data.find(
        ({ config }) =>
          config.rps === selected.rps &&
          config.workers === selected.workers &&
          config.hit === selected.hit,
      );
      renderReport(match ?? data[0]);
      if (!match)
        $('#progress').textContent =
          'No recording matches your settings. Showing the default example at 150 req/s.';
    }
  } catch {
    $('#progress').textContent = 'Could not load the experiment. Check your connection and try again.';
  } finally {
    pending = false;
    unread = !results.open;
    buttonText.textContent = unread ? 'View result' : idleLabel;
  }
}

$('#guide').onclick = () => $('#help').showModal();
for (const close of document.querySelectorAll('.dismiss'))
  close.onclick = () => close.closest('dialog').close();
buttonText.textContent = idleLabel;
try {
  const response = await fetch('./model.wasm');
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
  model = instance.exports;
  model.__wasm_call_ctors?.();
  controls.addEventListener('input', showPrediction);
  controls.addEventListener('reset', () => requestAnimationFrame(showPrediction));
  showPrediction();
  experiment.disabled = false;
  experiment.onclick = compare;
} catch (error) {
  console.error(error);
  $('#error').hidden = false;
  $('#error').textContent = 'Unable to load the prediction model. Serve this page over HTTP and reload.';
}
