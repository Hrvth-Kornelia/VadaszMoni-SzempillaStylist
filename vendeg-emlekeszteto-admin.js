import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";

import {
  getFirestore,
  collection,
  query,
  where,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

import {
  getAuth,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";

// =========================
// FIREBASE
// =========================

const firebaseConfig = {
  apiKey: "AIzaSyCsVHd8SfN0YzU3qB8dbOMQrdWBkZpLkjw",
  authDomain: "vadasz-monika-szempillastylist.firebaseapp.com",
  projectId: "vadasz-monika-szempillastylist",
  storageBucket: "vadasz-monika-szempillastylist.firebasestorage.app",
  messagingSenderId: "107835480232",
  appId: "1:107835480232:web:15ed130fd4c696d3b9ca9d",
  measurementId: "G-YYHW07BS7L"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// =========================
// HTML ELEMEK
// =========================

const adminLista = document.getElementById("vendegIdopontLista");

let unsubscribeAppointments = null;
let activeDate = null;
let midnightTimer = null;

// =========================
// MAI DÁTUM
// =========================

function maiDatum() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Budapest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const getPart = (type) =>
    parts.find(part => part.type === type)?.value;

  return `${getPart("year")}-${getPart("month")}-${getPart("day")}`;
}

// =========================
// ÜZENET MEGJELENÍTÉSE
// =========================

function uzenetMegjelenites(szoveg) {
  if (!adminLista) return;

  adminLista.replaceChildren();

  const uzenet = document.createElement("p");
  uzenet.className = "allapot-uzenet";
  uzenet.textContent = szoveg;

  adminLista.appendChild(uzenet);
  adminLista.setAttribute("aria-busy", "false");
}

// =========================
// VISSZAJELZÉS ÁLLAPOTA
// =========================

function visszajelzes(status) {
  if (status === "confirmed") {
    return {
      css: "jon",
      icon: "bi-check-lg",
      szoveg: "Jön"
    };
  }

  if (status === "declined") {
    return {
      css: "nem-jon",
      icon: "bi-x-lg",
      szoveg: "Nem jön"
    };
  }

  return {
    css: "nincs-valasz",
    icon: "bi-hourglass-split",
    szoveg: "Nincs válasz"
  };
}

// =========================
// IDŐPONTOK MEGJELENÍTÉSE
// =========================

function megjelenitIdopontok(adatok) {
  if (!adminLista) return;

  adminLista.replaceChildren();

  const idopontok = adatok
    .filter(adat =>
      typeof adat.guestName === "string" &&
      typeof adat.time === "string" &&
      adat.guestName.trim() &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(adat.time.trim())
    )
    .sort((a, b) =>
      a.time.localeCompare(b.time)
    );

  if (idopontok.length === 0) {
    adminLista.innerHTML = `
      <div class="ures-allapot">
        <i class="bi bi-calendar4" aria-hidden="true"></i>
        <h2>Ma nincs rögzített időpont.</h2>
        <p>Az új időpontok automatikusan megjelennek.</p>
      </div>
    `;

    adminLista.setAttribute("aria-busy", "false");
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const adat of idopontok) {
    const allapot = visszajelzes(adat.status);

    const sor = document.createElement("div");
    sor.className = "vendeg-idopont-sor";

    const oraIkon = document.createElement("span");
    oraIkon.className = "ora-ikon";
    oraIkon.innerHTML =
      '<i class="bi bi-clock" aria-hidden="true"></i>';

    const ido = document.createElement("span");
    ido.className = "idopont-ora";
    ido.textContent = adat.time;

    const nev = document.createElement("span");
    nev.className = "vendeg-nev";
    nev.textContent = adat.guestName;

    const elvalaszto = document.createElement("span");
    elvalaszto.className = "idopont-elvalaszto";
    elvalaszto.setAttribute("aria-hidden", "true");

    const statusElem = document.createElement("span");
    statusElem.className = "status-ikon" + allapot.css;
    statusElem.title = allapot.szoveg;

    statusElem.innerHTML =
      '<i class="bi ' + allapot.icon + ' "aria-hidden="true"></i>';

    sor.append(
      oraIkon,
      ido,
      nev,
      elvalaszto,
      statusElem
    );

    fragment.appendChild(sor);
  }

  adminLista.appendChild(fragment);
  adminLista.setAttribute("aria-busy", "false");
}

// =========================
// IDŐPONTOK BETÖLTÉSE
// =========================

function betoltIdopontok() {
  if (!adminLista) return;

  const datum = maiDatum();

  if (activeDate === datum) return;

  if (unsubscribeAppointments) {
    unsubscribeAppointments();
    unsubscribeAppointments = null;
  }

  activeDate = datum;

  uzenetMegjelenites("Mai időpontok betöltése...");

  try {
    const q = query(
      collection(db, "appointments"),
      where("date", "==", datum)
    );

    unsubscribeAppointments = onSnapshot(
      q,
      snapshot => {
        const adatok = snapshot.docs.map(
          dokumentum => dokumentum.data()
        );

        megjelenitIdopontok(adatok);
      },
      error => {
        console.error("Lista betöltési hiba:", error);

        uzenetMegjelenites(
          "Nem sikerült betölteni az időpontokat."
        );
      }
    );

  } catch (error) {
    console.error("Lista betöltési hiba:", error);

    uzenetMegjelenites(
      "Nem sikerült betölteni az időpontokat."
    );
  }
}

// =========================
// ADMIN BEJELENTKEZÉS ELLENŐRZÉSE
// =========================

onAuthStateChanged(auth, (user) => {
  if (!user) {
    if (unsubscribeAppointments) {
      unsubscribeAppointments();
      unsubscribeAppointments = null;
    }

    clearInterval(midnightTimer);

    window.location.href =
      "admin-login-vendeg-emlekeszteto.html";

    return;
  }

  // Ugyanúgy, mint a működő
  // Felszabadult időpontok adminoldalán:
  // sikeres bejelentkezés után betöltjük az adatokat.

  betoltIdopontok();

  clearInterval(midnightTimer);

  midnightTimer = setInterval(() => {
    betoltIdopontok();
  }, 60000);
});

// =========================
// VISSZATÉRÉS AZ OLDALRA
// =========================

window.addEventListener("focus", () => {
  if (auth.currentUser) {
    betoltIdopontok();
  }
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && auth.currentUser) {
    betoltIdopontok();
  }
});



