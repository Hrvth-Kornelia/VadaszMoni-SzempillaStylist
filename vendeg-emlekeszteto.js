/* LUXÓRIA – VENDÉG IDŐPONT-EMLÉKEZTETŐ */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js';
import { getFirestore, collection, addDoc, deleteDoc, doc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-functions.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCsVHd8SfN0YzU3qB8dbOMQrdWBkZpLkjw',
  authDomain: 'vadasz-monika-szempillastylist.firebaseapp.com',
  projectId: 'vadasz-monika-szempillastylist',
  storageBucket: 'vadasz-monika-szempillastylist.firebasestorage.app',
  messagingSenderId: '107835480232',
  appId: '1:107835480232:web:15ed130fd4c696d3b9ca9d',
  measurementId: 'G-YYHW07BS7L'
};
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const functions = getFunctions(app, 'us-central1');
const checkReminderFunction = httpsCallable(functions, 'checkAppointmentReminder');
const responseFunction = httpsCallable(functions, 'appointmentResponse');
const updateTokenFunction = httpsCallable(functions, 'updateAppointmentToken');
const lateReminderFunction = httpsCallable(functions, 'sendLateAppointmentReminder');
const isPWA = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const form = document.getElementById('appointmentForm');
const guestName = document.getElementById('guestName');
const dateInput = document.getElementById('appointmentDate');
const timeInput = document.getElementById('appointmentTime');
const saveButton = document.getElementById('saveButton');
const errorMessage = document.getElementById('errorMessage');
const errorText = document.getElementById('errorText');
const appointmentList = document.getElementById('savedAppointmentsList');
const confirmationPanel = document.getElementById('appointmentConfirmationPanel');
const confirmArrivalButton = document.getElementById('confirmArrivalButton');
const declineArrivalButton = document.getElementById('declineArrivalButton');

function getActivePushToken() {
  if (localStorage.getItem('pushNotificationsEnabled') !== 'true') return null;
  return localStorage.getItem('fcmToken') || null;
}
function getPreviousPushToken() { return localStorage.getItem('luxoriaPreviousFcmToken') || null; }
function canSaveWithPush() {
  return !!getActivePushToken() && 'Notification' in window && Notification.permission === 'granted';
}
let pushWarningTimer = null;
let pushWarning = null;
function showPushWarning() {
  if (!saveButton?.parentNode) return;
  if (!pushWarning) {
    pushWarning = document.createElement('div');
    pushWarning.id = 'luxoriaPushWarning';
    pushWarning.setAttribute('role', 'status');
    pushWarning.setAttribute('aria-live', 'polite');
    pushWarning.style.cssText = `
      position:absolute;bottom:calc(100% + 10px);left:50%;transform:translate(-50%,6px);
      width:max-content;max-width:min(320px,90vw);box-sizing:border-box;display:flex;
      align-items:center;justify-content:center;gap:8px;padding:11px 14px;
      background:#fff;color:#111;border:1px solid #e5e5e5;border-radius:12px;
      box-shadow:0 5px 18px rgba(0,0,0,.15);font-size:13px;font-weight:500;
      line-height:1.4;text-align:center;opacity:0;visibility:hidden;
      pointer-events:none;transition:opacity .25s ease,transform .25s ease,visibility .25s ease;z-index:1000;
    `;
    const bell = document.createElement('span');
    bell.textContent = '🔔';
    bell.style.cssText = 'font-size:21px;flex-shrink:0;';
    const message = document.createElement('span');
    message.textContent = 'Először kapcsold be az értesítéseket az időpont rögzítéséhez!';
    pushWarning.append(bell, message);
    const wrapper = document.createElement('div');
    wrapper.id = 'luxoriaSaveButtonWrapper';
    wrapper.style.cssText = 'position:relative;width:100%;';
    saveButton.parentNode.insertBefore(wrapper, saveButton);
    wrapper.append(saveButton, pushWarning);
  }
  clearTimeout(pushWarningTimer);
  pushWarning.style.visibility = 'visible';
  pushWarning.style.opacity = '1';
  pushWarning.style.transform = 'translate(-50%,0)';
  pushWarningTimer = setTimeout(() => {
    pushWarning.style.opacity = '0';
    pushWarning.style.transform = 'translate(-50%,6px)';
    pushWarning.style.visibility = 'hidden';
  }, 3000);
}

