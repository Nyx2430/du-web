// Téma sa nastaví hneď pri načítaní skriptu, aby stránka neblikla svetlou farbou
function nastavTemuZLocalStorage() {
  let ulozenaTema = null;
  try {
    ulozenaTema = localStorage.getItem('tema');
  } catch (error) {
    ulozenaTema = null;
  }
  document.body.classList.toggle('dark-mode', ulozenaTema === 'dark');
}

// Volá sa až po vložení topbar.html, keď už existujú temaBtn a stavPrihlasenia
function inicializujStav() {
  // 1. Obnovenie témy z localStorage + prepínač
  nastavTemuZLocalStorage();

  const temaBtn = document.getElementById('temaBtn');
  if (temaBtn) {
    const popis = () => {
      temaBtn.textContent = document.body.classList.contains('dark-mode') ? '☀️ Svetlý režim' : '🌙 Tmavý režim';
    };
    popis();
    temaBtn.onclick = () => {
      document.body.classList.toggle('dark-mode');
      const jeTmavy = document.body.classList.contains('dark-mode');
      try {
        localStorage.setItem('tema', jeTmavy ? 'dark' : 'light');
      } catch (error) {
        // localStorage nemusí byť dostupný (napr. súkromné okno)
      }
      popis();
    };
  }

  // 2. Overenie prihlásenia zo servera (HttpOnly cookie sa pošle automaticky)
  const stavEl = document.getElementById('stavPrihlasenia');
  if (!stavEl) return;

  fetch('/api/me')
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      stavEl.replaceChildren();
      if (data && data.prihlaseny) {
        stavEl.append('Prihlásený: ');
        const meno = document.createElement('strong');
        meno.textContent = data.pouzivatel.meno;
        stavEl.appendChild(meno);

        const odhlasitBtn = document.createElement('button');
        odhlasitBtn.type = 'button';
        odhlasitBtn.textContent = 'Odhlásiť';
        odhlasitBtn.onclick = () => {
          fetch('/api/odhlasenie', { method: 'POST' })
            .then(() => {
              try { sessionStorage.removeItem('prihlasenyPouzivatel'); } catch (error) { /* nič */ }
              location.reload();
            });
        };
        stavEl.appendChild(odhlasitBtn);
      } else {
        const link = document.createElement('a');
        link.href = 'prihlasenie.html';
        link.textContent = 'Neprihlásený';
        stavEl.appendChild(link);
      }
    })
    .catch(() => {
      stavEl.textContent = '';
    });
}

document.addEventListener('DOMContentLoaded', () => {
  nastavTemuZLocalStorage();

  const topbarContainer = document.getElementById('topbar-container');

  if (topbarContainer) {
    fetch('topbar.html')
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Nepodarilo sa načítať navigáciu (${response.status}).`);
        }
        return response.text();
      })
      .then((markup) => {
        topbarContainer.innerHTML = markup;
        const page = document.body.dataset.page;
        const activeLink = topbarContainer.querySelector(`[data-nav="${page}"]`);
        if (activeLink) {
          activeLink.setAttribute('aria-current', 'page');
        }
        // Topbar je vložený – až teraz existujú temaBtn a stavPrihlasenia
        inicializujStav();
      })
      .catch((error) => {
        console.error('Chyba pri načítaní navigácie:', error);
        topbarContainer.textContent = 'Navigáciu sa nepodarilo načítať. Spustite stránku cez lokálny webový server.';
        topbarContainer.classList.add('load-error');
      });
  }

  const greetingButton = document.getElementById('greeting-button');
  if (greetingButton) {
    greetingButton.addEventListener('click', () => {
      const nameField = document.getElementById('visitor-name');
      const output = document.getElementById('greeting-output');
      const name = nameField.value.trim();
      output.textContent = name ? `Ahoj, ${name}! Vitaj na mojej stránke.` : 'Najskôr zadaj svoje meno.';
    });
  }

  const dateOutput = document.getElementById('today-output');
  if (dateOutput) {
    dateOutput.textContent = new Intl.DateTimeFormat('sk-SK', { dateStyle: 'long' }).format(new Date());
  }
});
