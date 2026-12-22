const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const db = getFirestore();

function budapestParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const v = t => parts.find(p => p.type === t).value;
  return { date: `${v('year')}-${v('month')}-${v('day')}`, time: `${v('hour')}:${v('minute')}` };
}
function tomorrowBudapest() {
  const today = budapestParts().date.split('-').map(Number);
  return new Date(Date.UTC(today[0], today[1] - 1, today[2] + 1)).toISOString().slice(0, 10);
}
function validId(x) { return typeof x === 'string' && /^[A-Za-z0-9]{20}$/.test(x); }
function validToken(x) { return typeof x === 'string' && x.length >= 20 && x.length <= 4096; }
function validIds(x) { return Array.isArray(x) && x.length <= 10 && x.every(validId) && new Set(x).size === x.length; }
function responseWindow(a) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a?.date || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(a?.time || '')) return false;
  const now = budapestParts();
  return a.date === tomorrowBudapest() || (a.date === now.date && a.time >= now.time);
}

exports.checkAppointmentReminder = onCall({ region: 'us-central1', maxInstances: 1 }, async request => {
  const { appointmentIds, pushToken } = request.data || {};
  if (!validIds(appointmentIds) || !validToken(pushToken)) throw new HttpsError('invalid-argument', 'Érvénytelen emlékeztető-ellenőrzési adatok.');
  if (!appointmentIds.length) return { success: true, reminderAppointmentIds: [] };
  try {
    const snaps = await db.getAll(...appointmentIds.map(id => db.collection('appointments').doc(id)));
    return { success: true, reminderAppointmentIds: snaps.filter(s => {
      if (!s.exists) return false;
      const a = s.data();
      return a.pushToken === pushToken && responseWindow(a) && a.reminderSent === true && a.status === 'pending';
    }).map(s => s.id) };
  } catch (e) {
    console.error('Emlékeztető ellenőrzési hiba:', e);
    throw new HttpsError('internal', 'Nem sikerült ellenőrizni az emlékeztetőt.');
  }
});

exports.appointmentResponse = onCall({ region: 'us-central1', maxInstances: 1 }, async request => {
  const { appointmentId, pushToken, response } = request.data || {};
  if (!validId(appointmentId) || !validToken(pushToken) || !['confirmed', 'declined'].includes(response)) {
    throw new HttpsError('invalid-argument', 'Érvénytelen visszajelzés.');
  }
  const ref = db.collection('appointments').doc(appointmentId);
  try {
    return await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpsError('not-found', 'Az időpont nem található.');
      const a = snap.data();
      if (a.pushToken !== pushToken) throw new HttpsError('permission-denied', 'Erről a készülékről nem igazolható az időpont.');
      if (!responseWindow(a) || a.reminderSent !== true) throw new HttpsError('failed-precondition', 'Ehhez az időponthoz már nem válaszolhatsz.');
      if (['confirmed', 'declined'].includes(a.status)) return { success: true, status: a.status, alreadyAnswered: true };
      if (a.status !== 'pending') throw new HttpsError('failed-precondition', 'Ez az időpont már nem vár visszajelzésre.');
      tx.update(ref, { status: response, respondedAt: FieldValue.serverTimestamp() });
      return { success: true, status: response, alreadyAnswered: false };
    });
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    console.error('Visszajelzés mentési hiba:', e);
    throw new HttpsError('internal', 'Nem sikerült elmenteni a visszajelzést.');
  }
});

exports.updateAppointmentToken = onCall({ region: 'us-central1', maxInstances: 1 }, async request => {
  const { appointmentIds, oldToken, newToken } = request.data || {};
  if (!validIds(appointmentIds) || !validToken(newToken) || (oldToken != null && !validToken(oldToken))) {
    throw new HttpsError('invalid-argument', 'Érvénytelen tokenfrissítési adatok.');
  }
  let updated = 0;
  try {
    for (const id of appointmentIds) {
      const ref = db.collection('appointments').doc(id);
      const changed = await db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        if (!snap.exists) return false;
        const a = snap.data();
        if (a.reminderSent === true || a.status !== 'pending') return false;
        if (a.pushToken && a.pushToken !== oldToken && a.pushToken !== newToken) return false;
        if (a.pushToken === newToken) return false;
        tx.update(ref, { pushToken: newToken, tokenUpdatedAt: FieldValue.serverTimestamp() });
        return true;
      });
      if (changed) updated++;
    }
    return { success: true, updated };
  } catch (e) {
    console.error('Push-token frissítési hiba:', e);
    throw new HttpsError('internal', 'Nem sikerült frissíteni az időpontok értesítési azonosítóját.');
  }
});