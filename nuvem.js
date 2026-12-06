import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  initializeAuth, browserSessionPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  getFirestore, collection, doc, onSnapshot, runTransaction
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyDP4JDbfUQq45zQmbxe-7E_tsR_sMDqHbw',
  projectId: 'mec-cantele',
  appId: '1:601606344381:web:18e672640ba0dd56ccf1d4',
  authDomain: 'mec-cantele.firebaseapp.com'
}, 'mec-cantele');
let auth;
try {
  auth = initializeAuth(app, { persistence: browserSessionPersistence });
} catch (e) {
  console.log('FIREBASE INIT AUTH ERROR:', e.code, e.message);
  $('loginError').textContent = 'Erro ao iniciar autenticação: ' + (e.code || e.message);
  auth = null;
}
const store = getFirestore(app);
const registros = collection(store, 'registros');
const modal = $('modal');
const form = $('loginForm');
const layout = document.querySelector('.layout');
let unsubscribe, latest, visible;
let versions = new Map();
let connected = false;
let busy = false;

function status() {
  const online = connected && navigator.onLine;
  $('syncStatus').dataset.state = online && !busy ? 'ok' : 'wait';
  $('syncStatus').textContent = busy ? 'Salvando no Firebase…' : online
    ? 'Sincronizado com o Firebase' : 'Sem conexão com o Firebase • aguardando para sincronizar';
}

// Uma edição aberta conserva a versão que o administrador viu ao começar a digitar.
function showLatest() {
  if (!latest || visible === latest || modal.open || busy) return;
  const next = oficinaVazia();
  versions = new Map();
  latest.forEach(snap => {
    const { grupo, dados, versao } = snap.data();
    versions.set(snap.id, versao);
    if (grupo === 'config' && dados.id === 'oficina') Object.assign(next.config, dados);
    if (grupos.includes(grupo)) next[grupo].push(dados);
  });
  visible = latest;
  db = next;
  const search = document.querySelector('#main .toolbar input');
  const filter = search?.value;
  const keepFocus = search && document.activeElement === search;
  const budgetStatus = $('budgetStatus')?.value;
  render();
  const newSearch = document.querySelector('#main .toolbar input');
  if (search && newSearch) {
    newSearch.value = filter;
    if ($('budgetStatus')) $('budgetStatus').value = budgetStatus || '';
    newSearch.dispatchEvent(new Event('input'));
    if (keepFocus) newSearch.focus();
  }
}

function lock(value) {
  busy = value;
  layout.inert = value;
  modal.inert = value;
  $('logoutBtn').disabled = value;
  status();
}
modal.addEventListener('close', showLatest);
modal.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
window.addEventListener('beforeunload', event => {
  if (busy) { event.preventDefault(); event.returnValue = ''; }
});
window.addEventListener('offline', status);
window.addEventListener('online', status);

class Conflito extends Error {}

async function commit(changes, onlyMissing = false) {
  if (!connected || !navigator.onLine || !auth.currentUser) {
    throw new Conflito('Sem conexão. O formulário foi mantido; tente salvar quando a internet voltar.');
  }
  const refs = changes.map(({ grupo, id }) => doc(registros, `${grupo}_${id}`));
  const checksAgenda = changes.some(({ grupo }) => grupo === 'agenda' || grupo === 'funcionarios');
  const guard = doc(registros, 'controle_agenda');
  const expected = versions;
  return runTransaction(store, async transaction => {
    const reads = checksAgenda ? [...refs, guard] : refs;
    const snapshots = await Promise.all(reads.map(ref => transaction.get(ref)));
    if (!onlyMissing && snapshots.some(s => s.data()?.versao !== expected.get(s.id))) {
      throw new Conflito('Este cadastro ou a agenda mudou em outro aparelho. Feche e abra novamente para conferir antes de salvar.');
    }
    let count = 0;
    for (const [i, change] of changes.entries()) {
      if (onlyMissing && snapshots[i].exists()) continue;
      if (change.dados) {
        transaction.set(refs[i], { grupo: change.grupo, dados: change.dados, versao: crypto.randomUUID() });
      } else {
        transaction.delete(refs[i]);
      }
      count++;
    }
    if (checksAgenda && count) transaction.set(guard, { versao: crypto.randomUUID() });
    return count;
  });
}

function saveError(error) {
  if (error instanceof Conflito) return error.message;
  if (error.code === 'permission-denied') return 'A conta não tem permissão para salvar nesta oficina.';
  return 'Não foi possível confirmar a gravação no Firebase. Confira sua conexão e tente novamente.';
}

function aplicarLocal(changes) {
  for (const change of changes) {
    if (change.grupo === 'config') {
      if (change.dados) Object.assign(db.config, change.dados);
      continue;
    }
    const lista = db[change.grupo];
    if (!Array.isArray(lista)) continue;
    const indice = lista.findIndex(item => item.id === change.id);
    if (change.dados) {
      if (indice >= 0) lista[indice] = change.dados;
      else lista.push(change.dados);
    } else if (indice >= 0) {
      lista.splice(indice, 1);
    }
  }
}

window.gravar = async function(changes, destination = page) {
  if (busy) return false;
  lock(true);
  try {
    await commit(changes);
    aplicarLocal(changes);
  } catch (error) {
    alert(saveError(error));
    return false;
  } finally {
    lock(false);
  }
  if (modal.open) modal.close();
  showLatest();
  nav(destination);
  return true;
};

