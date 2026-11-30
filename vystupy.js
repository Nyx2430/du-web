const infoEl = document.getElementById('vystupInfo');
const theadEl = document.getElementById('vystupHead');
const tbodyEl = document.getElementById('vystupBody');
const akcieEl = document.getElementById('vystupAkcie');

function oznacTlacidlo(typ) {
  document.querySelectorAll('#vystupyTlacidla button').forEach(btn => {
    btn.setAttribute('aria-pressed', btn.dataset.typ === typ ? 'true' : 'false');
  });
}

async function nacitajVystup(typ, nazovZostavy) {
  // Uloženie posledného výstupu do localStorage
  localStorage.setItem('poslednyVystup', JSON.stringify({ typ, nazovZostavy }));
  oznacTlacidlo(typ);
  akcieEl.hidden = true;
  akcieEl.innerHTML = '';

  const odpoved = await fetch('/api/vystupy/' + typ);
  if (!odpoved.ok) {
    const chyba = await odpoved.text();
    infoEl.textContent = chyba;
    theadEl.innerHTML = '';
    tbodyEl.innerHTML = '';
    return;
  }

  const data = await odpoved.json();
  infoEl.textContent = `Zostava: ${nazovZostavy} | Počet záznamov: ${data.length}`;

  theadEl.innerHTML = '';
  tbodyEl.innerHTML = '';

  if (typ === 'moje-vypozicky') pridajTlacidloVymazatVratene();
  if (data.length === 0) return;

  // Automatické vytvorenie hlavičky podľa stĺpcov zo SELECTu
  const stlpce = Object.keys(data[0]);
  const trHead = document.createElement('tr');
  stlpce.forEach(stlpec => {
    const th = document.createElement('th');
    th.textContent = stlpec;
    trHead.appendChild(th);
  });
  if (typ === 'moje-vypozicky') {
    const th = document.createElement('th');
    th.textContent = 'akcia';
    trHead.appendChild(th);
  }
  theadEl.appendChild(trHead);

  // Vykreslenie jednotlivých riadkov
  data.forEach(riadok => {
    const tr = document.createElement('tr');
    stlpce.forEach(stlpec => {
      const td = document.createElement('td');
      td.textContent = riadok[stlpec] === null ? 'NULL' : riadok[stlpec];
      tr.appendChild(td);
    });

    // V „Moje výpožičky“ môže používateľ nevrátenú knihu vrátiť (PATCH)
    if (typ === 'moje-vypozicky') {
      const td = document.createElement('td');
      if (!riadok.vratena) {
        const vratitBtn = document.createElement('button');
        vratitBtn.type = 'button';
        vratitBtn.className = 'demo-button';
        vratitBtn.textContent = 'Vrátiť';
        vratitBtn.onclick = async () => {
          const res = await fetch(`/api/vypozicky/${riadok.vypozicka_id}/vratit`, { method: 'PATCH' });
          const sprava = await res.text();
          await nacitajVystup(typ, nazovZostavy);
          infoEl.textContent = sprava + ' | ' + infoEl.textContent;
        };
        td.appendChild(vratitBtn);
      } else {
        td.textContent = 'vrátená';
      }
      tr.appendChild(td);
    }

    tbodyEl.appendChild(tr);
  });
}

// Tlačidlo na vymazanie už vrátených výpožičiek (DELETE)
function pridajTlacidloVymazatVratene() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'demo-button';
  btn.textContent = 'Vymazať vrátené výpožičky';
  btn.onclick = async () => {
    const res = await fetch('/api/vypozicky/vratene', { method: 'DELETE' });
    const sprava = await res.text();
    const posledny = JSON.parse(localStorage.getItem('poslednyVystup'));
    await nacitajVystup(posledny.typ, posledny.nazovZostavy);
    infoEl.textContent = sprava + ' | ' + infoEl.textContent;
  };
  akcieEl.appendChild(btn);
  akcieEl.hidden = false;
}

// Priradenie udalostí tlačidlám
document.querySelectorAll('#vystupyTlacidla button').forEach(btn => {
  btn.addEventListener('click', () => {
    nacitajVystup(btn.dataset.typ, btn.textContent);
  });
});

// Po obnovení stránky automaticky načítame poslednú otvorenú zostavu z localStorage
const ulozenyVystup = localStorage.getItem('poslednyVystup');
if (ulozenyVystup) {
  const { typ, nazovZostavy } = JSON.parse(ulozenyVystup);
  nacitajVystup(typ, nazovZostavy);
}
