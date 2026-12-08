// Premenne prostredia zo suboru .env sa nacitaju ako prve
require("dotenv").config({ quiet: true });
const express = require("express");
const cors = require("cors");
const mysql = require("mysql2");
const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const app = express();

// ===== Konfiguracia z prostredia (.env) s rozumnymi predvolenymi hodnotami =====
const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";
const jeProdukcia = NODE_ENV === "production";
// Povoleny povod klienta bez koncovej lomky
const CORS_ORIGIN = (process.env.CORS_ORIGIN || `http://localhost:${PORT}`).replace(/\/+$/, "");

// CORS s podporou credentials (kvoli HttpOnly cookie)
app.use(cors({ origin: CORS_ORIGIN, credentials: true }));
app.use(express.json());
app.use(cookieParser());

// Zdrojovy kod servera, konfiguracia a export databazy sa klientovi nikdy neposielaju
app.use((req, res, next) => {
  let cesta;
  try {
    cesta = decodeURIComponent(req.path).replace(/\\/g, "/").replace(/\/{2,}/g, "/").toLowerCase();
  } catch (error) {
    return res.status(400).send("Neplatna adresa");
  }
  if (/^\/(server\.js|package(-lock)?\.json|export-db|node_modules)(\/|$)/.test(cesta) || /\.(sql|zip|env)$/.test(cesta)) {
    return res.status(404).sendFile(__dirname + "/404.html");
  }
  next();
});
app.use(express.static(__dirname));

const db = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "kniznica_db",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

db.getConnection((error, connection) => {
  if (error) console.error("Chyba databazy:", error.message);
  else {
    console.log("Databaza pripojena");
    connection.release();
  }
});

// Healthcheck: server bezi a databaza odpoveda
app.get("/health", (req, res) => {
  db.query({ sql: "SELECT 1", timeout: 3000 }, error => {
    const stav = {
      status: error ? "error" : "ok",
      server: "up",
      database: error ? "down" : "up",
      environment: NODE_ENV,
      uptime: Math.round(process.uptime())
    };
    if (error) {
      console.error("Healthcheck - databaza neodpoveda:", error.message);
      return res.status(503).json(stav);
    }
    res.status(200).json(stav);
  });
});

// Zoznam knih s volitelnym filtrovanim a zoradenim: ?hladat=...&zoradit=...&smer=...
app.get("/api/knihy", (req, res) => {
  const hladat = (req.query.hladat || "").trim();
  const smer = req.query.smer === "DESC" ? "DESC" : "ASC";

  // Whitelist povolenych stlpcov pre ORDER BY (ochrana pred SQL Injection)
  const povoleneStlpce = ["id", "nazov", "autor", "rok", "cena"];
  const stlpec = povoleneStlpce.includes(req.query.zoradit) ? req.query.zoradit : "id";

  let sql = "SELECT Id AS id, Nazov AS nazov, Autor AS autor, Rok AS rok, cena, pocet_kusov, kategoria, vymazana FROM knihy";
  const parametre = [];

  if (hladat !== "") {
    sql += " WHERE Nazov LIKE ? OR Autor LIKE ?";
    parametre.push(`%${hladat}%`, `%${hladat}%`);
  }

  sql += ` ORDER BY ${stlpec} ${smer}`;

  db.query(sql, parametre, (error, knihy) => {
    if (error) {
      console.error("Chyba pri nacitani knih:", error.message);
      return res.status(500).send("Databaza je docasne nedostupna");
    }
    res.json(knihy);
  });
});

app.post("/api/knihy", (req, res) => {
  const { nazov, autor, rok, cena } = req.body;
  db.query("INSERT INTO knihy (nazov, autor, rok, cena) VALUES (?, ?, ?, ?)",
    [nazov, autor, rok, cena], error => {
      if (error) {
        console.error("Chyba pri pridavani knihy:", error.message);
        return res.status(500).send("Knihu sa nepodarilo pridat");
      }
      res.send("Kniha pridana");
    });
});

