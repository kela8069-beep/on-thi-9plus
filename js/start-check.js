// A plain script that runs before the app. Right after an update a browser can still hold old files that do not fit the new ones, and then nothing starts.
// It fetches every file again and reloads once. If the app still does not start, it says so instead of leaving the page empty.
(function () {
  var KEY = 'refetched';
  var busy = false;
  var isUp = function () { return !!document.querySelector('#app > div'); };
  var lastTry = function () { try { return Number(sessionStorage.getItem(KEY)) || 0; } catch (e) { return Date.now(); } };

  function refetch() {
    busy = true;
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch (e) { /* private mode */ }
    var files = performance.getEntriesByType('resource').map(function (r) { return r.name; })
      .filter(function (url) { return url.indexOf(location.origin + '/') === 0 && /\.(js|css)$/.test(url); });
    var jobs = files.map(function (url) { return fetch(url, { cache: 'reload' }).catch(function () {}); });
    var enough = new Promise(function (done) { setTimeout(done, 15000); });
    Promise.race([Promise.all(jobs), enough]).then(function () { location.reload(); });
  }

  function say() {
    if (isUp() || busy) return;
    var app = document.getElementById('app');
    app.innerHTML = '<main class="inner"><section class="blank"><h1>App chưa mở được</h1><p>Hãy kiểm tra mạng rồi bấm Tải lại. Điểm, đề và câu sai của bạn vẫn còn trên máy này.</p><button class="btn" id="again">Tải lại</button></section></main>';
    document.getElementById('again').onclick = function () { this.disabled = true; this.textContent = 'Đang tải…'; refetch(); };
  }

  addEventListener('error', function (e) {
    var fromApp = e.target === window || (e.target && e.target.type === 'module');
    if (!fromApp || isUp() || busy) return;
    if (Date.now() - lastTry() > 60000 && navigator.onLine) refetch();
    else say();
  }, true);
  setTimeout(say, 20000);
})();
