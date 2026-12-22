(() => {
  // =====================================================================
  //  ЗВУКИ
  // =====================================================================
  // Браузеры не дают сайтам включать звук до первого действия пользователя.
  const FIRE_VOLUME = 0.56;   // обычная громкость костра (0..1)
  const DUCKED_VOLUME = 0.1;  // громкость костра, пока играет другое аудио

  const fireSound = document.getElementById("fire-sound");
  fireSound.volume = FIRE_VOLUME;
  const voiceEl = new Audio(); // один плеер для интро и звуков окошек
  let fadeTimer;
  let voiceActive = false;
  let primed = Promise.resolve();

  // Плавно меняем громкость костра за ~0.6 с
  function fadeFire(target) {
    clearInterval(fadeTimer);
    fadeTimer = setInterval(() => {
      const diff = target - fireSound.volume;
      if (Math.abs(diff) < 0.02) { fireSound.volume = target; return clearInterval(fadeTimer); }
      fireSound.volume += diff * 0.25;
    }, 30);
  }

  function restoreFire() {
    voiceActive = false;
    fadeFire(FIRE_VOLUME);
  }
  voiceEl.addEventListener("ended", restoreFire);
  voiceEl.addEventListener("error", () => voiceActive && restoreFire());

  // Играет аудио поверх костра: костёр приглушается, после окончания возвращается
  async function playOverFire(src) {
    await primed;
    voiceActive = true;
    fadeFire(DUCKED_VOLUME);
    voiceEl.src = src; // новое аудио прерывает предыдущее
    voiceEl.play().catch(restoreFire);
  }

  // Останавливает звук поверх костра и возвращает костёр к обычной громкости
  function stopOverFire() {
    if (!voiceActive) return;
    voiceEl.pause();
    restoreFire();
  }

  // Фанфары: синтезируем «медь» в WAV один раз и играем как обычное аудио поверх костра
  let fanfareUrl = null;
  async function makeFanfare() {
    if (fanfareUrl) return fanfareUrl;
    const SR = 44100, LEN = 3.2;
    const ctx = new OfflineAudioContext(1, SR * LEN, SR);
    const out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
    const n = (name) => 440 * Math.pow(2, ({ G4: -2, C5: 3, E5: 7, G5: 10, C6: 15 })[name] / 12);

    // Одна «медная» нота: две пилы с расстройкой + фильтр, который раскрывается на атаке
    function brass(freq, t, dur, vol = 0.35) {
      const g = ctx.createGain();
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = 2;
      f.frequency.setValueAtTime(freq * 1.5, t);
      f.frequency.linearRampToValueAtTime(freq * 6, t + 0.06);
      f.frequency.exponentialRampToValueAtTime(freq * 3, t + dur);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.03);
      g.gain.setValueAtTime(vol * 0.85, t + Math.max(0.05, dur - 0.08));
      g.gain.linearRampToValueAtTime(0, t + dur + 0.12);
      f.connect(g).connect(out);
      for (const detune of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = freq;
        o.detune.value = detune;
        if (dur > 0.6) { // вибрато на длинных нотах
          const lfo = ctx.createOscillator(), depth = ctx.createGain();
          lfo.frequency.value = 5.5;
          depth.gain.setValueAtTime(0, t);
          depth.gain.linearRampToValueAtTime(12, t + dur);
          lfo.connect(depth).connect(o.detune);
          lfo.start(t); lfo.stop(t + dur + 0.2);
        }
        o.connect(f);
        o.start(t); o.stop(t + dur + 0.2);
      }
    }

    // «Та-та-та-таам!  та-та-ТААААМ!»
    brass(n("G4"), 0.00, 0.13); brass(n("G4"), 0.17, 0.13); brass(n("G4"), 0.34, 0.13);
    brass(n("C5"), 0.51, 0.55);
    brass(n("E5"), 1.15, 0.13); brass(n("G5"), 1.32, 0.13);
    for (const [name, vol] of [["C5", 0.25], ["E5", 0.25], ["G5", 0.25], ["C6", 0.35]]) brass(n(name), 1.49, 1.4, vol);

    // Тарелка на финальном аккорде
    const noise = ctx.createBuffer(1, SR * 2, SR);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), cg = ctx.createGain();
    src.buffer = noise; hp.type = "highpass"; hp.frequency.value = 6000;
    cg.gain.setValueAtTime(0.25, 1.49); cg.gain.exponentialRampToValueAtTime(0.001, 3.1);
    src.connect(hp).connect(cg).connect(out);
    src.start(1.49);

    const buf = await ctx.startRendering();
    fanfareUrl = URL.createObjectURL(toWav(buf));
    return fanfareUrl;
  }

  // AudioBuffer → WAV (16 бит, моно)
  function toWav(buf) {
    const pcm = buf.getChannelData(0);
    const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const str = (o, t) => [...t].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
    str(0, "RIFF"); view.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE");
    str(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, buf.sampleRate, true); view.setUint32(28, buf.sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    str(36, "data"); view.setUint32(40, pcm.length * 2, true);
    pcm.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
    return new Blob([view], { type: "audio/wav" });
  }

  // Вызывается синхронно в обработчике клика («Войти»): браузер видит действие
  // пользователя и разрешает этим плеерам играть позже, после расшифровки.
  function primeAudio() {
    fireSound.play().catch(() => {});
    voiceEl.muted = true;
    voiceEl.src = fireSound.src;
    primed = voiceEl.play()
      .then(() => voiceEl.pause())
      .catch(() => {})
      .finally(() => { voiceEl.muted = false; });
  }

  // =====================================================================
  //  КАЛЕНДАРЬ (запускается после ввода пароля, см. auth.js)
  // =====================================================================
  function startCalendar(advent) {
    const { start, end, days: DAYS, intro, bonus } = advent;
    const COLORS = ["red", "green", "beige", "wine", "pine"];
    const PATTERNS = ["dots", "stripes", "stars", "zigzag"];
    const params = new URLSearchParams(location.search);

    // Два режима:
    //   превью   (?preview=true): все окошки открываются сразу, для проверки
    //   основной (без параметров): окошки доступны с даты открытия
    // Превью можно выключить при сборке: node tools/encrypt.mjs --no-preview
    const PREVIEW = advent.preview !== false && params.get("preview") === "true";

    // Какое сегодня «число календаря» по текущей дате
    const now = new Date();
    const today =
      now.getMonth() === 11 ? now.getDate() // декабрь — сегодняшнее число
      : now.getMonth() === 0 ? Infinity      // январь — календарь прошёл, открыто всё
      : 0;                                   // остальные месяцы — ещё рано

    // У превью своё хранилище, чтобы проверка не «открывала» окошки в основном режиме
    const STORAGE_KEY = PREVIEW ? "advent-opened-preview" : "advent-opened";
    const opened = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"));
    const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify([...opened]));
    // Окошко 23 доступно с 22 декабря включительно.
    const isAvailable = (day) => PREVIEW || today >= (day === 23 ? 22 : day);

    // Перемешиваем окошки детерминированно, чтобы порядок не менялся между заходами
    function shuffled(arr, seed = 2026) {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        seed = (seed * 9301 + 49297) % 233280;
        const j = Math.floor((seed / 233280) * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }

    const calendar = document.getElementById("calendar");
    const dayList = Array.from({ length: end - start + 1 }, (_, i) => start + i);
    const getItem = (id) => (id === "bonus" ? bonus : DAYS[id]);

    // Создаёт одно окошко. id — число дня или "bonus"
    function buildWindow(id, { label, color, pattern, available, extraClass, delay }) {
      const d = getItem(id);
      const big = Boolean(d.image) && d.shape !== "small"; // shape: "small" — маленькое окошко, картинка только в карточке

      const win = document.createElement("div");
      win.className = "window";
      if (extraClass) win.classList.add(extraClass);
      win.style.animationDelay = `${delay}ms`;
      if (big) win.classList.add("big", d.shape === "tall" ? "tall" : "wide");
      if (id === today) win.classList.add("today");
      if (opened.has(id) && available) win.classList.add("open");

      const inside = document.createElement("div");
      inside.className = "inside";
      if (big) {
        // Большое окошко: картинка + подпись + ссылка прямо внутри
        inside.classList.add("inside-big");
        inside.innerHTML = `
          <img alt="">
          <div class="caption">
            <span class="caption-title"></span>
            <a class="caption-link" target="_blank" rel="noopener"></a>
          </div>`;
        const img = inside.querySelector("img");
        img.src = d.image;
        if (d.fit === "contain") { img.style.objectFit = "contain"; img.style.background = d.fitBg || "#fff"; }
        inside.querySelector(".caption-title").textContent = d.title;
        const a = inside.querySelector(".caption-link");
        if (d.link) {
          a.href = d.link;
          a.textContent = d.linkText || "Перейти →";
        } else {
          a.remove(); // окошко без ссылки — только подпись
        }
        a.addEventListener("click", (e) => e.stopPropagation()); // ссылка открывается, карточка нет
      } else {
        inside.textContent = d.emoji;
      }
      inside.addEventListener("click", () => showModal(id));

      const door = document.createElement("button");
      door.className = "door";
      door.setAttribute("aria-label", typeof id === "number" ? `${id} декабря` : label);
      const leaf = document.createElement("span");
      leaf.className = `leaf c-${color} p-${pattern}`;
      leaf.innerHTML = `<span class="num"><span>${label}</span></span>` +
        (d.decor ? `<span class="decor">${d.decor}</span>` : "");
      door.append(leaf);

      // Не используем атрибут disabled: браузеры глушат на нём все клики
      if (!available) door.setAttribute("aria-disabled", "true");
      door.addEventListener("click", () => {
        if (available) return openDoor(win, id);
        door.classList.remove("shake");
        void door.offsetWidth; // перезапуск анимации
        door.classList.add("shake");
      });

      win.append(inside, door);
      return win;
    }

    shuffled(dayList).forEach((day, idx) => {
      const d = DAYS[day];
      calendar.append(buildWindow(day, {
        label: day,
        color: d.color || COLORS[(day * 2) % COLORS.length],
        pattern: d.pattern || PATTERNS[(day * 3) % PATTERNS.length],
        available: isAvailable(day),
        delay: idx * 30,
      }));
    });

    // Бонусное окошко — в отдельном блоке справа
    if (bonus) {
      document.getElementById("bonus-panel").append(buildWindow("bonus", {
        label: "Бонус",
        color: bonus.color || "gold",
        pattern: bonus.pattern || "stars",
        available: PREVIEW || !bonus.openFrom || bonus.openFrom <= today,
        extraClass: "bonus",
        delay: dayList.length * 30,
      }));
    } else {
      document.getElementById("bonus-panel").remove();
    }

    function openDoor(win, day) {
      win.classList.add("open");
      opened.add(day);
      save();
      setTimeout(() => showModal(day), 700); // ждём, пока дверца распахнётся
    }

    // ---------- Модалка ----------
    const modal = document.getElementById("modal");
    const $ = (id) => document.getElementById(id);

    let modalHasSound = false;
    function showModal(day) {
      const d = getItem(day);
      $("modal-emoji").textContent = d.image ? "" : d.emoji;
      $("modal-image").hidden = !d.image;
      if (d.image) { $("modal-image").src = d.image; $("modal-image").alt = d.title; }
      $("modal-image").style.width = d.modalImage || ""; // modalImage: "75%" — картинка в карточке поменьше
      $("modal-title").textContent = day === "bonus" ? d.title : `${day} декабря · ${d.title}`;
      $("modal-text").textContent = d.text;
      $("modal-link").hidden = !d.link;
      if (d.link) { $("modal-link").href = d.link; $("modal-link").textContent = d.linkText || "Перейти →"; }
      modal.hidden = false;
      modalHasSound = Boolean(d.sound) || day === "bonus";
      if (d.sound) playOverFire(d.sound); // у окошка есть свой звук
      else if (day === "bonus") makeFanfare().then((url) => !modal.hidden && playOverFire(url)); // фанфары!
    }
    const closeModal = () => {
      if (modal.hidden) return;
      modal.hidden = true;
      if (modalHasSound) stopOverFire(); // звук окошка заканчивается вместе с карточкой
    };
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(); // закрывается кликом мимо карточки
    });
    document.addEventListener("keydown", (e) => e.key === "Escape" && closeModal());

    $("reset").addEventListener("click", () => {
      opened.clear();
      save();
      document.querySelectorAll(".window.open").forEach((w) => w.classList.remove("open"));
    });

    // ---------- Старт звука ----------
    // Пароль только что ввели — нажатие «Войти» уже разблокировало звук (primeAudio)
    if (intro) playOverFire(intro);
  }

  window.Calendar = { start: startCalendar, primeAudio };
})();