app.put("/api/knihy/:id", (req, res) => {
  const { nazov, autor, rok } = req.body;
  if (!nazov || !autor || !Number.isInteger(rok)) {
    return res.status(400).send("Neplatne udaje");
  }

  const sql = "UPDATE knihy SET nazov = ?, autor = ?, rok = ? WHERE id = ?";
  db.query(sql, [nazov, autor, rok, req.params.id], (error, vysledok) => {
    if (error) {
      console.error("Chyba pri zmene knihy:", error.message);
      return res.status(500).send("Chyba SQL");
    }
    if (!vysledok.affectedRows) return res.sendStatus(404);
    res.send("Kniha upravena");
  });
});

app.patch("/api/knihy/:id/cena", (req, res) => {
  // Zmena ceny: k aktualnej cene sa pripocita hodnota "zmena" (moze byt aj zaporna)
  const zmena = Number(req.body.zmena);
  if (!Number.isFinite(zmena)) {
    return res.status(400).send("Neplatna zmena");
  }

  const sql = "UPDATE knihy SET cena = cena + ? WHERE id = ?";
  db.query(sql, [zmena, req.params.id], (error, vysledok) => {
    if (error) {
      console.error("Chyba pri zmene ceny:", error.message);
      return res.status(500).send("Chyba SQL");
    }
    if (!vysledok.affectedRows) return res.sendStatus(404);
    res.send("Cena zmenena");
  });
});

app.delete("/api/knihy/:id", (req, res) => {
  db.query("UPDATE knihy SET vymazana = 1 WHERE id = ?", [req.params.id], error => {
    if (error) {
      console.error("Chyba pri mazani knihy:", error.message);
      return res.status(500).send("Knihu sa nepodarilo vymazat");
    }
    res.send("Kniha vymazana");
  });
});

app.delete("/api/knihy/:id/natrvalo", (req, res) => {
  db.query("DELETE FROM knihy WHERE id = ?", [req.params.id], (error, vysledok) => {
    if (error) {
      console.error("Chyba pri trvalom mazani knihy:", error.message);
      return res.status(500).send("Knihu sa nepodarilo vymazat natrvalo");
    }
    if (!vysledok.affectedRows) return res.sendStatus(404);
    res.send("Kniha vymazana natrvalo");
  });
});

app.patch("/api/knihy/:id/obnovit", (req, res) => {
  db.query("UPDATE knihy SET vymazana = 0 WHERE id = ?", [req.params.id], error => {
    if (error) {
      console.error("Chyba pri obnovení knihy:", error.message);
      return res.status(500).send("Knihu sa nepodarilo obnovit");
    }
    res.send("Kniha obnovena");
  });
});

// 2. Registracia noveho pouzivatela s hashovanim hesla
app.post("/api/pouzivatelia", async (req, res) => {
  const { meno, email, heslo } = req.body;

  if (!meno || !email || !heslo) {
    return res.status(400).send("Vyplnte meno, e-mail aj heslo");
  }
  if (heslo.length < 6) {
    return res.status(400).send("Heslo musi mat aspon 6 znakov");
  }

  try {
    const hesloHash = await bcrypt.hash(heslo, 10);
    const sql = "INSERT INTO pouzivatelia (meno, email, heslo_hash) VALUES (?, ?, ?)";
    db.query(sql, [meno.trim(), email.trim(), hesloHash], error => {
      if (error) {
        if (error.code === "ER_DUP_ENTRY") {
          return res.status(409).send("Pouzivatel s tymto e-mailom uz existuje");
        }
        return res.status(500).send("Chyba SQL");
      }
      res.status(201).send("Pouzivatel bol uspesne zaregistrovany");
    });
  } catch (err) {
    res.status(500).send("Chyba pri spracovani hesla");
  }
});

// 3. Vymazanie pouzivatela podla ID
app.delete("/api/pouzivatelia/:id", (req, res) => {
  const sql = "DELETE FROM pouzivatelia WHERE id = ?";
  db.query(sql, [req.params.id], (error, vysledok) => {
    if (error) return res.status(500).send("Chyba SQL");
    if (!vysledok.affectedRows) return res.sendStatus(404);
    res.send("Pouzivatel vymazany");
  });
});

