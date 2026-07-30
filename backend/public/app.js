const API = '/api';
let chats = [];
let activeChatId = null;
let currentMessages = [];
let boldOn = false;
let italicOn = false;
let editingMessageId = null;

const chatListEl = document.getElementById('chatList');
const emptyState = document.getElementById('emptyState');
const activeChatEl = document.getElementById('activeChat');
const chatNameInput = document.getElementById('chatNameInput');
const chatSub = document.getElementById('chatSub');
const chatAvatar = document.getElementById('chatAvatar');
const chatAvatarFallback = document.getElementById('chatAvatarFallback');
const messagesEl = document.getElementById('messages');
const textInput = document.getElementById('textInput');
const timestampInput = document.getElementById('timestampInput');
const senderInput = document.getElementById('senderInput');
const searchInput = document.getElementById('searchInput');
const appTitle = document.getElementById('appTitle');

// ---------- Palette / hashing ----------
const PALETTE = ['#B5533C', '#6E7F5C', '#5B7A9D', '#7A5C7E', '#A9822E', '#3E6B5E'];
function colorFor(str) {
  let h = 0;
  for (let i = 0; i < (str || '').length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initialsFor(name) {
  return (name || '?').trim().slice(0, 1).toUpperCase();
}
function isMe(sender) {
  return (sender || '').trim().toLowerCase() === 'me';
}

function nowLocalDatetime() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
function toIso(localDatetimeValue) {
  return new Date(localDatetimeValue).toISOString();
}
function fromIsoToLocalInput(iso) {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
function fmtDay(d) {
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
function fmtTime(d) {
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

const ICON_EDIT = `<svg viewBox="0 0 20 20" fill="none"><path d="M4 14.5V16h1.5l8.4-8.4-1.5-1.5L4 14.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M13 5.5l1.5-1.5 1.5 1.5-1.5 1.5" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
const ICON_CLOCK = `<svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="currentColor" stroke-width="1.6"/><path d="M10 6.5V10l2.5 1.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;
const ICON_TRASH = `<svg viewBox="0 0 20 20" fill="none"><path d="M4 6h12M8 6V4.6c0-.6.4-1 1-1h2c.6 0 1 .4 1 1V6m-7 0 .7 9.3c.05.7.6 1.2 1.3 1.2h5c.7 0 1.25-.5 1.3-1.2L15 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

timestampInput.value = nowLocalDatetime();

// ---------- App name ----------
async function loadSettings() {
  const res = await fetch(`${API}/settings`);
  const data = await res.json();
  appTitle.textContent = data.app_name;
  document.title = data.app_name + ' — your chats';
}
appTitle.addEventListener('blur', async () => {
  const val = appTitle.textContent.trim();
  if (!val) { appTitle.textContent = 'Keepsake'; return; }
  await fetch(`${API}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ app_name: val })
  });
  document.title = val + ' — your chats';
});
appTitle.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); appTitle.blur(); }
});

// ---------- Chats ----------
async function loadChats() {
  const res = await fetch(`${API}/chats`);
  chats = await res.json();
  renderChatList();
}

function renderChatList() {
  chatListEl.innerHTML = '';
  chats.forEach(chat => {
    const tab = colorFor(chat.id);
    const item = document.createElement('div');
    item.className = 'chatItem' + (chat.id === activeChatId ? ' active' : '');
    item.style.setProperty('--tab-color', tab);

    const avatarHtml = chat.avatar
      ? `<img class="chatAvatarSmall" src="/media/${chat.avatar}" />`
      : `<span class="chatAvatarInitial">${initialsFor(chat.name)}</span>`;

    item.innerHTML = `
      ${avatarHtml}
      <span class="chatItemName">${escapeHtml(chat.name)}</span>
      <button class="chatItemDel" title="Delete this chat">${ICON_TRASH}</button>
    `;
    item.querySelector('.chatItemName').addEventListener('dblclick', (e) => {
      e.stopPropagation();
      startRenameInList(item, chat);
    });
    item.querySelector('.chatItemDel').addEventListener('click', (e) => {
      e.stopPropagation();
      deleteChat(chat);
    });
    item.addEventListener('click', () => selectChat(chat.id));
    chatListEl.appendChild(item);
  });
}

