/* Fazo site: i18n, HUD, text scramble, loader. Works without WebGL. */
(function () {
  var html = document.documentElement;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var T = { uz: {},
    ru: {
      "skip": "Перейти к содержимому", "gate.enter": "Войти", "gate.silent": "Войти без звука", "gate.hint": "Для лучшего опыта наденьте наушники", "snd": "Звук", "snd.on": "Вкл", "snd.off": "Выкл", "nav.features": "Возможности", "nav.download": "Скачать",
      "tag.app": "Приложение для студентов", "tag.scroll": "Листайте вниз", "hero.label": "Fazo", "hero.t": "Новое пространство для общения, контента и знаний.",
      "hero.sub": "Социальное приложение для студентов — чаты, лента и 39 предметов в одном месте.", "hero.scroll": "Листайте вниз",
      "c1.label": "Чаты", "c1.t": "Все ваши чаты в одном месте",
      "c1.p": "Личные чаты, группы и каналы. Голосовые и видеосообщения, файлы и реакции.",
      "c1.l1": "Голосовые и круглые видеосообщения", "c1.l2": "Группы, каналы и истории", "c1.l3": "Безопасные сессии на всех устройствах",
      "c2.label": "Лента", "c2.t": "Интересное в одной ленте",
      "c2.p": "Посты и короткие видео от тех, на кого вы подписаны, и персональные рекомендации.",
      "c2.l1": "Ленты «Для вас» и «Подписки»", "c2.l2": "Лайки, комментарии и репосты", "c2.l3": "Закрытый профиль и заявки на подписку",
      "c3.label": "Учёба", "c3.t": "Учиться стало проще",
      "c3.p": "39 предметов — химия, биология, алгебра, физика, программирование и другие. Интерактивные лаборатории и тесты.",
      "c3.l1": "Интерактивные лаборатории и симуляции", "c3.l2": "Тесты и работа над ошибками", "c3.l3": "Уроки на 6 языках",
      "c4.label": "Профиль", "c4.t": "Создайте свой стиль",
      "c4.p": "Личный профиль, подарки, значки и Fazo Premium.",
      "c4.l1": "Уникальный username и значки", "c4.l2": "Подарки и коллекции", "c4.l3": "Возможности Fazo Premium",
      "dl.label": "Скачать", "dl.t": "Присоединяйтесь к Fazo.", "dl.p": "Бесплатно. Для Android и iPhone.",
      "foot.contact": "Контакты", "foot.company": "Компания", "foot.loc": "Адрес", "foot.address": "Коканд, Ферганская область",
      "foot.legal": "Документы", "foot.privacy": "Политика конфиденциальности", "foot.username": "Получить уникальный username", "s.get": "Скачать", "s.soon": "Скоро"
    },
    en: {
      "skip": "Skip to content", "gate.enter": "Enter", "gate.silent": "Enter without sound", "gate.hint": "Headphones recommended", "snd": "Sound", "snd.on": "On", "snd.off": "Off", "nav.features": "Features", "nav.download": "Download",
      "tag.app": "The student app", "tag.scroll": "Scroll down", "hero.label": "Fazo", "hero.t": "A new space for messaging, content and learning.",
      "hero.sub": "The social app for students — chats, a feed and 39 subjects in one place.", "hero.scroll": "Scroll down",
      "c1.label": "Chats", "c1.t": "All your chats in one place",
      "c1.p": "Private chats, groups and channels. Voice and video messages, files and reactions.",
      "c1.l1": "Voice and round video messages", "c1.l2": "Groups, channels and stories", "c1.l3": "Secure sessions across devices",
      "c2.label": "Feed", "c2.t": "The best content in one feed",
      "c2.p": "Posts and short videos from people you follow, plus picks made for you.",
      "c2.l1": "“For you” and “Following” feeds", "c2.l2": "Likes, comments and sharing", "c2.l3": "Private profiles and follow requests",
      "c3.label": "Study", "c3.t": "Learning made easy",
      "c3.p": "39 subjects — chemistry, biology, algebra, physics, programming and more. Interactive labs and tests.",
      "c3.l1": "Interactive labs and simulations", "c3.l2": "Tests and mistake review", "c3.l3": "Lessons in 6 languages",
      "c4.label": "Profile", "c4.t": "Make it your own",
      "c4.p": "A personal profile, gifts, badges and Fazo Premium.",
      "c4.l1": "Unique usernames and badges", "c4.l2": "Gifts and collections", "c4.l3": "Fazo Premium features",
      "dl.label": "Download", "dl.t": "Join Fazo.", "dl.p": "Free. For Android and iPhone.",
      "foot.contact": "Contact", "foot.company": "Company", "foot.loc": "Location", "foot.address": "Kokand, Fergana region",
      "foot.legal": "Legal", "foot.privacy": "Privacy policy", "foot.username": "Get a unique username", "s.get": "Download", "s.soon": "Coming soon"
    }
  };
  T.uz['snd.on'] = 'Yoniq';
  var lang = 'uz';
  var TITLES = { uz: document.title, ru: "Fazo — чаты, лента и учёба в одном приложении", en: "Fazo — chat, feed and study in one app" };


  document.querySelectorAll('[data-i18n]').forEach(function (n) { T.uz[n.dataset.i18n] = n.textContent; });

  /* ---------- scramble ---------- */
  var GLYPHS = '-=+*/<>#%01░▒';
  function scramble(el) {
    var final = el.dataset.final || el.textContent;
    if (still) { el.textContent = final; return; }
    var token = (el._tok || 0) + 1; el._tok = token;
    var len = final.length, start = performance.now(), dur = Math.min(1100, 380 + len * 18);
    function frame(now) {
      if (el._tok !== token) return;
      var p = Math.min(1, (now - start) / dur), out = '';
      for (var i = 0; i < len; i++) {
        var ch = final[i];
        if (ch === ' ' || i / len < p * 1.15 - 0.15) out += ch;
        else out += GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      el.textContent = p >= 1 ? final : out;
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ---------- language ---------- */
  function setLang(l) {
    if (!T[l]) l = 'uz';
    html.lang = l;
    document.querySelectorAll('[data-i18n]').forEach(function (n) {
      var v = T[l][n.dataset.i18n] || T.uz[n.dataset.i18n];
      if (!v) return;
      if (n.hasAttribute('data-scr')) { n.dataset.final = v; n.setAttribute('aria-label', v); n._tok = (n._tok || 0) + 1; }
      n.textContent = v;
    });
    document.title = TITLES[l];
    lang = l; updateSound();
    document.querySelectorAll('.lang button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.lang === l)); });
    updateHud(active);
    try { localStorage.setItem('fazo_lang', l); } catch (e) {}
  }

  /* ---------- HUD ---------- */
  var chs = Array.prototype.slice.call(document.querySelectorAll('[data-ch]'));
  var active = 0;
  var idxEl = document.getElementById('hud-idx'), nameEl = document.getElementById('hud-name'), bar = document.getElementById('hud-bar');
  function updateHud(i) {
    if (!chs[i]) return;
    idxEl.textContent = ('0' + i).slice(-2);
    var n = chs[i].querySelector('[data-name]');
    nameEl.textContent = n ? n.textContent : '';
  }
  var finTxt = document.querySelector('.final .txt');
  function onScroll() {
    if (finTxt) {
      // fade the last heading out before it slides under the fixed header
      var top = finTxt.getBoundingClientRect().top, o = Math.max(0, Math.min(1, (top - 60) / 120));
      finTxt.style.opacity = o < 1 ? o.toFixed(3) : '';
    }
    var max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, scrollY / max) : 0) + ')';
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);

  var started = false;
  function activate(sec) {
    if (sec.classList.contains('on')) return;
    sec.classList.add('on');
    if (started) sec.querySelectorAll('[data-scr]').forEach(scramble);
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) {
          activate(e.target);
          active = chs.indexOf(e.target); updateHud(active);
        } else if (!still) { e.target.classList.remove('on'); }
      });
    }, { threshold: 0, rootMargin: '-45% 0px -45% 0px' });
    chs.forEach(function (c) { io.observe(c); });
  } else { chs.forEach(function (c) { c.classList.add('on'); }); }

  /* ---------- language init ---------- */
  var saved = null; try { saved = localStorage.getItem('fazo_lang'); } catch (e) {}
  var q = new URLSearchParams(location.search).get('lang');
  var nl = (navigator.language || 'uz').slice(0, 2);
  setLang(q || saved || (nl === 'ru' || nl === 'en' ? nl : 'uz'));
  document.querySelectorAll('.lang button').forEach(function (b) { b.addEventListener('click', function () { setLang(b.dataset.lang); }); });
  onScroll();

  /* ---------- loader ---------- */
  var lb = document.getElementById('loader-bar'), lp = document.getElementById('loader-pct'), shown = 0, target = 0, done = false, tick = 0;
  var PAT = '-==++==---';
  function paint() {
    shown += (target - shown) * 0.15;
    if (target - shown < 0.4) shown = target;
    tick++;
    var o = Math.floor(tick / 5) % PAT.length;
    lb.textContent = PAT.slice(o) + PAT.slice(0, o);
    lp.textContent = ('00' + Math.round(shown)).slice(-3);
    if (shown < 100) requestAnimationFrame(paint);
    else finish();
  }
  function finish() {
    if (done) return; done = true;
    html.classList.add('loaded');
    var b = document.getElementById('enter-sound'); if (b) b.focus({ preventScroll: true });
  }
  /* ---------- gate / enter ---------- */
  var entered = false;
  function enter(sound) {
    if (entered) return; entered = true;
    if (sound && window.fazoAudio) { fazoAudio.set(true); fazoAudio.warp(); }
    html.classList.add('ready'); started = true;
    dispatchEvent(new CustomEvent('fazo:enter'));
    setTimeout(function () {
      chs.forEach(function (c) { if (c.classList.contains('on')) c.querySelectorAll('[data-scr]').forEach(scramble); });
    }, still ? 0 : 900);
  }
  document.getElementById('enter-sound').addEventListener('click', function () { enter(true); });
  document.getElementById('enter-silent').addEventListener('click', function () { enter(false); });

  /* ---------- sound toggle + UI blips ---------- */
  var sBtn = document.getElementById('sound-btn'), sState = document.getElementById('snd-state');
  function updateSound() {
    sBtn = sBtn || document.getElementById('sound-btn'); sState = sState || document.getElementById('snd-state');
    if (!sBtn) return;
    var on = !!(window.fazoAudio && fazoAudio.on);
    sBtn.setAttribute('aria-pressed', String(on));
    sState.textContent = (T[lang] || T.uz)[on ? 'snd.on' : 'snd.off'] || T.uz[on ? 'snd.on' : 'snd.off'];
  }
  sBtn.addEventListener('click', function () { if (window.fazoAudio) { fazoAudio.toggle(); fazoAudio.blip(true); } });
  addEventListener('fazo:sound', updateSound);
  document.querySelectorAll('.hud-nav a, .lang button, .carousel .arrow, .blink, .foot a').forEach(function (el) {
    el.addEventListener('pointerenter', function () { if (window.fazoAudio) fazoAudio.blip(false); });
  });
  addEventListener('fazo:progress', function (e) { target = Math.max(target, Math.min(99, e.detail * 100)); });
  addEventListener('fazo:ready', function () { target = 100; });
  addEventListener('fazo:fail', function () { target = 100; });
  requestAnimationFrame(paint);
  /* ---------- store carousel ---------- */
  var items = Array.prototype.slice.call(document.querySelectorAll('#store-items .item')), cur = 0;
  function show(i) {
    cur = (i + items.length) % items.length;
    items.forEach(function (it, j) { it.classList.toggle('on', j === cur); if (it.tagName === 'A') it.tabIndex = j === cur ? 0 : -1; });
    window.fazoStore = cur;
    if (window.fazoAudio) fazoAudio.blip(true);
    dispatchEvent(new CustomEvent('fazo:store', { detail: cur }));
  }
  var prev = document.querySelector('.carousel .prev'), next = document.querySelector('.carousel .next');
  if (prev) prev.addEventListener('click', function () { show(cur - 1); });
  if (next) next.addEventListener('click', function () { show(cur + 1); });
  items.forEach(function (it, j) { it.addEventListener('click', function (e) { if (j !== cur) { e.preventDefault(); show(j); } }); });
  if (items.length) show(0);

  // never trap visitors behind the loader
  setTimeout(function () { target = 100; }, 9000);
})();