// 4. Overenie prihlasovacich udajov
app.post("/api/prihlasenie", (req, res) => {
  const { email, heslo } = req.body;

  if (!email || !heslo) {
    return res.status(400).json({ sprava: "Zadajte e-mail aj heslo" });
  }

  const sql = "SELECT id, meno, email, heslo_hash FROM pouzivatelia WHERE email = ?";
  db.query(sql, [email.trim()], async (error, vysledok) => {
    if (error) return res.status(500).json({ sprava: "Chyba SQL" });

    // Rovnaka sprava pre neexistujuci e-mail aj zle heslo
    if (vysledok.length === 0) {
      return res.status(401).json({ sprava: "Nespravny e-mail alebo heslo" });
    }

    const pouzivatel = vysledok[0];
    const zhoda = await bcrypt.compare(heslo, pouzivatel.heslo_hash);

    if (!zhoda) {
      return res.status(401).json({ sprava: "Nespravny e-mail alebo heslo" });
    }

    // Nastavenie bezpecnej cookie (JS cez document.cookie ju neprecita)
    res.cookie("user_id", pouzivatel.id, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 3600000, // 1 hodina (v ms)
      path: "/"
    });

    res.json({
      sprava: "Prihlasenie uspesne",
      pouzivatel: {
        id: pouzivatel.id,
        meno: pouzivatel.meno,
        email: pouzivatel.email
      }
    });
  });
});

// Overenie aktualne prihlaseneho pouzivatela zo serverovej cookie
app.get("/api/me", (req, res) => {
  const userId = req.cookies.user_id;
  if (!userId) return res.status(401).json({ prihlaseny: false });

  const sql = "SELECT id, meno, email FROM pouzivatelia WHERE id = ?";
  db.query(sql, [userId], (error, vysledok) => {
    if (error || vysledok.length === 0) {
      return res.status(401).json({ prihlaseny: false });
    }
    res.json({ prihlaseny: true, pouzivatel: vysledok[0] });
  });
});

// Odhlasenie - vymazanie cookie
app.post("/api/odhlasenie", (req, res) => {
  res.clearCookie("user_id", { path: "/" });
  res.json({ sprava: "Odhlasenie uspesne" });
});

// ===== Vypozicky =====

// Poziadanie o vypozicku knihy (INSERT + UPDATE poctu kusov)
app.post("/api/vypozicky", (req, res) => {
  const userId = req.cookies.user_id;
  if (!userId) return res.status(401).send("Pre vypozicku sa musite prihlasit");

  const knihaId = Number(req.body.kniha_id);
  if (!Number.isInteger(knihaId)) return res.status(400).send("Neplatne ID knihy");

  // Najprv znizime pocet kusov, ak je kniha na sklade
  const sqlUpdate = "UPDATE knihy SET pocet_kusov = pocet_kusov - 1 WHERE id = ? AND pocet_kusov > 0";
  db.query(sqlUpdate, [knihaId], (err, vysledok) => {
    if (err) return res.status(500).send("Chyba SQL");
    if (vysledok.affectedRows === 0) {
      return res.status(400).send("Kniha nie je na sklade");
    }

    const sqlInsert = "INSERT INTO vypozicky (pouzivatel_id, kniha_id, datum_vypozicky) VALUES (?, ?, CURDATE())";
    db.query(sqlInsert, [userId, knihaId], error => {
      if (error) return res.status(500).send("Chyba pri zapise vypozicky");
      res.status(201).send("Kniha bola uspesne pozicana");
    });
  });
});

// Vratenie knihy (UPDATE vypozicky + UPDATE knihy)
app.patch("/api/vypozicky/:id/vratit", (req, res) => {
  const userId = req.cookies.user_id;
  if (!userId) return res.status(401).send("Nie ste prihlaseny");

  const sqlSelect = "SELECT kniha_id FROM vypozicky WHERE id = ? AND pouzivatel_id = ? AND vratena = FALSE";
  db.query(sqlSelect, [req.params.id, userId], (err, riadky) => {
    if (err || riadky.length === 0) return res.status(404).send("Aktivna vypozicka neexistuje");

    const knihaId = riadky[0].kniha_id;
    db.query("UPDATE vypozicky SET vratena = TRUE WHERE id = ?", [req.params.id], error => {
      if (error) return res.status(500).send("Chyba SQL");
      db.query("UPDATE knihy SET pocet_kusov = pocet_kusov + 1 WHERE id = ?", [knihaId], () => {
        res.send("Kniha vratena");
      });
    });
  });
});