let savedAppointments = [];
try {
  const parsed = JSON.parse(localStorage.getItem('luxoriaAppointments') || '[]');
  if (Array.isArray(parsed)) savedAppointments = parsed.filter(a => a && typeof a.id === 'string' && typeof a.date === 'string' && typeof a.time === 'string');
} catch (error) { console.error('Mentett időpontok betöltési hibája:', error); }
function saveAppointments() { localStorage.setItem('luxoriaAppointments', JSON.stringify(savedAppointments)); }
function migrateOldAppointment() {
  const id = localStorage.getItem('luxoriaAppointmentId');
  const date = localStorage.getItem('luxoriaAppointmentDate');
  const time = localStorage.getItem('luxoriaAppointmentTime');
  if (!id || !date || !time) return;
  if (!savedAppointments.some(a => a.id === id)) {
    savedAppointments.push({ id, date, time });
    saveAppointments();
  }
  localStorage.removeItem('luxoriaAppointmentId');
  localStorage.removeItem('luxoriaAppointmentDate');
  localStorage.removeItem('luxoriaAppointmentTime');
}
migrateOldAppointment();
function getToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
function formatDate(value) {
  if (!value) return '';
  const parts = value.split('-');
  if (parts.length !== 3) return value;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
}
function getAppointmentDate(a) {
  if (!a) return null;
  const date = new Date(`${a.date}T${a.time}:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}
function isAppointmentExpired(a) {
  const date = getAppointmentDate(a);
  return !!date && Date.now() - date.getTime() >= 48 * 60 * 60 * 1000;
}
function isReminderTimeExpired(a) {
  const date = getAppointmentDate(a);
  return !date || Date.now() >= date.getTime() + 60 * 1000;
}
if (dateInput) dateInput.min = getToday();
function showError(message) {
  if (!errorMessage || !errorText) return;
  errorText.textContent = message;
  errorMessage.classList.add('visible');
}
function hideError() { errorMessage?.classList.remove('visible'); }
function sortAppointments() { savedAppointments.sort((a, b) => `${a.date}T${a.time}.localeCompare(${b.date}T${b.time})`); }
function renderAppointments() {
  if (!appointmentList) return;
  appointmentList.innerHTML = '';
  sortAppointments();
  const fragment = document.createDocumentFragment();
  savedAppointments.forEach(a => {
    const item = document.createElement('div');
    item.className = 'message success-message visible';
    item.dataset.appointmentId = a.id;
    const icon = document.createElement('i');
    icon.className = 'bi bi-check-circle';
    const textBox = document.createElement('div');
    textBox.className = 'message-text';
    const title = document.createElement('strong');
    title.textContent = 'Időpont rögzítve';
    const appointmentText = document.createElement('span');
    appointmentText.textContent = `${formatDate(a.date)} · ${a.time}`;
    textBox.append(title, appointmentText);
    const button = document.createElement('button');
    button.className = 'delete-appointment';
    button.type = 'button';
    button.setAttribute('aria-label', 'Időpont törlése');
    button.title = 'Időpont törlése';
    button.innerHTML = '<i class="bi bi-x-lg"></i>';
    button.addEventListener('click', () => deleteAppointment(a.id, button));
    item.append(icon, textBox, button);
    fragment.append(item);
  });
  appointmentList.append(fragment);
}
let activeReminderAppointmentId = null;
let responseInProgress = false;
let reminderCheckInProgress = false;
let reminderCheckQueued = false;
let reminderStateVersion = 0;
function getDismissedReminderKey(id) { return `luxoriaReminderDismissed_${id}`; }
function isReminderDismissed(id) { return localStorage.getItem(getDismissedReminderKey(id)) === 'true'; }
function hideConfirmationPanel() {
  reminderStateVersion++;
  if (confirmationPanel) confirmationPanel.hidden = true;
  activeReminderAppointmentId = null;
}
function showConfirmationPanel(id) {
  const a = savedAppointments.find(item => item.id === id);
  if (!confirmationPanel || !id || !a || isReminderDismissed(id) || isReminderTimeExpired(a) || responseInProgress) return;
  activeReminderAppointmentId = id;
  confirmationPanel.hidden = false;
}
function setResponseButtonsDisabled(disabled) {
  if (confirmArrivalButton) confirmArrivalButton.disabled = disabled;
  if (declineArrivalButton) declineArrivalButton.disabled = disabled;
}
function cleanupExpiredAppointments() {
  const expiredIds = [];
  savedAppointments = savedAppointments.filter(a => {
    if (isAppointmentExpired(a)) { expiredIds.push(a.id); return false; }
    return true;
  });
  if (!expiredIds.length) return;
  expiredIds.forEach(id => localStorage.removeItem(getDismissedReminderKey(id)));
  saveAppointments();
  if (activeReminderAppointmentId && expiredIds.includes(activeReminderAppointmentId)) hideConfirmationPanel();
  reminderStateVersion++;
  renderAppointments();
}
function hideExpiredReminderPanel() {
  if (!activeReminderAppointmentId || responseInProgress) return;
  const a = savedAppointments.find(item => item.id === activeReminderAppointmentId);
  if (!a || isReminderTimeExpired(a)) hideConfirmationPanel();
}
async function deleteAppointment(id, button) {
  hideError();
  if (!isPWA) { showError('Időpontot csak a telepített Luxória alkalmazásban törölhetsz.'); return; }
  if (!confirm('Biztosan törölni szeretnéd ezt az időpontot?')) return;
  if (button) button.disabled = true;
  try {
    await deleteDoc(doc(db, 'appointments', id));
    savedAppointments = savedAppointments.filter(a => a.id !== id);
    saveAppointments();
    renderAppointments();
    reminderStateVersion++;
    if (activeReminderAppointmentId === id) hideConfirmationPanel();
  } catch (error) {
    console.error('Időpont törlési hiba:', error);
    showError('Nem sikerült az időpont törlése.');
    if (button) button.disabled = false;
  }
}

/* A gomb azonnal visszajelez, de a panel csak igazolt mentéskor záródik. */
async function submitAppointmentResponse(response) {
  if (responseInProgress || !activeReminderAppointmentId) return;
  const appointmentId = activeReminderAppointmentId;
  const appointment = savedAppointments.find(a => a.id === appointmentId);
  if (!appointment || isReminderTimeExpired(appointment)) { hideConfirmationPanel(); return; }
  const pushToken = getActivePushToken();
  if (!pushToken) { showError('A válasz elküldéséhez kapcsold be az értesítéseket.'); return; }
  responseInProgress = true;
  reminderStateVersion++;
  setResponseButtonsDisabled(true);
  hideError();
  const selectedButton = response === 'confirmed' ? confirmArrivalButton : declineArrivalButton;
  const originalContent = selectedButton?.innerHTML;
  if (selectedButton) {
    selectedButton.innerHTML = '<i class="bi bi-hourglass-split"></i><span>Válasz mentése...</span>';
    selectedButton.style.opacity = '0.7';
    selectedButton.style.cursor = 'wait';
    selectedButton.setAttribute('aria-busy', 'true');
  }
  try {
    const result = await responseFunction({ appointmentId, pushToken, response });
    if (result.data?.success !== true) throw new Error('A válasz mentése nem sikerült.');
    if (result.data?.status !== response) {
      if (result.data?.alreadyAnswered === true && ['confirmed', 'declined'].includes(result.data?.status)) {
        localStorage.setItem(getDismissedReminderKey(appointmentId), 'true');
        hideConfirmationPanel();
        showError('Ehhez az időponthoz már korábban másik válasz lett rögzítve.');
        return;
      }
      throw new Error('Az időponthoz már eltérő válasz van rögzítve.');
    }
    localStorage.setItem(getDismissedReminderKey(appointmentId), 'true');
    hideConfirmationPanel();
  } catch (error) {
    console.error('Időpontválasz mentési hiba:', error);
    showError('Nem sikerült elküldeni a választ. Kérlek, próbáld újra.');
  } finally {
    if (selectedButton && originalContent !== undefined) {
      selectedButton.innerHTML = originalContent;
      selectedButton.style.opacity = '';
      selectedButton.style.cursor = '';
      selectedButton.removeAttribute('aria-busy');
    }
    responseInProgress = false;
    setResponseButtonsDisabled(false);
    if (reminderCheckQueued) {
      reminderCheckQueued = false;
      checkAndShowReminderPanel();
    }
  }
}
confirmArrivalButton?.addEventListener('click', () => submitAppointmentResponse('confirmed'));
declineArrivalButton?.addEventListener('click', () => submitAppointmentResponse('declined'));
function getSavedAppointmentIds() {
  return [...new Set(savedAppointments.map(a => a.id).filter(id => typeof id === 'string' && /^[A-Za-z0-9]{20}$/.test(id)))].slice(0, 10);
}
async function checkAndShowReminderPanel() {
  if (!isPWA || !confirmationPanel) return;
  if (responseInProgress || reminderCheckInProgress) { reminderCheckQueued = true; return; }
  const pushToken = getActivePushToken();
  const appointmentIds = getSavedAppointmentIds();
  if (!pushToken || !appointmentIds.length) return;
  reminderCheckInProgress = true;
  const checkVersion = reminderStateVersion;
  try {
    const result = await checkReminderFunction({ appointmentIds, pushToken });
    if (checkVersion !== reminderStateVersion || responseInProgress) return;
    const ids = result.data?.reminderAppointmentIds;
    if (!Array.isArray(ids)) return;
    const currentIds = getSavedAppointmentIds();
    const id = ids.find(candidate => {
      if (!appointmentIds.includes(candidate) || !currentIds.includes(candidate) || isReminderDismissed(candidate)) return false;
      const a = savedAppointments.find(item => item.id === candidate);
      return !!a && !isReminderTimeExpired(a);
    });
    if (id) showConfirmationPanel(id);
    else if (activeReminderAppointmentId) hideConfirmationPanel();
  } catch (error) {
    console.error('Emlékeztető ellenőrzési hiba:', error);
  } finally {
    reminderCheckInProgress = false;
    if (reminderCheckQueued && !responseInProgress) {
      reminderCheckQueued = false;
      checkAndShowReminderPanel();
    }
  }
}
let lateReminderInProgress = false;
async function sendLateReminderIfNeeded() {
  if (!isPWA || lateReminderInProgress) return;
  const pushToken = getActivePushToken();
  const appointmentIds = getSavedAppointmentIds();
  if (!pushToken || !appointmentIds.length) return;
  lateReminderInProgress = true;
  try {
    const result = await lateReminderFunction({ appointmentIds, pushToken });
    if (result.data?.success !== true) throw new Error('Az emlékeztető pótlása nem sikerült.');
    await checkAndShowReminderPanel();
  } catch (error) { console.error('Késői emlékeztető hiba:', error); }
  finally { lateReminderInProgress = false; }
}
let tokenSyncInProgress = false;
let tokenSyncQueued = false;
async function syncAppointmentTokens() {
  if (!isPWA) return;
  if (tokenSyncInProgress) { tokenSyncQueued = true; return; }
  const newToken = getActivePushToken();
  const appointmentIds = getSavedAppointmentIds();
  if (!newToken || !appointmentIds.length) return;
  tokenSyncInProgress = true;
  try {
    const oldToken = getPreviousPushToken();
    const result = await updateTokenFunction({ appointmentIds, oldToken, newToken });
    if (result.data?.success !== true) throw new Error('A tokenfrissítés nem sikerült.');
    if (oldToken) localStorage.removeItem('luxoriaPreviousFcmToken');
    await Promise.allSettled([sendLateReminderIfNeeded(), checkAndShowReminderPanel()]);
  } catch (error) { console.error('Időpontok tokenfrissítési hibája:', error); }
  finally {
    tokenSyncInProgress = false;
    if (tokenSyncQueued) { tokenSyncQueued = false; syncAppointmentTokens(); }
  }
}
window.addEventListener('luxoriaPushTokenReady', () => {
  checkAndShowReminderPanel();
  syncAppointmentTokens();
});
function disableBrowserAppointmentForm() {
  if (isPWA) return;
  if (guestName) guestName.disabled = true;
  if (dateInput) dateInput.disabled = true;
  if (timeInput) timeInput.disabled = true;
  if (saveButton) {
    saveButton.disabled = true;
    saveButton.innerHTML = '<i class="bi bi-phone"></i><span>CSAK AZ ALKALMAZÁSBAN</span>';
  }
  if (form && !document.getElementById('pwaOnlyNotice')) {
    const notice = document.createElement('div');
    notice.id = 'pwaOnlyNotice';
    notice.className = 'info-box pwa-only-notice';
    notice.innerHTML = '<i class="bi bi-phone"></i><p>Az időpont-emlékeztető a telepített Luxória alkalmazásban használható.</p>';
    form.insertAdjacentElement('afterend', notice);
  }
}
if (form) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    hideError();
    if (!isPWA) { showError('Időpontot csak a telepített Luxória alkalmazásban rögzíthetsz.'); return; }
    if (!canSaveWithPush()) { showPushWarning(); return; }
    const name = guestName.value.trim();
    const date = dateInput.value;
    const time = timeInput.value;
    if (!name || !date || !time) { showError('Kérlek, tölts ki minden mezőt.'); return; }
    const appointmentDate = new Date(`${date}T${time}:00`);
    if (Number.isNaN(appointmentDate.getTime())) { showError('Érvénytelen dátum vagy időpont.'); return; }
    if (appointmentDate <= new Date()) { showError('Kérlek, jövőbeli időpontot adj meg.'); return; }
    const pushToken = getActivePushToken();
    saveButton.disabled = true;
    saveButton.innerHTML = '<i class="bi bi-hourglass-split"></i><span>MENTÉS...</span>';
    const appointmentData = { guestName: name, date, time, status: 'pending', reminderSent: false, createdAt: serverTimestamp(), pushToken };
    try {
      const docRef = await addDoc(collection(db, 'appointments'), appointmentData);
      savedAppointments.push({ id: docRef.id, date, time });
      saveAppointments();
      renderAppointments();
      form.reset();
      dateInput.min = getToday();
      const savedItem = [...appointmentList.children].find(item => item.dataset.appointmentId === docRef.id);
      if (savedItem) savedItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      syncAppointmentTokens();
    } catch (error) {
      console.error('Időpont mentési hiba:', error);
      showError('Nem sikerült az időpont mentése.');
    } finally {
      saveButton.disabled = false;
      saveButton.innerHTML = '<i class="bi bi-calendar2-plus"></i><span>IDŐPONT RÖGZÍTÉSE</span>';
    }
  });
}
cleanupExpiredAppointments();
renderAppointments();
disableBrowserAppointmentForm();
if (isPWA) {
  // Regisztráljuk a jelzést már az első ellenőrzés előtt.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type === 'LUXORIA_CHECK_REMINDER') checkAndShowReminderPanel();
    });
  }
  checkAndShowReminderPanel();
  syncAppointmentTokens();
  setInterval(() => { cleanupExpiredAppointments(); hideExpiredReminderPanel(); }, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { cleanupExpiredAppointments(); hideExpiredReminderPanel(); checkAndShowReminderPanel(); }
  });
  const url = new URL(window.location.href);
  if (url.searchParams.get('luxoriaReminder') === '1') {
    url.searchParams.delete('luxoriaReminder');
    window.history.replaceState(null, '', url.href);
    checkAndShowReminderPanel();
  }
  window.addEventListener('pageshow', event => {
    if (event.persisted) checkAndShowReminderPanel();
  });
}