function startRenameInList(item, chat) {
  item.innerHTML = '';
  const input = document.createElement('input');
  input.className = 'renameInput';
  input.value = chat.name;
  item.appendChild(input);
  input.focus();
  input.select();
  let done = false;
  async function commit() {
    if (done) return;
    done = true;
    const val = input.value.trim();
    if (val && val !== chat.name) {
      await fetch(`${API}/chats/${chat.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: val })
      });
      await loadChats();
      if (chat.id === activeChatId) chatNameInput.value = val;
    } else {
      renderChatList();
    }
  }
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
    if (e.key === 'Escape') { done = true; renderChatList(); }
  });
}

document.getElementById('newChatBtn').addEventListener('click', async () => {
  const name = prompt('Name this chat (e.g. "Work", "Family", "Project X"):');
  if (!name || !name.trim()) return;
  const res = await fetch(`${API}/chats`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  const chat = await res.json();
  await loadChats();
  selectChat(chat.id);
});

async function selectChat(id) {
  activeChatId = id;
  const chat = chats.find(c => c.id === id);
  emptyState.classList.add('hidden');
  activeChatEl.classList.remove('hidden');
  chatNameInput.value = chat.name;
  searchInput.value = '';
  updateHeaderAvatar(chat);
  renderChatList();
  await loadMessages(id);
}

function updateHeaderAvatar(chat) {
  if (chat.avatar) {
    chatAvatar.src = '/media/' + chat.avatar;
    chatAvatar.style.display = 'block';
    chatAvatarFallback.style.display = 'none';
  } else {
    chatAvatar.style.display = 'none';
    chatAvatarFallback.style.display = 'flex';
    chatAvatarFallback.textContent = initialsFor(chat.name);
    chatAvatarFallback.style.background = colorFor(chat.id);
  }
}

chatNameInput.addEventListener('change', async () => {
  if (!activeChatId) return;
  await fetch(`${API}/chats/${activeChatId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: chatNameInput.value })
  });
  await loadChats();
  const chat = chats.find(c => c.id === activeChatId);
  if (chat) updateHeaderAvatar(chat);
});

document.getElementById('avatarInput').addEventListener('change', async (e) => {
  if (!activeChatId || !e.target.files[0]) return;
  const fd = new FormData();
  fd.append('avatar', e.target.files[0]);
  const res = await fetch(`${API}/chats/${activeChatId}/avatar`, { method: 'POST', body: fd });
  const chat = await res.json();
  updateHeaderAvatar(chat);
  await loadChats();
});

document.getElementById('deleteChatBtn').addEventListener('click', () => {
  const chat = chats.find(c => c.id === activeChatId);
  if (chat) deleteChat(chat);
});

async function deleteChat(chat) {
  if (!confirm(`Delete "${chat.name}" and everything in it — messages, photos, video, audio? This can't be undone.`)) return;
  await fetch(`${API}/chats/${chat.id}`, { method: 'DELETE' });
  if (chat.id === activeChatId) {
    activeChatId = null;
    activeChatEl.classList.add('hidden');
    emptyState.classList.remove('hidden');
  }
  await loadChats();
}

// ---------- Messages ----------
async function loadMessages(chatId) {
  const res = await fetch(`${API}/chats/${chatId}/messages`);
  currentMessages = await res.json();
  render();
}

searchInput.addEventListener('input', render);

function render() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = currentMessages.filter(m => !query || (m.content_type === 'text' && m.content.toLowerCase().includes(query)));

  chatSub.textContent = `${currentMessages.length} ${currentMessages.length === 1 ? 'entry' : 'entries'}`;
  messagesEl.innerHTML = '';

  if (currentMessages.length === 0) {
    messagesEl.innerHTML = `<div class="emptyMsgState"><div class="stub">Nothing here yet</div>Write your first message below, or attach a photo, video or voice note.</div>`;
    return;
  }
  if (filtered.length === 0) {
    messagesEl.innerHTML = `<div class="emptyMsgState"><div class="stub">No matches</div>Try a different search term.</div>`;
    return;
  }

  let lastDay = null;
  filtered.forEach(m => {
    const d = new Date(m.timestamp);
    const dayKey = d.toDateString();
    if (dayKey !== lastDay) {
      const div = document.createElement('div');
      div.className = 'dayDivider';
      div.textContent = fmtDay(d);
      messagesEl.appendChild(div);
      lastDay = dayKey;
    }
    messagesEl.appendChild(renderMessage(m, d));
  });

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderMessage(m, d) {
  const me = isMe(m.sender);
  const row = document.createElement('div');
  row.className = me ? 'rowMe' : 'rowThem';

  const bubble = document.createElement('div');
  bubble.className = 'msg ' + (me ? 'me' : 'them');
  if (!me) bubble.style.setProperty('--accent', colorFor(m.sender));

  let bodyHtml = '';
  if (m.content_type === 'text') {
    const style = `font-family:${m.font_family}; color:${m.font_color}; font-size:${m.font_size}; font-weight:${m.bold ? 'bold' : 'normal'}; font-style:${m.italic ? 'italic' : 'normal'};`;
    bodyHtml = `<div class="msgBody" style="${style}">${escapeHtml(m.content)}</div>`;
  } else if (m.content_type === 'image') {
    bodyHtml = `<img src="/media/${m.content}" />`;
  } else if (m.content_type === 'video') {
    bodyHtml = `<video src="/media/${m.content}" controls></video>`;
  } else if (m.content_type === 'audio') {
    bodyHtml = `<audio src="/media/${m.content}" controls></audio>`;
  } else {
    bodyHtml = `<a class="fileLink" href="/media/${m.content}" download="${m.file_name || ''}">${escapeHtml(m.file_name || 'Download file')}</a>`;
  }

  bubble.innerHTML = `
    ${!me ? `<div class="msgSender">${escapeHtml(m.sender)}</div>` : ''}
    ${bodyHtml}
    <div class="metaRow">
      ${m.content_type === 'text' ? `<button class="iconBtn editBtn" title="Edit">${ICON_EDIT}</button>` : `<button class="iconBtn editTimeBtn" title="Edit time">${ICON_CLOCK}</button>`}
      <button class="iconBtn deleteBtn" title="Delete">${ICON_TRASH}</button>
      <span class="stamp" title="Click to change the date &amp; time">${fmtTime(d)}</span>
    </div>
  `;

  const editBtn = bubble.querySelector('.editBtn');
  if (editBtn) editBtn.addEventListener('click', () => openEditModal(m));
  const editTimeBtn = bubble.querySelector('.editTimeBtn');
  if (editTimeBtn) editTimeBtn.addEventListener('click', () => openEditModal(m, true));
  bubble.querySelector('.stamp').addEventListener('click', () => openEditModal(m, m.content_type !== 'text'));

  bubble.querySelector('.deleteBtn').addEventListener('click', async () => {
    if (!confirm('Delete this message?')) return;
    await fetch(`${API}/messages/${m.id}`, { method: 'DELETE' });
    await loadMessages(activeChatId);
  });

  row.appendChild(bubble);
  return row;
}