// Vymazanie uz vratenych vypoziciek prihlaseneho pouzivatela (DELETE)
app.delete("/api/vypozicky/vratene", (req, res) => {
  const userId = req.cookies.user_id;
  if (!userId) return res.status(401).send("Nie ste prihlaseny");

  const sql = "DELETE FROM vypozicky WHERE pouzivatel_id = ? AND vratena = TRUE";
  db.query(sql, [userId], (error, vysledok) => {
    if (error) return res.status(500).send("Chyba SQL");
    res.send(`Pocet vymazanych zaznamov: ${vysledok.affectedRows}`);
  });
});

// ===== Modul Vystupy: pripravene SQL zostavy =====
app.get("/api/vystupy/:typ", (req, res) => {
  const typ = req.params.typ;
  let sql = "";
  let parametre = [];

  switch (typ) {
    case "lacne-dostupne":
      sql = `SELECT Id AS id, Nazov AS nazov, Autor AS autor, cena, pocet_kusov
             FROM knihy
             WHERE pocet_kusov > 0 AND cena <= 15.00
             ORDER BY cena ASC`;
      break;

    case "tolkien-herbert":
      // Zatvorky okolo OR su nutne, inak ma AND vyssiu prioritu!
      sql = `SELECT Id AS id, Nazov AS nazov, Autor AS autor, Rok AS rok, cena
             FROM knihy
             WHERE (autor LIKE '%Tolkien%' OR autor LIKE '%Herbert%') AND rok > 1950
             ORDER BY rok ASC`;
      break;

    case "scifi-fantasy-obdobie":
      sql = `SELECT Nazov AS nazov, Autor AS autor, kategoria, Rok AS rok, cena
             FROM knihy
             WHERE kategoria IN ('Sci-Fi', 'Fantasy') AND rok BETWEEN 1935 AND 1985
             ORDER BY kategoria ASC, cena DESC`;
      break;

    case "rizikove-vypozicky":
      sql = `SELECT id, pouzivatel_id, kniha_id, DATE_FORMAT(datum_vypozicky, '%Y-%m-%d') AS datum_vypozicky, poznamka
             FROM vypozicky
             WHERE vratena = FALSE AND (poznamka IS NOT NULL OR datum_vypozicky < '2026-11-20')
             ORDER BY datum_vypozicky ASC`;
      break;

    case "moje-vypozicky":
      if (!req.cookies.user_id) {
        return res.status(401).send("Pre zobrazenie vasich vypoziciek sa prihlaste");
      }
      sql = `SELECT v.id AS vypozicka_id, k.nazov, k.autor, DATE_FORMAT(v.datum_vypozicky, '%Y-%m-%d') AS datum_vypozicky, v.vratena
             FROM vypozicky v
             JOIN knihy k ON v.kniha_id = k.id
             WHERE v.pouzivatel_id = ?
             ORDER BY v.vratena ASC, v.datum_vypozicky DESC`;
      parametre = [req.cookies.user_id];
      break;

    default:
      return res.status(400).send("Neznamy typ vystupu");
  }

  db.query(sql, parametre, (error, riadky) => {
    if (error) {
      console.error("Chyba pri vystupe:", error.message);
      // V produkcii klientovi neposielame surove SQL hlasenie
      return res.status(500).send(jeProdukcia ? "Chyba SQL" : "Chyba SQL: " + error.message);
    }
    res.json(riadky);
  });
});

// Zoznam pouzivatelov: vyberame iba bezpecne stlpce id, meno, email
app.get("/api/pouzivatelia", (req, res) => {
  const sql = "SELECT id, meno, email FROM pouzivatelia ORDER BY id ASC";
  db.query(sql, (error, pouzivatelia) => {
    if (error) return res.status(500).send("Chyba SQL");
    res.json(pouzivatelia);
  });
});

app.use((req, res) => {
  res.status(404).sendFile(__dirname + "/404.html");
});

// Spolocna obsluha chyb: v produkcii bez stack trace a bez internych detailov
app.use((err, req, res, next) => {
  console.error(err.stack || err.message);
  if (res.headersSent) return next(err);
  const kod = err.status || err.statusCode || 500;
  res.status(kod).send(jeProdukcia ? (kod < 500 ? "Neplatna poziadavka" : "Chyba servera") : String(err.stack || err.message));
});

app.listen(PORT, () => console.log(`http://localhost:${PORT} (${NODE_ENV})`));