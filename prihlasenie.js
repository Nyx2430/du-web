const prihlasenieForm = document.getElementById('prihlasenieForm');
const vysledokEl = document.getElementById('vysledok');

// Stav prihlásenia sa zisťuje zo servera: HttpOnly cookie user_id
// prehliadač pošle automaticky, JavaScript ju však prečítať nevie.
function zobrazStavPrihlasenia() {
  fetch('/api/me')
    .then(res => (res.ok ? res.json() : null))
    .then(data => {
      if (!data || !data.prihlaseny) return;

      const pouzivatel = data.pouzivatel;
      vysledokEl.innerHTML = '';

      const info = document.createElement('p');
      info.style.color = 'green';
      info.textContent = `Prihlásený používateľ: ${pouzivatel.meno} (${pouzivatel.email})`;

      const odhlasitBtn = document.createElement('button');
      odhlasitBtn.className = 'demo-button';
      odhlasitBtn.type = 'button';
      odhlasitBtn.textContent = 'Odhlásiť sa';
      odhlasitBtn.onclick = async () => {
        await fetch('/api/odhlasenie', { method: 'POST' });
        sessionStorage.removeItem('prihlasenyPouzivatel');
        vysledokEl.innerHTML = '<p>Boli ste odhlásený.</p>';
        if (typeof inicializujStav === 'function') inicializujStav();
      };

      vysledokEl.appendChild(info);
      vysledokEl.appendChild(odhlasitBtn);
    });
}

prihlasenieForm.addEventListener('submit', async event => {
  event.preventDefault();

  const udaje = {
    email: document.getElementById('email').value,
    heslo: document.getElementById('heslo').value
  };

  const odpoved = await fetch('/api/prihlasenie', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(udaje)
  });

  const data = await odpoved.json();

  if (!odpoved.ok) {
    vysledokEl.innerHTML = '';
    const chyba = document.createElement('p');
    chyba.style.color = 'red';
    chyba.textContent = data.sprava;
    vysledokEl.appendChild(chyba);
    return;
  }

  // Server nastavil HttpOnly cookie; v sessionStorage si necháme len meno pre staršie stránky
  sessionStorage.setItem('prihlasenyPouzivatel', JSON.stringify(data.pouzivatel));

  prihlasenieForm.reset();
  zobrazStavPrihlasenia();
  // Obnoví meno a tlačidlo Odhlásiť v hornej lište
  if (typeof inicializujStav === 'function') inicializujStav();
});

zobrazStavPrihlasenia();