// ---------- Composer ----------
document.getElementById('boldBtn').addEventListener('click', (e) => {
  boldOn = !boldOn;
  e.currentTarget.classList.toggle('active', boldOn);
});
document.getElementById('italicBtn').addEventListener('click', (e) => {
  italicOn = !italicOn;
  e.currentTarget.classList.toggle('active', italicOn);
});

document.getElementById('sendBtn').addEventListener('click', sendText);
textInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendText();
  }
});
textInput.addEventListener('input', () => {
  textInput.style.height = 'auto';
  textInput.style.height = Math.min(textInput.scrollHeight, 160) + 'px';
});

async function sendText() {
  if (!activeChatId) return;
  const content = textInput.value.trim();
  if (!content) return;
  const body = {
    sender: senderInput.value || 'Me',
    content,
    font_family: document.getElementById('fontFamily').value,
    font_size: document.getElementById('fontSize').value,
    font_color: document.getElementById('fontColor').value,
    bold: boldOn,
    italic: italicOn,
    timestamp: toIso(timestampInput.value || nowLocalDatetime())
  };
  await fetch(`${API}/chats/${activeChatId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  textInput.value = '';
  textInput.style.height = 'auto';
  timestampInput.value = nowLocalDatetime();
  await loadMessages(activeChatId);
}

document.getElementById('fileInput').addEventListener('change', async (e) => {
  if (!activeChatId || !e.target.files[0]) return;
  const fd = new FormData();
  fd.append('file', e.target.files[0]);
  fd.append('sender', senderInput.value || 'Me');
  fd.append('timestamp', toIso(timestampInput.value || nowLocalDatetime()));
  await fetch(`${API}/chats/${activeChatId}/upload`, { method: 'POST', body: fd });
  e.target.value = '';
  await loadMessages(activeChatId);
});

// ---------- Edit modal ----------
const editModal = document.getElementById('editModal');
function openEditModal(m, timeOnly = false) {
  editingMessageId = m.id;
  document.getElementById('editContent').value = m.content_type === 'text' ? m.content : '';
  document.getElementById('editContent').style.display = timeOnly ? 'none' : 'block';
  document.getElementById('editSender').value = m.sender;
  document.getElementById('editTimestamp').value = fromIsoToLocalInput(m.timestamp);
  document.getElementById('editFontFamily').value = m.font_family || "'Inter', sans-serif";
  document.getElementById('editColor').value = m.font_color || '#2E2A22';
  editModal.classList.remove('hidden');
}
document.getElementById('editCancelBtn').addEventListener('click', () => {
  editModal.classList.add('hidden');
  editingMessageId = null;
});
document.getElementById('editSaveBtn').addEventListener('click', async () => {
  if (!editingMessageId) return;
  const body = {
    sender: document.getElementById('editSender').value,
    timestamp: toIso(document.getElementById('editTimestamp').value),
    font_family: document.getElementById('editFontFamily').value,
    font_color: document.getElementById('editColor').value
  };
  const contentField = document.getElementById('editContent');
  if (contentField.style.display !== 'none') {
    body.content = contentField.value;
  }
  await fetch(`${API}/messages/${editingMessageId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  editModal.classList.add('hidden');
  editingMessageId = null;
  await loadMessages(activeChatId);
});

function escapeHtml(str) {
  const d = document.createElement('div');
  d.innerText = str ?? '';
  return d.innerHTML;
}

loadSettings();
loadChats();
