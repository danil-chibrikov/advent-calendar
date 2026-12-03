// Вход по паролю.
// Пароль нигде не хранится: им расшифровывается secret.js (AES-256-GCM, ключ из пароля
// через PBKDF2). Неверный пароль = расшифровка не удаётся.
// Сессия живёт, только пока открыта страница: после перезагрузки пароль спрашивается снова.
(() => {
  const LOCKED = window.ADVENT_LOCKED;
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  const lock = document.getElementById("lock");
  const form = document.getElementById("lock-form");
  const input = document.getElementById("lock-input");
  const button = form.querySelector(".lock-btn");

  async function deriveKey(password) {
    const base = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(password.normalize("NFC").trim()), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt: fromB64(LOCKED.salt), iterations: LOCKED.iterations },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  }

  async function decrypt(key) {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(LOCKED.iv) }, key, fromB64(LOCKED.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  function unlock(advent) {
    document.body.classList.remove("locked");
    window.Calendar.start(advent);
    form.classList.add("opening"); // дверца распахивается, потом экран исчезает
    setTimeout(() => (lock.hidden = true), 850);
  }

  // Показать / скрыть пароль
  const eye = document.getElementById("lock-eye");
  eye.addEventListener("click", () => {
    const masked = input.classList.toggle("masked");
    eye.classList.toggle("on", !masked);
    eye.setAttribute("aria-label", masked ? "Показать пароль" : "Скрыть пароль");
    input.focus();
  });

  // Неверный пароль — окошко просто трясётся
  function shake() {
    form.classList.remove("shake");
    void form.offsetWidth;
    form.classList.add("shake");
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    window.Calendar.primeAudio(); // синхронно, пока браузер считает это действием пользователя
    button.disabled = true;
    button.textContent = "Открываю…";
    try {
      const key = await deriveKey(input.value);
      const advent = await decrypt(key);
      unlock(advent);
    } catch {
      shake();
      input.select();
    } finally {
      button.disabled = false;
      button.textContent = "Войти";
    }
  });

  localStorage.removeItem("advent-key"); // ключ от старой версии с «запоминанием» больше не нужен
  if (!window.crypto || !crypto.subtle) {
    input.placeholder = "Открой страницу по https";
    input.disabled = true;
  }
  lock.hidden = false;
  input.focus();
})();
