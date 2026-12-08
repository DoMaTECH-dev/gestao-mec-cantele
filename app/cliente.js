// Área do cliente — Mec Cantele (Gabriel Cantele).
// Autenticação por e-mail/senha no mesmo projeto Firebase da oficina.
// Esta página NÃO acessa o Firestore da oficina: as regras de /registros
// continuam exclusivas do administrador (custom claim canteleAdmin).
// O cadastro grava apenas o nome no perfil da conta (Auth), sem inventar dados.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  initializeAuth, browserLocalPersistence, onAuthStateChanged,
  signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateProfile, signOut
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';

const app = initializeApp({
  apiKey: 'AIzaSyDP4JDbfUQq45zQmbxe-7E_tsR_sMDqHbw',
  projectId: 'mec-cantele',
  appId: '1:601606344381:web:18e672640ba0dd56ccf1d4',
  authDomain: 'mec-cantele.firebaseapp.com'
}, 'mec-cantele');

const $ = id => document.getElementById(id);
let auth = null;
try {
  auth = initializeAuth(app, { persistence: browserLocalPersistence });
} catch (e) {
  $('erroEntrar').textContent = 'Não foi possível iniciar a autenticação. Recarregue a página.';
}

const mensagens = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'Não encontramos uma conta com esse e-mail. Crie sua conta na aba "Criar conta".',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail. Entre na aba "Entrar".',
  'auth/invalid-email': 'Digite um e-mail válido.',
  'auth/weak-password': 'A senha precisa ter no mínimo 6 caracteres.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  'auth/network-request-failed': 'Sem conexão. Confira a internet e tente novamente.'
};
const msg = code => mensagens[code] || 'Não foi possível concluir. Tente novamente.';

$('abaEntrar').onclick = () => {
  $('abaEntrar').classList.add('ativa');
  $('abaCadastro').classList.remove('ativa');
  $('formEntrar').hidden = false;
  $('formCadastro').hidden = true;
};
$('abaCadastro').onclick = () => {
  $('abaCadastro').classList.add('ativa');
  $('abaEntrar').classList.remove('ativa');
  $('formCadastro').hidden = false;
  $('formEntrar').hidden = true;
};

$('formEntrar').onsubmit = async event => {
  event.preventDefault();
  $('btnEntrar').disabled = true;
  $('erroEntrar').textContent = 'Entrando…';
  try {
    await signInWithEmailAndPassword(auth, $('entrarEmail').value.trim(), $('entrarSenha').value);
  } catch (error) {
    $('erroEntrar').textContent = msg(error.code);
    $('btnEntrar').disabled = false;
  }
};

$('formCadastro').onsubmit = async event => {
  event.preventDefault();
  const nome = $('cadNome').value.trim();
  const email = $('cadEmail').value.trim();
  const senha = $('cadSenha').value;
  if (senha !== $('cadSenha2').value) {
    $('erroCadastro').textContent = 'As senhas não conferem. Digite a mesma senha nos dois campos.';
    return;
  }
  $('btnCadastro').disabled = true;
  $('erroCadastro').textContent = 'Criando sua conta…';
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, senha);
    await updateProfile(cred.user, { displayName: nome });
  } catch (error) {
    $('erroCadastro').textContent = msg(error.code);
    $('btnCadastro').disabled = false;
  }
};

$('btnSair').onclick = () => auth && signOut(auth);

if (auth) {
  onAuthStateChanged(auth, user => {
    const logado = !!user;
    $('cartaoLogin').hidden = logado;
    $('cartaoArea').hidden = !logado;
    if (logado) {
      $('saudacao').textContent = 'Olá, ' + (user.displayName || 'cliente') + '!';
      $('emailCliente').textContent = user.email;
      $('btnEntrar').disabled = false;
      $('btnCadastro').disabled = false;
      $('erroEntrar').textContent = '';
      $('erroCadastro').textContent = '';
    }
  });
}