function legacyChanges() {
  const source = JSON.parse(localStorage.getItem('diesel-erp-v1'));
  if (!source) return [];
  const changes = new Map();
  for (const group of grupos) {
    for (const row of source[group] || []) {
      const id = String(row.id);
      if (row.id == null || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
        throw new Conflito('Há um registro antigo sem identificador válido. Os dados originais continuam neste navegador.');
      }
      changes.set(`${group}_${id}`, registro(group, { ...row, id }));
    }
  }
  const name = source.config?.nome;
  if (name && !['GESTÃO DIESEL', 'GESTÃO MEC CANTELE', empresaPadrao.nome].includes(name)) {
    changes.set('config_oficina', registro('config', { ...empresaPadrao, ...source.config, id: 'oficina' }));
  }
  return [...changes.values()];
}
window.temDadosAnteriores = () => {
  try { return !!localStorage.getItem('diesel-erp-v1'); } catch { return false; }
};
window.importarAnteriores = async () => {
  if (busy) return;
  let imported = 0;
  try {
    const changes = legacyChanges();
    if (!changes.length) { alert('Não há cadastros anteriores neste navegador.'); return; }
    if (!confirm(`Conferir ${changes.length} cadastros locais para importação? Registros que já existem no Firebase serão preservados.`)) return;
    lock(true);
    for (let start = 0; start < changes.length; start += 100) {
      imported += await commit(changes.slice(start, start + 100), true);
    }
    alert(`Importação concluída: ${imported} novo(s); ${changes.length - imported} já existente(s).`);
  } catch (error) {
    alert(`${imported} cadastro(s) importado(s). ${saveError(error)} Os dados locais foram preservados.`);
  } finally {
    lock(false);
    showLatest();
  }
};

function clearWorkshop() {
  unsubscribe?.();
  unsubscribe = null;
  connected = false;
  latest = visible = null;
  versions = new Map();
  db = oficinaVazia();
  if (modal.open) modal.close();
  modal.replaceChildren();
  $('main').replaceChildren();
  $('nav')?.replaceChildren();
  page = 'inicio';
  selected = null;
  document.body.classList.remove('authenticated');
}

let loginManual = false;
form.onsubmit = async event => {
  event.preventDefault();
  const username = $('loginUser').value.trim().toLowerCase();
  $('entrar').disabled = true;
  $('loginError').textContent = 'Entrando…';
  loginManual = true;
  try {
    await signInWithEmailAndPassword(auth, username === 'admin' ? 'cantelegestao@gmail.com' : username, $('loginPass').value);
  } catch (error) {
    loginManual = false;
    console.error('LOGIN ERROR:', error.code, error.message);
    const mensagens = {
      'auth/invalid-credential': 'Usuário ou senha incorretos.',
      'auth/wrong-password': 'Usuário ou senha incorretos.',
      'auth/user-not-found': 'Usuário ou senha incorretos.',
      'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
      'auth/network-request-failed': 'Sem conexão. Confira a internet e tente novamente.'
    };
    $('loginError').textContent = mensagens[error.code] || 'Não foi possível entrar. Tente novamente.';
    $('entrar').disabled = false;
  }
};
$('togglePass').onclick = () => {
  const input = $('loginPass');
  input.type = input.type === 'password' ? 'text' : 'password';
  $('togglePass').textContent = input.type === 'password' ? 'Mostrar' : 'Ocultar';
};
$('logoutBtn').onclick = () => auth ? signOut(auth) : null;
let loginNotice = '';
if (auth) {
  onAuthStateChanged(auth, async user => {
  clearWorkshop();
  form.reset();
  $('loginPass').type = 'password';
  $('togglePass').textContent = 'Mostrar';
  $('entrar').disabled = !!user;
  $('loginError').textContent = user ? 'Carregando os dados da oficina…' : loginNotice;
  loginNotice = '';
  if (!user) {
    loginManual = false;
    return;
  }
  async function rejectSession(message) {
    if (auth.currentUser?.uid !== user.uid) return;
    loginNotice = message;
    await signOut(auth);
  }
  try {
    const { claims } = await user.getIdTokenResult();
    if (auth.currentUser?.uid !== user.uid) return;
    if (claims.canteleAdmin !== true) {
      await rejectSession('Esta conta não tem acesso à Mec Cantele.');
      return;
    }
    unsubscribe = onSnapshot(registros, { includeMetadataChanges: true }, snapshot => {
      connected = !snapshot.metadata.fromCache;
      status();
      if (!connected) {
        if (!latest) $('loginError').textContent = 'Aguardando conexão com o Firebase para abrir a oficina…';
        return;
      }
      if (snapshot.metadata.hasPendingWrites) return;
      latest = snapshot;
      showLatest();
      document.body.classList.add('authenticated');
      window.mostrarIntro?.({ forcar: loginManual });
      loginManual = false;
    }, error => {
      console.error('Firestore: falha ao carregar registros', error.code, error);
      return rejectSession(error.code === 'permission-denied' ? 'A conta não tem permissão para acessar os dados da oficina.' : 'Não foi possível abrir os dados da oficina. Confira a conexão e entre novamente.');
    });
  } catch {
    await rejectSession('Não foi possível validar a sessão. Tente novamente.');
  }
  });
} else {
  $('loginError').textContent = 'Firebase Auth não pôde ser inicializado. Verifique os domínios autorizados no Console do Firebase.';
}

window.__nuvemPronto = true;
if (auth) $('entrar').disabled = false;
